import z from '@deepseek-ai/schemastery'
import { start } from './lib/night.js'

export const name = 'dsh-plugin-ruriko-dreaming'
export const inject = ['llm']

export const Config = z.object({
  enabled: z.boolean().default(false).description('开启后每晚会使用指定的云模型额度。'),
  provider: z.string().default('').description('DSH 提供方 ID，无需填密钥。'),
  model: z.string().default('').description('用于模拟瑠璃子的模型 ID。'),
  personaSource: z.union(['manual','chara-v2']).default('manual').description('选 chara-v2 复用角色卡。旧配置沿用 manual，不会自动上传卡片。'),
  charaEntryId: z.string().default('chara-v2').description('当前 profile 下已启用的角色卡插件条目 ID。'),
  charaExamples: z.boolean().default(true).description('随角色设定和性格发送卡内对话示例。'),
  expectedCardName: z.string().default('').description('选填。锁定卡内原始名称，避免换卡后混入其他角色。'),
  charaWorkspace: z.string().default('').description('若角色卡受工作区限制，填写其允许的目录供插件检查。'),
  persona: z.string().default('').description('仅手工模式使用，会明文保存在配置中并发给模型。'),
  remeMode: z.union(['off','themes','summary']).default('off').description('themes 只用本地改编的主题。summary 会把选中会话的简短描述发给模型。'),
  remeDay: z.union(['auto','previous','same']).default('auto').description('自动模式按计划开始时间取材，午前读前一天，午后读当天。'),
  remeSessionIds: z.array(z.string()).default([]).description('限定 ReMe 卡片的 session_id。summary 必填。themes 留空时匹配 DSH 会话。'),
  remeEndpoint: z.string().default('').description('留空沿用当前 profile 的官方 ReMe 插件。显式指定独立服务根地址时不附带凭据。'),
  remeFallback: z.union(['fiction','skip']).default('fiction').description('没有合适日记或接口请求失败时，使用虚构场景或跳过。'),
  timeZone: z.string().default('Asia/Hong_Kong').description('IANA 时区。'),
  at: z.string().default('02:30').description('24 小时制 HH:mm。启动窗口为一小时，过时跳过。'),
  nightly: z.number().min(1).max(8).step(1).default(3).description('每夜最多发起几次生成请求，每次一段对话。'),
  maxTokens: z.number().min(512).max(8192).step(1).default(2048).description('单次生成的输出 token 上限，实际以提供方为准。'),
})

export function apply(ctx, config) {
  if (!config.enabled) return
  const findEntry = id => ctx.fiber.entry.parent.tree.resolve(id)
  ctx.effect(() => start(ctx.llm, config, findEntry))
}
