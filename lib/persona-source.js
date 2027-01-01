// Read only explicitly selected ReMe dialog files. Never infer ownership from a
// preset, scan a directory or follow links from a note. The local style analyser
// is the sole consumer of these strings. Never return them over the journal API.
import { constants } from 'node:fs'
import { lstat, open, realpath } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'
import { validatePersona } from './corpus.js'

const MiB = 1024 * 1024
const validId = id => typeof id === 'string' && /^dsh-[0-9a-f]{24}$/.test(id)
const encoder = new TextEncoder()
const limit = Symbol('PERSONA_LIMIT')
function check(ok) { if (!ok) throw new Error('PERSONA_SOURCE') }
function bounded(ok) { if (!ok) throw limit }
function fail(e) { throw new Error(e === limit ? 'PERSONA_LIMIT' : 'PERSONA_SOURCE') }
function selection(items) {
  check(Array.isArray(items) && items.length > 0)
  bounded(items.length <= 32)
}

function emptyMetadata(value) {
  return value == null || (typeof value === 'object' && !Array.isArray(value) && !Object.keys(value).length)
}

// Drop the whole turn on common paste, quote, dream and credential markers.
const pasted = [
  /[`<>]|^\s*(?:[#|$「“"]|-{3,}|\{|\[)/mu,
  /^\s*(?:user|system|assistant|tool|小瑠|瑠璃子|来源|转发|引用|回复)\s*:/imu,
  /转发(?:自|消息)|聊天记录如下|(?:forwarded|quoted) message|(?:说|写道)\s*[:「“"]/iu,
  /fictional_dream|ruriko_recall_dream|dream-\d{4}-\d{2}|梦境(?:片段|日记|记录)|我梦见|昨晚的梦/iu,
  /^\s*(?:trace|debug|info|warn(?:ing)?|error|fatal)\b|\b(?:Traceback|TypeError:|SyntaxError:|Exception:)/im,
  /^\s*(?:\d\d:\d\d:\d\d|\d{4}-\d\d-\d\d[T ]\d\d:|at \S+ \(|(?:const|let|def|import|function|export|class|sudo|curl)\s)/im,
  /[a-z0-9_-]{40,}|dsh-[\da-f]{12}|@\w+|[A-Z]:[\\/]/i,
]

// DSH IM can prepend a sender, forwarding context and a quoted reply. These
// are not the user's words. A known group or multiple senders invalidate the
// selection, even if other lines in that file are missing IM metadata.
const direct = new Set(['private','personal','direct','p2p','dm'])
function bodyOf(input,session) {
  let body = input.trimStart()
  const seen = new Set()
  while (body.startsWith('<dsh_im_')) {
    const tag = /^<dsh_im_(?:source|source_guidance|reply_to|context)>/.exec(body)?.[0]
    if (!tag || (tag !== '<dsh_im_context>' && seen.has(tag))) return
    seen.add(tag)
    const end = '</'+tag.slice(1)
    const pos = body.indexOf(end,tag.length)
    if (pos<0) return
    if (tag === '<dsh_im_source>') {
      let meta
      try { meta=JSON.parse(body.slice(tag.length,pos)) } catch { return }
      if (!meta || typeof meta!=='object' || Array.isArray(meta)) return
      for (const type of [meta.conversationType,meta.chatType])
        if (type!==undefined) check(typeof type==='string' && direct.has(type.toLowerCase()))
      check(!meta.isGroup && !meta.isThread && !meta.threadId)
      if (meta.senderId!=null) {
        check(typeof meta.senderId==='string' || Number.isSafeInteger(meta.senderId))
        const sender=String(meta.senderId)
        check(!session.sender || sender===session.sender)
        session.sender=sender
      }
    }
    body=body.slice(pos+end.length).trimStart()
  }
  return body
}

// DSH's ReMe adapter 0.1.3 writes a single text block. In particular, a
// role=user in a trainer JSONL or a quoted/tool result is not evidence.
function ownLine(row,session,start,end) {
  if (row?.role !== 'user' || row.name !== 'user' || typeof row.id !== 'string' ||
      !row.id.startsWith(session.prefix) || !/^(?:\d{1,16}|[0-9a-f]{12})$/.test(row.id.slice(session.prefix.length)) ||
      !Array.isArray(row.content) || row.content.length !== 1 || !emptyMetadata(row.metadata) ||
      row.source || row.origin || row.synthetic || row.inspiration || row.review || row.structured_output) return
  const block = row.content[0]
  if (block?.type !== 'text' || typeof block.text !== 'string' || block.text.length > 16384 ||
      block.source || !emptyMetadata(block.metadata)) return
  // ReMe preserves the DSH event time. A file's mtime says nothing about
  // when an individual line was written. Never substitute it for a missing date.
  const date = row.created_at
  if (typeof date !== 'string' ||
      !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-]\d\d:\d\d)$/.test(date)) return
  const instant = Date.parse(date)
  if (!(instant >= start && instant <= end) ||
      new Date(date.slice(0,10)).toISOString().slice(0,10) !== date.slice(0,10)) return
  const body = bodyOf(block.text,session)
  let text
  try { text = validatePersona(body,1024) } catch { return }
  const s = text.normalize('NFKC')
  if (s.split('\n').length > 6 || pasted.some(pattern => pattern.test(s))) return
  return text
}

function parse(files,{now=new Date(),days=30}) {
  selection(files)
  const end = +now
  check(Number.isFinite(end) && Number.isInteger(days) && days>=1 && days<=365)
  const start = end-days*86400000
  const names = new Set(), seen = new Set(), unique = new Map()
  let total = 0, count = 0
  for (const {name,text} of files) {
    check(typeof name==='string' && name.endsWith('.jsonl') && validId(name.slice(0,-6)) &&
      !names.has(name) && typeof text==='string')
    names.add(name)
    bounded(text.length<=8*MiB)
    const bytes = encoder.encode(text).length
    total += bytes
    bounded(bytes<=8*MiB && total<=24*MiB)
    check(text.isWellFormed())
    const session = {prefix:name.slice(0,16)+'-'}
    for (const [line] of text.matchAll(/[^\n]+/g)) {
      bounded(++count<=50000 && line.length<=MiB)
      if (!line.trim()) continue
      const row = JSON.parse(line)
      const value = ownLine(row,session,start,end)
      if (!value || seen.has(row.id)) continue
      seen.add(row.id)
      const key = value.normalize('NFKC').replace(/\s+/g,' ')
      if (!unique.has(key)) unique.set(key,value)
    }
  }
  return [...unique.values()]
}

export function parsePersonaSource(files,options={}) {
  try { return parse(files,options) } catch (e) { fail(e) }
}

async function readDialog(dir,name,remaining) {
  const path = join(dir,name)
  const before = await lstat(path)
  check(before.isFile() && before.nlink===1 && await realpath(path)===path)
  bounded(before.size<=8*MiB && before.size<=remaining)
  const file = await open(path,constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const same = info => info.isFile() && info.nlink===1 && info.dev===before.dev &&
      info.ino===before.ino && info.size===before.size && info.ctimeMs===before.ctimeMs
    check(same(await file.stat()))
    // Bounded positional reads even if ReMe concurrently appends to this file.
    const data = Buffer.alloc(before.size)
    let offset = 0
    while (offset < data.length) {
      const {bytesRead} = await file.read(data,offset,data.length-offset,offset)
      check(bytesRead>0)
      offset += bytesRead
    }
    check(same(await file.stat()) && same(await lstat(path)) && await realpath(path)===path)
    return new TextDecoder('utf-8',{fatal:true}).decode(data)
  } finally { await file.close() }
}

export async function readPersonaSource(options) {
  try {
    const {dir,ids:selectionIds,now,days} = options
    selection(selectionIds)
    const ids = [...selectionIds]
    check(ids.every(validId) && new Set(ids).size===ids.length)
    check(isAbsolute(dir) && !dir.split(/[\\/]/).includes('..'))
    const base = resolve(dir)
    check((await lstat(base)).isDirectory() && await realpath(base)===base)
    const files = []
    let remaining = 24*MiB
    for (const id of ids) {
      const name = id+'.jsonl'
      const text = await readDialog(base,name,remaining)
      remaining -= Buffer.byteLength(text)
      files.push({name,text})
    }
    return parse(files,{now,days})
  } catch (e) { fail(e) }
}
