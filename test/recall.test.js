import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { runNight } from '../lib/night.js'
import { readNight,setReview } from '../lib/journal.js'
import { recallNight,currentRecall,recallService } from '../lib/recall.js'

const cfg = {enabled:true,provider:'mock',model:'fixture',nightly:1,maxTokens:1024,persona:'用于测试的独立人物摘录',
  personaSource:'manual',at:'02:30',timeZone:'Asia/Shanghai',recallEnabled:true,recallSessionId:'private',recallPreset:'chat'}
const day = '2027-01-01'
const at = h => new Date(day+'T'+h+':00+08:00')
const messages=['飞船卖完了。','那明天坐云朵去吧。','云朵要买票吗？','两块彩虹糖就够啦。']
  .map((content,i)=>({role:i%2?'assistant':'user',content}))
const llm={async *stream() {
  yield {type:'text-delta',text:JSON.stringify({messages})}
  yield {type:'finish',reason:{kind:'stop'}}
}}
async function fixture(t,withDream=true) {
  const root=await mkdtemp(join(tmpdir(),'ruriko-recall-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  if (withDream) assert.equal(await runNight(llm,cfg,{root,now:at('02:31')}),'complete')
  return {root,now:at('04:35')}
}

test('no invitation clock, no fallback to history, no files or model calls on an empty night',async t=>{
  const io=await fixture(t,false)
  const service=recallService(()=>cfg,undefined,{root:io.root,clock:()=>io.now})
  await service.initialize()
  assert.deepEqual(await service.refresh(),{state:'waiting',available:false,legacy:null})
  assert.deepEqual(await readdir(io.root),[])
  assert.equal(service.eligible(),null)
  await runNight(llm,cfg,{...io,now:at('02:31')})
  assert.equal((await service.refresh()).state,'ready')
  assert.equal(service.eligible(),(await service.currentDream()).sample.revision)
  assert.equal((await service.currentDream()).night,day)
  io.now=new Date('2027-01-02T00:00:00+08:00')
  assert.equal(service.eligible(),null)
  assert.equal(await service.currentDream(),null)
  assert.ok(!(await readdir(io.root)).includes('morning'))
})

test('a legacy opt-in never grants private recall or diary chat',async t=>{
  const io=await fixture(t)
  assert.equal(await currentRecall({...cfg,recallEnabled:false,morningEnabled:true,morningMode:'natural'},io),null)
  assert.equal(await currentRecall({...cfg,enabled:false},io),null)
  assert.equal(await currentRecall({...cfg,recallPreset:''},io),null)
  assert.equal((await currentRecall({...cfg,recallSessionId:''},io)).night,day)
  assert.equal((await currentRecall({...cfg,recallEnabled:false,recallPreset:'',recallSessionId:'',journalChatEnabled:true},io)).night,day)
})

test('recall only reads matching synthetic samples, excludes ReMe summary, missing origin and unfinished batches',async t=>{
  const io=await fixture(t)
  assert.equal(await currentRecall({...cfg,persona:'已经换卡了'},io),null)
  const path=join(io.root,'pending',day+'.jsonl')
  const row=JSON.parse(await readFile(path,'utf8'))
  assert.equal(row.version,'0.7.2')
  for (const inspiration of [{source:'reme',mode:'summary',date:day},undefined,{source:'unknown'}]) {
    await writeFile(path,JSON.stringify({...row,inspiration})+'\n')
    assert.equal(await currentRecall(cfg,io),null)
  }
  await writeFile(path,JSON.stringify({...row,inspiration:{source:'reme',mode:'themes',date:day}})+'\n')
  assert.equal((await currentRecall(cfg,io)).night,day)
  const file=join(io.root,'runs',day+'.json')
  const run=JSON.parse(await readFile(file,'utf8'))
  for (const status of ['running','cancelled','storage_error','failed']) {
    await writeFile(file,JSON.stringify({...run,status}))
    assert.equal(await currentRecall(cfg,io),null)
  }
})

test('rechecks review, configuration and card before disclosure and drops cached availability on error',async t=>{
  const io=await fixture(t)
  const live={...cfg,recallApprovedOnly:true}
  const srv=recallService(()=>live,undefined,{root:io.root,clock:()=>io.now})
  const dispose=srv.start()
  t.after(dispose)
  await srv.initialize()
  assert.equal(srv.eligible(),null)
  const [sample]=(await readNight(io.root,day)).samples
  const decision=await setReview(io.root,{...sample,night:day,review:'approved'})
  const result=await srv.refresh()
  assert.equal(result.available,true)
  assert.doesNotMatch(JSON.stringify(result),/飞船|彩虹|fixture|private|人物摘录|revision|persona/)
  assert.equal(srv.eligible(),decision.revision)
  for (const [field,changed] of Object.entries({recallPreset:'dev',recallSessionId:'other',enabled:false,
    recallEnabled:false,recallApprovedOnly:false,persona:'新的角色',timeZone:'Asia/Tokyo',at:'03:00'})) {
    const old=live[field]
    live[field]=changed
    assert.equal(srv.eligible(),null)
    live[field]=old
  }
  await setReview(io.root,{...decision,night:day,review:'rejected'})
  assert.equal(await srv.currentDream(),null)
  assert.equal((await srv.refresh()).state,'waiting')
  assert.equal(srv.eligible(),null)
  await writeFile(join(io.root,'pending',day+'.jsonl'),'bad json')
  assert.equal((await srv.refresh()).state,'error')
  assert.equal(srv.eligible(),null)
  dispose()
  assert.equal(await srv.currentDream(),null)
})

test('local dates handle year boundaries, DST and non-hour offsets',()=>{
  assert.equal(recallNight({...cfg,at:'23:40'},at('03:00')),'2026-12-31')
  assert.equal(recallNight({...cfg,timeZone:'America/New_York'},new Date('2027-03-14T06:00Z')),'2027-03-14')
  assert.equal(recallNight({...cfg,timeZone:'Asia/Kathmandu'},at('01:00')),'2026-12-31')
  assert.throws(()=>recallNight({...cfg,at:'none'},at('02:00')))
})
