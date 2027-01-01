import test from 'node:test'
import assert from 'node:assert/strict'
import { accepts, naturalBridge } from '../lib/natural.js'
import { offerLabel } from '../lib/morning.js'

const user = content=>({id:'user-1',role:'user',source:{kind:'user'},content})
const at = time=>new Date('2027-01-01T'+time+':00+08:00')
const sid='private-room'
const sample={revision:'v1',messages:['蓝色合成器飞起来了。','梦里它会飞呀。','飞去哪儿？','落到钢琴上啦。','PRIVATE_OMIT','不能转发。']
  .map((content,i)=>({role:i%2?'assistant':'user',content})),scene:{brief:'PRIVATE_SCENE'}}
function setup() {
  const cfg={enabled:true,morningEnabled:true,at:'02:30',morningAt:'08:35',morningMode:'natural',
    morningChance:25,morningApprovedOnly:false,morningSessionId:sid,timeZone:'Asia/Shanghai'}
  const dream={night:'2027-01-01',sample,personaHash:'PRIVATE_PERSONA'}
  const io={now:at('08:36'),reads:0,dream}
  const session={id:sid,header:{}}
  const {capture,preStep,reset}=naturalBridge({
    current:()=>cfg, currentDream:async()=>{io.reads++;return io.dream}, clock:()=>io.now,
    createUserMessage:m=>({...m,id:'fixture',role:'user'}),
  })
  function invite({target=session,source='plugin:dsh-proactive',label=offerLabel(cfg,dream),
    text='昨晚我做了个梦，想听我讲讲吗？',end='completed',interrupted=false}={}) {
    const emit=(type,data)=>capture(target,{type,data})
    emit('turn/start',{})
    emit('user/message',{source:{kind:source,form:'notice'},content:[
      {type:'text',text:'[dsh-proactive wake decl_1234567890abcdef once cold]\n'+label},
    ]})
    if (interrupted) emit('user/message',user('另一件事'))
    emit('assistant/message',{message:{content:[{type:'text',text}]}})
    emit('turn/end',{reason:{kind:end}})
  }
  async function reply(text='好呀',{target=session,step=1,messages=[user(text)],accepted=messages,kind='enter'}={}) {
    const result={kind,messages:accepted}
    return (await preStep({agent:{session:target},messages,step},async()=>result)).messages
  }
  return {cfg,dream,io,session,invite,reply,reset}
}

test('accepts short private text only, never a quoted approval, group source or mixed intent',()=>{
  for(const text of ['好呀！','好呀，讲讲。','讲讲','想听','我想听！','说来听听','梦见啥了？','你梦到了什么','嗯嗯','当然想听呀～',
    '<dsh_im_source>{"conversationType":"private"}</dsh_im_source>\n\n<dsh_im_reply_to>其他话</dsh_im_reply_to>\n\n好呀'])
    assert.ok(accepts(user(text)),text)
  for(const text of ['','早上好','不想听','好呀，先别说','好呀不用了','帮我查一下','早安','“好呀”','想听，但不是现在',
    '<dsh_im_reply_to>好呀</dsh_im_reply_to>','<dsh_im_source>{"conversationType":"group"}</dsh_im_source>\n\n好呀'])
    assert.ok(!accepts(user(text)),text)
  assert.equal(accepts(user([{type:'text',text:'好呀'},{type:'image'}])),false)
  assert.equal(accepts({...user('好呀'),source:{kind:'plugin:other'}}),false)
})

test('attach one bounded dream notice after a matching invitation; never spill to other sessions',async()=>{
  const f=setup()
  f.invite()
  assert.equal((await f.reply('讲讲',{target:{id:'elsewhere'}})).length,1)
  assert.equal(f.io.reads,0)
  const rows=await f.reply('好呀，讲讲。')
  assert.equal(rows.length,2)
  assert.equal(rows[0].source.kind,'plugin:ruriko-dreaming')
  assert.equal(rows[0].source.form,'notice')
  assert.match(rows[0].content[0].text,/蓝色合成器/)
  assert.match(rows[0].content[0].text,/梦里/)
  assert.doesNotMatch(JSON.stringify(rows),/PRIVATE|不能转发/)
  assert.deepEqual(rows[1],user('好呀，讲讲。'))
  assert.equal((await f.reply()).length,1)
  assert.equal(f.io.reads,1)
})

test('missed, silent, forged, interrupted, cancelled and group wakes do not grant context',async()=>{
  for (const opt of [{text:''},{text:'来梦境日记听我讲讲梦'},{source:'user'},{source:'plugin:other'},
    {interrupted:true},{end:'blocked'},{target:{id:'other'}},{target:{id:sid,header:{origin:'subagent'}}}]) {
    const f=setup()
    f.invite(opt)
    assert.equal((await f.reply()).length,1)
    assert.equal(f.io.reads,0)
  }
  for (const when of ['08:34','08:55','22:30']) {
    const f=setup()
    f.io.now=at(when)
    f.invite()
    assert.equal((await f.reply()).length,1)
  }
})

test('consume the invitation once on an unrelated reply or rejection, even with rewritten IM context',async()=>{
  for (const opt of [{accepted:[user('拒绝')]},{messages:[user('不要')]},{kind:'reject'},
      {messages:[user('先聊别的')]},{accepted:[{...user('好呀'),id:'other'}]}]) {
    const f=setup()
    f.invite()
    await f.reply('好呀',opt)
    assert.equal((await f.reply()).length,1)
    assert.equal(f.io.reads,0)
  }
  const f=setup()
  f.invite()
  const raw=user('<dsh_im_reply_to>你说什么？</dsh_im_reply_to>\n\n好呀')
  const context={id:'quote',source:{kind:'plugin:dsh-im'},content:'你说什么？'}
  const rows=await f.reply('好呀',{messages:[raw],accepted:[context,user('好呀')]})
  assert.equal(rows.length,3)
  assert.deepEqual(rows.slice(1),[context,user('好呀')])
})

test('a changed sample, pause, new day, reset, or host rejection closes access',async()=>{
  for (const switchState of [
    f=>{f.io.dream=null},f=>{f.cfg.enabled=false},f=>{f.cfg.morningMode='journal'},
    f=>{f.io.dream={...f.dream,sample:{...sample,revision:'another'}}},
    f=>{f.io.now=new Date('2027-01-02T01:00:00+08:00')}, f=>f.reset(),
  ]) {
    const f=setup()
    f.invite()
    switchState(f)
    assert.deepEqual(await f.reply(),[user('好呀')])
  }
})
