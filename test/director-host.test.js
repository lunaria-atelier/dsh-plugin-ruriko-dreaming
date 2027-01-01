// Real DSH Web, an isolated owner profile and a single loopback model fixture.
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { personaService } from '../lib/persona.js'

const bundle = process.env.DREAM_TEST_BUNDLE
const tone = '只在模拟用户回合提供的薄荷风格'
const persona = '只在瑠璃子回合提供的柚子人物材料'
const scene = '用户睡前想为窗外的雨声配和弦。'
const lines = ['诶，窗外像在敲鼓。','我来猜猜拍子。','好像有点乱？','那咱们也随它自由一点吧。']
const messages = lines.map((content,i)=>({role:i%2?'assistant':'user',content}))

test('DSH Web runs one director and four isolated speaker calls, then publishes one pending dialogue', {
  skip: !bundle && 'set DREAM_TEST_BUNDLE to an absolute .tgz path and put dsh on PATH',
  timeout: 180000,
}, async t=>{
  assert.ok(isAbsolute(bundle))
  const cwd = await mkdtemp(join(tmpdir(),'dream-director-'))
  const root = join(cwd,'dreams'), patch = join(cwd,'test.yml')
  const env = {
    PATH:process.env.PATH, HOME:cwd, DSH_HOME:join(cwd,'dsh-home'), RURIKO_DREAM_DIR:root,
    NO_PROXY:'127.0.0.1,localhost', no_proxy:'127.0.0.1,localhost', DREAM_FIXTURE_KEY:'loopback-only',
    npm_config_cache:process.env.npm_config_cache || join(process.env.HOME,'.npm'),
  }
  const calls = []
  const server = createServer(async (req,res)=>{
    try {
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      const body = JSON.parse(Buffer.concat(chunks))
      const i = calls.push(body)-1
      if (i>4 || req.url!=='/v1/chat/completions') return res.writeHead(400).end()
      res.writeHead(200,{'Content-Type':'text/event-stream'})
      const content = JSON.stringify(i ? {content:lines[i-1]} : {scene})
      for (const [delta,finish_reason] of [[{role:'assistant'},null],[{content},null],[{},'stop']]) {
        const frame = {id:'test-'+i,model:body.model,object:'chat.completion.chunk',
          created:Math.floor(Date.now()/1000),choices:[{index:0,delta,finish_reason}]}
        res.write('data: '+JSON.stringify(frame)+'\n\n')
      }
      res.end('data: [DONE]\n\n')
    } catch { res.destroy() }
  })
  t.after(async()=>{
    server.close()
    server.closeAllConnections()
    await rm(cwd,{recursive:true,force:true})
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const route = id=>({
    api:'openai-completions',apiKeyEnv:'DREAM_FIXTURE_KEY',baseURL:'http://127.0.0.1:'+server.address().port+'/v1',
    models:[{id,name:id,contextWindow:128000,maxTokens:8192,reasoningEfforts:false}],
    retryPolicy:{mode:'normal',maxRetries:0},
  })

  const svc = personaService({current:()=>({}),root})
  const {version} = await svc.handle({action:'view'})
  await svc.handle({action:'publish',version,fields:{tone},locks:[]})
  const cli = (...args)=>promisify(execFile)('dsh',args,{cwd,env,timeout:65000,maxBuffer:8<<20})
  await cli('web','--dump-config')
  await cli('plugin','--profile','web','add',bundle)
  const stamp = new Date().toISOString(), night = stamp.slice(0,10)
  await writeFile(patch,JSON.stringify([
    {id:'agent-default-model',config:{provider:'mock-ruri',model:'ruri'}},
    {id:'llm-pi-ai',config:{providers:{'mock-ruri':route('ruri'),'mock-dir':route('outline'),'mock-user':route('speaker')}}},
    {id:'ruriko-dreaming',config:{
      enabled:true,timeZone:'UTC',at:stamp.slice(11,16),nightly:1,persona,provider:'mock-ruri',model:'ruri',
      directorEnabled:true,directorRounds:2,directorProvider:'mock-dir',directorModel:'outline',
      simulatorProvider:'mock-user',simulatorModel:'speaker',
    }},
  ]))

  const child = spawn('dsh',['web','--patch',patch,'--no-open','--host','127.0.0.1','--port','0'],
    {cwd,env,stdio:['ignore','pipe','ignore']})
  const closed = once(child,'close')
  let output = ''
  child.stdout.setEncoding('utf8').on('data',s=>{ output = (output+s).slice(-16384) })
  try {
    const deadline = Date.now()+45000
    const wait = async()=>{
      assert.ok(child.exitCode===null && child.signalCode===null && Date.now()<deadline,'Web host stopped or timed out')
      await delay(100)
    }
    const login = /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=[\w-]+)\r?\n/
    while (!login.test(output)) await wait()
    const url = login.exec(output)[1], origin = new URL(url).origin
    const auth = await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(8000)})
    assert.equal(auth.status,303)
    const cookie = auth.headers.getSetCookie()[0].split(';')[0]
    const post = async(endpoint,data={})=>{
      const res = await fetch(origin+'/ruriko-dreaming/api/'+endpoint,{
        method:'POST',redirect:'manual',signal:AbortSignal.timeout(8000),body:JSON.stringify(data),
        headers:{'content-type':'application/json','x-ruriko-dreaming':'1',origin,cookie},
      })
      assert.equal(res.status,200)
      return res.json()
    }
    assert.equal((await post('plan')).plan.directorEnabled,true)
    let summary
    while (!(summary=(await post('list')).nights[0]) || summary.status==='running') await wait()
    assert.equal(summary.status,'complete')
    assert.equal(summary.pending,1)
    const page = await post('night',{night})
    assert.equal(page.samples.length,1)
    assert.deepEqual(page.samples[0].messages,messages)
    assert.equal(page.samples[0].review,'pending')
    assert.deepEqual(calls.map(c=>c.model),['outline','speaker','ruri','speaker','ruri'])
    for (const request of calls) {
      assert.ok(!request.tools?.length)
      const text = JSON.stringify(request)
      assert.equal(text.includes(tone),request.model==='speaker')
      assert.equal(text.includes(scene),request.model==='speaker')
      assert.equal(text.includes(persona),request.model==='ruri')
    }
    for (const hidden of [tone,persona,scene]) assert.ok(!JSON.stringify(page).includes(hidden))
  } finally {
    child.kill('SIGTERM')
    const force = setTimeout(()=>child.kill('SIGKILL'),5000)
    try { await closed } finally { clearTimeout(force) }
  }
})
