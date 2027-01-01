import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile, mkdir, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { retireInvitations } from '../lib/recall.js'

// Opt in with absolute paths to unpacked dsh-proactive 0.3.2/lib and, optionally,
// @agentscope-ai/reme-dsh-plugin 0.1.3/dist.
const proactive = process.env.DREAM_TEST_PROACTIVE_LIB
const reme = process.env.DREAM_TEST_REME_DIST
const load = (dir, file) => {
  assert.ok(isAbsolute(dir))
  return import(pathToFileURL(join(dir, file)))
}

test('dsh-proactive retracts a legacy invitation without deleting the parent alarm', {skip:!proactive}, async t => {
  const { buildAlarm, validateCreateArgs } = await load(proactive, 'alarm-factory.js')
  const { ProactiveStore } = await load(proactive, 'store.js')
  const { syncScheduleFiles } = await load(proactive, 'schedule-sync.js')
  const root = await mkdtemp(join(tmpdir(), 'dream-proactive-'))
  t.after(() => rm(root, {recursive:true, force:true}))
  const now = new Date('2027-01-01T03:00:00+08:00')
  const path = await legacy(root)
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
  assert.equal(await retireInvitations(root),'cleared')
  assert.deepEqual(JSON.parse(await readFile(path, 'utf8')).entries, [])
  assert.equal((await sync()).removed, 1)
  assert.deepEqual(store.listAlarms().map(a=>a.id), [alarm.id])
})

async function legacy(root) {
  const path=join(root,'morning','schedule.json')
  await mkdir(join(root,'morning'),{mode:0o700})
  await writeFile(path,JSON.stringify({version:1,entries:[{
    id:'dream-2027-01-01',at:'2027-01-01T00:35:00.000Z',time_zone:'Asia/Shanghai',respect_quiet_hours:true,
    prompt:'仅在绑定的私人对话里发起一次早晨邀约。有效时间为 08:35。我昨晚做了个梦。',
  }]}))
  return path
}
test('retirement is idempotent, even without a configured model',async t=>{
  const root=await mkdtemp(join(tmpdir(),'old-invite-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  assert.equal(await retireInvitations(root),null)
  const path=await legacy(root)
  assert.equal(await retireInvitations(root),'cleared')
  assert.equal(await retireInvitations(root),null)
  assert.deepEqual(JSON.parse(await readFile(path,'utf8')),{version:1,entries:[]})
})

test('unrelated schedules, mixed files and links are left alone',async t=>{
  const root=await mkdtemp(join(tmpdir(),'other-invite-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  const path=await legacy(root)
  const file=JSON.parse(await readFile(path,'utf8'))
  for (const value of ['bad json',JSON.stringify({version:1,entries:[{id:'other'}]}),
    JSON.stringify({version:1,entries:[...file.entries,{id:'other'}]})]) {
    await writeFile(path,value)
    assert.equal(await retireInvitations(root),'error')
    assert.equal(await readFile(path,'utf8'),value)
  }
  if (process.platform!=='win32') {
    await rm(path)
    await writeFile(path+'.bak',JSON.stringify(file))
    await symlink(path+'.bak',path)
    assert.equal(await retireInvitations(root),'error')
    assert.equal(await readFile(path,'utf8'),JSON.stringify(file))
  }
})

test('official ReMe adapter captures spoken turns, skipping a tool result', {skip:!reme}, async t=>{
  const { ReMeRuntime }=await load(reme,'runtime.js')
  const root=await mkdtemp(join(tmpdir(),'reme-recall-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  const batches=[]
  const client={async autoMemory(rows){ batches.push(rows); return {ok:true} }}
  const runtime = new ReMeRuntime(client, {
    autoMemoryEnabled:true, autoMemoryInterval:1, autoMemoryQueueDir:join(root, 'queue'),
    timezone:'Asia/Shanghai', endpoint:'http://127.0.0.1:2333', shutdownTimeoutMs:1000,
  })
  let seq=0
  const emit=(type,data)=>runtime.capture({id:'test'}, {type,data,time:Date.now(),seq:++seq})
  try {
    emit('turn/start',{})
    emit('user/message',{source:{kind:'user'},content:'速速展开！'})
    emit('tool/result',{content:'fictional_dream 内部片段'})
    emit('assistant/message',{message:{content:'梦里月亮掉进茶里了。'}})
    emit('turn/end',{reason:{kind:'completed'}})
    await runtime.drain()
    assert.deepEqual(batches.map(rows=>rows.map(row=>row.content[0].text)),[['速速展开！','梦里月亮掉进茶里了。']])
  } finally { await runtime.disposeAll() }
})
