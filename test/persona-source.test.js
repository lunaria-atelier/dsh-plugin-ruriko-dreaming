import test from 'node:test'
import assert from 'node:assert/strict'
import { link, mkdir, mkdtemp, readFile, realpath, rm, symlink, truncate, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'
import { parsePersonaSource, readPersonaSource } from '../lib/persona-source.js'

const id = 'dsh-0123456789abcdef01234567'
const name = id+'.jsonl'
const now = new Date('2027-01-01T08:00:00Z')
const source = {message:'PERSONA_SOURCE'}, limit = {message:'PERSONA_LIMIT'}
const row = (seq,text,extra={}) => ({
  id:'dsh-0123456789ab-'+seq,role:'user',name:'user',metadata:{},usage:null,created_at:'2027-01-01T07:00:00Z',
  content:[{type:'text',text,id:'test-id',created_at:'2027-01-01T07:00:00Z'}],...extra,
})
const dump = rows => rows.map(r=>JSON.stringify(r)).join('\r\n')+'\r\n'
const parse = rows => parsePersonaSource([{name,text:dump(rows)}],{now})

test('only selected DSH user events with one standalone text block contribute to style',()=>{
  const rows = [
    row(1,'诶，我有个想法（'), row(1,'repeat ID'), row(2,'  诶，我有个想法（ '),
    row('7abefed77a99','哈哈哈哈草（x'), row(3,'assistant',{role:'assistant'}),
    row(4,'missing name',{name:undefined}), row(5,'synthetic',{source:'synthetic'}),
    row(6,'unrelated',{id:'dsh-0123456789aa-6'}),
    row(7,'fiction',{metadata:{type:'fictional_dream'}}),
    row(8,'tool',{content:[{type:'tool_result',text:'hidden'}]}),
    row(9,'mixed',{content:[{type:'text',text:'private'},{type:'data'}]}),
    {source:'synthetic',messages:[row(10,'imaginary')]}, {role:'user',content:'training'},
  ]
  assert.deepEqual(parse(rows),['诶，我有个想法（','哈哈哈哈草（x'])
})

test('Discord transport metadata and quoted replies are stripped, known groups and sender changes fail closed',()=>{
  const prefix = data=>'<dsh_im_source>'+JSON.stringify(data)+'</dsh_im_source>\n'
  const dm = prefix({senderId:'PRIVATE',conversationType:'direct'})
  const hidden = '<dsh_im_source_guidance>SECRET</dsh_im_source_guidance>\n<dsh_im_context>不是我的话</dsh_im_context>\n'+
    '<dsh_im_reply_to>别人写的文字</dsh_im_reply_to>\n<dsh_im_context>省略'.padEnd(1350,'。')+'</dsh_im_context>\n'
  assert.deepEqual(parse([row(1,dm+hidden+'看到了吗（'),row(2,prefix({senderId:'PRIVATE'})+'嘿嘿'),
    row(3,'<dsh_im_reply_to>unclosed'),row(4,'<dsh_im_source>bad</dsh_im_source>ignored')]),['看到了吗（','嘿嘿'])
  for (const data of [{conversationType:'group'},{chatType:'thread'},{senderId:'ANOTHER'}])
    assert.throws(()=>parse([row(1,dm+'你好'),row(2,prefix(data)+'不应该读到')]),source)
})

test('rolling interval uses only valid absolute event times, never file mtime or a guessed day',()=>{
  const times = ['2026-12-02T16:00:00+08:00','2027-01-01T08:00:00.000Z','2026-12-02T07:59:59Z',
    '2027-01-01T08:00:01Z','2026-12-32T00:00:00Z','2026-12-22T08:30:00',null,undefined,'bad']
  const text = dump(times.map((created_at,i)=>row(i,'时刻'+i,{created_at})))
  assert.deepEqual(parsePersonaSource([{name,text}],{now}),['时刻0','时刻1'])
  assert.deepEqual(parsePersonaSource([{name,text}],{now,days:1}),['时刻1'])
  for (const days of [0,366,1.5,'30']) assert.throws(()=>parsePersonaSource([{name,text}],{now,days}),source)
})

test('pastes, quoted conversations, logs, dream transcripts, addresses and secrets are dropped',()=>{
  const lines=['普通的两行\n嘿嘿','听听看\n> 不属于我的话','他转发自某人','某人说：“引用”',
    '[INFO] user=private','2027-01-01 12:21:00 error','\x60\x60\x60js\nsecret\n\x60\x60\x60','你看\n瑠璃子：晚安',
    'sk-abc1234567890','fictional_dream 夜景','我梦见去看星星','https://example.org','hello@example.org',
    '<@333> hi','C:\\Users\\tester','/Users/person/a','x'.repeat(1025)]
  assert.deepEqual(parse(lines.map((s,i)=>row(i,s))),[lines[0]])
})

test('phone uploads require exact unique filenames and bounded UTF-8 input with fixed failures',()=>{
  const text=dump([row(1,'你好')])
  for (const invalid of [null,[],[{}],[{name,text},{name,text}],[{name,text:'PRIVATE_JSON'}],
    [{name,text:'\ud800'}],...[id,'../'+name,'D'+name.slice(1),name+'\n','2027-01-01.jsonl'].map(name=>[{name,text}])])
    assert.throws(()=>parsePersonaSource(invalid,{now}),source)
  for (const invalid of [Array(33).fill({name,text}),[{name,text:'{}\n'.repeat(50001)}],
    [{name,text:'界'.repeat(3*1024*1024)}]]) assert.throws(()=>parsePersonaSource(invalid,{now}),limit)
})

async function fixture(t) {
  const root=await realpath(await mkdtemp(join(tmpdir(),'persona-source-')))
  t.after(()=>rm(root,{recursive:true,force:true}))
  const dir=join(root,'dialog')
  await mkdir(dir)
  const path=join(dir,name)
  const content=dump([row(1,'这里是合成样本（')])
  await writeFile(path,content)
  return {root,dir,path,content,read:options=>readPersonaSource({dir,ids:[id],now,...options})}
}

test('local import reads the selected file only, preserves bytes and suppresses all path and parser errors',async t=>{
  const {dir,path,content,read}=await fixture(t)
  await writeFile(join(dir,'dsh-'+'b'.repeat(24)+'.jsonl'),'PRIVATE_UNSELECTED')
  assert.deepEqual(await read(),['这里是合成样本（'])
  assert.equal(await readFile(path,'utf8'),content)
  for (const ids of [[],undefined,[id,id],['*'],['../'+id],['dsh-'+'c'.repeat(24)]])
    await assert.rejects(read({ids}),source)
  for (const folder of ['relative',dir+'/../dialog']) await assert.rejects(read({dir:folder}),source)
  await writeFile(path,Buffer.from([0xff]))
  await assert.rejects(read(),source)
  await writeFile(path,'PRIVATE_PARSE')
  await assert.rejects(read(),source)
  await truncate(path,8*1024*1024+1)
  await assert.rejects(read(),limit)
})

test('source refuses hardlinks, symlink files, symlink ancestors and directories', {skip:process.platform==='win32'},async t=>{
  const {root,path,read}=await fixture(t)
  const alt=join(root,'alt')
  await symlink(root,alt)
  await assert.rejects(read({dir:join(alt,'dialog')}),source)
  const other=join(root,'other')
  await link(path,other)
  await assert.rejects(read(),source)
  await rm(path)
  await symlink(other,path)
  await assert.rejects(read(),source)
  await rm(path)
  await mkdir(path)
  await assert.rejects(read(),source)
})

const dist=process.env.DREAM_TEST_REME_DIST
test('official ReMe DSH adapter emits supported user IDs, roles and absolute timestamps',{skip:!dist},async()=>{
  const {captureMessage,remeSessionId}=await import(pathToFileURL(join(dist,'messages.js')))
  const session='local-test'
  const input={time:+now,seq:45,type:'user/message',data:{content:'诶，今天有空吗（',source:{kind:'user'}}}
  const text=dump([captureMessage(input,session),captureMessage({...input,seq:undefined},session)])
  assert.deepEqual(parsePersonaSource([{name:remeSessionId(session)+'.jsonl',text}],{now}),[input.data.content])
})
