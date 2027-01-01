// A single read-only snapshot per batch. No chat, session, history or assembled prompt.
import { open } from 'node:fs/promises'
import { homedir } from 'node:os'
import { extname, resolve } from 'node:path'
import { validatePersona } from './corpus.js'

// Cordis exports FiberState as a TypeScript const enum. DSH's inventory uses the same mapping.
const ACTIVE = 2
const MAX_BYTES = 24 * 1024 * 1024
const noop = () => {}
const logger = { debug:noop, info:noop, warn:noop, error:noop }
const png = Buffer.from([137,80,78,71,13,10,26,10])

export class CardError extends Error {}
function reject(code) { throw new CardError(code) }

export function checkSource(cfg) {
  const source = cfg.personaSource ?? 'manual'
  if (source === 'manual') {
    validatePersona(cfg.persona)
  } else if (source === 'chara-v2') {
    if (!/^[\w.-]{1,128}$/.test(cfg.charaEntryId ?? 'chara-v2')) reject('CARD_ENTRY_ID')
  } else reject('BAD_SOURCE')
  return source
}

// Match chara-v2's path rules, including unset DSH_HOME and relative card paths.
function portable(raw) {
  let path = raw.trim().replace(/\$\{DSH_HOME\}|\$DSH_HOME(?![A-Za-z0-9_])/g, () =>
    process.env.DSH_HOME || reject('CARD_PATH'))
  if (path === '~' || /^~[\\/]/.test(path)) path = homedir() + path.slice(1)
  return resolve(process.env.DSH_HOME || process.cwd(), path)
}

async function loadCard(path, api) {
  let file
  try {
    file = await open(path, 'r')
    const before = await file.stat()
    if (!before.isFile() || before.size < 2 || before.size > MAX_BYTES) reject('CARD_SIZE')
    const bytes = await file.readFile()
    const after = await file.stat()
    if (before.size !== bytes.length || before.mtimeMs !== after.mtimeMs || after.size !== before.size)
      reject('CARD_CHANGED')
    if (extname(path).toLowerCase() === '.png' || bytes.subarray(0,8).equals(png))
      return api.extractPngCardJson(bytes)
    return JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(bytes))
  } catch (e) {
    if (e instanceof CardError) throw e
    reject('CARD_READ')
  } finally { await file?.close().catch(noop) }
}

const field = value => typeof value === 'string' ? value.trim() : ''

async function fromChara(cfg, findEntry) {
  const id = cfg.charaEntryId ?? 'chara-v2'
  const lookup = () => { try { return findEntry?.(id) } catch { return undefined } }
  const entry = lookup()
  const api = entry?.moduleNamespace
  const fiber = entry?.fiber
  if (!entry || entry.disabled || fiber?.state !== ACTIVE) reject('CARD_INACTIVE')
  if (entry.options?.id !== id || api?.name !== 'dsh-plugin-chara-v2' ||
      typeof api.CharaEngine !== 'function' || typeof api.extractPngCardJson !== 'function' ||
      typeof api.Config !== 'function') reject('CARD_API')
  // Cordis 4.0.5 (DSH 0.2.1) exposes the applied config as fiber.config.
  const applied = () => 'effectiveConfig' in fiber ? fiber.effectiveConfig : fiber.config
  const live = applied()
  if (!field(live?.cardPath)) reject('CARD_PATH')
  const current = () => {
    try {
      return lookup() === entry && !entry.disabled && entry.fiber === fiber && fiber.state === ACTIVE &&
        applied() === live && entry.moduleNamespace === api
    } catch { return false }
  }

  // Feed the installed engine an allowlisted in-memory card. Its normal core may include
  // system_prompt, permanent lore and impressions, which have no place in the corpus.
  let projected
  const fs = {
    statSync: () => ({ mtimeMs:1, size:projected.length }),
    readFileSync: () => projected,
  }
  const config = api.Config({
    cardPath:'dream-projection.json', userName:live.userName, charNameOverride:live.charNameOverride,
    normalizeCjkSpacing:live.normalizeCjkSpacing, scopeMode:live.scopeMode,
    workspacePrefixes:live.workspacePrefixes, workspaceRegex:live.workspaceRegex,
    sessionPrefixes:live.sessionPrefixes, excludeSessions:live.excludeSessions,
    excludeWorkspaces:live.excludeWorkspaces, includeImpression:false,
    enableMemoryBridge:false, enableDynamicLorebook:false, enableEnvContext:false,
    extraLorebooks:[], styleAnchor:'',
  })
  const engine = new api.CharaEngine(config, { logger, fs })
  const scope = field(cfg.charaWorkspace) ? {workspace:portable(cfg.charaWorkspace)} : {}
  if (!engine.scope.allows(scope)) reject('CARD_SCOPE')
  const raw = await loadCard(portable(live.cardPath), api)
  const card = raw?.data && typeof raw.data === 'object' ? raw.data : raw
  const name = field(card?.name)
  if (!name) reject('CARD_INVALID')
  if (field(cfg.expectedCardName) && name !== field(cfg.expectedCardName)) reject('CARD_NAME')
  const description = field(card.description), personality = field(card.personality)
  const mes_example = cfg.charaExamples === false ? '' : field(card.mes_example)
  if (!description && !personality && !mes_example) reject('CARD_EMPTY')
  projected = Buffer.from(JSON.stringify({name,description,personality,mes_example}))
  if (projected.length > 128 * 1024) reject('CARD_TOO_LONG')
  const core = engine.core()
  if (!core?.trim()) reject('CARD_EMPTY')
  if (core.length > 16000) reject('CARD_TOO_LONG')
  let text
  try { text = validatePersona(core, 16000) }
  catch { reject('CARD_SCREENED') }
  if (!current()) reject('CARD_CHANGED')
  return { text, source:'chara-v2', current }
}

export async function personaFor(cfg, findEntry) {
  if (checkSource(cfg) === 'manual') return { text:validatePersona(cfg.persona), source:'manual', current:()=>true }
  try { return await fromChara(cfg, findEntry) }
  catch (e) {
    if (e instanceof CardError) throw e
    reject('CARD_API')
  }
}
