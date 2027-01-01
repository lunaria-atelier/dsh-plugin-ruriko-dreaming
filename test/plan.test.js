import assert from 'node:assert/strict'
import test from 'node:test'
import { memoryRoute } from '../lib/reme.js'
import { planService } from '../lib/plan.js'

function fixture() {
  const cfg={enabled:false,at:'02:30',nightly:2,timeZone:'Asia/Shanghai',model:'m',provider:'mock',
    personaSource:'manual',persona:'不应从设置接口返回的人格原文',charaExamples:false,remeMode:'off',
    remeDay:'auto',remeLocal:false,remeFallback:'skip',maxTokens:2048,remeSessionIds:['PRIVATE_SESSION']}
  let revision=0
  const llm={listProviders:()=>[{id:'mock',apiKey:'PRIVATE_KEY'}],
    listModels:async()=>[{id:'first',description:'PRIVATE_MODEL'},{id:'second'},{id:'first'}]}
  const settings=()=>({ describe:()=>[{ns:'test',revision,other:'PRIVATE_OTHER'}],
    update:async (ns,patch,rev)=>{
      assert.equal(ns,'test')
      assert.equal(rev,revision)
      revision++
      Object.assign(cfg,patch)
    } })
  return {cfg,...planService({current:()=>cfg,namespace:'test',llm,settings})}
}

test('only public plan fields and model IDs reach the client, unrelated configuration is preserved',async()=>{
  const f=fixture(), view=f.plan()
  assert.doesNotMatch(JSON.stringify(view),/PRIVATE|人格原文/)
  assert.deepEqual(await f.models({provider:'mock'}),{models:['first','second']})
  const saved=await f.save({plan:{enabled:true,nightly:5},version:view.version})
  assert.equal(saved.plan.enabled,true)
  assert.equal(f.cfg.nightly,5)
  assert.equal(f.cfg.remeSessionIds[0],'PRIVATE_SESSION')
  await assert.rejects(f.save({plan:{nightly:6},version:view.version}),{code:'CONFLICT'})
  assert.equal(f.cfg.nightly,5)
})

test('the editor cannot change a path, arbitrary endpoint or session scope, or enable summary sharing',async()=>{
  const f=fixture(), {version}=f.plan()
  for(const plan of [{remeEndpoint:'http://example.invalid'},{persona:'secret'},{charaWorkspace:'/tmp/'},
    {remeSessionIds:[]},{remeMode:'summary'},{timeZone:'Not/AZone'},{nightly:9},{at:'24:66'},
    {model:'sk-secret'},{model:'${secret}'},{enabled:true,provider:'absent'}, {enabled:true,remeMode:'themes'}])
    await assert.rejects(f.save({version,plan}))
  assert.equal(f.cfg.enabled,false)
  assert.equal(f.plan().version,version)
})

test('local ReMe selector is restricted to a fixed loopback address, never borrowing credentials',async()=>{
  const f=fixture()
  await f.save({plan:{remeLocal:true,remeMode:'themes',enabled:true},version:f.plan().version})
  const local=memoryRoute(f.cfg,()=>assert.fail())
  assert.equal(local.url.href,'http://127.0.0.1:2333/daily_list')
  assert.equal(local.token,'')
  f.cfg.remeEndpoint='http://127.0.0.1:8888'
  assert.equal(memoryRoute(f.cfg).url.port,'8888')
  assert.doesNotMatch(JSON.stringify(f.plan()),/8888/)
})

test('morning sharing requires opt-in, local morning time and a whole percentage',async()=>{
  const f=fixture(), {version,plan}=f.plan()
  assert.equal(plan.morningEnabled,false)
  assert.equal(plan.morningAt,'08:35')
  assert.equal(plan.morningChance,25)
  for(const patch of [{morningAt:'00:15'},{morningAt:'12:00'},{morningChance:2.7},{morningChance:101},
     {morningEnabled:true,at:'09:45'},{morningApprovedOnly:1},{morningEnabled:'yes'},{schedule_file:'/tmp/foo'}])
    await assert.rejects(f.save({version,plan:patch}))
  const saved=await f.save({version,plan:{enabled:true,morningEnabled:true,morningChance:0,morningApprovedOnly:true}})
  assert.equal(saved.plan.morningChance,0)
  assert.equal(saved.plan.morningApprovedOnly,true)
})

test('natural mode is opt-in and pins a private DSH id separately from ReMe filters',async()=>{
  const f=fixture(), {version,plan}=f.plan()
  assert.equal(plan.morningMode,'journal')
  assert.equal(plan.morningSessionId,'')
  const natural={enabled:true,morningEnabled:true,morningMode:'natural'}
  for(const id of ['',123,'..','room/other','sid\nmore','sk-dummy','dsh-'+'b'.repeat(24)])
    await assert.rejects(f.save({version,plan:{...natural,morningSessionId:id}}),{code:'BAD_SESSION'})
  const saved=await f.save({version,plan:{...natural,morningSessionId:'fixture-private'}})
  assert.equal(saved.plan.morningSessionId,'fixture-private')
  assert.deepEqual(f.cfg.remeSessionIds,['PRIVATE_SESSION'])
})
