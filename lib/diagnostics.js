// Only fixed vocabulary crosses the run-file, console and review boundaries.
// Even an all-uppercase error.code/message could be a credential or payload.
import { CardError } from './card.js'
import { ReMeError } from './reme.js'

const statuses = new Set(['running','complete','partial','empty','skipped','cancelled','storage_error','failed'])
const memory = new Set(['ready','no_match','REME_TIMEOUT','REME_HTTP','REME_FORMAT','REME_SIZE','REME_UNAVAILABLE'])
const dialogue = new Set(['BAD_JSON','BAD_SIZE','BAD_SHAPE','BAD_TURN','BAD_TEXT','BAD_DIALOGUE',
  'SENSITIVE','NON_DIALOGUE','REPETITION'])
const results = new Set([...dialogue,'started','pending','FAILED','CANCELLED','TRUNCATED','INCOMPLETE',
  'QUALITY_REJECTED','BAD_CONFIG','BAD_PERSONA','BAD_SCENE','TIMEOUT','STREAM_ERROR','CARD_CHANGED','PERSONA_ECHO','MEMORY_ECHO','DUPLICATE'])
const stages = new Set(['archive','reme','card','scene','generate','validate','save','checkpoint','finalize','run'])
const storage = new Set(['EACCES','EBADF','EBUSY','EDQUOT','EEXIST','EFBIG','EIO','EISDIR','ELOOP',
  'EMFILE','ENAMETOOLONG','ENFILE','ENOENT','ENOSPC','ENOTDIR','ENOTEMPTY','EPERM','EROFS','ESTALE','EXDEV'])
const card = new Set(['BAD_SOURCE','CARD_ENTRY_ID','CARD_PATH','CARD_SIZE','CARD_CHANGED','CARD_READ',
  'CARD_INACTIVE','CARD_API','CARD_SCOPE','CARD_INVALID','CARD_NAME','CARD_EMPTY','CARD_TOO_LONG','CARD_SCREENED'])
const reme = new Set(['REME_CONFIG','REME_DATE','REME_NEEDS_SESSION','REME_ENDPOINT','REME_INACTIVE',
  'REME_AUTH','REME_TIMEOUT','REME_HTTP','REME_FORMAT','REME_SIZE','REME_UNAVAILABLE'])
const internal = new Set([...dialogue,'BAD_ARCHIVE','EXISTING_DATA','BAD_PERSONA','BAD_SCENE',
  'NO_STYLE','BAD_TIME','BAD_CONFIG','BAD_DIRECTORY','PRIVATE_DIR_REQUIRED'])
const codes = new Set([...internal,...storage,...card,...reme,'CARD_ERROR','REME_ERROR','UNEXPECTED_ERROR'])

const roles = new Map([['director','导演'],['user','模拟小瑠'],['assistant','瑠璃子'],['judge','评审']])
export const safeRole = role => roles.get(role)
export const safeStatus = value => statuses.has(value) ? value : 'unknown'
export const safeMemoryStatus = value => memory.has(value) ? value : 'unknown'
export const safeResult = value => results.has(value) ? value : 'UNKNOWN'
export const dialogueFailure = message => dialogue.has(message) ? message : 'BAD_DIALOGUE'

// Project rather than forward: a manually edited record can have extra fields.
export function safeFailure(value) {
  const {stage,code} = value ?? {}
  return stages.has(stage) && codes.has(code) ? {stage,code} : null
}

export function classifyFailure(stage, cause) {
  if (!stages.has(stage)) stage = 'run'
  const failed = code => ({status:'failed',error:{stage,code}})
  try {
    if (cause instanceof CardError) {
      const code = cause.message
      return {status:'failed',error:{stage:'card',code:card.has(code) ? code : 'CARD_ERROR'}}
    }
    if (cause instanceof ReMeError) {
      const code = cause.message
      return {status:'failed',error:{stage:'reme',code:reme.has(code) ? code : 'REME_ERROR'}}
    }
    const code = cause?.code
    // A transport adapter may throw the very same errno as a filesystem call.
    if (['archive','save','checkpoint','finalize'].includes(stage) && storage.has(code))
      return {status:'storage_error',error:{stage,code}}
    if (stage === 'run' && storage.has(code)) return failed(code)
    if (stage === 'archive' && cause instanceof SyntaxError) return failed('BAD_JSON')
    if (internal.has(code)) return failed(code)
    const message = cause?.message
    if (internal.has(message)) return failed(message)
  } catch { /* An exception can itself have throwing getters. */ }
  return failed('UNEXPECTED_ERROR')
}

// Each director slot can use one outline plus up to four two-message rounds and an optional judge.
export function validAttempts(run) {
  const n=run.attempted,rounds=run.director?.rounds
  const max=[2,3,4].includes(rounds) ? 8*(1+2*rounds+Number(run.director.judged===true)) : 8
  return Number.isInteger(n) && n>=0 && n<=max
}
