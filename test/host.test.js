// Optional real-host check. All model traffic goes to a loopback SSE fixture.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { crc32, deflateSync } from 'node:zlib'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { setTimeout as sleep } from 'node:timers/promises'

const bundle = process.env.DREAM_TEST_BUNDLE
const charaBundle = process.env.DREAM_TEST_CHARA_BUNDLE
const remeBundle = process.env.DREAM_TEST_REME_BUNDLE
const persona = '仅供测试的瑠璃子人格，请保持自然温和，对小岚认真又会开玩笑。'
const messages = [
  { role: 'user', content: '想给雨天的前奏起个名字。' },
  { role: 'assistant', content: '听上去是雨刚落，还是已经下了一夜？' },
  { role: 'user', content: '雨停了，还在滴水的那种。' },
  { role: 'assistant', content: '那就叫《屋檐的尾奏》吧。' },
]

const options = {
  skip: !bundle && 'set DREAM_TEST_BUNDLE to an absolute .tgz path and put dsh on PATH',
  timeout: 180000,
}

// A 1×1 grayscale PNG with valid chunk lengths and CRCs, carrying a V3 tEXt card.
function pngCard(json) {
  function chunk(type, data) {
    const block = Buffer.alloc(data.length + 12)
    block.writeUInt32BE(data.length, 0)
    block.write(type, 4, 'ascii')
    data.copy(block, 8)
    block.writeUInt32BE(crc32(block.subarray(4, -4)), block.length - 4)
    return block
  }
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.from('00000001000000010800000000', 'hex')),
    chunk('tEXt', Buffer.from('ccv3\0' + json.toString('base64'), 'ascii')),
    chunk('IDAT', deflateSync(Buffer.from([0, 0]))),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

async function prepareCard(cwd, format) {
  const version = format === 'png' ? 3 : 2
  const json = Buffer.from(JSON.stringify({
    spec: 'chara_card_v' + version, spec_version: version + '.0',
    data: {
      name: 'OMIT_ORIGINAL_NAME',
      description: '{{char}}和{{user}}都喜欢观察门前的薄荷叶。',
      personality: '说话常带一点柚子般的清甜。',
      mes_example: '<START>\n{{user}}：又下雨啦。\n{{char}}：薄荷叶在开小小的音乐会呢。',
      system_prompt: 'OMIT_SYSTEM', post_history_instructions: 'OMIT_POST_HISTORY',
      first_mes: 'OMIT_GREETING', scenario: 'OMIT_SCENARIO',
      extensions: { impression: 'OMIT_IMPRESSION' },
      character_book: { entries: [{
        keys: ['薄荷'], enabled: true, constant: true, insertion_order: 1,
        position: 'before_char', content: 'OMIT_CONSTANT_LORE',
      }] },
    },
  }))
  const bytes = format === 'png' ? pngCard(json) : json
  const cardPath = join(cwd, 'fictional-card.' + format)
  await writeFile(cardPath, bytes)
  // The host has no real chat. Plant decoys for accidental workspace reads.
  await writeFile(join(cwd, 'AGENTS.md'), 'OMIT_WORKSPACE_INSTRUCTIONS\n')
  await writeFile(join(cwd, 'chat-history.jsonl'), '{"role":"user","content":"OMIT_PRIVATE_CHAT"}\n')
  const config = { cardPath, userName: '小岚', charNameOverride: '瑠璃子', scopeMode: 'global' }
  return { cardPath, bytes, patch: { id: 'chara-v2', config } }
}

// Keep only a date and counters. Never retain request headers or dump note text on failure.
function memoryFixture(direct = false) {
  let calls = 0, forbidden = 0, requestedDate
  const privateValue = /fixture-only|DO_NOT_SEND_DESCRIPTION|用户在雨夜写完|终于完成了新歌|OMIT_NOTE_NAME|dsh-a{24}|music\.md|daily\//i
  function serve(req, res, bytes) {
    const reject = () => { forbidden++; res.writeHead(403).end('{}') }
    if (req.method !== 'POST' || req.url !== '/daily_list' ||
        req.headers.authorization !== (direct ? undefined : 'Bearer fixture-only') || calls) return reject()
    let body
    try { body = JSON.parse(bytes) } catch { return reject() }
    if (typeof body?.date !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(body.date) ||
        Object.keys(body).length !== 1) return reject()
    calls++
    requestedDate = body.date
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ success: true, metadata: { date: requestedDate, notes: [{
      path: 'daily/' + requestedDate + '/music.md', session_id: 'dsh-' + 'a'.repeat(24),
      description: '用户在雨夜写完一段旋律，终于完成了新歌。DO_NOT_SEND_DESCRIPTION', name: 'OMIT_NOTE_NAME',
    }] } }))
  }
  function checkCalls() {
    assert.equal(forbidden, 0, 'unexpected ReMe operation or incorrect authorization')
    assert.equal(calls, 1, 'expected exactly one authenticated daily_list request')
  }
  async function verify(root, row, prompt, request, log) {
    checkCalls()
    const previous = new Date(Date.parse(row.night + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10)
    assert.equal(requestedDate, previous)
    assert.equal(row.inspiration?.source, 'reme')
    assert.equal(row.inspiration.date, previous)
    // The card itself mentions a concert, so exclude it when checking the inspiration.
    const { 人物材料: ignored, ...scene } = prompt
    assert.ok(/音乐|旋律/.test(JSON.stringify(scene)), 'missing musical theme in scene')
    assert.ok(!privateValue.test(JSON.stringify(request) + log), 'ReMe data leaked to model or log')
    for (const file of await readdir(root, { recursive: true, withFileTypes: true })) {
      if (!file.isFile()) continue
      const content = await readFile(join(file.parentPath, file.name), 'utf8')
      assert.ok(!privateValue.test(content), 'ReMe data leaked to the dream archive')
    }
  }
  function checkModelHeaders(headers) {
    if (privateValue.test(JSON.stringify(headers))) forbidden++
  }
  return { direct, serve, checkCalls, checkModelHeaders, verify }
}

async function fixture(t, profile, format, memory) {
  assert.ok(isAbsolute(bundle))
  const cwd = await mkdtemp(join(tmpdir(), 'ruriko-smoke-'))
  const root = join(cwd, 'dreams')
  const pending = join(root, 'pending')
  const env = {
    PATH: process.env.PATH, HOME: cwd, DSH_HOME: join(cwd, 'dsh-home'),
    RURIKO_DREAM_DIR: root, DREAM_FIXTURE_KEY: 'loopback-only',
    NO_PROXY: 'localhost,127.0.0.1', no_proxy: 'localhost,127.0.0.1',
    npm_config_cache: process.env.npm_config_cache || join(process.env.HOME, '.npm'),
  }
  const run = (...args) => promisify(execFile)('dsh', args, { cwd, env, timeout: 65000, maxBuffer: 8 << 20 })
  const dreams = [], other = []
  const files = () => readdir(pending).catch(e => { if (e.code === 'ENOENT') return []; throw e })
  const server = createServer(async (req, res) => {
    try {
      const parts = []
      for await (const part of req) parts.push(part)
      if (memory && req.url !== '/v1/chat/completions') return memory.serve(req, res, Buffer.concat(parts))
      memory?.checkModelHeaders(req.headers)
      if (!parts.length) return res.end('{}')
      const body = JSON.parse(Buffer.concat(parts))
      const dream = body.model === 'helper'
      ;(dream ? dreams : other).push(body)
      res.writeHead(200, { 'Content-Type': 'text/event-stream' })
      function chunk(delta, finish_reason = null) {
        res.write('data: ' + JSON.stringify({
          id: 'local-' + body.model, model: body.model, object: 'chat.completion.chunk',
          created: Math.floor(Date.now() / 1000), choices: [{ index: 0, delta, finish_reason }],
        }) + '\n\n')
      }
      chunk({ role: 'assistant' })
      // On a new session DSH appends a user-shaped host reminder after the
      // first prompt. Read the current input batch, not the very last block.
      const start = body.messages.findLastIndex(m=>m.role==='tool' || m.role==='assistant') + 1
      if (body.tools?.some(t=>t.function?.name==='ruriko_recall_dream') &&
          body.messages.slice(start).some(m=>m.role==='user' && JSON.stringify(m).includes('RECALL_FIXTURE'))) {
        chunk({tool_calls:[{index:0,id:'recall_fixture',type:'function',function:{name:'ruriko_recall_dream',arguments:'{}'}}]})
        chunk({},'tool_calls')
        return res.end('data: [DONE]\n\n')
      }
      if (dream) {
        chunk({ reasoning_content: 'MOCK_PRIVATE_REASONING' })
        chunk({ content: JSON.stringify({ messages }) })
      } else {
        // Keep the CLI alive while the background task uses its own transport.
        const until = Date.now() + 36000
        while (!res.destroyed && Date.now() < until && !(await files()).length) await sleep(100)
        await sleep(350)
        chunk({ content: 'MAIN_REPLY_FIXTURE' })
      }
      chunk({}, 'stop')
      res.end('data: [DONE]\n\n')
    } catch (err) { res.destroy(err) }
  })
  t.after(async () => {
    server.close()
    server.closeAllConnections()
    await rm(cwd, { recursive: true, force: true })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const endpoint = 'http://127.0.0.1:' + server.address().port
  const route = id => ({
    api: 'openai-completions', apiKeyEnv: 'DREAM_FIXTURE_KEY',
    baseURL: endpoint + '/v1',
    models: [{ id, name: id, contextWindow: 128000, maxTokens: 8192, reasoningEfforts: false }],
    retryPolicy: { mode: 'normal', maxRetries: 0 },
  })
  await run(profile, '--dump-config')
  const card = format && await prepareCard(cwd, format)
  if (card) {
    assert.ok(isAbsolute(charaBundle))
    await run('plugin', '--profile', profile, 'add', charaBundle)
  }
  if (memory && !memory.direct) {
    assert.ok(isAbsolute(remeBundle))
    await run('plugin', '--profile', profile, 'add', remeBundle)
  }
  await run('plugin', '--profile', profile, 'add', bundle)
  const patch = join(cwd, 'fixture.yml')
  const timeZone = 'Asia/Hong_Kong'
  const at = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date())
  await writeFile(patch, JSON.stringify([
    { id: 'agent-default-model', config: { provider: 'mock-main', model: 'primary' } },
    { id: 'llm-pi-ai', config: { providers: { 'mock-main': route('primary'), 'mock-dream': route('helper') } } },
    ...(card ? [card.patch] : []),
    ...(memory && !memory.direct ? [{ id: 'reme-memory', config: {
      endpoint, autoStart: false, autoDreamEnabled: false, autoMemoryEnabled: false,
      authToken: 'fixture-only', timezone: 'Asia/Shanghai',
    } }] : []),
    { id: 'ruriko-dreaming', config: {
      enabled: true, provider: 'mock-dream', model: 'helper', timeZone, at, nightly: 1,
      ...(card ? { personaSource: 'chara-v2' } : { persona }),
      ...(memory ? { remeMode: 'themes', remeDay: 'previous' } : {}),
      ...(memory?.direct ? { remeEndpoint: endpoint } : {}),
    } },
  ]))
  const outputs = async () => (await files()).filter(f => /^\d{4}-\d\d-\d\d\.jsonl$/.test(f))
  async function verify(log) {
    assert.doesNotMatch(log, /屋檐的尾奏|MOCK_PRIVATE_REASONING/)
    assert.equal(dreams.length, 1, 'expected exactly one teacher call. ' + (memory ? '' : log.slice(-1500).replace(/token=[^\s]+/g,'token=redacted')))
    assert.ok(!dreams[0].tools?.length)
    if (!card) assert.ok(JSON.stringify(dreams).includes(persona))
    assert.doesNotMatch(JSON.stringify(dreams), /PRIVATE_MAIN_SENTINEL/)
    assert.doesNotMatch(JSON.stringify(other), /屋檐的尾奏|仅供测试的瑠璃子人格/)
    const names = await outputs()
    assert.equal(names.length, 1)
    const raw = await readFile(join(pending, names[0]), 'utf8')
    assert.doesNotMatch(raw, /PRIVATE_MAIN_SENTINEL|MOCK_PRIVATE_REASONING|loopback-only|仅供测试的瑠璃子人格/)
    const row = JSON.parse(raw)
    assert.deepEqual(row.messages, messages)
    assert.equal(row.source, 'synthetic')
    assert.equal(row.review, 'pending')
    const state = JSON.parse(await readFile(join(root, 'runs', row.night + '.json'), 'utf8'))
    if (card) {
      const req = dreams[0]
      const content = req.messages.find(m => m.role === 'user').content
      const text = typeof content === 'string' ? content : content.map(b => b.text).join('')
      const prompt = JSON.parse(text)
      if (memory) await memory.verify(root, row, prompt, req, log)
      const material = prompt.人物材料
      assert.match(material, /瑠璃子和小岚都喜欢观察门前的薄荷叶/)
      assert.match(material, /说话常带一点柚子般的清甜/)
      assert.match(material, /小岚[：:]\s*又下雨啦/)
      assert.match(material, /瑠璃子[：:]\s*薄荷叶在开小小的音乐会呢/)
      assert.doesNotMatch(JSON.stringify(req), /OMIT_|\{\{(?:char|user)\}\}|fictional-card\./i)
      assert.equal(row.personaSource, 'chara-v2')
      assert.equal(row.personaHash, createHash('sha256').update(material).digest('hex'))
      assert.doesNotMatch(raw + JSON.stringify(state) + log, /OMIT_|门前的薄荷叶|柚子般的清甜|小小的音乐会/)
      assert.deepEqual(await readFile(card.cardPath), card.bytes)
    }
    assert.equal(state.status, 'complete')
    assert.equal(state.attempted, 1)
    assert.equal(state.saved, 1)
  }
  return { run, patch, env, cwd, other, outputs, verify }
}

test('DSH installs the bundle, keeps dreams separate and skips a second run on restart', options, async t => {
  const { run, patch, other, verify } = await fixture(t, 'headless')
  for (let n = 1; n <= 2; n++) {
    const { stdout, stderr } = await run('headless', '--patch', patch, 'PRIVATE_MAIN_SENTINEL')
    assert.match(stdout, /MAIN_REPLY_FIXTURE/)
    await verify(stdout + stderr)
    assert.equal(other.filter(req => req.tools?.length && JSON.stringify(req).includes('PRIVATE_MAIN_SENTINEL')).length, n)
  }
})

async function idleWeb(t, format, memory) {
  const { patch, env, cwd, outputs, other, verify } = await fixture(t, 'web', format, memory)
  const child = spawn('dsh', ['web', '--patch', patch, '--no-open', '--host', '127.0.0.1', '--port', '0'],
    { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding('utf8')
    stream.on('data', chunk => { log += chunk })
  }
  const closed = once(child, 'close')
  try {
    await once(child, 'spawn')
    const deadline = Date.now() + 45000
    while (!(await outputs()).length || !log.includes('127.0.0.1:')) {
      assert.ok(child.exitCode === null && child.signalCode === null && Date.now() < deadline,
        'Web host stopped or did not produce a dream within 45s. ' + (memory ? '' : log.slice(-1500).replace(/token=[^\s]+/g,'token=redacted')))
      await sleep(100)
    }
    await sleep(350)
    await verify(log)
    assert.equal(other.length, 0, 'idle Web must make no main model calls')
  } finally {
    child.kill('SIGTERM')
    const force = setTimeout(() => child.kill('SIGKILL'), 5000)
    try { await closed } finally { clearTimeout(force) }
  }
  memory?.checkCalls()
}

test('DSH Web collects a dream with no browser, chat or main model turn', options, t => idleWeb(t))

for (const [format, label] of [['json', 'JSON V2'], ['png', 'PNG V3']]) {
  test('DSH Web reads only approved fields from chara-v2 ' + label + ' without a chat', {
    ...options,
    skip: options.skip || (!charaBundle && 'also set DREAM_TEST_CHARA_BUNDLE to the chara-v2 .tgz'),
  }, t => idleWeb(t, format))
}

test('DSH Web + chara-v2 + ReMe reads only the previous daily list and sends a theme', {
  ...options,
  skip: options.skip || ((!charaBundle || !remeBundle) &&
    'set DREAM_TEST_CHARA_BUNDLE and DREAM_TEST_REME_BUNDLE for the DSH 0.2.2-rc.5 integration'),
}, t => idleWeb(t, 'json', memoryFixture()))

test('DSH Web + chara-v2 can read ReMe directly without a ReMe host plugin', {
  ...options,
  skip: options.skip || (!charaBundle && 'also set DREAM_TEST_CHARA_BUNDLE'),
}, t => idleWeb(t, 'png', memoryFixture(true)))

test('a plan enabled on the phone reaches the next scheduler check without restarting DSH', options, async t => {
  const { patch, env, cwd, outputs, verify } = await fixture(t,'web')
  const entries=JSON.parse(await readFile(patch,'utf8'))
  const config=entries.find(e=>e.id==='ruriko-dreaming').config
  config.enabled=false
  await writeFile(join(env.DSH_HOME,'profiles','web','cordis.patch.yml'),JSON.stringify(entries))
  const child=spawn('dsh',['web','--no-open','--host','127.0.0.1','--port','0'],
    {cwd,env,stdio:['ignore','pipe','ignore']})
  const closed=once(child,'close')
  let log=''
  child.stdout.setEncoding('utf8')
  child.stdout.on('data',chunk=>{ log+=chunk })
  try {
    const deadline=Date.now()+60000
    let login
    while (!(login=log.match(/dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=[\w-]+)/))) {
      assert.ok(child.exitCode===null && Date.now()<deadline,'host did not become ready')
      await sleep(100)
    }
    const origin=new URL(login[1]).origin
    const response=await fetch(login[1],{redirect:'manual'})
    const cookie=response.headers.getSetCookie()[0].split(';')[0]
    async function api(method,data={}) {
      const res=await fetch(origin+'/ruriko-dreaming/api/'+method,{
        method:'POST',headers:{'x-ruriko-dreaming':'1','Content-Type':'application/json',cookie,origin},
        body:JSON.stringify(data),signal:AbortSignal.timeout(8000),
      })
      assert.equal(res.status,200)
      return res.json()
    }
    const {plan,version}=await api('plan')
    assert.equal(plan.enabled,false)
    assert.equal((await outputs()).length,0)
    assert.equal((await api('save',{version,plan:{enabled:true}})).plan.enabled,true)
    while (!(await outputs()).length) {
      assert.ok(child.exitCode===null && Date.now()<deadline,'no output from the newly enabled plan')
      await sleep(200)
    }
    await sleep(400)
    await verify('')
    assert.equal((await api('list')).nights[0].pending,1)
  } finally {
    child.kill('SIGTERM')
    const force=setTimeout(()=>child.kill('SIGKILL'),5000)
    try { await closed } finally { clearTimeout(force) }
  }
})

test('DSH scopes the recall tool to the selected preset and conversation and discloses only on dispatch', options, async t=>{
  const {run,patch,env,cwd,other,verify}=await fixture(t,'headless')
  // Headless has no preset composition by default. Mount one through the
  // host's own preset registry in a disposable profile, as Web does on create.
  const helper=await mkdtemp(join(cwd,'mount-'))
  const name='dsh-plugin-fixture-mount'
  await writeFile(join(helper,'package.json'),JSON.stringify({
    name,version:'0.0.1',type:'module',main:'./index.js',dsh:{bundle:{patch:'./cordis.patch.yml'}},
  }))
  await writeFile(join(helper,'index.js'),`
    export const name='fixture-mount'
    export const inject=['agents','agentPresets']
    export function apply(ctx) {
      ctx.on('agent/created',async ({agent})=>{
        await agent.ctx.get('agentPresets').mount(agent.ctx,'test-chat')
      },{global:true})
    }`)
  await writeFile(join(helper,'cordis.patch.yml'),JSON.stringify([{insert:[
    {id:'fixture-mount',name},
    {id:'agent-preset-registry',name:'@deepseek-ai/dsh-agent-preset-registry',config:{default:'test-chat'}},
    {id:'preset-test-chat',name:'@deepseek-ai/dsh-agent-preset',config:{id:'test-chat',plugins:[]}},
  ]}]))
  await promisify(execFile)(process.platform==='win32'?'npm.cmd':'npm',['pack','--ignore-scripts','--silent'],{cwd:helper,env})
  await run('plugin','--profile','headless','add',join(helper,name+'-0.0.1.tgz'))
  const entries=JSON.parse(await readFile(patch,'utf8'))
  const config=entries.find(e=>e.id==='ruriko-dreaming').config
  const invoke=async(text,sid)=>{
    other.length=0
    await writeFile(patch,JSON.stringify(entries))
    return run('headless','--patch',patch,'--json',...(sid?['--session-id',sid]:[]),text)
  }
  const offers=()=>other.some(body=>body.tools?.some(t=>t.function?.name==='ruriko_recall_dream'))
  const {stdout}=await invoke('PRIVATE_MAIN_SENTINEL')
  const sid=JSON.parse(stdout.split('\n')[0]).sessionId
  assert.ok(sid)
  await verify('')
  assert.equal(offers(),false)
  // Select today's fixture even if the test first ran after local noon.
  Object.assign(config,{at:'02:30',recallEnabled:true,recallPreset:'test-chat',recallSessionId:sid})
  await invoke('早上好',sid)
  assert.ok(offers())
  assert.doesNotMatch(JSON.stringify(other),/屋檐的尾奏|fictional_dream/)
  await invoke('RECALL_FIXTURE')
  assert.equal(offers(),false)
  config.recallPreset='another'
  await invoke('RECALL_FIXTURE',sid)
  assert.equal(offers(),false)
  config.recallPreset='test-chat'
  await invoke('RECALL_FIXTURE',sid)
  assert.ok(offers())
  assert.equal(other.length,2)
  assert.doesNotMatch(JSON.stringify(other[0]),/屋檐的尾奏|fictional_dream/)
  const output=JSON.stringify(other[1].messages.at(-1))
  assert.match(output,/fictional_dream/)
  assert.match(output,/屋檐的尾奏/)
  assert.doesNotMatch(output,/仅供测试的瑠璃子人格|PRIVATE_MAIN_SENTINEL|personaHash|MOCK_PRIVATE_REASONING/)
  // Like Discord /new, open a fresh root with the same preset. The old
  // exact pin above blocked this. With just a preset it works on a new ID.
  config.recallSessionId=''
  const fresh=await invoke('RECALL_FIXTURE')
  const newId=JSON.parse(fresh.stdout.split('\n')[0]).sessionId
  assert.ok(newId && newId!==sid)
  assert.ok(offers())
  const chatCalls=other.filter(req=>req.tools?.length)
  assert.equal(chatCalls.length,2)
  assert.doesNotMatch(JSON.stringify(chatCalls[0]),/屋檐的尾奏|fictional_dream/)
  assert.ok(chatCalls[1].messages.some(m=>m.role==='tool' && JSON.stringify(m).includes('fictional_dream')))
  config.recallPreset='another'
  await invoke('早',newId)
  assert.equal(offers(),false)
})
