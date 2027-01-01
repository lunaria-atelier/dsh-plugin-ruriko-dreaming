// Local journal. Only the archive root comes from the host. All other path
// components are fixed names, checked calendar dates, slots and revision numbers.
import { createHash, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { link, lstat, mkdir, open, readdir, unlink } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'
import { publicModelId } from './teacher.js'
import { parseDialogue } from './corpus.js'
import { safeRole, validAttempts, safeFailure, safeStatus, safeMemoryStatus } from './diagnostics.js'

const reviews = ['pending', 'approved', 'rejected']
const hash = text => createHash('sha256').update(text).digest('hex')
const isHash = s => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s)
const validDay = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) &&
  Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s
const validId = (s, night) => typeof s === 'string' && s.slice(0,-1) === 'dream-' + night + '-' && /[1-8]$/.test(s)
const count = n => Number.isInteger(n) && n >= 0 && n <= 8

export class JournalError extends Error {
  constructor(code) { super(code); this.code = code }
}
function check(ok, code = 'ARCHIVE_ERROR') {
  if (!ok) throw new JournalError(code)
}

// Never expose paths, raw JSON or operating system errors to a remote client.
async function guard(root, fn) {
  try {
    check(isAbsolute(root))
    return await fn(resolve(root))
  } catch (e) {
    if (e instanceof JournalError) throw e
    throw new JournalError('ARCHIVE_ERROR')
  }
}

async function directory(path, create = false) {
  if (create) {
    try { await mkdir(path, { mode:0o700 }) }
    catch (e) { if (e.code !== 'EEXIST') throw e }
  }
  let info
  try { info = await lstat(path) }
  catch (e) {
    if (!create && e.code === 'ENOENT') return false
    throw e
  }
  check(info.isDirectory() && (process.platform === 'win32' || !(info.mode & 0o077)))
  return true
}

async function read(path, limit, decision = false) {
  const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = constants
  let file
  try {
    // O_NOFOLLOW is unavailable on some platforms, including Windows.
    if (!O_NOFOLLOW) check((await lstat(path)).isFile())
    file = await open(path, O_RDONLY | O_NOFOLLOW | O_NONBLOCK)
  } catch (e) {
    if (e.code === 'ENOENT') return null
    throw e
  }
  try {
    const info = await file.stat()
    check(info.isFile() && info.size <= limit && info.nlink <= (decision ? 2 : 1))
    const bytes = Buffer.alloc(info.size)
    let offset = 0
    while (offset < bytes.length) {
      const { bytesRead } = await file.read(bytes, offset, bytes.length - offset)
      check(bytesRead)
      offset += bytesRead
    }
    return new TextDecoder('utf-8', { fatal:true }).decode(bytes)
  } finally { await file.close() }
}

function memory(info, run) {
  check(validDay(info?.date) && ['summary','themes'].includes(info.mode))
  if (run) check(safeMemoryStatus(info.status) !== 'unknown')
  return { date:info.date, mode:info.mode, ...(run ? { status:info.status } : { source:'reme' }) }
}

function sampleFor(row, night) {
  check(row?.night === night && validId(row.id,night) && row.source === 'synthetic' && row.review === 'pending')
  const { id, brief } = row.scene ?? {}
  check(typeof id === 'string' && /^[a-z0-9-]{1,48}$/.test(id) &&
    typeof brief === 'string' && brief.length > 0 && brief.length <= 1024)
  const messages = parseDialogue(JSON.stringify({ messages:row.messages }))
  // Pre-ReMe archives do not have an inspiration field.
  const inspiration = row.inspiration?.source === 'reme' ? memory(row.inspiration,false) : { source:'fiction' }
  const sample = { id:row.id, scene:{ id,brief }, messages, inspiration }
  const {provider,model} = row.teacher ?? {}
  if (publicModelId(provider) && publicModelId(model)) sample.teacher = {provider,model}
  const d=row.director
  if (d && [2,3,4].includes(d.rounds) && Number.isSafeInteger(d.styleVersion) && d.styleVersion>0 &&
      [d.outline,d.simulator].every(r=>publicModelId(r?.provider) && publicModelId(r?.model))) {
    const route=({provider,model})=>({provider,model})
    sample.director={rounds:d.rounds,styleVersion:d.styleVersion,outline:route(d.outline),simulator:route(d.simulator)}
    if (d.judged===true && publicModelId(d.judge?.provider) && publicModelId(d.judge?.model)) sample.director.judge=route(d.judge)
  }
  return sample
}

function reviewed(sample, digest, generation, review) {
  return { ...sample, review, revision:hash([digest,generation,review].join('/')) }
}

const decisionName = (id, n) => id.at(-1) + '.' + n + '.json'

async function load(root, night, summaryOnly=false) {
  check(validDay(night), 'BAD_REQUEST')
  const runs = join(root,'runs')
  check(await directory(root) && await directory(runs), 'NOT_FOUND')
  const raw = await read(join(runs,night + '.json'), 64 * 1024)
  check(raw !== null, 'NOT_FOUND')
  const run = JSON.parse(raw)
  check(run?.night === night && safeStatus(run.status) !== 'unknown' && validAttempts(run) && count(run.saved))
  const info = { night, status:run.status, attempted:run.attempted, saved:run.saved,
    pending:0, approved:0, rejected:0 }
  if ([2,3,4].includes(run.director?.rounds)) info.rounds=run.director.rounds
  if (run.reme) info.reme = memory(run.reme,true)
  // Project only fixed labels. A vendor error or log may contain private text.
  const issues = new Map([
    ['QUALITY_REJECTED','评审未通过'],['CARD_CHANGED','角色卡已切换'],['REPETITION','对话复读'],['DUPLICATE','与已有对话重复'],
    ['PERSONA_ECHO','照抄人物材料'],['MEMORY_ECHO','照抄摘要'],['TIMEOUT','模型超时'],
    ['STREAM_ERROR','模型连接异常'],['TRUNCATED','输出被截断'],['INCOMPLETE','输出未完成'],
    ['BAD_JSON','输出格式有误'],['BAD_DIALOGUE','对话格式有误'],
  ])
  if (Array.isArray(run.results)) {
    const labels=run.results.slice(0,8).map(row=>{
      const role=safeRole(row?.role), issue=issues.get(row?.status)
      return issue && role ? role+' · '+issue : issue
    }).filter(Boolean)
    if (labels.length) info.issues=[...new Set(labels)]
  }
  if (run.status === 'failed' || run.status === 'storage_error') {
    const failure = safeFailure(run.error)
    if (failure) info.error = failure
    // A failed claim with no writes can collide with an existing file. Never
    // read, review or export that unrelated data as part of the failed run.
    if (!run.saved && (run.status === 'failed' || Object.hasOwn(run,'error'))) return {info, entries:new Map()}
  }
  try { return await loadSamples(root,night,run,{...info}) }
  catch (e) {
    // Preserve known diagnostics in the date list if a saved archive is now
    // inaccessible. A full read or export still fails instead of losing rows.
    if (summaryOnly && info.error) return {info}
    throw e
  }
}

async function loadSamples(root,night,run,info) {
  const pending = join(root,'pending'), sidecars = join(root,'reviews')
  const data = await directory(pending) ? await read(join(pending,night + '.jsonl'), 256 * 1024) : null
  const lines = (data ?? '').split('\n').filter(Boolean)
  // The generator publishes a fresh JSONL snapshot before updating the run summary.
  check(lines.length <= 8 && lines.length >= run.saved)
  const dir = join(sidecars,night)
  const latest = new Map()
  if (await directory(sidecars) && await directory(dir)) {
    for (const name of await readdir(dir)) {
      const match = /^([1-8])\.([1-9]\d{0,9})\.json$/.exec(name)
      if (match) latest.set(match[1],Math.max(latest.get(match[1]) ?? 0, Number(match[2])))
    }
  }
  info.saved = lines.length
  const entries = new Map()
  for (const line of lines) {
    const row = JSON.parse(line)
    const sample = sampleFor(row,night)
    check(!entries.has(sample.id))
    const generation = latest.get(sample.id.at(-1)) ?? 0
    const digest = hash(line)
    let review = 'pending'
    if (generation) {
      const name = decisionName(sample.id,generation)
      const record = JSON.parse(await read(join(dir,name), 1024, true))
      check(isHash(record?.digest) && reviews.includes(record.review))
      if (record.digest === digest) review = record.review
    }
    info[review]++
    const shareable = isHash(row.personaHash) && row.personaHash === run.personaHash &&
      (row.inspiration?.source === 'fiction' || (row.inspiration?.source === 'reme' && row.inspiration.mode === 'themes'))
    entries.set(sample.id, { sample:reviewed(sample,digest,generation,review), digest, generation, shareable })
  }
  return { info, entries, personaHash:run.personaHash }
}

// Internal selection only. The public journal never returns card fingerprints.
export function dreamForRecall(root, night, approvedOnly) {
  return guard(root, async base => {
    const { info, entries, personaHash } = await load(base, night)
    if (!['complete','partial'].includes(info.status) || !isHash(personaHash)) return null
    const pool = [...entries.values()].filter(entry => entry.shareable).map(entry => entry.sample)
    const sample = pool.find(s => s.review === 'approved') ??
      (!approvedOnly && pool.find(s => s.review === 'pending'))
    return sample ? { night, sample, personaHash } : null
  })
}

export { read as readPrivate, directory as checkDirectory }

export function listNights(root, options = {}) {
  return guard(root, async base => {
    check(options && typeof options === 'object' && !Array.isArray(options), 'BAD_REQUEST')
    const { before, limit = 31 } = options
    check((before == null || before === '' || validDay(before)) &&
      Number.isInteger(limit) && limit >= 1 && limit <= 31, 'BAD_REQUEST')
    const runs = join(base,'runs')
    if (!await directory(base) || !await directory(runs)) return { nights:[], more:false }
    const days = (await readdir(runs)).filter(name => name.endsWith('.json')).map(name => name.slice(0,-5))
      .filter(day => validDay(day) && (!before || day < before)).sort().reverse()
    const nights = []
    for (const night of days.slice(0,limit)) {
      try { nights.push((await load(base,night,true)).info) }
      catch {
        // A damaged night must not block browsing other dates.
        nights.push({ night, status:'storage_error', attempted:0, saved:0, pending:0, approved:0, rejected:0 })
      }
    }
    return { nights, more:days.length > limit }
  })
}

export function readNight(root, night) {
  return guard(root, async base => {
    const { info, entries } = await load(base,night)
    return { ...info, samples:Array.from(entries.values(),entry => entry.sample) }
  })
}

export function setReview(root, input) {
  return guard(root, async base => {
    const { night,id,review,revision } = input ?? {}
    check(validDay(night) && validId(id,night) && reviews.includes(review) && isHash(revision), 'BAD_REQUEST')
    const entry = (await load(base,night)).entries.get(id)
    check(entry, 'NOT_FOUND')
    check(revision === entry.sample.revision, 'CONFLICT')
    const generation = entry.generation + 1
    check(generation <= 9999999999)
    const sidecars = join(base,'reviews'), dir = join(sidecars,night)
    await directory(sidecars,true)
    await directory(dir,true)
    // Publish each revision exactly once, atomically, even across DSH processes.
    // A stale tab cannot overwrite a newer choice. No lock survives a crash.
    const temp = join(dir,randomUUID() + '.tmp')
    const file = await open(temp,'wx',0o600)
    try {
      try {
        await file.writeFile(JSON.stringify({ digest:entry.digest, review }) + '\n')
        await file.sync()
      } finally { await file.close() }
      await link(temp,join(dir,decisionName(id,generation)))
    } catch (e) {
      if (e.code === 'EEXIST') throw new JournalError('CONFLICT')
      throw e
    } finally { await unlink(temp).catch(() => {}) }
    return reviewed(entry.sample,entry.digest,generation,review)
  })
}
