// This is a narrow projection of the existing DSH settings form, not another config file.
import { createHash } from 'node:crypto'
import { morningDefaults, validMorning, validPrivateId } from './morning.js'
import { nightOf, validate } from './night.js'
import { memoryRoute } from './reme.js'
import { personaFor, CardError } from './card.js'
import { publicModelId as idOK } from './teacher.js'
import { JournalError } from './journal.js'

function fail(code) { throw new JournalError(code) }
const fields = [...Object.keys(morningDefaults),'enabled','at','timeZone','nightly','provider','model','personaSource','charaExamples','remeMode','remeLocal','remeDay','remeFallback']
const project = cfg => Object.fromEntries(fields.map(k => [k,
  (['provider','model'].includes(k) && !idOK(cfg[k])) ||
  (k==='morningSessionId' && !validPrivateId(cfg[k])) ? '' : cfg[k]]))

export function planService({ current, findEntry, llm, settings, namespace }) {
  function inspect() {
    const cfg = {...morningDefaults,...current()}
    let revision, providers = []
    try { revision = settings()?.describe({redactSecrets:true}).find(f => f.ns === namespace)?.revision } catch {}
    try { providers = llm.listProviders().map(p => p.id).filter(idOK) } catch {}
    const plan = project(cfg)
    const editable = Number.isSafeInteger(revision)
    const version = createHash('sha256').update(JSON.stringify([revision,plan])).digest('hex')
    return { revision, view:{ plan, editable, version, providers, manual:!!cfg.persona?.trim(),
      scoped:!!cfg.remeSessionIds?.length, direct:!!cfg.remeEndpoint } }
  }
  async function models({provider}) {
    if (!idOK(provider) || !llm.listProviders().some(p=>p.id===provider)) fail('BAD_REQUEST')
    let timer
    try {
      const rows = await Promise.race([llm.listModels(provider),
        new Promise(resolve=>{ timer=setTimeout(()=>resolve([]),5000) })])
      return { models:[...new Set(rows.map(m=>m.id).filter(idOK))].slice(0,512) }
    } catch { return { models:[] } } finally { clearTimeout(timer) }
  }
  async function save({version, plan}) {
    const { view, revision } = inspect()
    if (!view.editable) fail('READ_ONLY')
    if (version !== view.version) fail('CONFLICT')
    if (!plan || typeof plan !== 'object' || Array.isArray(plan) ||
        Object.keys(plan).some(k=>!fields.includes(k)) || !Object.keys(plan).length) fail('BAD_REQUEST')
    const cfg = {...morningDefaults,...current(),...plan}
    if (typeof cfg.remeLocal !== 'boolean' || typeof cfg.enabled !== 'boolean' || typeof cfg.charaExamples !== 'boolean' ||
        typeof cfg.at !== 'string' || typeof cfg.timeZone !== 'string' || !/^[\w+\-/]{1,80}$/.test(cfg.timeZone) ||
        !Number.isInteger(cfg.nightly) || cfg.nightly < 1 || cfg.nightly > 8 ||
        !['manual','chara-v2'].includes(cfg.personaSource) ||
        !['off','themes','summary'].includes(cfg.remeMode) ||
        (cfg.remeMode === 'summary' && view.plan.remeMode !== 'summary') ||
        !['auto','same','previous'].includes(cfg.remeDay) || !['skip','fiction'].includes(cfg.remeFallback) ||
        (cfg.provider !== '' && !idOK(cfg.provider)) || (cfg.model !== '' && !idOK(cfg.model))) fail('BAD_REQUEST')
    if (!['journal','natural'].includes(cfg.morningMode)) fail('BAD_REQUEST')
    if ((cfg.morningSessionId !== '' || (cfg.morningEnabled && cfg.morningMode === 'natural')) &&
        !validPrivateId(cfg.morningSessionId)) fail('BAD_SESSION')
    if (!validMorning(cfg)) fail('BAD_TIME')
    try { nightOf(new Date(),cfg.timeZone,cfg.at) } catch { fail('BAD_TIME') }
    if (cfg.enabled) {
      if (!view.providers.includes(cfg.provider) || !cfg.model) fail('BAD_MODEL')
      if (cfg.personaSource==='manual' && !view.manual) fail('NO_PERSONA')
      try { memoryRoute(cfg,findEntry) } catch { fail('NO_REME') }
      try { validate(cfg); await personaFor(cfg,findEntry) }
      catch (e) { fail(e instanceof CardError ? 'NO_CARD' : 'BAD_CONFIG') }
    }
    // The host verifies the revision inside its edit lock. Never rewrite unrelated settings.
    try { await settings().update(namespace,plan,revision) }
    catch (e) { fail(e?.code === 'SETTINGS_CONFLICT' ? 'CONFLICT' : 'UPDATE_FAILED') }
    return inspect().view
  }
  return { plan:()=>inspect().view, save, models }
}
