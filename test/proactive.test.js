import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { runNight } from '../lib/night.js'

// Opt in with absolute paths to unpacked dsh-proactive 0.3.2/lib and, optionally,
// @agentscope-ai/reme-dsh-plugin 0.1.3/dist. Framing needs the DSH LLM peer.
const proactive = process.env.DREAM_TEST_PROACTIVE_LIB
const reme = process.env.DREAM_TEST_REME_DIST
const load = (dir, file) => {
  assert.ok(isAbsolute(dir))
  return import(pathToFileURL(join(dir, file)))
}

test('dsh-proactive syncs one private morning wake and retracts it when disabled', {skip:!proactive}, async t => {
  const { reconcileMorning } = await import('../lib/morning.js')
  const { buildAlarm, validateCreateArgs } = await load(proactive, 'alarm-factory.js')
  const { ProactiveStore } = await load(proactive, 'store.js')
  const { syncScheduleFiles } = await load(proactive, 'schedule-sync.js')
  const root = await mkdtemp(join(tmpdir(), 'dream-proactive-'))
  t.after(() => rm(root, {recursive:true, force:true}))
  const cfg = {
    enabled:true, at:'02:30', timeZone:'Asia/Shanghai', nightly:1, provider:'test', model:'small',
    maxTokens:2048, persona:'测试用的角色摘录', personaSource:'manual', remeMode:'off',
    morningEnabled:true, morningAt:'08:35', morningChance:100, morningApprovedOnly:false,
  }
  const messages = ['纸月亮掉进茶里了。','用勺子捞出来吧。','只剩半块月亮了。','另一半藏在杯底呢。']
    .map((content,i) => ({role:i%2?'assistant':'user', content}))
  const llm = { async *stream() {
    yield {type:'block-end', block:{type:'text', text:JSON.stringify({messages})}}
    yield {type:'finish', reason:{kind:'stop'}}
  }}
  assert.equal(await runNight(llm, cfg, {root, now:new Date('2027-01-01T02:30:00+08:00')}), 'complete')
  const now = new Date('2027-01-01T03:00:00+08:00')
  await reconcileMorning(cfg, {root,now})
  const path = join(root, 'morning', 'schedule.json')
  const sessionId = 'dream-room'
  const spec = validateCreateArgs({
    schedule_file:path, prompt:'梦境日记', target_mode:'resume', target_session_id:sessionId,
  }, 'owner')
  assert.equal(spec.kind, 'file', spec.message)
  const { alarm } = buildAlarm('owner', spec, +now)
  const store = new ProactiveStore(join(root, 'proactive'))
  store.addAlarm(alarm)
  async function sync() {
    const summary = await syncScheduleFiles({store, now:()=>+now, config:{schedulePollSeconds:60}, log:()=>{}})
    assert.deepEqual(summary.errors, [])
    return summary
  }
  assert.equal((await sync()).created, 1)
  const [wake] = store.listAlarms().filter(a=>a.declared)
  assert.equal(wake.type, 'once')
  assert.equal(wake.nextDueAt, '2027-01-01T00:35:00.000Z')
  assert.equal(wake.timeZone, cfg.timeZone)
  assert.equal(wake.respectQuietHours, true)
  assert.deepEqual(wake.target, {mode:'resume', sourceType:'session', sessionId})
  const sample = JSON.parse(await readFile(join(root, 'pending', '2027-01-01.jsonl'), 'utf8'))
  const data = await readFile(path, 'utf8') + JSON.stringify(wake)
  assert.doesNotMatch(data, /纸月亮|勺子|半块月亮|杯底|测试用的角色摘录/)
  for (const value of [sample.scene.brief, sample.personaHash, sample.id]) assert.ok(!data.includes(value))
  await reconcileMorning(cfg, {root,now})
  assert.equal((await sync()).mutated, false)
  assert.equal(store.listAlarms().length, 2)

  await t.test('ReMe skips a proactive turn and captures the next ordinary turn separately', {skip:!reme}, async () => {
    const { createFramingMessage } = await load(proactive, 'framing.js')
    const { ReMeRuntime } = await load(reme, 'runtime.js')
    const time = Date.parse(wake.nextDueAt)
    const frame = createFramingMessage({alarm:wake, now:new Date(time), quiet:false, userPresence:'live'})
    assert.equal(frame.source.kind, 'plugin:dsh-proactive')
    const batches = []
    const client = { async autoMemory(rows) { batches.push(rows); return {ok:true} } }
    const runtime = new ReMeRuntime(client, {
      autoMemoryEnabled:true, autoMemoryInterval:1, autoMemoryQueueDir:join(root, 'queue'),
      timezone:cfg.timeZone, endpoint:'http://127.0.0.1:2333', shutdownTimeoutMs:1000,
    })
    let seq = 0
    const emit = (type,data) => runtime.capture({id:sessionId}, {type,data,time,seq:++seq})
    async function turn(input, content) {
      emit('turn/start', {})
      emit('user/message', input)
      emit('assistant/message', {message:{content}})
      emit('turn/end', {reason:{kind:'completed'}})
      await runtime.drain()
    }
    try {
      await turn(frame, '我昨晚做了个梦。')
      assert.deepEqual(batches, [])
      await turn({source:{kind:'user'},content:'早上好。'}, '早呀。')
      assert.deepEqual(batches.map(rows=>rows.map(row=>row.content[0].text)), [['早上好。','早呀。']])
    } finally { await runtime.disposeAll() }
  })

  await t.test('natural mode delivers only spoken words to the ReMe outbox after consent', {skip:!reme}, async()=>{
    const { createFramingMessage } = await load(proactive,'framing.js')
    const { ReMeRuntime } = await load(reme,'runtime.js')
    const { naturalBridge } = await import('../lib/natural.js')
    const { currentMorning } = await import('../lib/morning.js')
    const config={...cfg,morningMode:'natural',morningSessionId:sessionId}
    await reconcileMorning(config,{root,now})
    assert.equal((await sync()).updated,1)
    const alarm=store.listAlarms().find(a=>a.declared)
    const file=await readFile(path,'utf8')
    assert.ok(!file.includes(sessionId))
    assert.doesNotMatch(file,/纸月亮|勺子|杯底|测试用的角色摘录|梦境日记」点/)
    const time=Date.parse(alarm.nextDueAt)
    const clock=()=>new Date(time+30000)
    const frame=createFramingMessage({alarm,now:clock(),quiet:false,userPresence:'cold'})
    const batches=[]
    const runtime=new ReMeRuntime({async autoMemory(rows) {batches.push(rows);return {ok:true}}},{
      autoMemoryEnabled:true,autoMemoryInterval:1,autoMemoryQueueDir:join(root,'natural-queue'),
      timezone:cfg.timeZone,endpoint:'http://127.0.0.1:2333',shutdownTimeoutMs:1000,
    })
    const bridge=naturalBridge({current:()=>config,clock,
      currentDream:()=>currentMorning(config,{root,now:clock()}),createUserMessage:m=>({...m,id:'notice',role:'user'})})
    let seq=0
    const session={id:sessionId}
    function emit(type,data) {
      const ev={type,data,time,seq:++seq}
      bridge.capture(session,ev)
      runtime.capture(session,ev)
    }
    async function turn(input,answer) {
      emit('turn/start',{})
      const messages=[input]
      const result=await bridge.preStep({agent:{session},step:1,messages},async()=>({kind:'enter',messages}))
      for (const m of result.messages) emit('user/message',m)
      emit('assistant/message',{message:{content:answer}})
      emit('turn/end',{reason:{kind:'completed'}})
      await runtime.drain()
      return result.messages
    }
    try {
      assert.equal((await turn(frame,'昨晚做了个梦，想听吗？')).length,1)
      assert.deepEqual(batches,[])
      const reply={id:'reply',source:{kind:'user'},content:'好呀，讲讲。'}
      const answer='我昨晚梦见纸月亮掉进茶里了。'
      const rows=await turn(reply,answer)
      assert.equal(rows.length,2)
      assert.match(rows[0].content[0].text,/勺子/)
      assert.deepEqual(batches.map(batch=>batch.map(m=>m.content[0].text)),[[reply.content,answer]])
      assert.doesNotMatch(JSON.stringify(batches),/勺子|虚构片段|ruriko-dreaming/)
    } finally { await runtime.disposeAll() }
  })

  await reconcileMorning({...cfg, morningEnabled:false}, {root,now})
  assert.deepEqual(JSON.parse(await readFile(path, 'utf8')).entries, [])
  assert.equal((await sync()).removed, 1)
  assert.deepEqual(store.listAlarms().map(a=>a.id), [alarm.id])
})
