// Read-only, offline inspection. No API key, DSH instance or network needed.
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { defaultDir } from './lib/night.js'
import { readNight } from './lib/journal.js'

const root = defaultDir()
const input = process.argv[2] || 'latest'
const clean = s => String(s).replace(/[\p{Cc}\p{Cf}]/gu, ' ')
async function review() {
  const files = (await readdir(join(root, 'runs'))).filter(f => /^\d{4}-\d\d-\d\d\.json$/.test(f)).sort()
  if (!files.length) return console.log('还没有夜间记录。')
  const target = input === 'latest' ? files.slice(-1) : input === 'list' ? files.slice(-14) : files.filter(f => f === input + '.json')
  if (!target.length) return console.log('没有这天的记录。参数可用 YYYY-MM-DD、list 或 latest。')
  for (const file of target) {
    const run = JSON.parse(await readFile(join(root, 'runs', file), 'utf8'))
    const page = await readNight(root,file.slice(0,10))
    const source = run.personaSource ? run.personaSource + ' #' + String(run.personaHash).slice(0,12) : 'manual'
    const memory = run.reme ? 'ReMe ' + run.reme.date + ' ' + run.reme.mode + ' ' + run.reme.status : ''
    console.log(clean([file.slice(0,10),source,run.status,'请求',run.attempted,'待审',page.pending,'已收录',page.approved,'已略过',page.rejected,memory,run.results.map(r => r.status).join(' / ')].filter(Boolean).join(' ')))
    if (input === 'list' || !run.saved) continue
    for (const row of page.samples) {
      console.log('\n' + clean(row.id) + ' [' + row.review + '] ｜ ' + clean(row.scene.brief))
      for (const msg of row.messages) {
        console.log((msg.role === 'user' ? '用户　 ' : '瑠璃子 ') + clean(msg.content))
      }
    }
  }
}
try { await review() }
catch (error) {
  console.error(error.code === 'ENOENT' ? '找不到记录。请确认已生成，且与 DSH 使用同一账号和数据目录。' : '记录无法读取，请检查文件格式和访问权限。')
  process.exitCode = 1
}
