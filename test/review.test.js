import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const night='2027-01-01'

async function fixture(t) {
  const root=await mkdtemp(join(tmpdir(),'dream-review-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  for (const dir of ['runs','pending']) await mkdir(join(root,dir),{mode:0o700})
  function write(day,data) {
    const raw=typeof data==='string' ? data : JSON.stringify({night:day,attempted:0,saved:0,...data})
    return writeFile(join(root,'runs',day+'.json'),raw)
  }
  function review(input='latest',status=0) {
    const r=spawnSync(process.execPath,['review.mjs',input],{
      cwd:new URL('../',import.meta.url),env:{RURIKO_DREAM_DIR:root},encoding:'utf8',
    })
    assert.equal(r.status,status)
    assert.doesNotMatch(r.stdout+r.stderr,/PRIVATE|gateway|\/secret|\x1b/)
    return r.stdout+r.stderr
  }
  return {root,write,review}
}

test('all offline review modes show only the allowed run diagnostic and safe slot statuses',async t=>{
  const {write,review}=await fixture(t)
  await write(night,{status:'failed',personaSource:'PRIVATE_SOURCE',personaHash:'PRIVATE_HASH',
    error:{stage:'archive',code:'BAD_JSON',message:'gateway PRIVATE',stack:'/secret'},
    results:[{status:'BAD_JSON'},{status:'PRIVATE_TOKEN'},null]})
  for (const mode of ['latest','list',night]) {
    const out=review(mode)
    assert.match(out,/failed .*阶段 archive 错误码 BAD_JSON/)
    assert.match(out,/BAD_JSON \/ UNKNOWN/)
  }
  await write(night,{status:'failed',error:{stage:'PRIVATE_STAGE',code:'PRIVATE_KEY'}})
  assert.match(review(),/failed/)
})

test('a broken sample cannot obscure a readable run failure',async t=>{
  const {root,write,review}=await fixture(t)
  await write(night,{status:'storage_error',attempted:2,saved:1,error:{stage:'save',code:'ENOSPC'}})
  await writeFile(join(root,'pending',night+'.jsonl'),'gateway PRIVATE')
  const out=review()
  assert.match(out,/storage_error .*阶段 save 错误码 ENOSPC/)
  assert.match(out,/样本或审核记录无法读取/)
})

test('list keeps older statuses and continues past malformed runs without printing their data',async t=>{
  const {write,review}=await fixture(t)
  await write(night,'gateway PRIVATE')
  await write('2027-01-02',{status:'storage_error'})
  await write('2027-01-03',{status:'empty',personaSource:'chara-v2',personaHash:'c'.repeat(64),
    reme:{mode:'themes',date:night,status:'REME_TIMEOUT'},results:[{status:'STREAM_ERROR'}]})
  await write('2027-01-04',{status:'PRIVATE_FAULT'})
  const list=review('list')
  assert.match(list,/2027-01-01 运行记录无法读取/)
  assert.match(list,/2027-01-02 manual storage_error/)
  assert.match(list,/2027-01-03 chara-v2 #c{12} empty .*ReMe 2027-01-01 themes REME_TIMEOUT STREAM_ERROR/)
  assert.match(review(night,1),/运行记录无法读取/)
  assert.match(review('latest',1),/运行记录无法读取/)
})
