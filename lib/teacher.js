export const publicModelId = v => typeof v === 'string' && /^[^\s\p{C}]{1,200}$/u.test(v) &&
  !/^(?:sk-|ghp_|https?:|your-)|\$\{|\{\{|[\x22'\\]/i.test(v)

// Deliberately accepts only the LLM service. Do not pass a Conversation, Agent or Session.
export async function generate(llm, cfg, prompt, parent, timeoutMs = 90000) {
  const deadline = AbortSignal.timeout(timeoutMs)
  const signal = AbortSignal.any([parent, deadline])
  let abort
  const cancelled = new Promise((_, reject) => {
    abort = () => reject(new Error('ABORTED'))
    signal.addEventListener('abort', abort, { once: true })
  })
  async function consume() {
    signal.throwIfAborted()
    const chunks = llm.stream({
      provider: cfg.provider, model: cfg.model, purpose: 'ruriko-dreaming',
      system: prompt.system, maxTokens: cfg.maxTokens, signal,
      messages: [{ role: 'user', content: [{ type: 'text', text: prompt.user }] }],
    })
    let text = '', deltas = '', stopped = false, usage = {}
    for await (const chunk of chunks) {
      signal.throwIfAborted()
      if (stopped) throw new Error('AFTER_FINISH')
      switch (chunk.type) {
        case 'block-start':
          if (!['text', 'reasoning'].includes(chunk.blockType)) throw new Error('NON_TEXT')
          break
        case 'block-end':
          if (chunk.block?.type === 'reasoning') break
          if (chunk.block?.type !== 'text' || typeof chunk.block.text !== 'string') throw new Error('NON_TEXT')
          text += chunk.block.text
          break
        case 'text-delta':
          if (typeof chunk.text !== 'string') throw new Error('NON_TEXT')
          deltas += chunk.text
          break
        case 'reasoning-delta': break
        case 'usage':
          for (const key of ['inputTokens','outputTokens','reasoningTokens','totalTokens','cacheReadTokens','cacheWriteTokens']) {
            const n = chunk.usage?.[key]
            if (Number.isSafeInteger(n) && n >= 0) usage[key] = n
          }
          break
        case 'finish':
          if (chunk.reason?.kind === 'max-tokens') return { error: 'TRUNCATED', usage }
          if (chunk.reason?.kind !== 'stop') return { error: 'INCOMPLETE', usage }
          stopped = true
          break
        default: throw new Error('UNKNOWN_CHUNK')
      }
      if (text.length > 16384 || deltas.length > 16384) throw new Error('TOO_LONG')
    }
    if (!stopped || (!text && !deltas) || (text && deltas && text !== deltas)) return { error: 'INCOMPLETE', usage }
    return { text: text || deltas, usage }
  }
  try {
    return await Promise.race([consume(), cancelled])
  } catch {
    // Never include gateway exceptions, content, reasoning or response headers in the run log.
    return { error: parent.aborted ? 'CANCELLED' : deadline.aborted ? 'TIMEOUT' : 'STREAM_ERROR', usage: {} }
  } finally {
    signal.removeEventListener('abort', abort)
  }
}
