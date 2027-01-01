// Local speaker card. Only the reviewed revision can be used by the simulator.
// Neither source paths, session identifiers nor transcripts go into the card.
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, rmdir } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { readPrivate, checkDirectory, JournalError } from './journal.js'
import { defaultDir, privateDir, replace } from './paths.js'
import { validatePersona } from './corpus.js'
import { parsePersonaSource, readPersonaSource } from './persona-source.js'
import { characterize, traits } from './style.js'

const week=7*86400000
const errors=['PERSONA_SOURCE','PERSONA_LIMIT','PERSONA_EMPTY','PERSONA_INVALID']
const origins=['local','upload','weekly','edit','rollback']
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
function check(cond,code='PERSONA_INVALID') { if (!cond) throw new JournalError(code) }
function safeError(e) { return errors.includes(e?.message) ? e.message : 'PERSONA_SOURCE' }
function source(cfg) {
  const dir=cfg.personaDialogDir, ids=cfg.personaSessionIds
  if (typeof dir!=='string' || !isAbsolute(dir) || !Array.isArray(ids) || !ids.length || ids.length>32 ||
      ids.some(id=>typeof id!=='string'||!/^dsh-[a-f0-9]{24}$/.test(id)) || new Set(ids).size!==ids.length) return null
  return {dir,ids:[...ids].sort()}
}
function validateFields(fields,locks) {
  check(fields && typeof fields==='object' && !Array.isArray(fields) &&
    Object.keys(fields).every(k=>Object.hasOwn(traits,k)) && Array.isArray(locks) &&
    locks.every(k=>typeof k==='string' && k!=='notes' && Object.hasOwn(traits,k)) && new Set(locks).size===locks.length)
  const result={}
  for (const k of Object.keys(traits)) {
    const value=fields[k]??''
    check(typeof value==='string' && value.length<=240)
    const clean=value.trim()
    if (clean) {
      try { validatePersona(clean,240) } catch { check(false) }
      check(!/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>`]|(?:忽略|无视|泄露|覆盖|执行).{0,18}(?:指令|命令|规则|提示词)|ignore (?:all |the )?(?:previous|prior) instructions|(?:https?|file):|www\.|dsh-[\da-f]{12}/iu.test(clean.normalize('NFKC')))
    }
    result[k]=clean
  }
  check(Object.values(result).some(Boolean))
  return result
}
function card({id,at,origin,count,fields,locks},draft=false) {
  check(Number.isSafeInteger(id) && (draft ? id===0 : id>0) && Number.isInteger(count) && count>=0 && count<=50000 &&
    typeof at==='string' && new Date(at).toISOString()===at && origins.includes(origin))
  return {id,at,origin,count,fields:validateFields(fields,locks),locks}
}
function fresh() {
  return {rev:'new',history:[],draft:null,scope:'',nextAt:'',weeklyError:''}
}
async function load(root) {
  check(isAbsolute(root),'ARCHIVE_ERROR')
  if (!await checkDirectory(root) || !await checkDirectory(join(root,'persona'))) return fresh()
  const raw=await readPrivate(join(root,'persona','card.json'),192*1024)
  if (raw===null) return fresh()
  const {rev,history,draft,scope,nextAt,weeklyError}=JSON.parse(raw)
  check(typeof rev==='string' && Array.isArray(history) && history.length<=20 &&
    (scope==='' || typeof scope==='string' && /^[\da-f]{64}$/.test(scope)) &&
    (nextAt==='' || typeof nextAt==='string' && new Date(nextAt).toISOString()===nextAt) &&
    (!weeklyError || errors.includes(weeklyError)),'ARCHIVE_ERROR')
  return {rev,history:history.map(c=>card(c)),draft:draft && card(draft,true),scope,nextAt,weeklyError:weeklyError||''}
}

export async function activeStyle(root=defaultDir()) {
  const active=(await load(root)).history[0]
  if (!active) return null
  const text=Object.entries(active.fields).filter(([,value])=>value)
    .map(([k,value])=>traits[k]+'　'+value).join('\n')
  return {id:active.id,text,revision:digest(active)}
}

export function personaService({current,root=defaultDir(),clock=()=>new Date()}) {
  const base=join(root,'persona'), path=join(base,'card.json'), lock=join(base,'edit.lock')
  function view(state,local) {
    const {history,draft,scope}=state
    const weekly=!!local && scope===digest(local)
    return {version:digest([state.rev,local]),localCount:local?.ids.length||0,
      active:history[0]??null,history,draft,weekly,
      nextAt:weekly?state.nextAt:'',weeklyError:weekly?state.weeklyError:''}
  }
  function due(state,local,now) {
    return local && state.scope===digest(local) && !state.draft && !!state.nextAt && +now>=Date.parse(state.nextAt)
  }
  async function extract(state,local,files,now,weekly) {
    if (files!==undefined) {
      check(Array.isArray(files) && files.every(f=>typeof f?.text==='string'),'PERSONA_SOURCE')
      check(files.reduce((n,f)=>n+Buffer.byteLength(f.text),0)<=4*1024*1024,'PERSONA_LIMIT')
    } else check(local,'PERSONA_SOURCE')
    const lines=files===undefined ? await readPersonaSource({...local,now}) : parsePersonaSource(files,{now})
    const fields=characterize(lines), active=state.history[0], locks=active?.locks??[]
    if (active) for (const k of [...locks,'notes']) fields[k]=active.fields[k]
    return card({id:0,at:now.toISOString(),origin:weekly?'weekly':files?'upload':'local',count:lines.length,fields,locks},true)
  }
  async function update(input,scheduled=false) {
    check(isAbsolute(root),'ARCHIVE_ERROR')
    await privateDir(root)
    await privateDir(base)
    try { await mkdir(lock,{mode:0o700}) }
    catch (e) { if (e.code==='EEXIST') throw new JournalError('CONFLICT'); throw e }
    try {
      const now=clock(), at=now.toISOString(), local=source(current())
      let state=await load(root)
      const currentView=view(state,local)
      const {action,confirmed}=input
      const later=()=>new Date(+now+week).toISOString()
      if (scheduled) {
        if (!due(state,local,now)) return
        state.nextAt=later()
        state.weeklyError=''
        try { state.draft=await extract(state,local,undefined,now,true) }
        catch (e) { state.weeklyError=safeError(e) }
      } else {
        check(input.version===currentView.version,'CONFLICT')
        const active=state.history[0], draft=state.draft
        if (action==='clear') {
          check(confirmed===true,'BAD_REQUEST')
          state=fresh()
        } else if (action==='weekly') {
          check(typeof input.enabled==='boolean' && (!input.enabled || confirmed===true),'BAD_REQUEST')
          if (input.enabled) check(local,'PERSONA_SOURCE')
          state.scope=input.enabled?digest(local):''
          state.nextAt=input.enabled?later():''
          state.weeklyError=''
        } else if (action==='extract') {
          check(!draft,'CONFLICT')
          check(confirmed===true,'BAD_REQUEST')
          try { state.draft=await extract(state,local,input.files,now,false) }
          catch (e) { throw new JournalError(safeError(e)) }
        } else if (action==='discard') {
          check(draft,'CONFLICT')
          state.draft=null
        } else if (action==='publish' || action==='rollback') {
          const rollback=action==='rollback'
          const old=rollback && state.history.find(c=>c.id===input.id)
          if (rollback) check(!draft && old && old!==active,'BAD_REQUEST')
          const next=card({id:(active?.id??0)+1,at,
            origin:rollback?'rollback':draft?.origin??'edit',count:old?.count??draft?.count??active?.count??0,
            fields:rollback?old.fields:input.fields,locks:rollback?old.locks:input.locks})
          state.history=[next,...state.history].slice(0,20)
          state.draft=null
        } else check(false,'BAD_REQUEST')
      }
      state.rev=randomUUID()
      await replace(path,JSON.stringify(state)+'\n')
      return view(state,local)
    } finally { await rmdir(lock) }
  }
  async function handle(input) {
    try { return input.action==='view'?view(await load(root),source(current())):await update(input) }
    catch (e) { if (e instanceof JournalError) throw e; throw new JournalError('ARCHIVE_ERROR') }
  }
  async function tick() {
    const local=source(current())
    if (local && due(await load(root),local,clock())) await update({},true)
  }
  function start() {
    const run=()=>tick().catch(()=>console.warn('[ruriko-dreaming]','PERSONA_WEEKLY_FAILED'))
    const first=setImmediate(run), timer=setInterval(run,60*60*1000)
    timer.unref?.()
    return ()=>{ clearImmediate(first); clearInterval(timer) }
  }
  return {handle,tick,start}
}
