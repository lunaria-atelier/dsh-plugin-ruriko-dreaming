import z from '@deepseek-ai/schemastery'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { installNatural } from './lib/natural.js'
import { morningService } from './lib/morning.js'
import { start } from './lib/night.js'
import { installJournal } from './lib/web.js'

export const name = 'dsh-plugin-ruriko-dreaming'
export const inject = ['llm']

export const Config = z.object({
  enabled: z.boolean().default(false).volatile().description('开启后每晚会使用指定的云模型额度。'),
  provider: z.string().default('').volatile().description('DSH 提供方 ID，无需填密钥。'),
  model: z.string().default('').volatile().description('用于模拟瑠璃子的模型 ID。'),
  personaSource: z.union(['manual','chara-v2']).default('manual').volatile().description('选 chara-v2 复用角色卡。旧配置沿用 manual，不会自动上传卡片。'),
  charaEntryId: z.string().default('chara-v2').description('当前 profile 下已启用的角色卡插件条目 ID。'),
  charaExamples: z.boolean().default(true).volatile().description('随角色设定和性格发送卡内对话示例。'),
  expectedCardName: z.string().default('').description('选填。锁定卡内原始名称，避免换卡后混入其他角色。'),
  charaWorkspace: z.string().default('').description('若角色卡受工作区限制，填写其允许的目录供插件检查。'),
  persona: z.string().default('').description('仅手工模式使用，会明文保存在配置中并发给模型。'),
  remeMode: z.union(['off','themes','summary']).default('off').volatile().description('themes 只用本地改编的主题。summary 会把选中会话的简短描述发给模型。'),
  remeDay: z.union(['auto','previous','same']).default('auto').volatile().description('自动模式按计划开始时间取材，午前读前一天，午后读当天。'),
  remeSessionIds: z.array(z.string()).default([]).description('限定 ReMe 卡片的 session_id。summary 必填。themes 留空时匹配 DSH 会话。'),
  remeLocal: z.boolean().default(false).volatile().description('未指定地址时选择直连本机 ReMe 2333 端口，不附加凭据。'),
  remeEndpoint: z.string().default('').description('留空沿用当前 profile 的官方 ReMe 插件。显式指定独立服务根地址时不附带凭据。'),
  remeFallback: z.union(['fiction','skip']).default('fiction').volatile().description('没有合适日记或接口请求失败时，使用虚构场景或跳过。'),
  timeZone: z.string().default('Asia/Hong_Kong').volatile().description('IANA 时区。'),
  at: z.string().default('02:30').volatile().description('24 小时制 HH:mm。启动窗口为一小时，过时跳过。'),
  nightly: z.number().min(1).max(8).step(1).default(3).volatile().description('每夜最多发起几次生成请求，每次一段对话。'),
  morningEnabled: z.boolean().default(false).volatile().description('生成清晨邀约文件表，需在 dsh-proactive 绑定一次目标私聊。'),
  morningMode: z.union(['journal','natural']).default('journal').volatile().description('独立聊梦只在日记里讲。自然聊梦在指定私聊中讲述，普通对话可能被 ReMe 采集。'),
  morningSessionId: z.string().default('').volatile().description('自然聊梦限定的私人 DSH 会话 ID，须与文件表目标一致。'),
  morningAt: z.string().default('08:35').volatile().description('邀约时间 05:00–11:59，使用夜间计划的时区。'),
  morningChance: z.number().min(0).max(100).step(1).default(25).volatile().description('有合适梦境的早晨，按此百分比抽取邀约。'),
  morningApprovedOnly: z.boolean().default(false).volatile().description('只邀请和讲述已收录的梦。'),
  maxTokens: z.number().min(512).max(8192).step(1).default(2048).description('单次生成的输出 token 上限，实际以提供方为准。'),
})

export function apply(ctx, config) {
  const findEntry = id => ctx.fiber.entry.parent.tree.resolve(id)
  const current = () => Object.fromEntries(Object.entries(config).map(([key, value]) =>
    [key, typeof value?.get === 'function' ? value.get() : value]))
  ctx.effect(() => start(ctx.llm, current, findEntry))
  const mornings = morningService(current,findEntry)
  ctx.effect(mornings.start)
  mornings.cancelOffer = installNatural(ctx, {current,currentDream:mornings.currentDream,createUserMessage})
  // Review remains available on the owner's Web profile even while scheduling is paused.
  ctx.inject(['webServer', 'connection'], web => installJournal(web, current, findEntry, ctx.fiber.entry.options.id, mornings))
}
