import assert from 'node:assert/strict'
import test from 'node:test'
import { memoryRoute } from '../lib/reme.js'
import { planService } from '../lib/plan.js'

function fixture(style) {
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
  return {cfg,...planService({style,current:()=>cfg,namespace:'test',llm,settings})}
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

test('legacy settings grant no access; the diary is independently opt-in',async()=>{
  const f=fixture()
  Object.assign(f.cfg,{morningMode:'natural',morningSessionId:'old',morningEnabled:true})
  const {version,plan}=f.plan()
  assert.equal(plan.recallEnabled,false)
  assert.equal(plan.journalChatEnabled,false)
  assert.equal(plan.recallSessionId,'')
  assert.equal(plan.recallPreset,'')
  assert.ok(!Object.keys(plan).some(k=>k.startsWith('morning')))
  for (const patch of [{morningEnabled:true},{recallApprovedOnly:1},{journalChatEnabled:1},{schedule_file:'/tmp/a'}])
    await assert.rejects(f.save({version,plan:patch}))
  const saved=await f.save({version,plan:{journalChatEnabled:true,recallApprovedOnly:true}})
  assert.equal(saved.plan.journalChatEnabled,true)
  assert.equal(saved.plan.recallEnabled,false)
})

test('a session pin is optional, limited to a valid ID and independent of ReMe filters',async()=>{
  const f=fixture(),{version}=f.plan()
  const valid={enabled:true,recallEnabled:true,recallSessionId:'fixture-private',recallPreset:'qq-chat'}
  await assert.rejects(f.save({version,plan:{...valid,recallPreset:''}}),{code:'BAD_PRESET'})
  for (const id of [null,' ',123,'..','room/other','sid\nmore','sk-dummy','dsh-'+'b'.repeat(24),'*']) {
    await assert.rejects(f.save({version,plan:{...valid,recallSessionId:id}}),{code:'BAD_SESSION'})
    await assert.rejects(f.save({version,plan:{...valid,recallPreset:id}}),{code:'BAD_PRESET'})
  }
  const saved=await f.save({version,plan:valid})
  assert.equal(saved.plan.recallSessionId,'fixture-private')
  assert.equal(saved.plan.recallPreset,'qq-chat')
  assert.equal((await f.save({version:saved.version,plan:{recallPreset:"日常私聊"}})).plan.recallPreset,"日常私聊")
  assert.deepEqual(f.cfg.remeSessionIds,['PRIVATE_SESSION'])
})

test('preset only accepts an omitted or cleared session and preserves existing pins on partial edits',async()=>{
  const f=fixture()
  const save=plan=>f.save({plan,version:f.plan().version})
  await assert.rejects(save({recallEnabled:true}),{code:'BAD_PRESET'})
  const fresh=await save({enabled:true,recallEnabled:true,recallPreset:'discord-dm'})
  assert.equal(fresh.plan.recallSessionId,'')
  await save({recallSessionId:'session-old'})
  assert.equal((await save({nightly:2})).plan.recallSessionId,'session-old')
  assert.equal((await save({recallEnabled:false})).plan.recallSessionId,'session-old')
  assert.equal((await save({recallEnabled:true})).plan.recallSessionId,'session-old')
  const after=await save({recallSessionId:''})
  assert.equal(after.plan.recallSessionId,'')
  assert.equal(after.plan.recallPreset,'discord-dm')
  assert.deepEqual(f.cfg.remeSessionIds,['PRIVATE_SESSION'])
})

test('multi-role planning is opt-in with explicit review and known routes',async()=>{
  const f=fixture(async()=>null)
  const {plan,version}=f.plan()
  assert.equal(plan.directorEnabled,false)
  assert.equal(plan.judgeEnabled,false)
  assert.equal(plan.directorRounds,2)
  for (const patch of [{directorRounds:5},{directorProvider:'unknown',directorModel:'model'},
    {directorModel:'incomplete'},{judgeEnabled:true},{simulatorProvider:'sk-nope'},{personaDialogDir:'/private'}])
    await assert.rejects(f.save({version,plan:{enabled:true,directorEnabled:true,...patch}}))
  await assert.rejects(f.save({version,plan:{enabled:true,directorEnabled:true}}),{code:'NO_STYLE'})
  const armed=fixture(async()=>({text:'PRIVATE_STYLE'}))
  const updated=await armed.save({version:armed.plan().version,plan:{enabled:true,directorEnabled:true,directorRounds:3,
    simulatorProvider:'mock',simulatorModel:'user',judgeEnabled:true,judgeProvider:'mock',judgeModel:'critic'}})
  assert.doesNotMatch(JSON.stringify(updated),/PRIVATE/)
  assert.equal(updated.plan.simulatorModel,'user')
  assert.equal(updated.plan.judgeModel,'critic')
})
