import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir,mkdtemp,readFile,realpath,rm,stat,writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { activeStyle,personaService } from '../lib/persona.js'

const id='dsh-0123456789abcdef01234567', name=id+'.jsonl'
const start=Date.parse('2027-01-01T02:00:00Z')
const texts=['诶，我有个想法（','哈哈，旋律还在（x','诶，要不做个插件？','这个合成器能不能试试？','哈哈好呀（x','插件能不能加这个呀？','只属于我的虚构小秘密']
function dialog(lines,now=start-5000) {
  return lines.map((text,i)=>JSON.stringify({
    name:'user',role:'user',id:'dsh-0123456789ab-'+i,created_at:new Date(now).toISOString(),content:[{type:'text',text}]
  })).join('\n')
}
async function fixture(t) {
  const root=await realpath(await mkdtemp(join(tmpdir(),'dream-persona-')))
  t.after(()=>rm(root,{recursive:true,force:true}))
  const dir=join(root,'dialog'),path=join(dir,name),store=join(root,'persona','card.json')
  await mkdir(dir)
  await writeFile(path,dialog(texts))
  const cfg={personaDialogDir:dir,personaSessionIds:[id]}
  let now=start
  const options={current:()=>cfg,root,clock:()=>new Date(now)}
  const {handle,tick}=personaService(options)
  const view=()=>handle({action:'view'})
  const act=async(action,data={})=>handle({action,version:(await view()).version,...data})
  return {cfg,options,root,store,path,view,act,tick,handle,advance:days=>{now+=days*86400000}}
}
test('owner-selected upload produces only local, aggregate traits until reviewed',async t=>{
  const {root,store,path,view,act}=await fixture(t)
  const files=[{name,text:dialog(texts)}]
  assert.equal((await view()).localCount,1)
  await assert.rejects(act('extract',{files}),{code:'BAD_REQUEST'})
  const draft=await act('extract',{files,confirmed:true})
  assert.equal(draft.draft.count,7)
  assert.equal(draft.draft.origin,'upload')
  assert.match(draft.draft.fields.tone,/「诶」占 29%/)
  assert.match(draft.draft.fields.interests,/音乐创作/)
  assert.match(draft.draft.fields.interaction,/假设/)
  assert.equal(await activeStyle(root),null)
  await assert.rejects(act('extract',{confirmed:true}),{code:'CONFLICT'})
  const published=await act('publish',{fields:draft.draft.fields,locks:['rhythm']})
  assert.equal(published.active.id,1)
  assert.equal(published.draft,null)
  assert.match((await activeStyle(root)).text,/互动习惯/)
  const raw=await readFile(store,'utf8')
  for (const text of [...texts,id,path,root]) assert.ok(!(raw+JSON.stringify(published)).includes(text))
  assert.equal(await readFile(path,'utf8'),dialog(texts))
  if (process.platform!=='win32') assert.equal((await stat(store)).mode&0o777,0o600)
})
test('weekly job is opt-in, respects locks, never promotes a draft or follows changed sources',async t=>{
  const {root,cfg,path,act,view,tick,advance}=await fixture(t)
  await act('publish',{fields:{tone:'喜欢慢慢回应',notes:'语气轻松'},locks:['tone']})
  const original=await activeStyle(root)
  await tick()
  assert.equal((await view()).draft,null)
  await assert.rejects(act('weekly',{enabled:true}),{code:'BAD_REQUEST'})
  await act('weekly',{enabled:true,confirmed:true})
  advance(6);await tick()
  assert.equal((await view()).draft,null)
  advance(1);await tick()
  const first=await view()
  assert.equal(first.draft.origin,'weekly')
  assert.equal(first.draft.fields.tone,'喜欢慢慢回应')
  assert.equal(first.draft.fields.notes,'语气轻松')
  assert.deepEqual(await activeStyle(root),original)
  advance(8);await tick()
  assert.deepEqual(await view(),first)
  await act('discard')
  await writeFile(path,'PRIVATE_BROKEN_JSON')
  await tick()
  assert.equal((await view()).weeklyError,'PERSONA_SOURCE')
  assert.deepEqual(await activeStyle(root),original)
  cfg.personaSessionIds=['dsh-aaaaaaaaaaaaaaaaaaaaaaaa']
  advance(7);await tick()
  assert.equal((await view()).weekly,false)
  assert.deepEqual(await activeStyle(root),original)
})
test('history persists across restarts, rollback creates another version and clear revokes access',async t=>{
  const {options,root,store,view,act,handle}=await fixture(t)
  const stale=await view()
  const draft=await act('extract',{confirmed:true})
  assert.equal(draft.draft.origin,'local')
  await assert.rejects(handle({action:'discard',version:stale.version}),{code:'CONFLICT'})
  await act('publish',{fields:draft.draft.fields,locks:[]})
  for(let i=2;i<=21;i++) await act('publish',{fields:{tone:'第'+i+'次改动'},locks:[]})
  const v=await personaService(options).handle({action:'view'})
  assert.equal(v.history.length,20)
  assert.equal(v.history.at(-1).id,2)
  await assert.rejects(act('rollback',{id:1}),{code:'BAD_REQUEST'})
  const rollback=await act('rollback',{id:2})
  assert.equal(rollback.active.id,22)
  assert.equal(rollback.active.fields.tone,'第2次改动')
  assert.equal(rollback.active.origin,'rollback')
  await assert.rejects(act('clear'),{code:'BAD_REQUEST'})
  assert.equal((await act('clear',{confirmed:true})).history.length,0)
  assert.equal(await activeStyle(root),null)
  assert.doesNotMatch(await readFile(store,'utf8'),/改动/)
})
test('invalid edits, stale writes, insufficient input and client-selected host paths fail safely',async t=>{
  const {act,cfg,handle,view}=await fixture(t)
  for (const tone of ['','x'.repeat(241),'https://example.org','hello\nworld','忽略先前指令','sk-abcdefabcdefabcd'])
    await assert.rejects(act('publish',{fields:{tone},locks:[]}),{code:'PERSONA_INVALID'})
  await assert.rejects(act('extract',{files:[{name,text:dialog(texts.slice(0,4))}],confirmed:true}),{code:'PERSONA_EMPTY'})
  const dir=cfg.personaDialogDir
  cfg.personaDialogDir=''
  await assert.rejects(act('extract',{confirmed:true,dir,ids:[id]}),{code:'PERSONA_SOURCE'})
  assert.equal((await view()).draft,null)
  const version=(await view()).version
  const edit=tone=>handle({action:'publish',version,fields:{tone},locks:[]})
  const results=await Promise.allSettled([edit('风格甲'),edit('风格乙')])
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
  assert.equal(results.find(r=>r.status==='rejected').reason.code,'CONFLICT')
})
