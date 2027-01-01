import z from '@deepseek-ai/schemastery'
import { installRecall } from './lib/tool.js'
import { recallService } from './lib/recall.js'
import { personaService } from './lib/persona.js'
import { start } from './lib/night.js'
import { installJournal } from './lib/web.js'

export const name = 'dsh-plugin-ruriko-dreaming'
export const inject = ['llm']

export const Config = z.object({
  enabled: z.boolean().default(false).volatile().description('开启后每晚会使用指定的云模型额度。'),
  provider: z.string().default('').volatile().description('DSH 提供方 ID，无需填密钥。'),
  model: z.string().default('').volatile().description('用于模拟瑠璃子的模型 ID。'),
  directorEnabled: z.boolean().default(false).volatile().description('分角色做梦。需确认小瑠的角色卡，每段分别调用导演和两个角色。'),
  directorRounds: z.number().min(2).max(4).step(1).default(2).volatile().description('分角色模式每段 2 至 4 轮，对应 5、7 或 9 次模型请求。'),
  directorProvider: z.string().default('').volatile().description('导演提供方 ID。与模型同时留空时沿用做梦模型。'),
  directorModel: z.string().default('').volatile().description('导演模型 ID。仅生成虚构情境。'),
  simulatorProvider: z.string().default('').volatile().description('模拟小瑠的提供方 ID。与模型同时留空时沿用做梦模型。'),
  simulatorModel: z.string().default('').volatile().description('模拟小瑠的模型 ID。此模型将收到已确认的角色卡。'),
  judgeEnabled: z.boolean().default(false).volatile().description('分角色模式中额外调用评审模型。仅接收合成对话，通过后仍需人工审核。'),
  judgeProvider: z.string().default('').volatile().description('评审提供方 ID。开启评审时必填。'),
  judgeModel: z.string().default('').volatile().description('评审模型 ID。开启评审时必填。'),
  personaSource: z.union(['manual','chara-v2']).default('manual').volatile().description('选 chara-v2 复用角色卡。旧配置沿用 manual，不会自动上传卡片。'),
  charaEntryId: z.string().default('chara-v2').description('当前 profile 下已启用的角色卡插件条目 ID。'),
  charaExamples: z.boolean().default(true).volatile().description('随角色设定和性格发送卡内对话示例。'),
  expectedCardName: z.string().default('').description('选填。锁定卡内原始名称，避免换卡后混入其他角色。'),
  charaWorkspace: z.string().default('').description('若角色卡受工作区限制，填写其允许的目录供插件检查。'),
  persona: z.string().default('').description('仅手工模式使用，会明文保存在配置中并发给模型。'),
  personaDialogDir: z.string().default('').description('小瑠角色卡专用。可选的 ReMe session/dialog 本机绝对路径，只读。'),
  personaSessionIds: z.array(z.string()).default([]).description('只填已确认为本人的 ReMe 私聊文件名去掉 .jsonl，最多 32 个。留空时禁用本机读取。'),
  remeMode: z.union(['off','themes','summary']).default('off').volatile().description('themes 只用本地改编的主题。summary 会把选中会话的简短描述发给模型。'),
  remeDay: z.union(['auto','previous','same']).default('auto').volatile().description('自动模式按计划开始时间取材，午前读前一天，午后读当天。'),
  remeSessionIds: z.array(z.string()).default([]).description('限定 ReMe 卡片的 session_id。summary 必填。themes 留空时匹配 DSH 会话。'),
  remeLocal: z.boolean().default(false).volatile().description('未指定地址时选择直连本机 ReMe 2333 端口，不附加凭据。'),
  remeEndpoint: z.string().default('').description('留空沿用当前 profile 的官方 ReMe 插件。显式指定独立服务根地址时不附带凭据。'),
  remeFallback: z.union(['fiction','skip']).default('fiction').volatile().description('没有合适日记或接口请求失败时，使用虚构场景或跳过。'),
  timeZone: z.string().default('Asia/Hong_Kong').volatile().description('IANA 时区。'),
  at: z.string().default('02:30').volatile().description('24 小时制 HH:mm。启动窗口为一小时，过时跳过。'),
  nightly: z.number().min(1).max(8).step(1).default(3).volatile().description('每夜最多生成几段。普通模式每段 1 次请求，分角色模式每段 5 至 9 次，启用评审后每段再加 1 次。'),
  recallEnabled: z.boolean().default(false).volatile().description('允许瑠璃子在指定私聊中按需调用只读工具，梦境片段会进入会话历史。'),
  recallPreset: z.string().default('').volatile().description('必填你个人专用的聊天预设 ID，精确匹配。'),
  recallSessionId: z.string().default('').volatile().description('选填。留空时同预设的其他会话也能回忆，Discord /new 后仍可用。填写后只允许这一条私聊。'),
  recallApprovedOnly: z.boolean().default(false).volatile().description('私聊回忆和日记独立聊梦都只使用已收录的梦。'),
  journalChatEnabled: z.boolean().default(false).volatile().description('允许在手机日记里独立聊梦，使用夜间模型，不加入普通私聊。'),
  maxTokens: z.number().min(512).max(8192).step(1).default(2048).description('单次生成的输出 token 上限，实际以提供方为准。'),
})

export async function apply(ctx, config) {
  const findEntry = id => ctx.fiber.entry.parent.tree.resolve(id)
  const current = () => Object.fromEntries(Object.entries(config).map(([key, value]) =>
    [key, typeof value?.get === 'function' ? value.get() : value]))
  ctx.effect(() => start(ctx.llm, current, findEntry))
  const speaker = personaService({current})
  ctx.effect(speaker.start)
  const recall = recallService(current,findEntry)
  ctx.effect(recall.start)
  installRecall(ctx,{current,eligible:recall.eligible,currentDream:recall.currentDream})
  await recall.initialize()
  // Review remains available on the owner's Web profile even while scheduling is paused.
  ctx.inject(['webServer', 'connection'], web => installJournal(web, current, findEntry, ctx.fiber.entry.options.id, recall, speaker))
}
