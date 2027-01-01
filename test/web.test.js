// Optional integration test. The test owns a throwaway DSH home, one loopback
// listener and a synthetic archive. No model credentials or live data are used.
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { runNight } from '../lib/night.js'

const bundle = process.env.DREAM_TEST_BUNDLE
const night = '2027-01-01'
const messages = ['窗外还在下雨。', '打在窗台上好像一架小鼓。', '还有风铃呢。', '这下连伴奏也齐了。']
  .map((content, i) => ({ role: i % 2 ? 'assistant' : 'user', content }))

async function createDream(root) {
  const llm = { async *stream() {
    yield { type: 'text-delta', text: JSON.stringify({ messages }) }
    yield { type: 'finish', reason: { kind: 'stop' } }
  } }
  const result = await runNight(llm, {
    enabled: true, timeZone: 'Asia/Shanghai', at: '02:30', nightly: 1,
    provider: 'fixture', model: 'fixture', maxTokens: 2048, persona: '虚构测试人物',
  }, { root, now: new Date(night + 'T02:31:00+08:00') })
  assert.equal(result, 'complete')
}

async function startHost(t, cwd, root) {
  const env = {
    PATH: process.env.PATH, HOME: cwd, DSH_HOME: join(cwd, 'dsh-home'), RURIKO_DREAM_DIR: root,
    NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost',
    npm_config_cache: process.env.npm_config_cache || join(process.env.HOME, '.npm'),
  }
  const cli = (...args) => promisify(execFile)('dsh', args, { cwd, env, timeout: 65000, maxBuffer: 8 << 20 })
  await cli('web', '--dump-config')
  await cli('plugin', '--profile', 'web', 'add', bundle)
  // Generation stays disabled. The journal should still be available.
  const child = spawn('dsh', ['web', '--no-open', '--host', '127.0.0.1', '--port', '0'], {
    cwd, env, stdio: ['ignore', 'pipe', 'ignore'],
  })
  const closed = once(child, 'close')
  t.after(async () => {
    child.kill('SIGTERM')
    const force = setTimeout(() => child.kill('SIGKILL'), 5000)
    try { await closed } finally { clearTimeout(force) }
  })
  // Do not print the host's launch URL or cookie, even if a test fails.
  let output = ''
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', chunk => { output = (output + chunk).slice(-16384) })
  const deadline = Date.now() + 45000
  while (child.exitCode === null && child.signalCode === null && Date.now() < deadline) {
    const login = output.match(/dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=[\w-]+)\r?\n/)
    if (login) {
      const origin = new URL(login[1]).origin
      const response = await fetch(login[1], { redirect: 'manual', signal: AbortSignal.timeout(8000) })
      assert.equal(response.status, 303)
      const cookie = response.headers.getSetCookie()[0]?.split(';')[0]
      assert.ok(cookie)
      return { origin, cookie }
    }
    await delay(100)
  }
  assert.fail('DSH Web did not announce its loopback login in time')
}

test('DSH Web protects the journal and persists owner reviews with generation off', {
  skip: !bundle && 'set DREAM_TEST_BUNDLE to an absolute .tgz path and put dsh on PATH',
  timeout: 180000,
}, async t => {
  assert.ok(isAbsolute(bundle))
  const cwd = await mkdtemp(join(tmpdir(), 'ruriko-web-'))
  const root = join(cwd, 'dreams')
  try {
    const { origin, cookie } = await startHost(t, cwd, root)
    const base = origin + '/ruriko-dreaming/'
    const options = () => ({ redirect: 'manual', signal: AbortSignal.timeout(8000) })
    const post = (endpoint, data = {}, headers = {}) => fetch(base + 'api/' + endpoint, {
      ...options(), method: 'POST', body: JSON.stringify(data),
      headers: { 'content-type': 'application/json', 'x-ruriko-dreaming': '1', origin, cookie, ...headers },
    })
    async function success(response) {
      assert.equal(response.status, 200)
      assert.match(response.headers.get('cache-control') || '', /no-store/)
      return response.json()
    }
    async function denied(response) {
      assert.ok([401, 403].includes(response.status), 'expected owner authentication to be enforced')
      assert.ok(!(await response.text()).includes(messages[0].content))
    }
    const shell = await fetch(origin + '/', { ...options(), headers: { cookie } })
    assert.equal(shell.status, 200)
    assert.ok((await shell.text()).includes('dsh-plugin-ruriko-dreaming'), 'journal missing from DSH client boot graph')
    const page = await fetch(base, { ...options(), headers: { cookie } })
    assert.equal(page.status, 200)
    assert.match(page.headers.get('content-type') || '', /text\/html/)
    assert.match(await page.text(), /<html\b/i)
    assert.deepEqual((await success(await post('list'))).nights, [])
    const card = await success(await post('persona',{action:'view'}))
    assert.equal(card.active,null)
    assert.equal(card.weekly,false)
    assert.equal((await post('persona',{action:'extract',version:card.version})).status,400)
    await denied(await post('persona',{action:'view'},{cookie:''}))
    await denied(await post('persona',{action:'view'},{origin:'https://other.invalid'}))
    const schedule = await success(await post('plan'))
    assert.equal(schedule.plan.enabled, false)
    assert.equal(schedule.editable, true)
    assert.equal('persona' in schedule.plan, false)
    assert.equal(schedule.plan.recallEnabled, false)
    assert.deepEqual(schedule.bindings,[])
    assert.equal((await post('morning')).status,404)
    await denied(await post('recall', {}, { cookie: '' }))
    await denied(await post('chat', {action:'open',version:schedule.version}, { cookie: '' }))
    assert.equal((await success(await post('recall'))).state, 'off')
    assert.equal((await post('chat', {action:'open',version:'stale'})).status, 409)
    assert.equal((await post('chat', {action:'open',version:schedule.version})).status, 410)
    const change = { version: schedule.version, plan: { at: '03:13', nightly: 2, recallEnabled:true, recallPreset:'my-chat', recallSessionId:'my-private' } }
    await denied(await post('save', change, { cookie: '' }))
    assert.equal((await post('save', { ...change, plan: { remeEndpoint: 'http://example.invalid' } })).status, 400)
    const saved = await success(await post('save', change))
    assert.equal(saved.plan.at, '03:13')
    assert.equal(saved.plan.recallPreset, 'my-chat')
    assert.equal(saved.plan.recallSessionId, 'my-private')
    assert.equal(saved.plan.enabled, false)
    const config = await readFile(join(cwd, 'dsh-home/profiles/web/cordis.patch.yml'), 'utf8')
    assert.ok(config.includes('ruriko-dreaming') && config.includes('03:13'), 'schedule was not persisted to the DSH profile')
    assert.equal((await post('save', change)).status, 409)
    assert.equal((await success(await post('plan'))).plan.nightly, 2)
    const presetOnly = await success(await post('save',{version:saved.version,plan:{recallSessionId:''}}))
    assert.equal(presetOnly.plan.recallSessionId,'')
    assert.equal(presetOnly.plan.recallPreset,'my-chat')
    assert.equal((await success(await post('plan'))).plan.recallEnabled,true)
    assert.equal((await post('save',{version:presetOnly.version,plan:{recallPreset:''}})).status,400)

    await createDream(root)
    const path = join(root, 'pending', night + '.jsonl')
    const original = await readFile(path)
    await denied(await fetch(base, options()))
    await denied(await post('night', { night }, { cookie: '' }))
    await denied(await post('list', {}, { cookie: '' }))
    const before = await success(await post('list'))
    assert.equal(before.nights[0].night, night)
    assert.equal(before.nights[0].pending, 1)
    const sample = (await success(await post('night', { night }))).samples[0]
    assert.deepEqual(sample.messages, messages)
    const decision = { night, id: sample.id, revision: sample.revision, review: 'approved' }
    await denied(await post('review', decision, { origin: 'https://example.invalid' }))
    await denied(await post('review', decision, { cookie: '' }))
    assert.equal((await post('review', decision, { 'x-ruriko-dreaming': '' })).status, 400)
    const approved = await success(await post('review', decision))
    assert.equal(approved.review, 'approved')
    assert.equal((await post('review', { ...decision, review: 'rejected' })).status, 409)
    assert.equal((await success(await post('list'))).nights[0].approved, 1)
    await denied(await post('export', { nights: [night] }, { cookie: '' }))
    const training = await success(await post('export', { nights: [night] }))
    assert.equal(training.count, 1)
    assert.deepEqual(JSON.parse(training.text), { messages })
    const undo = { ...decision, revision: approved.revision, review: 'pending' }
    assert.equal((await success(await post('review', undo))).review, 'pending')
    assert.equal((await success(await post('export', { nights: [night] }))).count, 0)
    assert.deepEqual(await readFile(path), original)
  } finally {
    // Register cleanup after the host shutdown hook so DSH can finish writing.
    t.after(() => rm(cwd, { recursive: true, force: true }))
  }
})
