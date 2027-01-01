// Read-only, offline inspection. No API key, DSH instance or network needed.
import { readdir } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { defaultDir } from './lib/night.js'
import { checkDirectory, readNight, readPrivate } from './lib/journal.js'
import { safeRole, validAttempts, safeFailure, safeMemoryStatus, safeResult, safeStatus } from './lib/diagnostics.js'

const root = defaultDir()
const runs = join(root,'runs')
const input = process.argv[2] || 'latest'
const clean = s => String(s).replace(/[\p{Cc}\p{Cf}]/gu, ' ')
const count = n => Number.isInteger(n) && n >= 0 && n <= 8

async function show(file) {
  const night = file.slice(0,10)
  // Only use validated fields, even if the run was edited or came from an
  // older plugin. A broken JSONL or review sidecar must not hide this summary.
  const run = JSON.parse(await readPrivate(join(runs,file),64 * 1024))
  const status = safeStatus(run?.status)
  if (run?.night !== night || status === 'unknown' || !validAttempts(run) || !count(run.saved)) {
    throw new Error('BAD_RUN')
  }
  const source = run.personaSource ?? 'manual'
  const hash = typeof run.personaHash === 'string' && /^[a-f0-9]{64}$/.test(run.personaHash) ? ' #' + run.personaHash.slice(0,12) : ''
  const details = [night,['manual','chara-v2'].includes(source) ? source + hash : 'unknown',status,'请求',run.attempted]
  if ([2,3,4].includes(run.director?.rounds)) details.push('分角色',run.director.rounds+' 轮')
  const failure = (status === 'failed' || status === 'storage_error') && safeFailure(run.error)
  if (failure) details.push('阶段',failure.stage,'错误码',failure.code)
  const page = await readNight(root,night).catch(()=>null)
  if (page) {
    details.push('待审',page.pending,'已收录',page.approved,'已略过',page.rejected)
    if (page.reme) details.push('ReMe',page.reme.date,page.reme.mode,safeMemoryStatus(page.reme.status))
  } else {
    details.push('已保存',run.saved,'样本或审核记录无法读取')
  }
  if (Array.isArray(run.results) && run.results.length)
    details.push(run.results.slice(0,8).map(r=>{
      const code=safeResult(r?.status), role=safeRole(r?.role)
      return role && code!=='pending' ? role+' '+code : code
    }).join(' / '))
  console.log(details.join(' '))
  if (input === 'list' || !page || !run.saved) return
  for (const row of page.samples) {
    console.log('\n' + clean(row.id) + ' [' + row.review + '] ｜ ' + clean(row.scene.brief))
    for (const msg of row.messages) {
      console.log((msg.role === 'user' ? '用户　 ' : '瑠璃子 ') + clean(msg.content))
    }
  }
}

async function review() {
  if (!isAbsolute(root)) throw new Error('BAD_DIRECTORY')
  if (!await checkDirectory(root) || !await checkDirectory(runs)) {
    console.error('找不到记录。请确认已生成，且与 DSH 使用同一账号和数据目录。')
    process.exitCode = 1
    return
  }
  const files = (await readdir(runs)).filter(f => /^\d{4}-\d\d-\d\d\.json$/.test(f)).sort()
  if (!files.length) return console.log('还没有夜间记录。')
  const target = input === 'latest' ? files.slice(-1) : input === 'list' ? files.slice(-14) : files.filter(f => f === input + '.json')
  if (!target.length) return console.log('没有这天的记录。参数可用 YYYY-MM-DD、list 或 latest。')
  for (const file of target) {
    try { await show(file) }
    catch {
      console.error(file.slice(0,10),'运行记录无法读取，请检查文件格式和访问权限。')
      if (input !== 'list') process.exitCode = 1
    }
  }
}
try { await review() }
catch {
  console.error('记录无法读取，请检查文件格式和访问权限。')
  process.exitCode = 1
}
