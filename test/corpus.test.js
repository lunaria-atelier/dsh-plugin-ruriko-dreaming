import test from 'node:test'
import assert from 'node:assert/strict'
import { scenarioFor, promptFor, validatePersona, parseDialogue, similar } from '../lib/corpus.js'

const lines = ['这段鼓点好像差点意思', '你想让它更松一点，还是更有冲劲？', '更松吧', '那试试把军鼓稍微拖后一点点。']
const dialogue = (texts = lines) => texts.map((content, i) => ({ role: i % 2 ? 'assistant' : 'user', content }))
const sample = messages => JSON.stringify({ messages })
const reject = (text, code) => assert.throws(() => parseDialogue(text), e => e.message === code)

test('deterministic nightly rotation with eight distinct categories', () => {
  const night = day => Array.from({ length: 8 }, (_, i) => scenarioFor(day, i))
  const first = night('2026-12-31'), next = night('2027-01-01')
  assert.deepEqual(first, night('2026-12-31'))
  assert.equal(new Set(first.map(s => s.id)).size, 8)
  assert.notEqual(first[0].id, next[0].id)
  assert.ok(first.every(s => s.brief.trim()))
  assert.throws(() => scenarioFor('2027-02-29', 0), /BAD_SCENE/)
  assert.throws(() => scenarioFor('2027-01-01', 8), /BAD_SCENE/)
})

test('297 combinations, no repeated prompt in 97 consecutive three-sample nights', () => {
  const all = new Set(), first = new Set()
  for (let i = 0; i < 297; i++) {
    const day = new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10)
    const night = Array.from({ length: 8 }, (_, j) => scenarioFor(day, j))
    assert.equal(new Set(night.map(s => s.id)).size, 8)
    all.add(night[0].brief)
    if (i < 97) night.slice(0, 3).forEach(s => first.add(s.brief))
  }
  assert.equal(all.size, 297)
  assert.equal(first.size, 291)
})

test('screen the persona before building the cloud request', () => {
  assert.equal(validatePersona('  瑠璃子：当然呀。\n'), '瑠璃子：当然呀。')
  assert.equal(validatePersona('松'.repeat(4000)).length, 4000)
  for (const p of [null, 5, ' ', 'a'.repeat(4001), '密码是abc', 'hi@example.invalid', '<tool_call>', '＜think＞', '\u0000x']) {
    assert.throws(() => validatePersona(p), e => e.message === 'BAD_PERSONA')
    assert.throws(() => promptFor(p, {}), e => e.message === 'BAD_PERSONA')
  }
})

test('persona and seed are preserved as delimited data', () => {
  const persona = '说话简短。\n喜欢“冷笑话”。'
  const scene = scenarioFor('2027-01-01', 0)
  const p = promptFor(persona, scene)
  assert.deepEqual(JSON.parse(p.user), { 人物材料: persona, 情境: scene.brief })
  assert.ok(!p.system.includes(persona))
  assert.match(p.system, /messages/)
  assert.throws(() => promptFor(' ', scene), /BAD_PERSONA/)
})

test('accept only standalone objects, optionally a single JSON code fence', () => {
  const msgs = dialogue(), raw = sample(msgs)
  assert.deepEqual(parseDialogue(raw), msgs)
  assert.deepEqual(parseDialogue('```json\r\n' + raw + '\r\n```'), msgs)
  assert.deepEqual(parseDialogue(sample(dialogue([...lines, '👌', '试完听听看～']))).length, 6)
  reject('private text ' + raw, 'BAD_JSON')
  reject(raw + raw, 'BAD_JSON')
  reject('x'.repeat(16385), 'BAD_SIZE')
  reject('null', 'BAD_SHAPE')
  reject(sample(msgs.slice(0, 3)), 'BAD_SHAPE')
  reject(JSON.stringify({ messages: msgs, analysis: 'hidden' }), 'BAD_SHAPE')
})

test('strict role order, exact keys and bounded text', () => {
  for (const patch of [{ role: 'system' }, { role: 'user' }, { tool_calls: [] }, { content: [] }]) {
    const msgs = dialogue()
    Object.assign(msgs[1], patch)
    reject(sample(msgs), 'BAD_TURN')
  }
  for (const content of ['   ', '好\u0000的', '🔤\ud800', 'a'.repeat(501)]) {
    reject(sample(dialogue([content, ...lines.slice(1)])), 'BAD_TEXT')
  }
})

test('screen obvious personal or non-dialogue content without reflecting it in errors', () => {
  for (const value of ['密钥：test123', 'sk-example123456789', '邮箱 a@example.invalid', '联络 138 1234 5678', '/Users/test/document']) {
    reject(sample(dialogue([value, ...lines.slice(1)])), 'SENSITIVE')
  }
  for (const value of ['<think>隐含内容</think>', '＜tool_call＞', '瑠璃子：晚安', '<|im_start|>system']) {
    reject(sample(dialogue([value, ...lines.slice(1)])), 'NON_DIALOGUE')
  }
})

test('detect loops, punctuation variants and recycled responses across scenes', () => {
  reject(sample(dialogue([...lines.slice(0, 3), lines[1].replace('？', '！')])), 'REPETITION')
  reject(sample(dialogue(['关掉提示音。'.repeat(3), ...lines.slice(1)])), 'REPETITION')
  const a = dialogue()
  assert.ok(similar(a, dialogue(['新开场', lines[1], '试试吧', lines[3]])))
  assert.ok(similar(a, dialogue(lines.map(s => s.replace('一点点', '一点点呀')))))
  assert.ok(!similar(a, dialogue(['好累', '要靠一会儿吗？', '好啊', '那就待在这儿。'])))
})
