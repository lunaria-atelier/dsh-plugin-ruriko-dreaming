import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, readdir, writeFile, stat, rm, symlink } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { listNights, readNight, setReview, dreamForRecall, JournalError } from '../lib/journal.js'

const night = '2027-01-01'
const id = 'dream-' + night + '-3'
const messages = ['风停啦。','听见树叶滴水了吗？','没有诶。','那就再安静一会儿。']
  .map((content,i) => ({ role:i%2 ? 'assistant' : 'user', content }))
const sample = { id, night, source:'synthetic', review:'pending', version:'0.2.0', messages,
  scene:{ id:'quiet', brief:'雨后的闲聊。' }, personaHash:'DO_NOT_RETURN', teacher:{ model:'PRIVATE_MODEL' } }
const reme = { mode:'themes', date:'2026-12-31', status:'ready' }
const run = { night, status:'partial', saved:1, attempted:3, results:[{ status:'BAD_JSON' }] }
const write = (path, ...objects) => writeFile(path,objects.map(o=>JSON.stringify(o)+'\n').join(''),{mode:0o600})
const change = (item,review) => ({ night, id:item.id, review, revision:item.revision })
const error = code => e => e instanceof JournalError && e.code === code && e.message === code

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(),'dream-journal-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  const runs = join(root,'runs'), pending = join(root,'pending'), reviews = join(root,'reviews')
  for (const path of [runs,pending]) await mkdir(path,{mode:0o700})
  const info = join(runs,night+'.json'), rows = join(pending,night+'.jsonl')
  await write(info,run)
  await write(rows,sample)
  return { root,runs,pending,reviews,info,rows }
}

test('journal pages include empty and ongoing nights without creating missing data', async t => {
  const { root, runs } = await fixture(t)
  const missing = join(root,'missing')
  assert.deepEqual(await listNights(missing),{nights:[],more:false})
  await assert.rejects(readNight(missing,night),error('NOT_FOUND'))
  assert.deepEqual((await readdir(root)).sort(),['pending','runs'])
  for (let n = 2; n <= 31; n++) {
    const day = '2027-01-' + String(n).padStart(2,'0')
    const status = n === 31 ? 'running' : n === 30 ? 'skipped' : 'empty'
    await write(join(runs,day+'.json'),{night:day,status,attempted:0,saved:0})
  }
  await write(join(runs,'2026-12-31.json'),{night:'2026-12-31',status:'empty',attempted:1,saved:0})
  await write(join(runs,'2027-02-31.json'),run)
  await write(join(runs,'invalid.json'),run)
  const {nights,more} = await listNights(root)
  assert.ok(more)
  assert.equal(nights.length,31)
  assert.deepEqual(nights.slice(0,3).map(n=>n.status),['running','skipped','empty'])
  assert.equal(nights.at(-1).night,night)
  assert.deepEqual(await listNights(root,{before:night,limit:1}),{nights:[{
    night:'2026-12-31',status:'empty',attempted:1,saved:0,pending:0,approved:0,rejected:0,
  }],more:false})
  assert.deepEqual((await readNight(root,'2027-01-30')).samples,[])
})

test('a failed run with no writes keeps diagnostics but cannot claim existing samples', async t => {
  const {root,info,rows} = await fixture(t)
  const [existing] = (await readNight(root,night)).samples
  const failure = {stage:'archive',code:'EXISTING_DATA'}
  await write(info,{night,status:'failed',saved:0,attempted:0,error:{...failure,message:'PRIVATE',stack:'PRIVATE'}})
  const expected = {night,status:'failed',saved:0,attempted:0,error:failure,pending:0,approved:0,rejected:0}
  assert.deepEqual(await readNight(root,night),{...expected,samples:[]})
  await assert.rejects(setReview(root,change(existing,'approved')),error('NOT_FOUND'))
  await writeFile(rows,'PRIVATE_INVALID_JSON')
  assert.deepEqual((await listNights(root)).nights,[expected])
  assert.deepEqual(await readNight(root,night),{...expected,samples:[]})
  assert.equal(await dreamForRecall(root,night,false),null)
})

test('unknown failure fields are omitted and legacy archive validation stays strict', async t => {
  const {root,info,rows} = await fixture(t)
  await writeFile(rows,'PRIVATE_INVALID_JSON')
  for (const error of [{stage:'card',code:'PRIVATE_TOKEN'},{stage:'PRIVATE',code:'CARD_CHANGED'}]) {
    await write(info,{night,status:'failed',saved:0,attempted:0,error})
    assert.equal((await readNight(root,night)).error,undefined)
    assert.equal((await listNights(root)).nights[0].error,undefined)
  }
  for (const status of ['complete','storage_error']) {
    await write(info,{night,status,saved:0,attempted:0})
    await assert.rejects(readNight(root,night),error('ARCHIVE_ERROR'))
  }
})

test('saved rows from failed runs cannot be recalled and unreadable rows keep list diagnostics', async t => {
  const {root,info,rows} = await fixture(t)
  const personaHash = 'a'.repeat(64)
  const failure = {stage:'save',code:'ENOSPC'}
  await write(rows,{...sample,personaHash,inspiration:{source:'fiction'}})
  await write(info,{...run,personaHash})
  assert.ok(await dreamForRecall(root,night,false))
  await write(info,{...run,personaHash,status:'storage_error',error:{...failure,path:'PRIVATE'}})
  const page = await readNight(root,night)
  assert.deepEqual(page.error,failure)
  assert.equal(page.samples.length,1)
  assert.equal(await dreamForRecall(root,night,false),null)
  await rm(rows)
  await mkdir(rows)
  const [summary] = (await listNights(root)).nights
  assert.deepEqual(summary.error,failure)
  assert.equal(summary.status,'storage_error')
  assert.equal(summary.saved,1)
  assert.equal(summary.attempted,3)
  await assert.rejects(readNight(root,night),error('ARCHIVE_ERROR'))
})

test('v0.2 samples support reversible review without rewriting the archive or exposing metadata', async t => {
  const {root,info,rows,reviews} = await fixture(t)
  const original = async () => Promise.all([info,rows].map(async p => [(await stat(p)).mtimeMs,await readFile(p)]))
  const before = await original()
  let page = await readNight(root,night)
  let item = page.samples[0]
  assert.deepEqual(item.inspiration,{source:'fiction'})
  assert.equal(item.review,'pending')
  assert.equal(item.id,id)
  assert.doesNotMatch(JSON.stringify(page),/DO_NOT_RETURN|PRIVATE_MODEL/)
  assert.doesNotMatch(JSON.stringify(await listNights(root)),/风停|雨后|DO_NOT_RETURN/)
  const first = item
  for (const review of ['approved','rejected','pending']) {
    const result = await setReview(root,change(item,review))
    assert.equal(result.review,review)
    assert.notEqual(result.revision,item.revision)
    page = await readNight(root,night)
    item = page.samples[0]
    assert.deepEqual(item,result)
    assert.equal(page[review],1)
    assert.equal((await listNights(root)).nights[0][review],1)
  }
  await assert.rejects(setReview(root,change(first,'approved')),error('CONFLICT'))
  assert.deepEqual(await original(),before)
  const dir = join(reviews,night)
  if (process.platform !== 'win32') assert.equal((await stat(dir)).mode & 0o777,0o700)
  const names = await readdir(dir)
  assert.equal(names.length,3)
  for (const name of names) {
    const path = join(dir,name)
    if (process.platform !== 'win32') assert.equal((await stat(path)).mode & 0o777,0o600)
    assert.deepEqual(Object.keys(JSON.parse(await readFile(path))),['digest','review'])
  }
})

test('concurrent edits cannot overwrite another decision or another slot', async t => {
  const {root,info,rows} = await fixture(t)
  await write(info,{ ...run, status:'running', reme:{ ...reme, private:'DO_NOT_RETURN' } })
  await write(rows,sample,{ ...sample, id:'dream-'+night+'-4', version:'0.3.0',
    inspiration:{...reme,source:'reme',raw:'DO_NOT_RETURN'} })
  const page = await readNight(root,night)
  assert.equal(page.saved,2)
  assert.equal(page.pending,2)
  assert.deepEqual(page.reme,reme)
  const [a,b] = page.samples
  assert.deepEqual(b.inspiration,{source:'reme',mode:reme.mode,date:reme.date})
  const edits = [change(a,'approved'),change(a,'rejected'),change(b,'approved')]
  const [one,two,other] = await Promise.allSettled(edits.map(edit => setReview(root,edit)))
  assert.equal(other.status,'fulfilled')
  assert.equal([one,two].filter(r=>r.status==='fulfilled').length,1)
  assert.ok(error('CONFLICT')(one.reason ?? two.reason))
  const result = await readNight(root,night)
  assert.equal(result.pending,0)
  assert.equal(result.approved+result.rejected,2)
  assert.deepEqual(result.samples[0],one.value ?? two.value)
  assert.equal(result.samples[1].review,'approved')
})

test('replacing a pending row invalidates an earlier approval and stale clients', async t => {
  const {root,rows} = await fixture(t)
  const original = (await readNight(root,night)).samples[0]
  const approved = await setReview(root,change(original,'approved'))
  await write(rows,{...sample,messages:[{role:'user',content:'雨停啦。'},...messages.slice(1)]})
  const [updated] = (await readNight(root,night)).samples
  assert.equal(updated.review,'pending')
  await assert.rejects(setReview(root,change(approved,'approved')),error('CONFLICT'))
  assert.equal((await setReview(root,change(updated,'rejected'))).review,'rejected')
})

test('journal rejects malformed requests, duplicate rows and oversized data with fixed error codes', async t => {
  const {root,rows} = await fixture(t)
  for (const day of [null,[],{},'../../','2027-02-29',night+'\n']) {
    await assert.rejects(readNight(root,day),error('BAD_REQUEST'))
  }
  for (const options of [{before:'no'},{limit:32},{limit:0},{limit:'10'},null]) {
    await assert.rejects(listNights(root,options),error('BAD_REQUEST'))
  }
  const [item] = (await readNight(root,night)).samples
  const edit = change(item,'approved')
  for (const wrong of [{id:'../file'},{review:'delete'},{revision:''},{night:'2026-12-31'}]) {
    await assert.rejects(setReview(root,{...edit,...wrong}),error('BAD_REQUEST'))
  }
  await assert.rejects(setReview(root,{...edit,id:'dream-'+night+'-1'}),error('NOT_FOUND'))
  await write(rows,sample,sample)
  await assert.rejects(readNight(root,night),error('ARCHIVE_ERROR'))
  assert.equal((await listNights(root)).nights[0].status,'storage_error')
  await writeFile(rows,'RAW_PRIVATE_DATA')
  await assert.rejects(readNight(root,night),error('ARCHIVE_ERROR'))
  await write(rows,{...sample,large:'x'.repeat(256*1024)})
  await assert.rejects(setReview(root,edit),error('ARCHIVE_ERROR'))
})

test('journal refuses symlinks in archive and review paths', {skip:process.platform==='win32'}, async t => {
  const {root,rows,reviews,pending} = await fixture(t)
  const [item] = (await readNight(root,night)).samples
  await symlink(pending,reviews)
  await assert.rejects(setReview(root,change(item,'approved')),error('ARCHIVE_ERROR'))
  assert.deepEqual(await readdir(pending),[night+'.jsonl'])
  await rm(reviews)
  await rm(rows)
  const linked = join(root,'linked.jsonl')
  await write(linked,sample)
  await symlink(linked,rows)
  await assert.rejects(readNight(root,night),error('ARCHIVE_ERROR'))
  await symlink(root,join(root,'alias'))
  await assert.rejects(listNights(join(root,'alias')),error('ARCHIVE_ERROR'))
})

test('show the recorded provider and model only, no raw adapter configuration',async t=>{
  const {root,rows}=await fixture(t)
  await write(rows,{...sample,teacher:{model:'mock/model-a',provider:'route-a',key:'DO_NOT_RETURN'}})
  const result=(await readNight(root,night)).samples[0]
  assert.deepEqual(result.teacher,{model:'mock/model-a',provider:'route-a'})
  assert.doesNotMatch(JSON.stringify(result),/DO_NOT_RETURN/)
  await write(rows,{...sample,teacher:{model:'mock/model-b',provider:'sk-omit'}})
  assert.equal((await readNight(root,night)).samples[0].teacher,undefined)
})
