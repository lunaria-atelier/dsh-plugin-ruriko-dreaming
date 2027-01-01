import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, symlink, mkdir, lstat, writeFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { runNight } from '../lib/night.js'
import { readNight,setReview } from '../lib/journal.js'
import { calendar,currentMorning,reconcileMorning } from '../lib/morning.js'

const cfg = {enabled:true,provider:'mock',model:'fixture',nightly:1,maxTokens:1024,persona:'用于测试的独立人物摘录',
  personaSource:'manual',at:'02:30',timeZone:'Asia/Shanghai',morningAt:'08:35',morningChance:25,morningEnabled:true}
const day = '2027-01-01'
const at = h => new Date(day+'T'+h+':00+08:00')
const messages=['飞船卖完了。','那明天坐云朵去吧。','云朵要买票吗？','两块彩虹糖就够啦。']
  .map((content,i)=>({role:i%2?'assistant':'user',content}))
const llm={async *stream() {
  yield {type:'text-delta',text:JSON.stringify({messages})}
  yield {type:'finish',reason:{kind:'stop'}}
}}
async function fixture(t,withDream=true) {
  const root=await mkdtemp(join(tmpdir(),'ruriko-morning-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  if (withDream) assert.equal(await runNight(llm,cfg,{root,now:at('02:31')}),'complete')
  return {root,now:at('04:35'),draw:()=>17}
}
const schedule = async io=>JSON.parse(await readFile(join(io.root,'morning','schedule.json'),'utf8')).entries

test('no file for default-off installs, no wake on empty night or previous archive',async t=>{
  const io=await fixture(t,false)
  assert.equal((await reconcileMorning({...cfg,morningEnabled:false},io)).state,'off')
  assert.deepEqual(await readdir(io.root),[])
  assert.equal((await reconcileMorning(cfg,io)).state,'waiting')
  assert.deepEqual(await schedule(io),[])
  await runNight(llm,cfg,{root:io.root,now:at('02:31')})
  assert.equal((await reconcileMorning(cfg,{...io,now:new Date('2027-01-02T04:00:00+08:00')})).state,'waiting')
  assert.deepEqual(await schedule(io),[])
})

test('one draw, no second invitation after time edits, no text in handoff',async t=>{
  const io=await fixture(t)
  const first=await reconcileMorning(cfg,io)
  assert.equal(first.state,'scheduled')
  const file=await lstat(first.path)
  if(process.platform!=='win32') assert.equal(file.mode & 0o777,0o600)
  const [item]=await schedule(io)
  assert.deepEqual(Object.keys(item).sort(),['at','id','prompt','respect_quiet_hours','time_zone'])
  assert.equal(item.at,'2027-01-01T00:35:00.000Z')
  assert.match(item.prompt,/昨晚做了个梦/)
  assert.doesNotMatch(JSON.stringify(item),/飞船|云朵|彩虹|人物摘录|fixture|mock/)
  io.draw=()=>assert.fail('second draw')
  await reconcileMorning(cfg,io)
  assert.equal((await lstat(first.path)).ino,file.ino)
  await reconcileMorning({...cfg,enabled:false},io)
  assert.deepEqual(await schedule(io),[])
  await reconcileMorning(cfg,io)
  assert.deepEqual(await schedule(io),[item])
  io.now=at('08:36')
  assert.equal((await reconcileMorning(cfg,io)).available,true)
  assert.equal((await currentMorning(cfg,io)).sample.id,'dream-2027-01-01-1')
  await reconcileMorning({...cfg,morningAt:'10:00'},io)
  assert.deepEqual(await schedule(io),[])
  assert.equal((await reconcileMorning(cfg,{...io,now:at('11:25')})).state,'today')
  assert.deepEqual(await schedule(io),[])
})

test('probability is stable across restarts, manual storytelling works after a missed or skipped wake',async t=>{
  const io=await fixture(t)
  assert.equal(await currentMorning(cfg,io),null)
  assert.equal((await reconcileMorning(cfg,{...io,draw:()=>25})).state,'skipped')
  assert.equal((await reconcileMorning(cfg,{...io,draw:()=>0})).state,'skipped')
  io.now=at('09:30')
  assert.equal((await reconcileMorning(cfg,io)).available,true)
  assert.deepEqual(await schedule(io),[])
  const fresh=await fixture(t)
  const late=await reconcileMorning(cfg,{...fresh,now:io.now})
  assert.equal(late.state,'missed')
  assert.equal(late.available,true)
  assert.deepEqual(await schedule(fresh),[])
})

test('a rejected sample, summary, or changed persona removes the invitation and story',async t=>{
  const io=await fixture(t)
  const approved={...cfg,morningApprovedOnly:true}
  assert.equal((await reconcileMorning(approved,io)).state,'waiting')
  const [sample]=(await readNight(io.root,day)).samples
  const next=await setReview(io.root,{...sample,night:day,review:'approved'})
  assert.equal((await reconcileMorning(approved,io)).state,'scheduled')
  assert.equal((await reconcileMorning({...cfg,persona:'另一张卡'},io)).state,'waiting')
  assert.deepEqual(await schedule(io),[])
  await reconcileMorning(cfg,io)
  await setReview(io.root,{...next,night:day,review:'rejected'})
  await reconcileMorning(cfg,io)
  assert.deepEqual(await schedule(io),[])
  assert.equal(await currentMorning(cfg,{...io,now:at('09:30')}),null)
  const path=join(io.root,'pending',day+'.jsonl')
  const row=JSON.parse(await readFile(path,'utf8'))
  row.inspiration={source:'reme',mode:'summary',date:day}
  await writeFile(path,JSON.stringify(row)+'\n')
  assert.equal((await reconcileMorning(cfg,io)).state,'waiting')
  assert.equal(await currentMorning(cfg,{...io,now:at('09:30')}),null)
})

test('resolves local morning across a year boundary, non-hour offset and daylight saving',()=>{
  assert.deepEqual(calendar({...cfg,at:'23:40'},at('03:00')),
    {date:day,night:'2026-12-31',epoch:Date.parse('2027-01-01T00:35Z')})
  const dst=calendar({...cfg,timeZone:'America/New_York'},new Date('2027-03-14T06:00Z'))
  assert.equal(dst.epoch,Date.parse('2027-03-14T12:35Z'))
  assert.equal(calendar({...cfg,timeZone:'Asia/Kathmandu'},at('05:00')).epoch,Date.parse('2027-01-01T02:50Z'))
})

test('withdraw corrupt archives, refuse linked schedule directories and never follow them',async t=>{
  const io=await fixture(t)
  const outside=await fixture(t,false)
  await reconcileMorning(cfg,io)
  await writeFile(join(io.root,'pending',day+'.jsonl'),'broken')
  await assert.rejects(reconcileMorning(cfg,io))
  assert.deepEqual(await schedule(io),[])
  if (process.platform==='win32') return
  const dir=join(io.root,'morning')
  await rm(dir,{recursive:true})
  await mkdir(join(outside.root,'redirect'),{mode:0o700})
  await symlink(join(outside.root,'redirect'),dir)
  await assert.rejects(reconcileMorning(cfg,io))
  assert.deepEqual(await readdir(join(outside.root,'redirect')),[])
})
