import { createHash } from 'node:crypto'
import { lstat, readdir, readFile, writeFile } from 'node:fs/promises'
import { join, isAbsolute } from 'node:path'
import { scenarioFor, promptFor, parseDialogue, similar, echoesCard } from './corpus.js'
import { checkSource, personaFor } from './card.js'
import { generate } from './teacher.js'
import { classifyFailure, dialogueFailure, safeMemoryStatus } from './diagnostics.js'
import { checkMemoryConfig, memoryRoute, inspirations, dreamSeed } from './reme.js'

import { defaultDir, privateDir, replace } from './paths.js'
import { directorRoutes, directDialogue } from './director.js'
import { activeStyle } from './persona.js'
export { defaultDir, privateDir, replace, echoesCard }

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

export function validate(cfg) {
  const route = value => typeof value === 'string' && value.length <= 200 &&
    /^[^\s\p{C}]+$/u.test(value) && !/^(?:sk-|ghp_|https?:|your-)/i.test(value)
  if (!route(cfg.provider) || !route(cfg.model) || !Number.isInteger(cfg.nightly) ||
      cfg.nightly < 1 || cfg.nightly > 8 || !Number.isInteger(cfg.maxTokens) ||
      cfg.maxTokens < 512 || cfg.maxTokens > 8192) throw new Error('BAD_CONFIG')
  if (cfg.judgeEnabled!==undefined && typeof cfg.judgeEnabled!=='boolean') throw new Error('BAD_CONFIG')
  if (cfg.directorEnabled!==undefined && typeof cfg.directorEnabled!=='boolean') throw new Error('BAD_CONFIG')
  if (cfg.directorEnabled && (!directorRoutes(cfg) || ![2,3,4].includes(cfg.directorRounds??2))) throw new Error('BAD_CONFIG')
  checkSource(cfg)
  checkMemoryConfig(cfg)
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
      samples.push(parseDialogue(JSON.stringify({messages:data?.messages})))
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
  const routes = cfg.directorEnabled ? directorRoutes(cfg) : null
  if (llm.listProviders) {
    const providers = new Set(llm.listProviders().map(p=>p.id))
    if (!(routes ? Object.values(routes) : [cfg]).every(role=>providers.has(role.provider))) return 'waiting'
  }
  const pending = join(root, 'pending'), runs = join(root, 'runs')
  for (const path of [root,pending,runs]) await privateDir(path)
  const path = join(runs, day + '.json')
  const out = join(pending, day + '.jsonl')
  if (await lstat(path).catch(e => { if (e.code !== 'ENOENT') throw e })) return 'claimed'
  // Fail before claiming a batch or reading ReMe if a reviewed speaker is missing.
  const style = routes ? await activeStyle(root) : null
  if (routes && !style) throw new Error('NO_STYLE')
  const rounds = cfg.directorRounds??2
  const snapshot = await personaFor(cfg, findEntry)
  const route = memoryRoute(cfg, findEntry)
  if (signal.aborted) return 'off'
  const persona = snapshot.text
  const personaHash = createHash('sha256').update(persona).digest('hex')
  const state = { night:day, startedAt:new Date().toISOString(), status:'running', limit:cfg.nightly, attempted:0, saved:0, results:[] }
  if (routes) {
    state.director={rounds,styleVersion:style.id,judged:!!routes.judge}
    state.limit=cfg.nightly*(1+rounds*2+Number(!!routes.judge))
  }
  state.personaSource = snapshot.source
  state.personaHash = personaHash
  const status = () => JSON.stringify(state, null, 2) + '\n'
  // Immutable claim by filename. A restart after a crash must never double spend.
  try { await writeFile(path, status(), {flag:'wx',mode:0o600,flush:true}) }
  catch (e) { if (e.code === 'EEXIST') return 'claimed'; throw e }
  // After the exclusive claim, a failure ends this batch. Record where it
  // failed, but never serialize the thrown value, path, message or stack.
  let stage = 'archive'
  try {
    if (await lstat(out).catch(e => { if (e.code !== 'ENOENT') throw e })) throw new Error('EXISTING_DATA')
    const seen = await previous(pending)
    stage = 'reme'
    const memory = await inspirations(route,cfg,day,signal)
    if (route) {
      const code = safeMemoryStatus(memory.status)
      state.reme = {mode:cfg.remeMode,date:memory.date,status:code === 'unknown' ? 'REME_UNAVAILABLE' : code}
    }
    const skip = route && !memory.items.length && cfg.remeFallback === 'skip'
    const rows = []
    for (let slot = 0; !skip && slot < cfg.nightly; slot++) {
      if (signal.aborted) break
      stage = 'scene'
      const seed = dreamSeed(memory,slot)
      const scene = seed?.scene ?? scenarioFor(day, slot)
      const inspiration = seed ? {source:'reme',date:memory.date,mode:cfg.remeMode} : {source:'fiction'}
      const entry = { slot:slot+1, scenario:scene.id, status:'started' }
      state.results.push(entry)
      let changed=false
      async function cardsCurrent() {
        stage='card'
        return snapshot.current() && (!style || (await activeStyle(root))?.revision===style.revision)
      }
      // Reserve exactly one request before dispatching it. The claim remains
      // authoritative on restart even if the process stops between two actors.
      async function beforeCall(role) {
        if (signal.aborted) return false
        if (!await cardsCurrent()) { changed=true; return false }
        if (state.attempted>=state.limit) throw new Error('BAD_CONFIG')
        if (routes) entry.role=role
        stage='checkpoint'
        state.attempted++
        await replace(path,status())
        if (signal.aborted || !await cardsCurrent()) {
          state.attempted--
          changed=!signal.aborted
          return false
        }
        stage='generate'
        return true
      }
      let result
      if (routes) {
        result = await directDialogue(llm,cfg,{persona,source:snapshot.source,scene,clue:seed?.clue,
          style:style.text,signal,beforeCall})
        entry.calls=result.calls
      } else {
        const prompt = promptFor(persona, scene, snapshot.source, seed?.clue)
        if (!await beforeCall()) { entry.status=changed?'CARD_CHANGED':'CANCELLED'; break }
        result = await generate(llm, cfg, prompt, signal)
      }
      entry.usage = result.usage
      if (changed || !await cardsCurrent()) { entry.status = 'CARD_CHANGED'; break }
      if (signal.aborted || result.error) {
        entry.status = signal.aborted ? 'CANCELLED' : result.error
        // Stop the batch on transport errors. Never repeat a failed request.
        if (entry.status === 'QUALITY_REJECTED' || (!routes && entry.status === 'TRUNCATED')) continue
        break
      }
      stage = 'validate'
      let messages
      try { messages = parseDialogue(result.text) }
      catch (error) {
        entry.status = dialogueFailure(error?.message)
        continue
      }
      if ((persona.length >= 12 && messages.some(m => m.content.includes(persona))) ||
          (snapshot.source === 'chara-v2' && echoesCard(messages, persona))) {
        entry.status = 'PERSONA_ECHO'
        continue
      }
      if (style && echoesCard(messages,style.text,12)) { entry.status='PERSONA_ECHO'; continue }
      if (seed?.clue && echoesCard(messages, seed.clue, 10)) {
        entry.status = 'MEMORY_ECHO'
        continue
      }
      if (seen.some(old => similar(old, messages))) { entry.status = 'DUPLICATE'; continue }
      rows.push(JSON.stringify({
        id:'dream-' + day + '-' + (slot+1), source:'synthetic', review:'pending', version:'0.9.0', personaSource:snapshot.source,
        inspiration,
        ...(routes?{director:{...state.director,outline:routes.director,simulator:routes.user,judge:routes.judge}}:{}),
        night:day, createdAt:new Date().toISOString(), scene, personaHash,
        teacher:{provider:cfg.provider, model:cfg.model}, usage:result.usage, messages,
      }))
      stage = 'save'
      await replace(out, rows.join('\n') + '\n')
      seen.push(messages)
      state.saved++
      entry.status = 'pending'
    }
    state.status = signal.aborted ? 'cancelled' : skip ? 'skipped' :
      state.saved === cfg.nightly ? 'complete' : state.saved ? 'partial' : 'empty'
    stage = 'finalize'
    state.finishedAt = new Date().toISOString()
    await replace(path, status())
  } catch (cause) {
    Object.assign(state, classifyFailure(stage, cause))
    const entry = state.results.at(-1)
    if (entry?.status === 'started') {
      entry.status = 'FAILED'
      if (stage === 'checkpoint') state.attempted--
    }
    state.finishedAt = new Date().toISOString()
    // One best-effort metadata write, never a retry of a model call. If the
    // runs directory itself is unwritable, leave the claim intact.
    try { await replace(path, status()) }
    catch (writeError) {
      const failure = classifyFailure('finalize', writeError)
      console.warn('[ruriko-dreaming]', day, state.error.stage, state.error.code, '运行记录写入失败', failure.error.code)
      return failure.status
    }
  }
  return state.status
}

export function start(llm, config, findEntry) {
  // Take a fresh snapshot on each check. An already claimed batch keeps its settings.
  const current = typeof config === 'function' ? config : () => config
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
      const cfg = current()
      if (!cfg.enabled) return
      validate(cfg)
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
      const {code} = classifyFailure('run', error).error
      warn(new Date().toISOString().slice(0,10), code === 'UNEXPECTED_ERROR' ?
        '请检查时区、时间、来源、模型设置和私有目录权限。' : code)
    } finally { active = false }
  }
  const timer = setInterval(tick, 30000)
  timer.unref?.()
  const initial = setImmediate(tick)
  return () => { clearImmediate(initial); clearInterval(timer); life.abort() }
}
