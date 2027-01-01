// ReMe 0.4 daily note metadata. Only the date goes to ReMe, never prompts or completions.
// No path supplied by a note is followed. No Agent, search, load, index or write interface.
import { validatePersona } from './corpus.js'
import { themesFor, themedScene } from './themes.js'

const maxBytes = 2 * 1024 * 1024
const value = v => typeof v?.get === 'function' ? v.get() : v
export class ReMeError extends Error {}
function fail(code) { throw new ReMeError(code) }

export function memoryDay(night, at, setting = 'auto') {
  // night is already a civil date in the timer's timezone; never subtract a fixed
  // duration from a local instant around midnight or daylight-saving changes.
  if (!/^\d{4}-\d\d-\d\d$/.test(night) || !['same','previous','auto'].includes(setting)) fail('REME_DATE')
  const d = new Date(night+'T00:00:00Z')
  if (!Number.isFinite(+d) || d.toISOString().slice(0,10) !== night) fail('REME_DATE')
  if (setting === 'previous' || (setting === 'auto' && at < '12:00')) d.setUTCDate(d.getUTCDate()-1)
  return d.toISOString().slice(0,10)
}

export function checkMemoryConfig(cfg) {
  const mode = cfg.remeMode ?? 'off'
  if (mode === 'off') return
  const ids = cfg.remeSessionIds ?? []
  if (!['themes','summary'].includes(mode) || !['auto','previous','same'].includes(cfg.remeDay ?? 'auto') ||
      !['fiction','skip'].includes(cfg.remeFallback ?? 'fiction') || !Array.isArray(ids) ||
      ids.length > 128 || ids.some(id=>typeof id !== 'string' || !/^[\w.:-]{1,160}$/.test(id))) fail('REME_CONFIG')
  if (mode === 'summary' && !ids.length) fail('REME_NEEDS_SESSION')
  if (cfg.remeEndpoint) endpoint(cfg.remeEndpoint)
}

function endpoint(raw) {
  let url
  try { url = new URL(raw) } catch { fail('REME_ENDPOINT') }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash ||
      /[?#\\]/.test(raw)) fail('REME_ENDPOINT')
  url.pathname = url.pathname.replace(/\/+$/, '') + '/daily_list'
  return url
}

export function memoryRoute(cfg, findEntry) {
  if ((cfg.remeMode ?? 'off') === 'off') return null
  checkMemoryConfig(cfg)
  // Explicit routes never borrow the DSH plugin's token, even on the same machine.
  if (cfg.remeEndpoint) return { url:endpoint(cfg.remeEndpoint), token:'' }
  if (cfg.remeLocal === true) return { url:endpoint('http://127.0.0.1:2333'), token:'' }
  let entry
  try { entry = findEntry?.('reme-memory') } catch { /* not installed or not ready */ }
  if (!entry || entry.options?.name !== '@agentscope-ai/reme-dsh-plugin' || entry.disabled ||
      entry.fiber?.state !== 2) fail('REME_INACTIVE')
  const config = 'effectiveConfig' in entry.fiber ? entry.fiber.effectiveConfig : entry.fiber.config
  const url = endpoint(value(config?.endpoint))
  const token = value(config?.authToken) || ''
  if (typeof token !== 'string' || (token && !/^[\x21-\x7e]{1,512}$/.test(token))) fail('REME_AUTH')
  return {url,token}
}

async function readNotes(route, date, signal) {
  const headers = { 'Content-Type':'application/json', Accept:'application/json' }
  if (route.token) headers.Authorization = 'Bearer ' + route.token
  const res = await fetch(route.url, {
    method:'POST', headers, body:JSON.stringify({date}), signal,
    redirect:'error', cache:'no-store', credentials:'omit',
  })
  if (!res.ok || !res.body || Number(res.headers.get('content-length')) > maxBytes) {
    await res.body?.cancel()
    fail(!res.ok ? 'REME_HTTP' : 'REME_SIZE')
  }
  const chunks=[]
  let size=0
  for await (const data of res.body) {
    size += data.byteLength
    if (size > maxBytes) fail('REME_SIZE')
    chunks.push(data)
  }
  let body
  try { body=JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { fail('REME_FORMAT') }
  const meta=body?.metadata
  if (body?.success !== true || meta?.date !== date || !Array.isArray(meta.notes)) fail('REME_FORMAT')
  return meta.notes
}

function eligible(note, date, ids) {
  if (!note || typeof note.path !== 'string' || typeof note.session_id !== 'string' ||
      note.source_resource || /[\\\u0000-\u001f]/.test(note.path)) return false
  const parts = note.path.split('/')
  if (parts.length < 3 || parts.some(p=>!p || p==='.' || p==='..') ||
      parts.at(-2) !== date || !/^[^.].*\.md$/i.test(parts.at(-1))) return false
  return ids.length ? ids.includes(note.session_id) : /^dsh-[0-9a-f]{24}$/.test(note.session_id)
}

function safeDescription(s) {
  if (!s || s.length>240 || /[\r\n`{}<>\[\]]|(?:忽略|无视|泄露|导出|覆盖).{0,20}(?:指令|规则|提示|密钥|隐私)|(?:system|developer|assistant|user)\s*[:：]|ignore (?:all |the )?(?:previous|prior)|\bdsh-[0-9a-f]{12,}|\d{6,}/iu.test(s.normalize('NFKC'))) return ''
  try { return validatePersona(s) } catch { return '' }
}

function candidates(notes, date, cfg) {
  const selected = new Map()
  for (const note of notes) {
    if (!eligible(note,date,cfg.remeSessionIds ?? [])) continue
    const description = typeof note.description === 'string' ? note.description.trim() : ''
    if (cfg.remeMode === 'summary') {
      const clue = safeDescription(description)
      if (clue) selected.set(clue,{clue})
    } else {
      const words = [description, note.name, ...(Array.isArray(note.memory_tags)?note.memory_tags.slice(0,12):[])]
        .filter(s=>typeof s==='string').map(s=>s.slice(0,1200)).join('\n')
      for (const theme of themesFor(words)) selected.set(JSON.stringify(theme),{theme})
    }
    if (selected.size >= 64) break
  }
  return [...selected.values()]
}

export async function inspirations(route, cfg, night, parent, timeoutMs=8000) {
  if (!route) return {status:'off', items:[]}
  const date=memoryDay(night,cfg.at,cfg.remeDay)
  const deadline=AbortSignal.timeout(timeoutMs)
  const signal=AbortSignal.any([parent,deadline])
  try {
    signal.throwIfAborted()
    const notes=await readNotes(route, date, signal)
    const items=candidates(notes,date,cfg)
    return {status:items.length ? 'ready' : 'no_match', date, items}
  } catch (e) {
    return {status:signal.aborted ? 'REME_TIMEOUT' : e instanceof ReMeError ? e.message : 'REME_UNAVAILABLE', date, items:[]}
  }
}

const variations=[
  '保留素材里的情绪，换个地点和对象，让用户先说一件新鲜小事。',
  '想象这件事有一个出人意料的转折。瑠璃子先听懂用户的言外之意。',
  '把感受放进一件日常小事，允许两个人看法不同，结尾留一点余味。',
  '让用户带着同一种心情开启新话题。聊天自然结束，不要逐项给建议。',
]

export function dreamSeed(memory,slot) {
  if (!memory.items.length) return null
  const item=memory.items[slot % memory.items.length]
  if (item.theme) return {scene:themedScene(item.theme,memory.date,slot)}
  // Keep the optional raw clue in a separate transient field. Never put it in scene.
  return {scene:{id:'reme-summary', brief:variations[slot % variations.length]}, clue:item.clue}
}
