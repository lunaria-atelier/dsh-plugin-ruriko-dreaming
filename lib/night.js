import { createHash, randomUUID } from 'node:crypto'
import { lstat, mkdir, readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, isAbsolute } from 'node:path'
import { scenarioFor, promptFor, parseDialogue, similar } from './corpus.js'
import { CardError, checkSource, personaFor } from './card.js'
import { generate } from './teacher.js'
import { checkMemoryConfig, memoryRoute, inspirations, dreamSeed, ReMeError } from './reme.js'

export const defaultDir = () => process.env.RURIKO_DREAM_DIR || join(homedir(), '.ruriko-dreaming')

// Use local calendar labels even when the window spans midnight or a time change.
export function nightOf(instant, timeZone, at) {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(at) || !timeZone) throw new Error('BAD_TIME')
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone, year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23',
  })
  const { year, month, day, hour, minute } = Object.fromEntries(fmt.formatToParts(instant).map(p => [p.type, p.value]))
  const diff = Number(hour) * 60 + Number(minute) - (Number(at.slice(0, 2)) * 60 + Number(at.slice(3)))
  if ((diff + 1440) % 1440 >= 60) return null
  return new Date(Date.UTC(+year, +month - 1, +day - (diff < 0 ? 1 : 0))).toISOString().slice(0, 10)
}

function validate(cfg) {
  const route = value => typeof value === 'string' && value.length <= 200 &&
    /^[^\s\p{C}]+$/u.test(value) && !/^(?:sk-|ghp_|https?:|your-)/i.test(value)
  if (!route(cfg.provider) || !route(cfg.model) || !Number.isInteger(cfg.nightly) ||
      cfg.nightly < 1 || cfg.nightly > 8 || !Number.isInteger(cfg.maxTokens) ||
      cfg.maxTokens < 512 || cfg.maxTokens > 8192) throw new Error('BAD_CONFIG')
  checkSource(cfg)
  checkMemoryConfig(cfg)
}

async function privateDir(path) {
  await mkdir(path, { recursive:true, mode:0o700 })
  const info = await lstat(path)
  if (!info.isDirectory() || (process.platform !== 'win32' && (info.mode & 0o077))) throw new Error('PRIVATE_DIR_REQUIRED')
}

async function replace(path, text) {
  const temp = path + '.' + randomUUID() + '.tmp'
  try {
    await writeFile(temp, text, {mode:0o600, flag:'wx', flush:true})
    await rename(temp, path)
  } finally { await unlink(temp).catch(() => {}) }
}

async function previous(dir) {
  const files = (await readdir(dir)).filter(f => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(f)).sort().slice(-30)
  const samples = []
  for (const file of files) {
    const path = join(dir, file)
    const info = await lstat(path)
    if (!info.isFile() || info.size > 256 * 1024) throw new Error('BAD_ARCHIVE')
    for (const line of (await readFile(path, 'utf8')).split('\n').filter(Boolean)) {
      const data = JSON.parse(line)
      samples.push(parseDialogue(JSON.stringify({messages:data.messages})))
    }
  }
  return samples
}

export async function runNight(llm, cfg, { now = new Date(), root = defaultDir(), signal = new AbortController().signal, findEntry } = {}) {
  if (cfg.enabled !== true || signal.aborted) return 'off'
  const day = nightOf(now, cfg.timeZone, cfg.at)
  if (!day) return 'outside'
  validate(cfg)
  if (!isAbsolute(root)) throw new Error('BAD_DIRECTORY')
  // Wait for DSH to finish registering the chosen adapter before claiming the night.
  if (llm.listProviders && !llm.listProviders().some(p => p.id === cfg.provider)) return 'waiting'
  const pending = join(root, 'pending'), runs = join(root, 'runs')
  for (const path of [root,pending,runs]) await privateDir(path)
  const path = join(runs, day + '.json')
  const out = join(pending, day + '.jsonl')
  if (await lstat(path).catch(e => { if (e.code !== 'ENOENT') throw e })) return 'claimed'
  const snapshot = await personaFor(cfg, findEntry)
  const route = memoryRoute(cfg, findEntry)
  if (signal.aborted) return 'off'
  const persona = snapshot.text
  const personaHash = createHash('sha256').update(persona).digest('hex')
  const state = { night:day, startedAt:new Date().toISOString(), status:'running', limit:cfg.nightly, attempted:0, saved:0, results:[] }
  state.personaSource = snapshot.source
  state.personaHash = personaHash
  const status = () => JSON.stringify(state, null, 2) + '\n'
  // Immutable claim by filename. A restart after a crash must never double spend.
  try { await writeFile(path, status(), {flag:'wx',mode:0o600,flush:true}) }
  catch (e) { if (e.code === 'EEXIST') return 'claimed'; throw e }
  try {
    if (await lstat(out).catch(e => { if (e.code !== 'ENOENT') throw e })) throw new Error('EXISTING_DATA')
    const seen = await previous(pending)
    const memory = await inspirations(route,cfg,day,signal)
    if (route) {
      state.reme = {mode:cfg.remeMode,date:memory.date,status:memory.status}
      if (!memory.items.length && cfg.remeFallback === 'skip') {
        state.status = signal.aborted ? 'cancelled' : 'skipped'
        state.finishedAt = new Date().toISOString()
        await replace(path,status())
        return state.status
      }
    }
    const rows = []
    for (let slot = 0; slot < cfg.nightly; slot++) {
      if (signal.aborted) break
      const seed = dreamSeed(memory,slot)
      const scene = seed?.scene ?? scenarioFor(day, slot)
      const inspiration = seed ? {source:'reme',date:memory.date,mode:cfg.remeMode} : {source:'fiction'}
      const prompt = promptFor(persona, scene, snapshot.source, seed?.clue)
      const entry = { slot:slot+1, scenario:scene.id, status:'started' }
      state.results.push(entry)
      state.attempted++
      await replace(path, status())
      if (signal.aborted) { entry.status = 'CANCELLED'; state.attempted--; break }
      if (!snapshot.current()) { entry.status = 'CARD_CHANGED'; state.attempted--; break }
      const result = await generate(llm, cfg, prompt, signal)
      entry.usage = result.usage
      if (!snapshot.current()) { entry.status = 'CARD_CHANGED'; break }
      if (signal.aborted || result.error) {
        entry.status = signal.aborted ? 'CANCELLED' : result.error
        // Stop the batch on transport errors. Never repeat a failed request.
        if (entry.status === 'TRUNCATED') continue
        break
      }
      let messages
      try { messages = parseDialogue(result.text) }
      catch (error) {
        entry.status = /^[A-Z_]{2,32}$/.test(error.message) ? error.message : 'BAD_DIALOGUE'
        continue
      }
      if ((persona.length >= 12 && messages.some(m => m.content.includes(persona))) ||
          (snapshot.source === 'chara-v2' && echoesCard(messages, persona))) {
        entry.status = 'PERSONA_ECHO'
        continue
      }
      if (seed?.clue && echoesCard(messages, seed.clue, 10)) {
        entry.status = 'MEMORY_ECHO'
        continue
      }
      if (seen.some(old => similar(old, messages))) { entry.status = 'DUPLICATE'; continue }
      rows.push(JSON.stringify({
        id:'dream-' + day + '-' + (slot+1), source:'synthetic', review:'pending', version:'0.3.0', personaSource:snapshot.source,
        inspiration,
        night:day, createdAt:new Date().toISOString(), scene, personaHash,
        teacher:{provider:cfg.provider, model:cfg.model}, usage:result.usage, messages,
      }))
      await replace(out, rows.join('\n') + '\n')
      seen.push(messages)
      state.saved++
      entry.status = 'pending'
    }
    state.status = signal.aborted ? 'cancelled' : state.saved === cfg.nightly ? 'complete' :
      state.saved ? 'partial' : 'empty'
  } catch {
    state.status = 'storage_error'
  }
  state.finishedAt = new Date().toISOString()
  await replace(path, status())
  return state.status
}

function echoesCard(messages, persona, limit=18) {
  const clean = s => s.normalize('NFKC').replace(/[\p{P}\p{Z}\s]/gu, '')
  const card = clean(persona)
  const length = Math.min(limit,card.length)
  if (!length) return false
  for (const {content} of messages) {
    const line = clean(content)
    for (let i = 0; i + length <= line.length; i++) if (card.includes(line.slice(i, i + length))) return true
  }
  return false
}

export function start(llm, cfg, findEntry) {
  try {
    validate(cfg)
    nightOf(new Date(), cfg.timeZone, cfg.at)
    if (!isAbsolute(defaultDir())) throw new Error('BAD_DIRECTORY')
  } catch (error) {
    console.warn('[ruriko-dreaming] 未启动。', error instanceof ReMeError ? error.message : '请检查时区、时间、模型 ID、人格来源和数据目录设置。')
    return () => {}
  }
  const life = new AbortController()
  let active = false, last = '', warned = ''
  function warn(day, message) {
    if (warned === day + message) return
    warned = day + message
    console.warn('[ruriko-dreaming]', day, message)
  }
  async function tick() {
    if (active || life.signal.aborted) return
    active = true
    try {
      const now = new Date()
      const day = nightOf(now, cfg.timeZone, cfg.at)
      if (!day || day === last) return
      const outcome = await runNight(llm, cfg, { now, signal:life.signal, findEntry })
      if (outcome === 'waiting') {
        warn(day, '等待 DSH 注册提供方，请检查 provider。')
        return
      }
      last = day
      if (!['claimed','complete','cancelled'].includes(outcome)) console.warn('[ruriko-dreaming]', day, outcome)
    } catch (error) {
      warn(new Date().toISOString().slice(0,10), error instanceof CardError || error instanceof ReMeError ? error.message : '请检查来源、模型设置和私有目录权限。')
    } finally { active = false }
  }
  const timer = setInterval(tick, 30000)
  timer.unref?.()
  const initial = setImmediate(tick)
  return () => { clearImmediate(initial); clearInterval(timer); life.abort() }
}
