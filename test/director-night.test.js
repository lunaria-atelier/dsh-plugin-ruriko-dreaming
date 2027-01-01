import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp,readFile,readdir,rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runNight } from '../lib/night.js'
import { readNight,setReview } from '../lib/journal.js'
import { exportApproved } from '../lib/web.js'
import { personaService } from '../lib/persona.js'

const day='2027-01-01'
const cfg={enabled:true,at:'02:30',timeZone:'Asia/Shanghai',nightly:1,provider:'cloud',model:'ruri',
  persona:'瑠璃子的测试设定',maxTokens:1024,directorEnabled:true,directorProvider:'studio',directorModel:'outline',
  simulatorProvider:'local',simulatorModel:'speaker',directorRounds:4,judgeEnabled:true,judgeProvider:'studio',judgeModel:'critic'}
const style='专用聊天节奏的模拟说明'
const lines=['雨声还没停呀','你听，窗外有鼓点。','我来配点贝斯？','我帮你数拍！',
  '不对，刚刚好像停了。','没事，空一拍也很好听呀。','再等一会呢？','好，等下一颗雨点。']
async function fixture(t) {
  const root=await mkdtemp(join(tmpdir(),'director-night-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  const io={root,now:new Date('2026-12-31T18:30:00Z')}
  const svc=personaService({current:()=>({}),root})
  const action=async(action,data={})=>svc.handle({action,version:(await svc.handle({action:'view'})).version,...data})
  const publish=()=>action('publish',{fields:{tone:style},locks:[]})
  const state=async()=>JSON.parse(await readFile(join(root,'runs',day+'.json'),'utf8'))
  const requests=[]
  function llm(onCall,verdict='accept') {
    return {async *stream(req) {
      const i=requests.push(req)-1
      const progress=await state()
      if (progress.attempted!==i+1) throw new Error('missing checkpoint')
      if (onCall) await onCall(i)
      const obj=req.model==='outline'?{scene:'窗户外面的雨越下越热闹。'}:
        req.model==='critic'?{verdict}:{content:lines[i-1]}
      yield {type:'text-delta',text:JSON.stringify(obj)}
      yield {type:'usage',usage:{inputTokens:8,outputTokens:4}}
      yield {type:'finish',reason:{kind:'stop'}}
    }}
  }
  return {io,root,action,publish,state,requests,llm}
}
test('no directed spending, file claim or fallback without approved card and all providers',async t=>{
  const {io,publish,root,llm,requests}=await fixture(t)
  await assert.rejects(runNight(llm(),cfg,io),{message:'NO_STYLE'})
  await publish()
  for (const patch of [{directorRounds:1},{simulatorModel:''},{judgeModel:''},{directorEnabled:'yes'},{directorProvider:'sk-invalid'}])
    await assert.rejects(runNight(llm(),{...cfg,...patch},io),{message:'BAD_CONFIG'})
  assert.equal(await runNight({...llm(),listProviders:()=>[{id:'cloud'},{id:'local'}]},cfg,io),'waiting')
  assert.equal(requests.length,0)
  assert.deepEqual(await readdir(join(root,'runs')),[])
})
test('a fully directed 10-request sample stays pending, is reviewable and exports only turns',async t=>{
  const {io,publish,root,llm,state,requests}=await fixture(t)
  await publish()
  assert.equal(await runNight(llm(),cfg,io),'complete')
  const run=await state()
  assert.equal(run.limit,10)
  assert.equal(run.attempted,10)
  assert.equal(run.results[0].calls,10)
  assert.deepEqual(run.results[0].usage,{inputTokens:80,outputTokens:40})
  const page=await readNight(root,day)
  assert.equal(page.attempted,10)
  assert.equal(page.saved,1)
  const [sample]=page.samples
  assert.equal(sample.review,'pending')
  assert.equal(sample.director.styleVersion,1)
  assert.equal(sample.director.judge.model,'critic')
  assert.equal(sample.teacher.model,'ruri')
  const raw=await readFile(join(root,'pending',day+'.jsonl'),'utf8')
  for(const hidden of [style,cfg.persona,'窗户外面的雨越下越热闹','verdict'])
    assert.ok(!(raw+JSON.stringify(run)+JSON.stringify(page)).includes(hidden))
  const cli=spawnSync(process.execPath,['review.mjs','list'],{cwd:new URL('../',import.meta.url),env:{RURIKO_DREAM_DIR:root},encoding:'utf8'})
  assert.match(cli.stdout,/请求 10 分角色 4 轮/)
  assert.equal((await exportApproved(root,[day])).count,0)
  await setReview(root,{night:day,id:sample.id,revision:sample.revision,review:'approved'})
  assert.deepEqual(JSON.parse((await exportApproved(root,[day])).text),{messages:sample.messages})
  assert.equal(await runNight(llm(),cfg,io),'claimed')
  assert.equal(requests.length,10)
})
test('a changed or cleared speaker card halts the remaining requests, including across slots',async t=>{
  const {io,publish,root,llm,state,requests,action}=await fixture(t)
  await publish()
  const model=llm(async i=>{ if(i===1) await action('clear',{confirmed:true}) })
  assert.equal(await runNight(model,{...cfg,nightly:2},io),'empty')
  assert.equal((await state()).results[0].status,'CARD_CHANGED')
  assert.equal(requests.length,2)
  assert.deepEqual(await readdir(join(root,'pending')),[])
})
test('a declined dialogue is never persisted or sent on for review',async t=>{
  const {io,publish,root,llm,state}=await fixture(t)
  await publish()
  assert.equal(await runNight(llm(null,'reject'),cfg,io),'empty')
  assert.equal((await state()).results[0].status,'QUALITY_REJECTED')
  assert.deepEqual((await readNight(root,day)).issues,['评审 · 评审未通过'])
  assert.deepEqual(await readdir(join(root,'pending')),[])
})
