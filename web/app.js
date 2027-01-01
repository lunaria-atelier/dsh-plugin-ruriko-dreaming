'use strict'
// No framework, browser storage, analytics, external assets or user-supplied HTML.
const by = id => document.getElementById(id)
const sheet = by('sheet'), panel = by('panel')
const paths = {
  moon:'M11 3a9 9 0 1 0 10 10A7 7 0 0 1 11 3Z M18 2v6m-3-3h6',
  slider:'M3 7h4m5 0h9M3 17h9m5 0h4M7 7a2.5 2.5 0 1 1 5 0 2.5 2.5 0 1 1-5 0M12 17a2.5 2.5 0 1 1 5 0 2.5 2.5 0 1 1-5 0',
  export:'M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  reload:'M20 4v6h-6M20 10a8 8 0 1 0-.8 6',
  date:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M8 3v4m8-4v4M3 10h18M8 15h2m4 0h2',
  star:'M10 4q.6 7.4 8 8-7.4.6-8 8-.6-7.4-8-8 7.4-.6 8-8M19 2v5m-2.5-2.5h5',
  down:'m6 9 6 6 6-6', close:'M6 6l12 12M18 6 6 18',
  yes:'m4 12 5 5L20 6', undo:'M9 4 3 10l6 6M3 10h11a6 6 0 0 1 0 12',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
  dawn:'M3 16h18M6 20h12M7 16a5 5 0 0 1 10 0M12 4v3M4 8l2 2m14-2-2 2',
  save:'M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16l-6-4Z',
  skip:'m5 6 6 6-6 6m8-12 6 6-6 6',
}
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg')
  const path = document.createElementNS(svg.namespaceURI,'path')
  svg.setAttribute('viewBox','0 0 24 24')
  svg.setAttribute('aria-hidden','true')
  path.setAttribute('d',paths[name])
  svg.append(path)
  return svg
}
function make(tag,cls,...children) {
  const el=document.createElement(tag)
  if (cls) el.className=cls
  el.append(...children)
  return el
}
function button(cls,action,...kids) {
  const el=make('button',cls,...kids)
  el.type='button'
  el.onclick=action
  return el
}
const labels={all:'全部',pending:'待审',approved:'已收录',rejected:'已略过'}
const topics={music:'旋律与和弦',debug:'排错小记',model:'模型实验',infra:'家里的服务器',code:'写点代码',
  design:'设计手记',writing:'写作片段',work:'工作日常',study:'学习时光',game:'游戏时间',device:'数码小物',daily:'生活片段',
  banter:'随口玩笑',comfort:'一点安慰',boundary:'留点空间',repair:'小小误会',dissent:'不同意见',quiet:'安静陪伴',
  pivot:'话锋一转',uncertainty:'没有把握的事',joy:'分享喜悦',curiosity:'奇思妙想',summary:'日记遐想'}
const errors={NOT_OWNER:'请先用当前浏览器登录 DSH 主账号，再重新打开日记。',NOT_FOUND:'这条记录已不在原处，请刷新。',
  BAD_REQUEST:'请检查输入后重试。',CONFLICT:'另一处已经修改过这份记录，请刷新后再试。',READ_ONLY:'当前 DSH 配置只读。',
  BAD_TIME:'请检查时间与时区。',BAD_SESSION:'请填写 dsh-proactive 绑定的私聊会话 ID，不能使用 ReMe 生成的摘要 ID。',
  NO_CARD:'角色卡不可用，请检查 chara-v2 是否已加载、角色名与作用域是否匹配。',
  NO_PERSONA:'尚未配置手工摘录，请使用 chara-v2 角色卡。',NO_REME:'未找到可用的 ReMe 连接，请检查同一配置下的插件或关闭日记取材。',
  BAD_CONFIG:'人物材料或模型设置不可用。',BAD_MODEL:'请选择已配置的提供方并填写模型 ID。',
  CHAT_FAILED:'这回没能接上话。再次发送可能产生费用。',CHAT_BUSY:'瑠璃子还在整理思绪，稍后再试。',
  CHAT_EXPIRED:'这段梦话已经结束。请关闭窗口，刷新日记。',
  UPDATE_FAILED:'DSH 没有保存更改，请检查配置是否有更高优先级的覆盖项。',ARCHIVE_ERROR:'无法读取或保存，请检查数据目录和权限。'}
async function request(action,data={}) {
  const control=new AbortController(),timer=setTimeout(()=>control.abort(),action==='chat'?100000:18000)
  try {
    const result=await fetch('api/'+action,{method:'POST',cache:'no-store',credentials:'same-origin',redirect:'error',
      headers:{'Content-Type':'application/json','X-Ruriko-Dreaming':'1'},body:JSON.stringify(data),signal:control.signal,
      keepalive:action==='chat' && data.action==='close'})
    const reply=await result.json().catch(()=>null)
    if (!result.ok || !reply) throw new Error(reply?.error || ([401,403].includes(result.status)?'NOT_OWNER':'OFFLINE'))
    return reply
  } finally { clearTimeout(timer) }
}
const explain=e=>errors[e.message]||'连接中断。请检查 DSH，刷新后确认最新状态。'
const state={nights:[],more:false,day:null,view:null,morning:null,filter:'all',busy:false}
const short=d=>Number(d.slice(5,7))+'月'+Number(d.slice(8))+'日'
const week=d=>'周'+'日一二三四五六'[new Date(d+'T00:00:00Z').getUTCDay()]
let toastTimer
function toast(text,undo) {
  const el=by('toast')
  clearTimeout(toastTimer)
  el.replaceChildren(text)
  if (undo) el.append(button('',()=>{el.hidden=true;undo()},icon('undo'),'撤销'))
  el.hidden=false
  toastTimer=setTimeout(()=>{el.hidden=true},undo?5000:3400)
}
function modal(title,content) {
  by('dialogTitle').textContent=title
  panel.replaceChildren(content)
  if (!sheet.open) sheet.showModal()
  panel.scrollTop=0
}
function summary() {
  const day=state.day,plan=state.view?.plan
  by('choose').disabled=!state.nights.length
  by('dateLabel').textContent=day ? day.night.slice(0,4)+' 年　'+week(day.night) : '瑠璃子的梦境'
  by('choose').replaceChildren(day?short(day.night):'晚安',...(state.nights.length?[icon('down')]:[]))
  by('schedule').replaceChildren(icon('clock'),plan?.enabled ?
    '每晚 '+plan.at+' · 最多 '+plan.nightly+' 段' : plan?'夜间计划已暂停':'查看夜间计划')
  by('timeline').replaceChildren(dates())
  by('export').disabled=!state.nights.length
  const banner=by('morning'),info=state.morning
  banner.hidden=!(plan?.enabled && plan.morningEnabled && info)
  const natural=!banner.hidden && plan.morningMode==='natural'
  by('boundary').textContent=natural?'日记聊梦独立进行 · 私聊内容可能进入 ReMe':'梦境是虚构的 · 日记不会回写 ReMe'
  banner.replaceChildren()
  if (!banner.hidden) {
    const ready=info.available
    const status={off:'邀约已暂停',waiting:'等一个适合分享的梦',skipped:'今天没有安排邀约',
      scheduled:'已写入文件表 · 送达情况请看私聊',today:'今天的邀约时间已到',missed:'已错过今天的邀约时间',error:'无法读取邀约状态'}
    banner.append(icon('dawn'),make('div','subject',make('strong','',ready?'瑠璃子的梦话':natural?'清晨邀约 · 自然聊梦':'清晨邀约'),
      make('small','',ready?(info.night?short(info.night)+' · ':'')+(natural?'也可在日记里聊':'仅在日记里聊'):status[info.state]||'请检查邀约设置')),
      ready?button('primary',openChat,'聊聊昨晚'):button('light',openPlan,plan.morningAt,icon('slider')))
  }
}
const morningInfo=()=>request('morning').catch(()=>({state:'error'}))
function dates() {
  const group=make('div','dates')
  for(const d of state.nights) {
    const el=button('date-row',()=>select(d.night),
      make('span','',short(d.night),make('small','',d.night.slice(0,4)+' · '+week(d.night))),
      make('span','score',d.pending?d.pending+' 待审':d.saved?d.approved+' 收录':statusLine(d)))
    if (d.night===state.day?.night) el.setAttribute('aria-current','date')
    group.append(el)
  }
  if (!state.nights.length) group.append(make('p','hint','首批梦境生成后，会按日期排列在这里。'))
  if (state.more) group.append(button('light wide',async e=>{
    const el=e.currentTarget
    el.disabled=true
    try {
      const result=await request('list',{before:state.nights.at(-1).night})
      state.nights.push(...result.nights)
      state.more=result.more
      summary()
      if (sheet.open && panel.contains(el)) panel.replaceChildren(dates())
    } catch(err) { el.textContent=explain(err);el.disabled=false }
  },'查看更早的日记'))
  return group
}
function statusLine({status}) {
  return ({running:'生成中',skipped:'已跳过',storage_error:'数据异常',cancelled:'已中止',empty:'未通过筛选',partial:'部分完成'})[status]||'暂无记录'
}
function counts() {
  const d=state.day
  if (!d) return
  for (const k of ['approved','rejected','pending']) d[k]=d.samples.filter(s=>s.review===k).length
  const row=state.nights.find(item=>item.night===d.night)
  if (row) for (const k of ['saved','approved','rejected','pending','status']) row[k]=d[k]
}
function chatLine(me,text) {
  const label=make('span','sr',me?'用户说':'瑠璃子说')
  const line=make('div','line '+(me?'user':'ruri'),label)
  if (!me) line.append(make('span','avatar',icon('moon')))
  line.append(make('p','bubble',text))
  return line
}
function card(s,index) {
  const source=s.inspiration
  const info=make('details','origin')
  const name=topics[s.scene.id.replace(/^reme-/,'')]||'梦中片段'
  const meta=source.source==='reme'?'ReMe · '+short(source.date)+(source.mode==='summary'?' 摘要':' 灵感'):'虚构情境'
  info.append(make('summary','',
    make('span','series',String(index+1).padStart(2,'0')),
    make('span','subject',make('strong','',name),make('small','',meta+'　'+s.messages.length/2+' 轮')),
    make('span','badge '+s.review,labels[s.review]),icon('down')),make('p','brief',s.scene.brief))
  if (s.teacher?.provider && s.teacher.model)
    info.append(make('p','teacher',make('strong','','做梦模型'),s.teacher.provider+' / '+s.teacher.model))
  const conversation=make('div','chat')
  for (const m of s.messages) conversation.append(chatLine(m.role==='user',m.content))
  const bar=make('div','actions')
  for (const k of ['rejected','approved']) {
    const chosen=s.review===k
    bar.append(button(k==='approved'?'primary':'light',
      ()=>decide(s,chosen?'pending':k),icon(chosen?'undo':k==='approved'?'save':'skip'),
      chosen?(k==='approved'?'取消收录':'取消略过'):(k==='approved'?'收录':'略过')))
  }
  const el=make('article','entry',info,conversation,bar)
  el.setAttribute('aria-label',name)
  el.id=s.id
  return el
}
function empty(title,detail,action) {
  const box=make('div','empty',icon('star'),make('h2','',title),make('p','hint',detail))
  if (action) box.append(action)
  return box
}
function render() {
  counts()
  summary()
  const d=state.day, feed=by('feed'),tabs=by('tabs'),note=by('notice')
  feed.replaceChildren()
  feed.setAttribute('aria-busy','false')
  tabs.replaceChildren()
  note.replaceChildren()
  if (!d) {
    feed.append(empty('还没有梦境',state.view?.plan.enabled?'首批梦境生成后再来翻翻吧。':'开启夜间计划，让瑠璃子在夜里写下几段虚构对话。',
      button('primary',openPlan,icon('slider'),'设置夜间计划')))
    return
  }
  if(d.status!=='complete') note.append(make('span','',statusLine(d)+' · 请求 '+d.attempted+' 次，保留 '+d.saved+' 段'))
  if (d.issues?.length) note.append(make('span','',d.issues.join(' · ')))
  if(d.reme && d.reme.status!=='ready') note.append(make('span','',d.reme.status==='no_match'?'未匹配到合适的日记':'ReMe 取材失败 · '+d.reme.status))
  for (const [k,title] of Object.entries(labels)) {
    const el=button('',()=>{state.filter=k;render()},title,make('span','',String(k==='all'?d.saved:d[k])))
    el.setAttribute('aria-pressed',String(k===state.filter))
    tabs.append(el)
  }
  d.samples.forEach((s,i)=>{ if(state.filter==='all'||state.filter===s.review) feed.append(card(s,i)) })
  if (!feed.children.length) {
    if (!d.saved) feed.append(empty('这一夜没有留下对话',d.status==='running'?'生成中，稍后刷新查看。':'可以切换日期查看其他梦境。',button('light',showDates,icon('date'),'翻阅日记')))
    else feed.append(empty(state.filter==='pending'?'这一夜已审完':'这一栏还是空的','可以回到全部对话重新挑选。',button('light',()=>{state.filter='all';render()},'查看全部')))
  }
}
async function decide(s,review,undo=false) {
  if(state.busy || !state.day?.samples.includes(s)) return
  state.busy=true
  const old=s.review
  try {
    const next=await request('review',{night:state.day.night,id:s.id,review,revision:s.revision})
    Object.assign(s,next)
    if (state.view?.plan.morningEnabled) state.morning=await morningInfo()
    const opened=[...document.querySelectorAll('.entry details[open]')].map(el=>el.parentNode.id)
    render()
    for(const id of opened) if (by(id)) by(id).querySelector('details').open=true
    toast(review==='pending'?'已恢复待审':labels[review],undo?null:()=>decide(s,old,true))
  } catch (e) { toast(explain(e)) } finally { state.busy=false }
}
function showDates() { if (!state.busy) modal('选择日期',dates()) }
async function select(night,refresh=false) {
  if(state.busy) return
  state.busy=true
  by('toast').hidden=true
  sheet.close()
  by('reload').disabled=true
  try {
    if (refresh) {
      const [list,view,morning]=await Promise.all([request('list'),request('plan'),morningInfo()])
      state.view=view
      state.morning=morning
      state.more=list.more
      state.nights=list.nights
      if (!state.nights.some(d=>d.night===night)) night=state.nights[0]?.night
    }
    state.day=night?await request('night',{night}):null
    state.filter='all'
    render()
    window.scrollTo(0,0)
  } catch(e) {
    state.day=null
    summary()
    by('notice').replaceChildren()
    by('tabs').replaceChildren()
    by('feed').setAttribute('aria-busy','false')
    by('feed').replaceChildren(empty('没能翻开这一页',explain(e),button('light',()=>select(null,true),icon('reload'),'重新读取')))
  } finally { state.busy=false;by('reload').disabled=false }
}

function selectBox(items,value) {
  const el=make('select')
  for(const [key,title] of items) el.add(new Option(title,key))
  el.value=String(value)
  return el
}
function input(type,value) {
  const el=make('input')
  el.type=type
  if(type==='checkbox') el.checked=value
  else el.value=value
  el.autocomplete='off'
  return el
}
function field(title,el,cls='') { return make('label','field '+cls,make('span','',title),el) }
function copyBlock(text,label,done) {
  const value=make('p','copy-text',text)
  const feedback=make('p','hint')
  feedback.setAttribute('role','status')
  const copy=button('light wide',async()=>{
    try {
      await navigator.clipboard.writeText(text)
      feedback.textContent=done
    } catch {
      feedback.textContent='请长按上方文字，选择「复制」。'
      if (value.isConnected) window.getSelection()?.selectAllChildren(value)
    }
  },label)
  return make('div','copy-block',value,copy,feedback)
}
function bindingGuide(info) {
  if (!info?.path || info.state==='error') return make('p','warning','文件表暂不可用，请刷新日记，检查数据目录权限。')
  return make('div','setup',make('p','hint','在瑠璃子的私聊里打开 dsh-proactive 的「主动唤醒 → 新建闹钟 → 文件表」。将这条路径粘贴到「时间表文件」。'),
    copyBlock(info.path,'复制文件表路径','路径已复制，可以粘贴到文件表了。'),
    make('p','hint','唤醒指令可填「清晨邀约」。目标选「会话」，来源选「会话 ID」，确认是当前私聊，勾选「遵从免打扰时段」。'),
    make('p','hint','只需绑定一次。请勿绑定群聊或另建每日闹钟。'))
}
const validSession=id=>typeof id==='string' && /^[A-Za-z0-9._-]{1,200}$/.test(id) &&
  !/^\.{1,2}$|^dsh-[a-f\d]{24}$|^(?:sk-|ghp_)/i.test(id)

// Owner-initiated lookup only. Never use the latest session or a workspace fallback.
async function boundSession(path) {
  const control=new AbortController(),timer=setTimeout(()=>control.abort(),8000)
  try {
    const res=await fetch('/api/dsh-proactive/state',{method:'GET',cache:'no-store',
      credentials:'same-origin',mode:'same-origin',redirect:'error',signal:control.signal})
    if (!res.ok) throw new Error()
    const {alarms}=await res.json()
    if (!Array.isArray(alarms)) throw new Error()
    const files=alarms.filter(a=>a?.type==='file' && a.scheduleFile===path && a.state==='scheduled')
    const alarm=files[0]
    if (files.length!==1 || alarm.targetMode!=='resume' || alarm.targetSource!=='session' ||
        !validSession(alarm.targetSessionId)) return null
    return alarm.targetSessionId
  } finally { clearTimeout(timer) }
}
function planForm(view) {
  const p=view.plan
  const allProviders=[...new Set([p.provider,...view.providers])].filter(Boolean)
  const form=make('form','form')
  const enable=input('checkbox',p.enabled)
  const at=input('time',p.at)
  const limit=selectBox(Array.from({length:8},(_,i)=>[i+1,(i+1)+' 段']),p.nightly)
  const zone=input('text',p.timeZone)
  const zones=make('datalist')
  zones.id='zones'
  for (const name of ['Asia/Shanghai','Asia/Hong_Kong','Asia/Tokyo','UTC']) zones.append(new Option(name,name))
  zone.setAttribute('list',zones.id)
  zone.spellcheck=false
  const provider=selectBox([['','选择提供方'],...allProviders.map(v=>[v,v])],p.provider)
  const model=input('text',p.model)
  model.placeholder='选择或输入模型 ID'
  model.spellcheck=false
  model.autocapitalize='none'
  const choices=make('datalist')
  choices.id='models'
  model.setAttribute('list',choices.id)
  async function loadModels() {
    const key=provider.value
    choices.replaceChildren()
    if (!view.providers.includes(key)) return
    try {
      const {models}=await request('models',{provider:key})
      if(key===provider.value) for(const name of models) choices.append(new Option(name,name))
    } catch { /* A manually entered model ID is supported even without a catalog. */ }
  }
  provider.onchange=()=>{ model.value=provider.value===p.provider?p.model:'';loadModels() }
  if (p.provider) model.addEventListener('focus',loadModels,{once:true})
  const persona=selectBox([['chara-v2','chara-v2 角色卡'],...view.manual?[['manual','已有手工摘录']]:[]],
    view.manual?p.personaSource:'chara-v2')
  const example=input('checkbox',p.charaExamples)
  const exampleRow=field('使用卡内对话示例',example,'switch')
  const mode=selectBox([['off','仅使用虚构题库'],['themes','本地提炼 ReMe 主题'],
    ...p.remeMode==='summary'?[['summary','ReMe 摘要外发']]:[]],p.remeMode)
  const day=selectBox([['auto','自动 · 午前取前一天'],['previous','前一天'],['same','当天']],p.remeDay)
  const fallback=selectBox([['fiction','使用虚构题库'],['skip','跳过这一晚']],p.remeFallback)
  const service=selectBox([['plugin','沿用 DSH 官方插件'],['local','直连 Mac 本机 2333 端口']],p.remeLocal?'local':'plugin')
  const connection=view.direct?make('p','hint','连接到宿主已配置的 ReMe 地址。'):field('ReMe 连接',service)
  const privacy=make('p','hint')
  const more=make('div','extra',connection,field('取材日期',day),field('无合适素材时',fallback),privacy)
  const invite=input('checkbox',p.morningEnabled)
  const wake=input('time',p.morningAt)
  Object.assign(wake,{min:'05:00',max:'11:59',required:true})
  const chance=input('number',p.morningChance)
  Object.assign(chance,{min:'0',max:'100',step:'1',inputMode:'numeric',required:true})
  const approved=input('checkbox',p.morningApprovedOnly)
  const sharing=selectBox([['journal','独立聊梦'],['natural','自然聊梦']],p.morningMode||'journal')
  const session=input('text',p.morningSessionId||'')
  Object.assign(session,{spellcheck:false,autocapitalize:'none',placeholder:'识别或手动填写 DSH 会话 ID'})
  session.setAttribute('autocorrect','off')
  const feedback=make('p','hint')
  feedback.setAttribute('role','status')
  session.oninput=()=>{feedback.textContent=''}
  const detect=button('light wide',async()=>{
    const path=state.morning?.path
    if (!path) {feedback.textContent='无法读取文件表路径。请先保存清晨邀约并绑定私聊。';return}
    detect.disabled=session.readOnly=save.disabled=true
    feedback.textContent='正在核对这份文件表…'
    try {
      const id=await boundSession(path)
      if (id) {
        session.value=id
        feedback.textContent='已填入会话 ID。保存前请核对这是你和瑠璃子的私聊。'
      } else {
        feedback.textContent='没有找到唯一匹配的私聊。请检查文件表是否启用、目标是否选了「会话 ID」，或手动填写。'
      }
    } catch {
      feedback.textContent='无法读取 dsh-proactive 的闹钟。请检查插件，或手动填写私聊会话 ID。'
    } finally { detect.disabled=session.readOnly=false;save.disabled=!view.editable }
  },icon('reload'),'识别已绑定的私聊')
  const natural=make('fieldset','natural',
    make('p','hint','闹钟里只有邀约。当天在同一私聊里，第一句回复「好呀」「讲讲」或「想听」，梦境片段就会进入 DSH 会话历史并发给私聊模型。'),
    make('p','caution','ReMe 官方插件会跳过内部提示，但开启自动记忆后可采集你和瑠璃子说的话，仍可能把梦当成现实。'),
    field('私聊会话 ID',session),detect,feedback,
    make('p','hint','只绑定你和瑠璃子的私聊，勿填群聊 ID 或 ReMe 摘要 ID。'))
  const guidance=make('details','binding',make('summary','','如何绑定私聊',icon('down')),
    p.enabled && p.morningEnabled?bindingGuide(state.morning):make('p','hint','首次设置可先保存「独立聊梦」，绑定文件表后再切换到「自然聊梦」。'))
  const inviteNote=make('p','hint')
  const morning=make('fieldset','extra',make('div','pair',field('邀约时间',wake),field('每天概率（%）',chance)),
    make('p','hint','沿用夜间计划时区，限 05:00 至 11:59。遵守主动唤醒的静默时段。'),
    field('只分享已收录的梦',approved,'switch'),make('p','hint','默认也可聊待审的梦。已略过或取材自 ReMe 摘要的梦不会入选。'),
    field('聊梦方式',sharing),natural,inviteNote,guidance)
  const note=make('p','hint')
  const save=make('button','primary wide','保存计划')
  const status=make('p','warning')
  status.setAttribute('role','alert')
  function update() {
    exampleRow.hidden=persona.value!=='chara-v2'
    more.hidden=mode.value==='off'
    morning.hidden=morning.disabled=!invite.checked
    natural.hidden=natural.disabled=sharing.value!=='natural'
    inviteNote.textContent=!enable.checked?'请先启用每晚做梦。夜间计划暂停时，邀约也会暂停。':
      natural.hidden?'私聊只发邀请，梦境细节留在日记。唤醒可能消耗模型额度。':'也可以在日记里单独聊。唤醒和回复可能消耗模型额度。'
    privacy.textContent=mode.value==='summary'?'将发送选定会话的日记短摘要。关闭后只能从宿主配置重新开启。':
      (view.scoped?'限已指定的会话。':'范围包含此工作区内所有标准 DSH 会话，多角色共用时请先限定会话。')+
      ' 仅读取日记卡，发送改编后的情境。'
    save.textContent=enable.checked?'保存并启用':'保存计划'
    note.textContent=enable.checked?'生成会把人物材料和情境发给所选模型，可能产生费用。当前若在一小时启动窗口内，保存后可能很快开始。':'关停后保留已有日记，正在生成的批次会按原计划完成。'
  }
  for(const control of [enable,mode,persona,invite,sharing]) control.onchange=update
  update()
  const inputs=make('fieldset','',
    field('启用每晚做梦',enable,'switch lead'),
    make('div','pair',field('开始时间',at),field('每晚最多',limit)),field('时区',zone),zones,
    make('h3','','做梦模型'),make('p','hint','夜间生成和日记内聊天使用下方模型。自然聊梦沿用私聊会话的模型。'),
    field('DSH 提供方',provider),field('模型 ID',model),choices,
    make('h3','','角色与灵感'),field('人物材料',persona),exampleRow,field('梦境来源',mode),more,
    make('h3','','清晨邀约'),field('偶尔主动聊梦',invite,'switch'),morning)
  form.append(inputs,note,status,save)
  if(!view.editable) {
    inputs.disabled=true
    save.disabled=true
    status.textContent=errors.READ_ONLY
  }
  form.onsubmit=async ev=>{
    ev.preventDefault()
    if (save.disabled) return
    const values={enabled:enable.checked,at:at.value,timeZone:zone.value.trim(),nightly:Number(limit.value),
      provider:provider.value,model:model.value.trim(),personaSource:persona.value,charaExamples:example.checked,
      remeMode:mode.value,remeLocal:service.value==='local',remeDay:day.value,remeFallback:fallback.value,
      morningEnabled:invite.checked,...invite.checked?{morningAt:wake.value,morningChance:Number(chance.value),morningApprovedOnly:approved.checked,
        morningMode:sharing.value,morningSessionId:sharing.value==='natural'?session.value.trim():''}:{}}
    if (sharing.value==='journal' && p.morningMode==='natural') Object.assign(values,{morningMode:'journal',morningSessionId:''})
    const patch=Object.fromEntries(Object.entries(values).filter(([k,v])=>v!==p[k]))
    if (!Object.keys(patch).length) {sheet.close();return}
    if (values.enabled && (!values.model || !values.provider)) {status.textContent=errors.BAD_MODEL;return}
    if (values.morningEnabled && values.at<'12:00' && values.at>=values.morningAt) {
      status.textContent='请将清晨邀约安排在做梦之后。'
      wake.focus()
      return
    }
    if (values.morningMode==='natural' && (values.enabled || values.morningSessionId) && !validSession(values.morningSessionId)) {
      feedback.textContent=errors.BAD_SESSION
      session.focus()
      return
    }
    const action=values.morningMode==='natural'?
      '\n确认 '+values.morningSessionId+' 是你和瑠璃子的私聊吗？同意听梦后，梦境片段将留在 DSH 会话内并发给私聊模型。私聊内容可能被 ReMe 采集并误记为现实。\n':
      values.morningEnabled?'绑定文件表后，瑠璃子可能在清晨主动私聊。':''
    if (values.enabled && !window.confirm('确认使用 '+values.provider+' / '+values.model+' 每晚生成最多 '+values.nightly+' 段对话？'+action+'可能产生费用。')) return
    save.disabled=true
    inputs.disabled=true
    try {
      state.view=await request('save',{version:view.version,plan:patch})
      state.morning=await morningInfo()
      summary()
      if (sheet.open && panel.contains(form) && values.enabled && values.morningEnabled && !(p.enabled && p.morningEnabled)) {
        modal('计划已保存 · 绑定私聊',make('div','form',bindingGuide(state.morning),
          button('primary wide',()=>sheet.close(),'知道了')))
        return
      }
      if(panel.contains(form)) sheet.close()
      toast('夜间计划已保存')
    } catch(e) {
      status.textContent=explain(e)
      inputs.disabled=false
      save.disabled=false
      status.scrollIntoView({block:'nearest'})
    }
  }
  return form
}
async function openPlan() {
  const wait=make('p','waiting','读取计划中…')
  modal('夜间计划',wait)
  try {
    const [view,morning]=await Promise.all([request('plan'),morningInfo()])
    state.view=view
    state.morning=morning
    summary()
    if(sheet.open && panel.contains(wait)) modal('夜间计划',planForm(state.view))
  } catch(e) { wait.textContent=explain(e) }
}
function openChat() {
  if (state.busy || !state.morning?.available) return
  const {plan,version}=state.view
  const consent=make('div','form dream-consent',
    make('p','','让瑠璃子讲讲昨晚的梦？'),
    make('p','hint','开场和每次回复都会将人物材料、梦境和本段对话发给 '+plan.provider+' / '+plan.model+'，可能产生费用。'),
    make('p','hint','可以追问 5 次。聊天只在内存中保留 20 分钟，关闭后无法续聊。不会写入 ReMe、普通会话或训练集。'),
    make('p','hint',plan.morningMode==='natural'?'这里是独立聊梦。若直接在私聊回复邀约，聊天内容可能进入 ReMe。':'请把梦里的事留在这里。回到普通私聊时，只说希望她记住的现实。'),
    button('primary wide',()=>beginChat(version),icon('dawn'),'听她讲梦'))
  modal('聊聊昨晚',consent)
}
function beginChat(version) {
  const log=make('div','chat')
  log.setAttribute('role','log')
  const status=make('p','hint')
  status.setAttribute('role','status')
  const draft=make('textarea')
  draft.rows=2
  draft.maxLength=400
  draft.placeholder='想问她什么？'
  draft.setAttribute('aria-label','回复瑠璃子')
  draft.autocomplete='off'
  const send=make('button','primary','发送')
  const compose=make('form','compose',draft,send)
  // Deliberately fixed. No context, identifiers or model/user text cross into the clipboard.
  const handoff=make('details','binding',make('summary','','带回私聊',icon('down')),
    copyBlock('我刚听瑠璃子讲了她昨晚的梦，梦里的情节都是虚构的。','只复制这句话','已复制。是否发送由你决定。'),
    make('p','hint','普通私聊可能被 ReMe 记住。'))
  handoff.hidden=true
  const conversation=make('div','dream-talk',make('p','hint','梦境故事 · 只在这里聊，关闭即结束'),handoff,log,status,compose)
  modal('聊聊昨晚',conversation)
  let id,closed=false
  const release=()=>request('chat',{action:'close',id}).catch(()=>{})
  const timer=setTimeout(()=>{
    if (panel.contains(conversation)) {sheet.close();toast('20 分钟到了，梦话已结束。')}
  },20*60*1000)
  function finish() {
    closed=true
    clearTimeout(timer)
    sheet.removeEventListener('close',finish)
    window.removeEventListener('pagehide',finish)
    conversation.replaceChildren()
    if (id) release()
  }
  sheet.addEventListener('close',finish)
  window.addEventListener('pagehide',finish)
  draft.oninput=()=>{send.disabled=!draft.value.trim()}
  compose.onsubmit=ev=>{
    ev.preventDefault()
    if (!send.disabled && id && draft.value.trim()) tell(draft.value.trim())
  }
  async function tell(text) {
    compose.hidden=!id
    send.disabled=draft.readOnly=true
    status.className='hint'
    status.textContent=id?'瑠璃子正在回复…':'瑠璃子正在回想昨晚的梦…'
    const line=text?chatLine(true,text):null
    if (line) { log.append(line);draft.value='' }
    panel.scrollTop=panel.scrollHeight
    try {
      const result=await request('chat',id?{action:'say',id,text}:{action:'open',version})
      if (closed || !sheet.open || !panel.contains(conversation)) {
        // The owner may have dismissed the opening turn before its id arrived.
        if (!id) {id=result.id;release()}
        return
      }
      id=result.id
      handoff.hidden=false
      log.append(chatLine(false,result.reply))
      compose.hidden=!result.remaining
      status.textContent=result.remaining?'还能追问 '+result.remaining+' 次 · 每次最多 400 字':'今天先聊到这里吧。'
    } catch(e) {
      if (closed) return
      line?.remove()
      draft.value=text||''
      status.className='warning'
      status.textContent=explain(e)
      if (!id || ['CHAT_EXPIRED','CONFLICT','NOT_OWNER','NO_CARD'].includes(e.message)) compose.hidden=true
    } finally {
      draft.readOnly=false
      draft.oninput()
      if (!closed && panel.contains(conversation)) panel.scrollTop=panel.scrollHeight
    }
  }
  tell()
}
function openExport() {
  const available=state.nights.filter(d=>d.approved)
  const rows=make('div','export-list')
  const checks=available.map(d=>{
    const box=input('checkbox',d.night===state.day?.night)
    rows.append(field(d.night+'　'+d.approved+' 段',box,'check'))
    return box
  })
  const error=make('p','warning')
  const download=button('primary wide',async()=>{
    const nights=available.filter((_,i)=>checks[i].checked).map(d=>d.night)
    download.disabled=true
    error.textContent=''
    try {
      const {count,text}=await request('export',{nights})
      if (!count) throw new Error('CONFLICT')
      if (!sheet.open || !panel.contains(download)) return
      const link=make('a','','保存 JSONL')
      link.href=URL.createObjectURL(new Blob([text],{type:'application/x-ndjson'}))
      link.download='ruriko-'+nights.at(-1)+(nights.length>1?'_'+nights[0]:'')+'.jsonl'
      document.body.append(link)
      link.click()
      link.remove()
      setTimeout(()=>URL.revokeObjectURL(link.href),60000)
      sheet.close()
      toast('已生成 '+count+' 段对话的 JSONL')
    } catch(e) {error.textContent=explain(e)}
    finally {download.disabled=false}
  })
  function refresh() {
    const selected=available.filter((_,i)=>checks[i].checked)
    const count=selected.reduce((n,d)=>n+d.approved,0)
    download.disabled=!count||selected.length>31
    download.replaceChildren(icon('export'),'下载 '+count+' 段对话')
    error.textContent=selected.length>31?'一次最多选择 31 晚。':''
  }
  const chooseAll=button('light wide',()=>{
    const all=checks.slice(0,31).every(c=>c.checked)
    checks.forEach((c,i)=>{c.checked=i<31&&!all})
    refresh()
  },checks.length>31?'选择最近 31 晚 / 清空':'全选 / 清空')
  rows.onchange=refresh
  refresh()
  modal('导出已收录',available.length?make('div','form',make('p','hint',
    '从已加载的日记中选择日期。每行一段多轮对话，仅包含 messages。下载文件将保存到当前设备。'),
    chooseAll,rows,error,download):empty('还没有收录的对话','收录喜欢的梦境后，就可以导出 JSONL。'))
}
for(const [id,key] of Object.entries({logo:'moon',reload:'reload',export:'export',settings:'slider',close:'close'})) by(id).append(icon(key))
by('settings').onclick=by('schedule').onclick=openPlan
by('reload').onclick=()=>select(null,true)
by('export').onclick=openExport
by('choose').onclick=showDates
by('close').onclick=()=>sheet.close()
sheet.addEventListener('close',()=>panel.replaceChildren())
sheet.addEventListener('click',e=>{
  const b=sheet.getBoundingClientRect()
  if (e.target===sheet&&(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)) sheet.close()
})
window.addEventListener('pageshow',e=>{ if(e.persisted) select(null,true) })
select(null,true)
