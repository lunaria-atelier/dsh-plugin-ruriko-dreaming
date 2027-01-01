import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { runNight } from '../lib/night.js'
import { CardError } from '../lib/card.js'
import { ReMeError } from '../lib/reme.js'
import { classifyFailure, dialogueFailure, safeFailure } from '../lib/diagnostics.js'
import { readNight } from '../lib/journal.js'

const day = '2027-01-01'
const cfg = {enabled:true,timeZone:'Asia/Shanghai',at:'02:30',nightly:1,provider:'test',model:'small',persona:'独立测试人物',maxTokens:2048}
const secret = 'PRIVATE_GATEWAY_TOKEN'
const messages = ['有点累。','那就靠一会儿吧。','也没什么想说的。','嗯，陪你坐一会儿。'].map((content,i)=>({role:i%2?'assistant':'user',content}))

async function fixture(t) {
  const root = await fs.mkdtemp(join(tmpdir(),'dream-fault-'))
  t.after(()=>fs.rm(root,{recursive:true,force:true}))
  const pending = join(root,'pending'), path = join(root,'runs',day+'.json')
  await fs.mkdir(pending,{mode:0o700})
  const io = {root,now:new Date('2026-12-31T18:30:00Z')}
  async function state() {
    const raw = await fs.readFile(path,'utf8')
    assert.ok(!raw.includes(secret) && !raw.includes(root))
    return JSON.parse(raw)
  }
  const llm = {stream:t.mock.fn(async function* () {
    yield {type:'text-delta',text:JSON.stringify({messages})}
    yield {type:'finish',reason:{kind:'stop'}}
  })}
  return {pending,path,io,state,llm}
}

test('only known codes survive, and a filesystem code is specific to a file operation',()=>{
  const error = Object.assign(new Error(secret),{code:'ENOSPC',stack:secret})
  assert.deepEqual(classifyFailure('save',error),{status:'storage_error',error:{stage:'save',code:'ENOSPC'}})
  assert.deepEqual(classifyFailure('generate',error),{status:'failed',error:{stage:'generate',code:'UNEXPECTED_ERROR'}})
  assert.deepEqual(classifyFailure('run',new CardError('CARD_READ')).error,{stage:'card',code:'CARD_READ'})
  assert.deepEqual(classifyFailure('run',new ReMeError('REME_FORMAT')).error,{stage:'reme',code:'REME_FORMAT'})
  assert.equal(classifyFailure('card',new CardError(secret)).error.code,'CARD_ERROR')
  assert.equal(classifyFailure('reme',new ReMeError(secret)).error.code,'REME_ERROR')
  for (const e of [{code:secret,message:secret},{get code(){ throw Error(secret) }},null])
    assert.equal(classifyFailure('save',e).error.code,'UNEXPECTED_ERROR')
  assert.equal(dialogueFailure(secret),'BAD_DIALOGUE')
  assert.equal(safeFailure({stage:'save',code:secret}),null)
  assert.deepEqual(safeFailure({stage:'save',code:'EACCES',raw:secret}),{stage:'save',code:'EACCES'})
})

for (const [name,content,code] of [
  ['2026-12-31','{"'+secret+'":','BAD_JSON'],
  ['2026-12-31','null','BAD_SHAPE'],
  ['2026-12-31',' '.repeat(256*1024+1),'BAD_ARCHIVE'],
  [day,secret,'EXISTING_DATA'],
]) test('archive failure '+code+' keeps the claim and does not change the source',async t=>{
  const {pending,io,state,llm} = await fixture(t)
  const file = join(pending,name+'.jsonl')
  await fs.writeFile(file,content)
  assert.equal(await runNight(llm,cfg,io),'failed')
  const run = await state()
  assert.deepEqual(run.error,{stage:'archive',code})
  assert.equal(run.attempted,0)
  const page = await readNight(io.root,day)
  assert.deepEqual(page.error,run.error)
  assert.deepEqual(page.samples,[])
  assert.equal(await fs.readFile(file,'utf8'),content)
  await fs.unlink(file)
  assert.equal(await runNight(llm,cfg,io),'claimed')
  assert.equal(llm.stream.mock.callCount(),0)
})

test('a ReMe failure after claiming the night records only its fixed code',async t=>{
  const {path,io,state,llm} = await fixture(t)
  const opts = {...cfg,remeMode:'themes',remeLocal:true,
    get remeDay(){ return existsSync(path) ? secret : 'auto' }}
  assert.equal(await runNight(llm,opts,io),'failed')
  assert.deepEqual((await state()).error,{stage:'reme',code:'REME_DATE'})
  assert.equal(llm.stream.mock.callCount(),0)
})

test('gateway exceptions remain slot errors even when carrying a filesystem errno',async t=>{
  const {io,state} = await fixture(t)
  const stream = t.mock.fn(()=>{ throw Object.assign(new Error(secret),{code:'ENOENT',body:secret}) })
  assert.equal(await runNight({stream},{...cfg,nightly:3},io),'empty')
  const run = await state()
  assert.equal(run.error,undefined)
  assert.equal(run.results[0].status,'STREAM_ERROR')
  assert.equal(stream.mock.callCount(),1)
})

test('a lost pending directory records the actual errno without retrying generation',async t=>{
  const {pending,io,state,llm} = await fixture(t)
  const model = {async *stream(){
    await fs.rmdir(pending)
    yield* llm.stream()
  }}
  assert.equal(await runNight(model,cfg,io),'storage_error')
  const run = await state()
  assert.deepEqual(run.error,{stage:'save',code:'ENOENT'})
  assert.equal(run.results[0].status,'FAILED')
  assert.equal(run.saved,0)
  assert.equal(await runNight(model,cfg,io),'claimed')
  assert.equal(llm.stream.mock.callCount(),1)
})

// Fail the atomic metadata rename without deleting the existing claim.
for (const stage of ['checkpoint','finalize','persistent']) test('metadata write failure at '+stage,async t=>{
  const {path,io,state,llm} = await fixture(t)
  const rename = fs.rename
  const firstFailure = stage==='checkpoint' ? 1 : 2
  let n = 0
  const warn = t.mock.method(console,'warn',()=>{})
  const mock = t.mock.method(fs,'rename',async (from,to)=>{
    if (to===path) n++
    if (to===path && (n===firstFailure || (stage==='persistent' && n>firstFailure)))
      throw Object.assign(new Error(secret),{code:'ENOSPC',path})
    return rename(from,to)
  })
  syncBuiltinESMExports()
  try {
    assert.equal(await runNight(llm,cfg,io),'storage_error')
    const run = await state()
    if (stage==='persistent') {
      assert.equal(run.status,'running')
      assert.deepEqual(warn.mock.calls.map(c=>c.arguments),[['[ruriko-dreaming]',day,'finalize','ENOSPC','运行记录写入失败','ENOSPC']])
    } else {
      assert.deepEqual(run.error,{stage,code:'ENOSPC'})
      assert.equal(run.status,'storage_error')
      assert.equal(run.attempted,stage==='checkpoint' ? 0 : 1)
      assert.equal(run.saved,run.attempted)
      assert.equal(warn.mock.callCount(),0)
    }
    assert.equal(await runNight(llm,cfg,io),'claimed')
    assert.equal(llm.stream.mock.callCount(),stage==='checkpoint' ? 0 : 1)
  } finally {
    mock.mock.restore()
    syncBuiltinESMExports()
  }
})
