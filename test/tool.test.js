import assert from 'node:assert/strict'
import { test } from 'node:test'
import { activeBindings, installRecall } from '../lib/tool.js'
import { recallDefaults } from '../lib/recall.js'

function user(text='速速展开，让我也乐一哈（') {
  return {id:'user-1',role:'user',source:{kind:'user'},content:[{type:'text',text}]}
}
const envelope = (type='private') => '<dsh_im_source>'+JSON.stringify({conversationType:type})+'</dsh_im_source>\n'
const denied = async promise => assert.doesNotMatch(await promise,/fictional_dream|合成器|PRIVATE/)

function setup() {
  const cfg = {...recallDefaults,enabled:true,recallEnabled:true,recallPreset:'chat',recallSessionId:'test-pair',
    at:'02:30',timeZone:'Asia/Shanghai'}
  const session = {id:'test-pair',header:{agentPreset:'stale',cwd:'PRIVATE'}}
  const io = {reads:0, revision:'PRIVATE-revision', preset:'chat', off:0}
  const sample = {revision:io.revision, scene:{brief:'PRIVATE'}, teacher:{model:'PRIVATE'},
    messages:['蓝色合成器','🎹'.repeat(180)+'PRIVATE','梦里的事','很有趣','PRIVATE'].map((content,i) =>
      ({role:i%2 ? 'assistant':'user',content,other:'PRIVATE'}))}
  const agent = {session,ctx:{
    get:key=>key==='agentPresets' && {composedPreset:ctx=>ctx===agent.ctx?io.preset:null},
    tools:{register(tool) {
      if (io.fail) throw new Error('PRIVATE')
      assert.equal(io.tool,undefined)
      io.tool=tool
      return ()=>{ io.off++; delete io.tool }
    }},
  }}
  const registry = {list:()=>[agent]}
  const handlers = {}
  const ctx = {
    on:(key,fn)=>{handlers[key]=fn},get:key=>key==='agents' && registry,
    effect:fn=>{io.dispose=fn()},
  }
  installRecall(ctx,{current:()=>cfg,eligible:()=>io.revision,currentDream:async()=>{
    io.reads++
    await io.pause?.promise
    if (io.error) throw new Error('PRIVATE')
    return io.missing ? null : {night:'2027-01-01',sample,personaHash:'PRIVATE'}
  }})
  const emit=(type,data={})=>handlers['session/event'](session,{type,data})
  const claim=(message=user(),turn=1)=>handlers['agent/inbox/claimed']({agent,message,turn})
  const admit=(message=user(),turn=1)=>{claim(message,turn);emit('user/message',message)}
  const controller=new AbortController()
  const exec = {agent,signal:controller.signal}
  return {agent,cfg,ctx,session,sample,io,registry,claim,emit,admit,exec,controller,
    disposeAgent:()=>handlers['agent/disposed']({agent})}
}

test('mount a no-input tool for an ordinary turn, send only the bounded fictional excerpt on request',async()=>{
  const f=setup()
  f.admit(user('欸……今天弹琴去了！'))
  const tool=f.io.tool
  assert.equal(tool.name,'ruriko_recall_dream')
  assert.deepEqual(tool.parameters,{type:'object',properties:{},additionalProperties:false})
  assert.doesNotMatch(JSON.stringify(tool),/合成器|PRIVATE|test-pair/)
  assert.equal(f.io.reads,0)
  const result=await tool.execute({},f.exec)
  assert.equal(f.io.reads,1)
  assert.match(result,/fictional_dream/)
  assert.match(result,/虚构/)
  assert.match(result,/蓝色合成器/)
  assert.doesNotMatch(result,/PRIVATE|test-pair/)
  assert.equal(Array.from(result).filter(c=>c==='🎹').length,180)
  assert.deepEqual(tool.output.render({},result),[{type:'text',text:result}])
  f.emit('turn/end')
  assert.equal(f.io.tool,undefined)
  assert.equal(f.io.off,1)
  f.admit(user(),2)
  await denied(tool.execute({},f.exec))
  assert.match(await f.io.tool.execute({},f.exec),/fictional_dream/)
})

test('admit ordinary text and direct IM metadata without any intent or consent pattern matching',()=>{
  for (const text of ['不想听','昨晚睡得怎么样','今天帮我看看 dsh_im_source 的日志','嘴瓢了'.repeat(100),
    envelope('dm')+'<dsh_im_reply_to>你说啥？</dsh_im_reply_to>\n好耶']) {
    const f=setup()
    f.admit(user(text))
    assert.ok(f.io.tool)
    assert.equal(f.io.reads,0)
  }
})

test('scope and eligibility are mandatory, independent of the stored initial preset',()=>{
  for (const change of [
    f=>f.cfg.enabled=false, f=>f.cfg.recallEnabled=false, f=>f.cfg.recallSessionId='different',
    f=>f.cfg.recallPreset='stale', f=>f.io.preset='dev', f=>f.io.preset=undefined,
    f=>f.session.header.origin='subagent', f=>f.session.header.delegationDepth=1,
    f=>f.session.header.conversationType='group', f=>f.io.revision=null, f=>f.io.fail=true,
  ]) {
    const f=setup()
    change(f)
    f.admit()
    assert.equal(f.io.tool,undefined)
    assert.equal(f.io.reads,0)
  }
})

test('reject wakeups, invalid or non-private envelopes and mixed claims in either order',()=>{
  for (const bad of [
    {...user(),source:{kind:'plugin:dsh-proactive',form:'notice'}},
    {...user(),source:{kind:'user',conversationType:'group'}},
    {...user(),source:{kind:'user',form:'relay'}}, {...user(),role:'assistant'},
    user(envelope('group')+'好呀'),user(envelope('channel')+'好呀'),
    user('<dsh_im_source>{}</dsh_im_source>好呀'),user('<dsh_im_source>broken</dsh_im_source>好呀'),
    user('<dsh_im_unknown>好呀'),user(envelope()+envelope('group')+'好呀'),user('好呀'+envelope('group')),
    user('<dsh_im_context>你好</dsh_im_context>好呀'),user(''),
  ]) {
    for (const messages of [[bad,user()],[user(),bad]]) {
      const f=setup()
      for (const m of messages) f.claim(m)
      assert.equal(f.io.tool,undefined)
      assert.equal(f.io.reads,0)
    }
  }
})

test('rewritten, unadmitted and cancelled inputs cannot disclose a sample',async()=>{
  const f=setup()
  f.claim()
  const tool=f.io.tool
  await denied(tool.execute({},f.exec))
  f.emit('user/message',{...user(),id:'replaced'})
  await denied(tool.execute({},f.exec))
  f.emit('user/message',user(envelope('group')+'晚安'))
  f.emit('user/message',user())
  await denied(tool.execute({},f.exec))
  assert.equal(f.io.reads,0)
})

test('reject invalid calls before archive access, and suppress missing, unreadable or changed samples',async()=>{
  const f=setup()
  f.admit()
  const tool=f.io.tool
  for (const args of [[],null,'',false,{path:'other'},{date:'2026-11-12'},{sessionId:'other'}])
    await denied(tool.execute(args,f.exec))
  await denied(tool.execute({},{...f.exec,agent:{...f.agent}}))
  assert.equal(f.io.reads,0)
  f.io.missing=true
  await denied(tool.execute({},f.exec))
  f.io.missing=false
  f.sample.revision='different'
  await denied(tool.execute({},f.exec))
  f.io.error=true
  await denied(tool.execute({},f.exec))
})

test('recheck live grant, revocation and turn identity after archive I/O',async()=>{
  for (const change of [
    f=>f.cfg.enabled=false,f=>f.cfg.recallEnabled=false,f=>f.cfg.recallApprovedOnly=true,
    f=>f.cfg.recallSessionId='elsewhere',f=>f.cfg.at='20:10',f=>f.io.preset='ruriko-dev',
    f=>f.io.revision=null,f=>f.controller.abort(),f=>f.emit('turn/end'),f=>f.emit('turn/start'),
    f=>f.io.dispose(),f=>f.disposeAgent(),f=>f.claim({...user(),source:{kind:'other'}}),
  ]) {
    const f=setup()
    f.admit()
    f.io.pause=Promise.withResolvers()
    const pending=f.io.tool.execute({},f.exec)
    assert.equal(f.io.reads,1)
    change(f)
    f.io.pause.resolve()
    await denied(pending)
    f.emit('turn/end')
    assert.equal(f.io.off,1)
  }
})

test('owner suggestions are limited to live root IDs and composed preset IDs',()=>{
  const f=setup()
  const child={...f.agent,session:{id:'child',header:{origin:'subagent'}}}
  const group={...f.agent,session:{id:'group',header:{conversationType:'group'}}}
  const invalid={...f.agent,session:{id:'sk-PRIVATE',header:{}}}
  f.registry.list=()=>[child,group,invalid,f.agent]
  assert.deepEqual(activeBindings(f.ctx),[{sessionId:'test-pair',preset:'chat'}])
  f.registry.roots=()=>[]
  assert.deepEqual(activeBindings(f.ctx),[])
  assert.deepEqual(activeBindings({}),[])
})

function discord(f,chatType='dm') {
  const get = f.agent.ctx.get
  const route = {channel:'discord',botId:'test-bot',chatType,conversationKey:'direct:PRIVATE_CHANNEL'}
  f.agent.ctx.get=key=>key==='dshIm'?{
    describeConversationSync:id=>id===f.session.id ? route : null,
  }:get(key)
  return route
}

test('same active preset admits a new DM but never reuses a call or tool across sessions', async()=>{
  const f=setup()
  f.cfg.recallSessionId=''
  discord(f)
  f.admit()
  const previous=f.io.tool
  assert.match(await previous.execute({},f.exec),/fictional_dream/)
  f.emit('turn/end')
  f.session.id='session-after-new'
  const metadata='<dsh_im_source>{"senderId":"PRIVATE_SENDER"}</dsh_im_source>\n'
  f.claim(user(metadata+'昨晚梦到了啥？'),2)
  f.emit('user/message',{role:'user',source:{kind:'plugin:dsh-im'},content:metadata})
  f.emit('user/message',user('昨晚梦到了啥？'))
  assert.notEqual(previous,f.io.tool)
  await denied(previous.execute({},f.exec))
  const result=await f.io.tool.execute({},f.exec)
  assert.match(result,/fictional_dream/)
  assert.doesNotMatch(result,/PRIVATE|test-bot|session-after-new/)
  f.emit('turn/end')
  f.io.preset='dev'
  f.admit(user(),3)
  assert.equal(f.io.tool,undefined)
})

test('preset-only still verifies DM, root, user and effective preset, including unmarked group inputs',async()=>{
  for (const change of [
    f=>discord(f,'group'),f=>discord(f,'thread'),f=>discord(f,null),
    f=>f.io.preset=undefined, f=>f.session.header.origin='subagent',
    f=>f.cfg.recallPreset='', f=>f.cfg.recallSessionId=null, f=>f.cfg.recallSessionId=' ',
    f=>f.session.header.conversationType='group',f=>f.session.id='',
  ]) {
    const f=setup()
    f.cfg.recallSessionId=''
    change(f)
    f.admit(user(envelope('direct')+'早'))
    assert.equal(f.io.tool,undefined)
    assert.equal(f.io.reads,0)
  }
  const f=setup()
  f.cfg.recallSessionId=''
  const route=discord(f,'group')
  assert.deepEqual(activeBindings(f.ctx),[])
  f.admit()
  assert.equal(f.io.tool,undefined)
  f.emit('turn/end')
  route.chatType='dm'
  f.admit(user(envelope('group')+'你好'),2)
  assert.equal(f.io.tool,undefined)
  f.emit('turn/end')
  f.admit(user('<dsh_im_reply_to>刚才说什么？</dsh_im_reply_to>\n讲讲呗'),3)
  assert.match(await f.io.tool.execute({},f.exec),/fictional_dream/)
  f.emit('turn/end')
  f.admit({...user(),source:{kind:'plugin:dsh-proactive',form:'notice'}},4)
  assert.equal(f.io.tool,undefined)
})

test('preset-only tickets expire across IM remaps, a changed session or a new pin, even mid-read',async()=>{
  for (const change of [
    (f,r)=>r.chatType='group',(f,r)=>r.conversationKey='direct:someone-else',
    f=>f.session.id='session-new',f=>f.cfg.recallSessionId=f.session.id,
    f=>f.agent.ctx.get=key=>key==='agentPresets' ? {composedPreset:()=>f.io.preset} : undefined,
  ]) {
    const f=setup()
    f.cfg.recallSessionId=''
    const route=discord(f)
    f.admit()
    f.io.pause=Promise.withResolvers()
    const pending=f.io.tool.execute({},f.exec)
    assert.equal(f.io.reads,1)
    change(f,route)
    f.io.pause.resolve()
    await denied(pending)
  }
})
