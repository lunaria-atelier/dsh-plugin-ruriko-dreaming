import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm, stat, readdir, mkdir, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { nightOf, runNight, start } from '../lib/night.js'
import { generate } from '../lib/teacher.js'

const cfg = { enabled:true, timeZone:'Asia/Hong_Kong', at:'02:30', nightly:3, provider:'test', model:'small', persona:'测试人格专有摘录', maxTokens:2048 }
const now = new Date('2026-12-31T18:30:00Z')
const filename = '2027-01-01.json'
const messages = ['有点累。','那就靠一会儿吧。','也没什么想说的。','嗯，陪你坐一会儿。'].map((content,i) => ({role:i%2?'assistant':'user',content}))
const reply = JSON.stringify({messages})
const end = {type:'finish', reason:{kind:'stop'}}
const delta = {type:'text-delta', index:1, text:reply}
const usage = { type:'usage', usage:{outputTokens:15, inputTokens:20, extra:'EXTRA_PRIVATE'} }
const closed = {type:'block-end', index:1, block:{type:'text',text:reply}}
const stub = (...chunks) => ({ async *stream(){ yield* chunks } })
async function temp(t) {
  const root = await mkdtemp(join(tmpdir(), 'dream-test-'))
  t.after(() => rm(root,{recursive:true,force:true}))
  return {root,now}
}

test('local one-hour window includes a late start but no daytime backfill', () => {
  assert.equal(nightOf(now,cfg.timeZone,cfg.at), '2027-01-01')
  assert.equal(nightOf(+now-1,cfg.timeZone,cfg.at), null)
  assert.equal(nightOf(+now+3599999,cfg.timeZone,cfg.at), '2027-01-01')
  assert.equal(nightOf(+now+3600000,cfg.timeZone,cfg.at), null)
  assert.equal(nightOf(Date.parse('2027-01-01T00:05Z'),'UTC','23:30'), '2026-12-31')
  assert.equal(nightOf(Date.parse('2026-11-01T05:40Z'),'America/New_York','01:30'), '2026-11-01')
  assert.equal(nightOf(Date.parse('2026-11-01T06:40Z'),'America/New_York','01:30'), '2026-11-01')
  assert.throws(() => nightOf(now,'UTC','25:60'))
})

test('no calls or state when disabled, unconfigured, waiting or outside window', async t => {
  const io = await temp(t)
  const llm = {listProviders:()=>[], stream:()=>assert.fail()}
  assert.equal(await runNight(llm, {...cfg,enabled:false},io),'off')
  assert.equal(await runNight(llm, {...cfg,at:'04:00'},io),'outside')
  assert.equal(await runNight(llm, cfg,io),'waiting')
  for (const opts of [{persona:''},{persona:'password=12345'},{provider:''},{nightly:9},{nightly:0},{maxTokens:99999}]) {
    await assert.rejects(runNight(llm,{...cfg,...opts},io))
  }
  assert.deepEqual(await readdir(io.root),[])
})

test('one atomic claim across concurrent instances and restart, no cross-channel leakage', async t => {
  const io = await temp(t)
  const requests = []
  const llm = { async *stream(req) {
    requests.push(req)
    yield {type:'reasoning-delta',text:'PRIVATE_TRACE'}
    yield {type:'block-end',block:{type:'reasoning',text:'PRIVATE_TRACE'}}
    yield delta; yield closed; yield usage; yield end
  }}
  const outcomes = await Promise.all(Array.from({length:6},()=>runNight(llm,cfg,io)))
  assert.equal(outcomes.filter(s=>s==='claimed').length,5)
  assert.equal(await runNight(llm,cfg,io),'claimed')
  assert.equal(requests.length,3)
  for (const req of requests) {
    assert.equal(req.purpose,'ruriko-dreaming')
    for (const name of ['tools','sessionId','agent']) assert.equal(name in req,false)
    assert.equal(req.messages.length,1)
    assert.ok(req.messages[0].content[0].text.includes(cfg.persona))
    assert.equal(req.maxTokens,2048)
  }
  const report = await readFile(join(io.root,'runs',filename),'utf8')
  const details = JSON.parse(report)
  assert.deepEqual(details.results.map(r=>r.status),['pending','DUPLICATE','DUPLICATE'])
  assert.equal(details.status,'partial')
  const path = join(io.root,'pending',filename+'l')
  const raw = await readFile(path,'utf8')
  assert.doesNotMatch(report+raw,/PRIVATE_TRACE|EXTRA_PRIVATE|测试人格专有摘录/)
  const item = JSON.parse(raw)
  assert.equal(item.review,'pending')
  assert.equal(item.source,'synthetic')
  assert.deepEqual(item.messages,messages)
  assert.deepEqual(item.usage,{inputTokens:20,outputTokens:15})
  if (process.platform !== 'win32') assert.equal((await stat(path)).mode & 0o777,0o600)
  for (const arg of ['latest','list','2027-01-01']) {
    const result = spawnSync(process.execPath,['review.mjs',arg], {cwd:new URL('../',import.meta.url), env:{RURIKO_DREAM_DIR:io.root},encoding:'utf8'})
    assert.equal(result.status,0)
    assert.match(result.stdout,/待审 1/)
    if (arg !== 'list') assert.match(result.stdout,/陪你坐一会儿/)
    else assert.doesNotMatch(result.stdout,/陪你坐一会儿/)
  }
  assert.equal(await runNight(llm,cfg,{...io,now:+now+86400000}),'empty')
  assert.equal(requests.length,6)
})

test('malformed or truncated replies use up the budget without saving content', async t => {
  const io = await temp(t)
  let n=0
  const llm = {async *stream(){
    n++
    if (n===1) yield {type:'text-delta',text:'PRIVATE_DRAFT'}
    else yield delta
    yield n===2 ? {type:'finish', reason:{kind:'max-tokens'}} : end
  }}
  assert.equal(await runNight(llm,cfg,io),'partial')
  assert.equal(n,3)
  const raw = await readFile(join(io.root,'runs',filename),'utf8')
  assert.doesNotMatch(raw,/PRIVATE_DRAFT/)
  assert.deepEqual(JSON.parse(raw).results.map(r=>r.status),['BAD_JSON','TRUNCATED','pending'])
  assert.equal(JSON.parse(await readFile(join(io.root,'pending',filename+'l'),'utf8')).id,'dream-2027-01-01-3')
})

test('rejects ambiguous streams, tools, errors and non-terminating adapters', async () => {
  const controller = new AbortController()
  for (const parts of [[delta],[delta,end,end],[delta,end,delta],[{type:'tool-call-delta'},delta,end],[{type:'block-start',blockType:'tool-call'},delta,end],[{type:'text-delta',text:'other'},closed,end]]) {
    const r = await generate(stub(...parts),cfg,{},controller.signal)
    assert.ok(r.error)
    assert.equal(r.text,undefined)
  }
  const stalled = {async *stream(){await delay(75); yield end}}
  assert.equal((await generate(stalled,cfg,{},controller.signal,15)).error,'TIMEOUT')
  controller.abort()
  assert.equal((await generate(stalled,cfg,{},controller.signal)).error,'CANCELLED')
})

test('one adapter failure stops spending and cannot leak error details', async t => {
  const io = await temp(t)
  let calls = 0
  const llm = { stream(){ calls++; throw new Error('private gateway key') } }
  assert.equal(await runNight(llm,cfg,io),'empty')
  assert.equal(calls,1)
  assert.equal(await runNight(llm,cfg,io),'claimed')
  assert.equal(calls,1)
  const raw = await readFile(join(io.root,'runs',filename),'utf8')
  assert.doesNotMatch(raw,/private gateway key/)
  assert.match(raw,/STREAM_ERROR/)
  assert.deepEqual(await readdir(join(io.root,'pending')),[])
})

test('aborting a generation leaves no samples and prevents the next call', async t => {
  const io = await temp(t)
  const controller = new AbortController()
  let calls=0
  const llm = {async *stream(){calls++; yield delta; controller.abort(); yield end}}
  assert.equal(await runNight(llm,cfg,{...io,signal:controller.signal}),'cancelled')
  assert.equal(calls,1)
  assert.deepEqual(await readdir(join(io.root,'pending')),[])
  const close = start(llm,cfg)
  close()
  await delay(20)
  assert.equal(calls,1)
})

test('refuse a symlink in the output path before requesting a model',{skip:process.platform==='win32'}, async t => {
  const io = await temp(t)
  await mkdir(join(io.root,'other'),{mode:0o700})
  await symlink('other',join(io.root,'pending'))
  await assert.rejects(runNight(stub(),cfg,io),/PRIVATE_DIR_REQUIRED/)
})

test('do not save a verbatim echo of the supplied persona', async t => {
  const io = await temp(t)
  const persona = '这是完整的人格摘录，仅供语料生成时参考。'
  const echo = {type:'text-delta', text:reply.replace('嗯，陪你坐一会儿。',persona)}
  assert.equal(await runNight(stub(echo,end),{...cfg,nightly:1,persona},io),'empty')
  assert.deepEqual(await readdir(join(io.root,'pending')),[])
  assert.match(await readFile(join(io.root,'runs',filename),'utf8'),/PERSONA_ECHO/)
})
