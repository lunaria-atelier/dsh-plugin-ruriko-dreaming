import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, readFile, rm, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { runNight } from '../lib/night.js'
import { personaFor } from '../lib/card.js'

// Optional replay against the actual installed implementation. No personal card is needed.
const modPath = process.env.DREAM_TEST_CHARA_MODULE
const api = modPath ? await import(pathToFileURL(modPath)) : {
  name:'dsh-plugin-chara-v2', Config:c=>c, extractPngCardJson(){ throw new Error('unexpected PNG') },
  CharaEngine:class {
    constructor(c,{fs}) {
      this.fs=fs
      this.scope={allows:({workspace}) => c.scopeMode === 'global' ||
        (c.workspacePrefixes.includes(workspace) && !c.excludeWorkspaces.includes(workspace))}
    }
    core() {
      const data=JSON.parse(this.fs.readFileSync())
      assert.deepEqual(Object.keys(data),['name','description','personality','mes_example'])
      return [data.description,data.personality,data.mes_example].join('\n')
    }
  },
}
const cfg={ enabled:true, provider:'fixture', model:'dream', at:'02:30', timeZone:'Asia/Hong_Kong',
  nightly:1, maxTokens:2048, personaSource:'chara-v2', persona:'DO_NOT_FALL_BACK', expectedCardName:'瑠璃子' }
const now=Date.parse('2027-01-02T02:31:00+08:00')
const fixtureLine='窗台的水珠顺着叶尖慢慢滑下来像是按了一颗小小的琴键'
async function prepare(t) {
  const dir=await mkdtemp(join(tmpdir(),'dream-read-only-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const path=join(dir,'card.json')
  const card={name:'瑠璃子',description:'喜欢听雨',personality:'直率',mes_example:fixtureLine,
    system_prompt:'DO_NOT_SEND', scenario:'DO_NOT_SEND', character_book:{entries:[]}}
  const save=async (overrides={})=>writeFile(path,'\uFEFF'+JSON.stringify({...card,...overrides}))
  await save()
  const entry={ options:{id:'chara-v2'}, moduleNamespace:api, disabled:false,
    fiber:{state:2, effectiveConfig:api.Config({cardPath:path,scopeMode:'global',userName:'小岚'})} }
  const findEntry=id=>id===entry.options.id?entry:undefined
  const root=join(dir,'nights')
  const io={now,root,findEntry}
  const calls=[]
  const llm={async *stream(req) {
    const i=calls.push(JSON.parse(req.messages[0].content[0].text).人物材料)
    const messages=(i===1?['嗯？','我在。','下雨了。','听到了，窗外沙沙的。']:['回来了。','今天顺利吗？','还行。','那就先歇一下吧。'])
      .map((content,k)=>({role:k%2?'assistant':'user',content}))
    yield {type:'text-delta', text:JSON.stringify({messages})}
    yield {type:'finish',reason:{kind:'stop'}}
  }}
  return {path,save,io,entry,llm,calls}
}

test('one source, fresh reading next night, immutable within the batch and unique fingerprints', async t=>{
  const {save,io,llm,calls}=await prepare(t)
  const changing={async *stream(req) {
    if (!calls.length) await save({description:'改成喜欢听海'})
    yield* llm.stream(req)
  }}
  assert.equal(await runNight(changing,{...cfg,nightly:2},io),'complete')
  assert.equal(calls[0],calls[1])
  assert.match(calls[0],/喜欢听雨/)
  assert.doesNotMatch(calls[0],/DO_NOT/)
  assert.equal(await runNight(llm,cfg,{...io,now:now+86400000}),'empty') // same answers filtered
  assert.match(calls[2],/改成喜欢听海/)
  const reports=await Promise.all(['02','03'].map(async day=>JSON.parse(await readFile(join(io.root,'runs','2027-01-'+day+'.json')))))
  assert.notEqual(reports[0].personaHash,reports[1].personaHash)
  assert.doesNotMatch(JSON.stringify(reports),/听雨|听海|DO_NOT|card.json/)
})

test('source ID routing and examples toggle do not select a different card', async t=>{
  const {io,entry}=await prepare(t)
  entry.options.id='ruriko-only'
  await assert.rejects(personaFor(cfg,io.findEntry),/CARD_INACTIVE/)
  const options={...cfg,charaEntryId:'ruriko-only'}
  const a=await personaFor(options,io.findEntry)
  assert.ok(a.text.includes(fixtureLine))
  const b=await personaFor({...options,charaExamples:false},io.findEntry)
  assert.ok(!b.text.includes(fixtureLine))
  assert.ok(b.text.includes('直率'))
  assert.equal(b.current(),true)
  entry.disabled=true
  assert.equal(b.current(),false)
})

test('missing, broken, inactive, wrong-name and sensitive sources do not spend, claim, or fall back',async t=>{
  const {io,entry,path,save,llm,calls}=await prepare(t)
  const reject=async code=>assert.rejects(runNight(llm,cfg,io),e=>e.message===code)
  entry.disabled=true
  await reject('CARD_INACTIVE')
  entry.disabled=false
  entry.fiber.state=1
  await reject('CARD_INACTIVE')
  entry.fiber.state=2
  await save({name:'另一个角色'})
  await reject('CARD_NAME')
  await writeFile(path,'{private broken')
  await reject('CARD_READ')
  await rm(path)
  await reject('CARD_READ')
  await save({description:' ',personality:'',mes_example:''})
  await reject('CARD_EMPTY')
  await save({description:'secret=hidden'})
  await reject('CARD_SCREENED')
  await save({description:'雨'.repeat(16001)})
  await reject('CARD_TOO_LONG')
  assert.deepEqual(calls,[])
  assert.deepEqual(await readdir(join(io.root,'runs')),[])
  await save({description:'雨'.repeat(5000)})
  assert.equal(await runNight(llm,cfg,io),'complete')
  assert.equal(calls.length,1)
})

test('respect scoped workspaces without borrowing any session',async t=>{
  const {io,entry}=await prepare(t)
  const config=entry.fiber.effectiveConfig
  const allowed=join(io.root,'approved')
  const excluded=join(allowed,'code')
  Object.assign(config,{scopeMode:'scoped',workspacePrefixes:[allowed,excluded],excludeWorkspaces:[excluded]})
  await assert.rejects(personaFor(cfg,io.findEntry),/CARD_SCOPE/)
  await assert.rejects(personaFor({...cfg,charaWorkspace:excluded},io.findEntry),/CARD_SCOPE/)
  assert.equal((await personaFor({...cfg,charaWorkspace:allowed},io.findEntry)).source,'chara-v2')
})

test('reject a copied card example and stop when chara-v2 is unloaded',async t=>{
  const {io,entry,llm,calls}=await prepare(t)
  const changing={async *stream(req) {
    for await(const chunk of llm.stream(req)){
      if (calls.length===2) entry.disabled=true
      if (chunk.text) chunk.text=chunk.text.replace('我在。',fixtureLine)
      yield chunk
    }
  }}
  assert.equal(await runNight(changing,{...cfg,nightly:3},io),'empty')
  assert.equal(calls.length,2)
  const state=JSON.parse(await readFile(join(io.root,'runs','2027-01-02.json')))
  assert.deepEqual(state.results.map(r=>r.status),['PERSONA_ECHO','CARD_CHANGED'])
  assert.deepEqual(await readdir(join(io.root,'pending')),[])
})
