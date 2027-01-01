// Mounted inside DSH, with no separate port, password or unauthenticated file server.
import { readFile } from 'node:fs/promises'
import { chatService } from './chat.js'
import { defaultDir } from './night.js'
import { JournalError, listNights, readNight, setReview } from './journal.js'
import { activeBindings } from './tool.js'
import { planService } from './plan.js'

const base = '/ruriko-dreaming'
const files = new Map([
  ['/', ['text/html','index.html']], ['/app.js',['text/javascript','app.js']],
  ['/persona.js',['text/javascript','persona.js']], ['/persona.css',['text/css','persona.css']],
  ['/journal.css',['text/css','journal.css']], ['/moon.svg',['image/svg+xml','moon.svg']],
])
const headers = {
  'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff',
  'X-Frame-Options':'SAMEORIGIN','Referrer-Policy':'no-referrer',
  'Cross-Origin-Resource-Policy':'same-origin',
  'Content-Security-Policy':"default-src 'none'; frame-ancestors 'self'; base-uri 'none'; connect-src 'self'; style-src 'self'; img-src 'self'; script-src 'self'; form-action 'none'",
}
const failures = {PERSONA_SOURCE:400,PERSONA_EMPTY:422,PERSONA_LIMIT:413,PERSONA_INVALID:400,
  BAD_PRESET:400,BAD_SESSION:400,CHAT_EXPIRED:410,CHAT_BUSY:409,CHAT_FAILED:502,BAD_REQUEST:400,NOT_FOUND:404,CONFLICT:409,ARCHIVE_ERROR:500,READ_ONLY:403,
  BAD_TIME:400,NO_STYLE:400,NO_PERSONA:400,NO_CARD:400,NO_REME:400,BAD_MODEL:400,BAD_CONFIG:400,UPDATE_FAILED:422}
function bad() { throw new JournalError('BAD_REQUEST') }

async function receive(req,limit=8192) {
  if (req.headers['x-ruriko-dreaming'] !== '1' ||
      req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json' ||
      Number(req.headers['content-length'])>limit) bad()
  const chunks = []
  let size = 0
  for await (const chunk of req.iterator({destroyOnReturn:false})) {
    size += chunk.length
    if (size>limit) bad()
    chunks.push(chunk)
  }
  try {
    const input = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (input && typeof input === 'object' && !Array.isArray(input)) return input
  } catch {}
  bad()
}

export async function exportApproved(root, nights) {
  if (!Array.isArray(nights) || !nights.length || nights.length>31) bad()
  const rows=[]
  for (const night of [...new Set(nights)].sort()) {
    for (const {review,messages} of (await readNight(root,night)).samples)
      if (review==='approved') rows.push(JSON.stringify({messages}))
  }
  return {count:rows.length,text:rows.length ? rows.join('\n')+'\n' : ''}
}

export function journalRoute({admit,plans,recall,chat,speaker,root=defaultDir()}) {
  const api = new Map([
    ['/api/list',input=>listNights(root,input)],
    ['/api/night',input=>readNight(root,input.night)],
    ['/api/review',input=>setReview(root,input)],
    ['/api/export',input=>exportApproved(root,input.nights)],
    ['/api/plan',plans.plan],['/api/save',plans.save],['/api/models',plans.models],
  ])
  if (speaker) api.set('/api/persona',speaker.handle)
  if (recall && chat) {
    api.set('/api/recall',recall.refresh)
    api.set('/api/chat',input=>{
      if (input.action !== 'open') return chat(input)
      const {version,...action}=input
      if (version !== plans.plan().version) throw new JournalError('CONFLICT')
      return chat(action)
    })
    // Update tool visibility immediately after a review or settings change.
    for (const action of ['/api/save','/api/review']) {
      const edit=api.get(action)
      api.set(action,async input=>{
        const result=await edit(input)
        await recall.refresh()
        return result
      })
    }
  }
  return { kind:'prefix',path:base,auth:'required',async handler(req,res,peer) {
    const send = (status,body,type='application/json') => {
      res.writeHead(status,{...headers,'Content-Type':type+'; charset=utf-8'})
      res.end(req.method==='HEAD' ? undefined : type==='application/json' ? JSON.stringify(body) : body)
    }
    try {
      // In 0.2 the connection service handles admission. In 0.3+ the web server supplies the peer.
      const auth = peer ? {peer} : admit(req)
      if (auth?.peer?.principal?.kind !== 'owner' || auth.peer.signal?.aborted)
        return send(auth?.rejection===401 ? 401 : 403,{error:'NOT_OWNER'})
      const path = new URL(req.url,'http://local.invalid').pathname
      if (path===base) { res.writeHead(303,{...headers,Location:base+'/'}); return res.end() }
      const route = path.slice(base.length)
      if (files.has(route)) {
        if (!['GET','HEAD'].includes(req.method)) return send(405,{error:'METHOD'})
        const [type,file] = files.get(route)
        return send(200,await readFile(new URL('../web/'+file,import.meta.url)),type)
      }
      if (!api.has(route)) return send(404,{error:'NOT_FOUND'})
      if (req.method!=='POST') return send(405,{error:'METHOD'})
      const input = await receive(req,route==='/api/persona'?9*1024*1024:8192)
      if (auth.peer.signal?.aborted) return send(403,{error:'NOT_OWNER'})
      return send(200,await api.get(route)(input))
    } catch (e) {
      const error = e instanceof JournalError && Object.hasOwn(failures,e.code) ? e.code : 'ARCHIVE_ERROR'
      if (!res.headersSent) send(failures[error],{error})
    }
  }}
}

export function installJournal(web,current,findEntry,namespace,recall,speaker) {
  const plans = planService({current,findEntry,namespace,bindings:()=>activeBindings(web),llm:web.llm,settings:()=>web.get('settings')})
  web.effect(() => {
    const room = chatService({llm:web.llm,current,findEntry,currentDream:recall.currentDream})
    const remove = web.webServer.register(journalRoute({
      admit:req=>web.connection.admit?.(req),plans,recall,speaker,chat:room.chat,
    }))
    return () => { room.dispose(); return remove() }
  }, 'ruriko-dreaming: owner journal')
}
