import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { chatService } from '../lib/chat.js'

const open = {action:'open'}
const say = (id,text='可我现实里还没买呀。') => ({action:'say',id,text})
const close = id => ({action:'close',id})
const opening = '昨晚我梦见你抱着一台会咕噜叫的合成器。'
const followup = '那就让它暂时留在梦里吧。'

function fixture(t) {
  const cfg = {enabled:true,journalChatEnabled:true,provider:'mock',model:'test',maxTokens:1024,nightly:2,
    persona:'温和而好奇的瑠璃子，只用于测试的专属材料。',remeMode:'themes',remeSessionIds:['PRIVATE_SESSION']}
  const messages = ['我买了一台合成器。','有声音吗？','它会咕噜叫。','那它喜欢吃什么呀？']
    .map((content,i)=>({role:i%2?'assistant':'user',content}))
  const sample = {id:'dream-2027-01-01-1',revision:'first',review:'pending',messages,
    inspiration:{source:'reme',mode:'themes',date:'PRIVATE_DAY'},scene:{brief:'PRIVATE_BRIEF'}}
  const f = {cfg,sample,requests:[],dream:{night:'2027-01-01',sample,personaHash:createHash('sha256').update(cfg.persona).digest('hex')}}
  const llm = {async *stream(req) {
    f.requests.push(req)
    yield {type:'reasoning-delta',text:'PRIVATE_TRACE'}
    yield {type:'text-delta',text:f.respond ? await f.respond(req) : f.requests.length === 1 ? opening : followup}
    yield {type:'finish',reason:{kind:'stop'}}
  }}
  const service = chatService({llm,current:()=>cfg,currentDream:async()=>f.dream,findEntry:()=>assert.fail()})
  t.after(service.dispose)
  return Object.assign(f,service)
}

test('dream chat separates synthetic speech from the owner and sends only the selected dialogue to the model',async t=>{
  const f = fixture(t)
  const first = await f.chat(open)
  assert.deepEqual(first,{id:first.id,reply:opening,remaining:5})
  const next = await f.chat(say(first.id))
  assert.deepEqual(next,{id:first.id,reply:followup,remaining:4})
  assert.equal(f.requests.length,2)
  for (const req of f.requests) {
    assert.equal(req.purpose,'ruriko-dreaming')
    assert.equal(req.messages.length,1)
    assert.match(req.system,/虚构/)
    assert.doesNotMatch(JSON.stringify(req),/PRIVATE/)
    for (const name of ['tools','sessionId','agent','conversation']) assert.equal(name in req,false)
  }
  const data = f.requests.map(req=>JSON.parse(req.messages[0].content[0].text))
  assert.deepEqual(data[0],{人物材料:f.cfg.persona,昨夜梦境:f.sample.messages,醒后对话:[]})
  assert.deepEqual(data[1].醒后对话,[{role:'assistant',content:opening},{role:'user',content:say().text}])
  for (let remaining=3;remaining>=0;remaining--) assert.equal((await f.chat(say(first.id))).remaining,remaining)
  await assert.rejects(f.chat(say(first.id)),{code:'CHAT_EXPIRED'})
  assert.equal(f.requests.length,6)
})

test('unknown actions, arbitrary samples, client histories and sensitive or oversized inputs cannot trigger a call',async t=>{
  const f = fixture(t)
  for (const input of [null,{},close(''),{action:'read'},{...open,night:'2027-01-01'}])
    await assert.rejects(f.chat(input),{code:'BAD_REQUEST'})
  const {id} = await f.chat(open)
  for (const input of [say(id,' '),say(id,'x'.repeat(401)),say(id,'token=TEST'),say(id,{}),{...say(id),turns:[]}])
    await assert.rejects(f.chat(input),{code:'BAD_REQUEST'})
  await assert.rejects(f.chat(say(id+'x')),{code:'CHAT_EXPIRED'})
  assert.equal(f.requests.length,1)
})

test('reopening replaces the previous room, late close cannot cancel it, and expiration is fixed at 20 minutes',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout']})
  const f = fixture(t)
  const old = await f.chat(open)
  const {id} = await f.chat(open)
  assert.notEqual(id,old.id)
  await f.chat(close(old.id))
  await assert.rejects(f.chat(say(old.id)),{code:'CHAT_EXPIRED'})
  t.mock.timers.tick(19*60*1000)
  await f.chat(say(id))
  t.mock.timers.tick(60*1000)
  await assert.rejects(f.chat(say(id)),{code:'CHAT_EXPIRED'})
  assert.equal(f.requests.length,3)
})

test('pauses, unavailable dreams, rejected samples, summaries and changed cards fail closed',async t=>{
  for (const change of [f=>f.cfg.enabled=false, f=>f.cfg.journalChatEnabled=false,
    f=>f.dream=null, f=>f.sample.review='rejected', f=>f.sample.inspiration.mode='summary']) {
    const f = fixture(t)
    change(f)
    await assert.rejects(f.chat(open),{code:'CHAT_EXPIRED'})
    assert.equal(f.requests.length,0)
  }
  const f = fixture(t)
  f.cfg.persona = '另一位角色'
  await assert.rejects(f.chat(open),{code:'NO_CARD'})
  assert.equal(f.requests.length,0)
})

test('a changed provider or review prevents transferring chat history or returning an obsolete answer',async t=>{
  const f = fixture(t)
  const {id} = await f.chat(open)
  f.cfg.provider = 'another'
  await assert.rejects(f.chat(say(id)),{code:'CONFLICT'})
  assert.equal(f.requests.length,1)
  f.respond = ()=>{ f.sample.revision='second'; return opening }
  await assert.rejects(f.chat(open),{code:'CONFLICT'})
})

test('bad output and gateway failures stay private, failed turns never enter history',async t=>{
  const f = fixture(t)
  const {id} = await f.chat(open)
  for (const result of [()=>f.cfg.persona,()=>'<think>private</think>',()=>{throw Error('PRIVATE_GATEWAY')}]) {
    f.respond = result
    await assert.rejects(f.chat(say(id,'PRIVATE_RETRY')), {message:'CHAT_FAILED',code:'CHAT_FAILED'})
  }
  f.respond = ()=>followup
  assert.equal((await f.chat(say(id))).remaining,4)
  assert.doesNotMatch(JSON.stringify(f.requests.at(-1)),/PRIVATE_RETRY/)
})

test('only one call at a time and close or disposal cancels in-flight generation',async t=>{
  for (const dispose of [false,true]) {
    const f = fixture(t)
    const {id} = await f.chat(open)
    const started = Promise.withResolvers()
    f.respond = ({signal})=>new Promise(resolve=>{
      started.resolve(signal)
      signal.addEventListener('abort',()=>resolve('PRIVATE_CANCELLED'),{once:true})
    })
    const reply = f.chat(say(id))
    const signal = await started.promise
    await assert.rejects(f.chat(say(id)),{code:'CHAT_BUSY'})
    await assert.rejects(f.chat(open),{code:'CHAT_BUSY'})
    if (dispose) f.dispose()
    else assert.deepEqual(await f.chat(close(id)),{closed:true})
    assert.equal(signal.aborted,true)
    await assert.rejects(reply,{code:'CHAT_EXPIRED'})
    assert.equal(f.requests.length,2)
  }
})
