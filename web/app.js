'use strict'
// No framework, browser storage, analytics, external assets or user-supplied HTML.
const by = id => document.getElementById(id)
const sheet = by('sheet'), panel = by('panel')
const paths = {
  persona:'M16 21H4v-2a6 6 0 0 1 12 0v2M14 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M19 3v6m-3-3h6',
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
  BAD_TIME:'请检查时间与时区。',BAD_PRESET:'请填写瑠璃子日常聊天使用的预设 ID。',
  BAD_SESSION:'请填写有效的 DSH 私聊会话 ID，或留空以仅绑定预设。不能使用 ReMe 摘要 ID。',
  NO_STYLE:'分角色做梦需要一张已确认的小瑠角色卡。请点日记右上角的人物图标，先完成审核。',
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
const state={nights:[],more:false,day:null,view:null,recall:null,filter:'all',busy:false}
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
function summary(day=state.day) {
  const plan=state.view?.plan
  by('choose').disabled=!state.nights.length
  by('dateLabel').textContent=day ? day.night.slice(0,4)+' 年　'+week(day.night) : '瑠璃子的梦境'
  by('choose').replaceChildren(day?short(day.night):'晚安',...(state.nights.length?[icon('down')]:[]))
  by('schedule').replaceChildren(icon('clock'),plan?.enabled ?
    '每晚 '+plan.at+' · 最多 '+plan.nightly+' 段' : plan?'夜间计划已暂停':'查看夜间计划')
  by('timeline').replaceChildren(dates())
  by('export').disabled=!state.nights.length
  const banner=by('recall'),info=state.recall
  by('legacyWarning').hidden=info?.legacy!=='error'
  banner.hidden=!(plan?.enabled && (plan.recallEnabled || plan.journalChatEnabled) && info)
  by('boundary').textContent=plan?.enabled && plan.recallEnabled?'日记聊梦独立进行 · 私聊内容可能进入 ReMe':'梦境是虚构的 · 日记不会回写 ReMe'
  banner.replaceChildren()
  if (!banner.hidden) {
    const canChat=info.available && plan.journalChatEnabled
    const status={off:'聊梦已暂停',waiting:plan.recallApprovedOnly?'暂无已收录的可用片段':'暂无可用片段',error:'无法读取梦境状态'}
    const scope=plan.recallSessionId?'指定私聊':'同预设的私聊'
    const location=plan.recallEnabled?scope+(canChat?'和日记都可聊梦':'可聊梦'):'只在日记里聊'
    banner.append(icon('dawn'),make('div','subject',make('strong','','昨晚的梦'),
      make('small','',info.available?location:status[info.state]||'请检查聊梦设置')),
      canChat?button('primary',openChat,'聊聊昨晚'):button('light',openPlan,icon('slider'),'设置'))
  }
}
const recallInfo=()=>request('recall').catch(()=>({state:'error'}))
function dates() {
  const group=make('div','dates')
  for(const d of state.nights) {
    const el=button('date-row',()=>select(d.night),
      make('span','',short(d.night),make('small','',d.night.slice(0,4)+' · '+week(d.night))),
      make('span','score',d.error?statusLine(d):d.pending?d.pending+' 待审':d.saved?d.approved+' 收录':statusLine(d)))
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
const stageNames={archive:'检查语料',reme:'ReMe 取材',card:'读取角色卡',scene:'准备场景',
  generate:'调用模型',validate:'校验对话',save:'保存语料',checkpoint:'记录进度',finalize:'保存结果',run:'夜间任务'}
function statusLine({status,error}) {
  if (status==='storage_error' && error) return '存储失败'
  return ({failed:'运行失败',running:'生成中',skipped:'已跳过',storage_error:'数据异常',cancelled:'已中止',empty:'未通过筛选',partial:'部分完成'})[status]||'暂无记录'
}
function showStatus(note,d) {
  if (d.status!=='complete') note.append(make('span','',statusLine(d)+' · 请求 '+d.attempted+' 次，保留 '+d.saved+' 段'))
  if (d.rounds) note.append(make('span','','分角色 · 每段 '+d.rounds+' 轮'+(d.status==='complete'?' · 请求 '+d.attempted+' 次':'')))
  if (d.error) note.append(make('span','',(stageNames[d.error.stage]||'夜间任务')+' · '+d.error.code))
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
  if (s.director) {
    const {simulator,outline,styleVersion,judge}=s.director
    info.append(make('p','teacher',make('strong','','导演'),outline.provider+' / '+outline.model),
      make('p','teacher',make('strong','','模拟小瑠 · 卡片第 '+styleVersion+' 版'),simulator.provider+' / '+simulator.model))
    if (judge) info.append(make('p','teacher',make('strong','','评审'),judge.provider+' / '+judge.model))
  }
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
  showStatus(note,d)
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
    if (state.view?.plan.recallEnabled || state.view?.plan.journalChatEnabled) state.recall=await recallInfo()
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
      const [list,view,recall]=await Promise.all([request('list'),request('plan'),recallInfo()])
      state.view=view
      state.recall=recall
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
    const saved=e.message==='ARCHIVE_ERROR' && state.nights.find(item=>item.night===night)
    summary(saved)
    by('notice').replaceChildren()
    if (saved?.error) showStatus(by('notice'),saved)
    by('tabs').replaceChildren()
    by('feed').setAttribute('aria-busy','false')
    by('feed').replaceChildren(empty('没能翻开这一页',explain(e),button('light',()=>select(night,true),icon('reload'),'重新读取')))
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
  function routePicker(prefix,title,base=false) {
    const prev=base?p.provider:p[prefix+'Provider']
    const saved=base?p.model:p[prefix+'Model']
    const ids=[...new Set([prev,...allProviders])].filter(Boolean)
    const provider=selectBox([['',base||prefix==='judge'?'选择提供方':'沿用做梦模型'],...ids.map(v=>[v,v])],prev)
    const model=input('text',saved)
    Object.assign(model,{placeholder:'选择或输入模型 ID',spellcheck:false,autocapitalize:'none'})
    const choices=make('datalist')
    choices.id=prefix+'models'
    model.setAttribute('list',choices.id)
    async function loadModels() {
      const key=provider.value
      choices.replaceChildren()
      if (!view.providers.includes(key)) return
      try {
        const {models}=await request('models',{provider:key})
        if(key===provider.value) for(const name of models) choices.append(new Option(name,name))
      } catch { /* The ID may be entered manually when no catalog is available. */ }
    }
    const row=field(base?'模型 ID':title+'模型 ID',model)
    row.hidden=!base && !prev
    provider.onchange=()=>{
      model.value=provider.value===prev?saved:''
      row.hidden=!base && !provider.value
      loadModels()
    }
    if (prev) model.addEventListener('focus',loadModels,{once:true})
    return {provider,model,rows:[field(base?'DSH 提供方':title+'提供方',provider),row,choices]}
  }
  const teacher=routePicker('','',true)
  const {provider,model}=teacher
  const director=input('checkbox',p.directorEnabled)
  const rounds=selectBox([2,3,4].map(n=>[n,n+' 轮 · '+(1+2*n)+' 次请求']),p.directorRounds)
  const outline=routePicker('director','导演')
  const speaker=routePicker('simulator','模拟小瑠')
  const judge=input('checkbox',p.judgeEnabled)
  const judgeRoute=routePicker('judge','评审')
  const judgeBox=make('fieldset','extra',...judgeRoute.rows,make('p','hint','评审模型只收到合成对话。每段额外请求 1 次，仍需手动收录。'))
  const budget=make('p','warning')
  const requestLimit=()=>Number(limit.value)*(1+2*Number(rounds.value)+Number(judge.checked))
  const cast=make('fieldset','extra',field('每段轮数',rounds),budget,
    make('p','hint','导演写开场，模拟小瑠和瑠璃子轮流发言。瑠璃子使用上面的做梦模型。各角色可用同一模型。'),
    ...outline.rows,...speaker.rows,field('额外模型评审',judge,'switch'),judgeBox,
    make('p','hint','只有模拟小瑠的请求会附上你确认的角色卡。可在日记右上角的人物图标里查看和编辑。两位角色都会看到已说出的台词。'))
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
  const recall=input('checkbox',p.recallEnabled)
  const diary=input('checkbox',p.journalChatEnabled)
  const approved=input('checkbox',p.recallApprovedOnly)
  const preset=input('text',p.recallPreset||'')
  const session=input('text',p.recallSessionId||'')
  for (const id of [preset,session]) {
    Object.assign(id,{spellcheck:false,autocapitalize:'none'})
    id.setAttribute('autocorrect','off')
  }
  preset.placeholder='输入日常聊天使用的预设 ID'
  session.placeholder='留空即可跟随预设'
  const privateChat=make('fieldset','private-chat')
  const bindings=view.bindings||[]
  if (bindings.length) {
    // Never drop a stored pin just because its session is no longer active.
    const presets=[...new Set(bindings.map(b=>b.preset))]
    const pick=selectBox([['','手动填写或选择绑定范围']],'')
    const addGroup=(label,options)=>{
      const group=make('optgroup')
      group.label=label
      for(const [key,title] of options) group.append(new Option(title,key))
      pick.append(group)
    }
    addGroup('仅绑定预设',presets.map((name,i)=>['preset:'+i,name+' · 仅预设']))
    addGroup('同时绑定会话',bindings.map((b,i)=>[i,b.preset+' · '+b.sessionId]))
    const current=bindings.findIndex(b=>b.sessionId===session.value && b.preset===preset.value)
    if (session.value && current>=0) pick.value=String(current)
    if (!session.value && presets.includes(preset.value)) pick.value='preset:'+presets.indexOf(preset.value)
    pick.onchange=()=>{
      if (!pick.value) return
      if (pick.value.startsWith('preset:')) {
        preset.value=presets[Number(pick.value.slice(7))]
        session.value=''
        return
      }
      const chosen=bindings[Number(pick.value)]
      preset.value=chosen.preset
      session.value=chosen.sessionId
    }
    preset.oninput=session.oninput=()=>{pick.value=''}
    privateChat.append(field('从活跃会话填入',pick))
  }
  privateChat.append(field('聊天预设 ID',preset),field('私聊会话 ID（选填）',session),
    make('p','hint','留空时，同预设的私聊都能聊梦。Discord 用 /new 后沿用原预设即可。填写 ID 可限定单个会话。'),
    make('p','hint','请选择个人专用预设。插件会拦截已识别的群聊，桥接端未标明会话类型时无法区分。'),
    make('p','warning','调用时，梦境片段会发给聊天模型并留在会话历史里。ReMe 可能采集聊天内容。'))
  const filter=make('fieldset','extra',field('只聊已收录的梦',approved,'switch'),
    make('p','hint','同时适用于私聊和日记。关闭时也可聊待审的梦。已略过或取材自 ReMe 摘要的梦不会入选。'))
  const legacy=make('p','hint')
  if (state.recall?.legacy==='cleared') legacy.textContent='旧版梦境文件表已清空，可以删除对应的文件表闹钟。'
  else if (state.recall?.legacy==='error') legacy.textContent=by('legacyWarning').textContent
  else legacy.hidden=true
  const note=make('p','hint')
  const save=make('button','primary wide','保存计划')
  const status=make('p','warning')
  status.setAttribute('role','alert')
  function update() {
    cast.hidden=cast.disabled=!director.checked
    judgeBox.hidden=judgeBox.disabled=!judge.checked
    for (const option of rounds.options) {
      const n=Number(option.value)
      option.textContent=n+' 轮 · 每段 '+(1+2*n+Number(judge.checked))+' 次请求'
    }
    budget.textContent='每晚最多 '+requestLimit()+' 次模型请求，可能产生费用。建议先设为每晚 1 段。'
    exampleRow.hidden=persona.value!=='chara-v2'
    more.hidden=mode.value==='off'
    privateChat.hidden=privateChat.disabled=!recall.checked
    filter.hidden=filter.disabled=!recall.checked && !diary.checked
    privacy.textContent=mode.value==='summary'?'将发送选定会话的日记短摘要。关闭后只能从宿主配置重新开启。':
      (view.scoped?'限已指定的会话。':'范围包含此工作区内所有标准 DSH 会话，多角色共用时请先限定会话。')+
      ' 仅读取日记卡，发送改编后的情境。'
    save.textContent=enable.checked?'保存并启用':'保存计划'
    note.textContent=enable.checked?'生成会把人物材料和情境发给所选模型，可能产生费用。当前若在一小时启动窗口内，保存后可能很快开始。':'暂停后会保留日记，私聊回忆和日记聊梦也会暂停。正在生成的批次会按原计划完成。'
  }
  for(const control of [enable,mode,persona,recall,diary,director,limit,rounds,judge]) control.onchange=update
  update()
  const inputs=make('fieldset','',
    field('启用每晚做梦',enable,'switch lead'),
    make('div','pair',field('开始时间',at),field('每晚最多',limit)),field('时区',zone),zones,
    make('h3','','做梦模型'),make('p','hint','夜间生成和日记内聊天使用下方模型。私聊沿用当前会话的模型。'),
    ...teacher.rows,
    make('h3','','Dream Director'),field('分角色做梦',director,'switch'),cast,
    make('h3','','角色与灵感'),field('人物材料',persona),exampleRow,field('梦境来源',mode),more,
    make('h3','','昨晚的梦'),legacy,
    field('允许在私聊中回忆',recall,'switch'),
    make('p','hint','你发来消息后，瑠璃子可以根据话题决定是否回忆昨晚的梦。不会定时发消息。'),privateChat,
    field('在日记里独立聊梦',diary,'switch'),
    make('p','hint','从日记首页进入，聊天不会写入 DSH 会话、ReMe 或训练集。'),filter)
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
      directorEnabled:director.checked,directorRounds:Number(rounds.value),
      provider:provider.value,model:model.value.trim(),personaSource:persona.value,charaExamples:example.checked,
      remeMode:mode.value,remeLocal:service.value==='local',remeDay:day.value,remeFallback:fallback.value,
      journalChatEnabled:diary.checked,recallEnabled:recall.checked,recallApprovedOnly:approved.checked}
    if (director.checked) {
      values.judgeEnabled=judge.checked
      if (judge.checked && !judgeRoute.provider.value) {status.textContent=errors.BAD_MODEL;return}
      const roles=[['director',outline],['simulator',speaker]]
      if (judge.checked) roles.push(['judge',judgeRoute])
      for (const [prefix,r] of roles) {
        values[prefix+'Provider']=r.provider.value
        values[prefix+'Model']=r.provider.value?r.model.value.trim():''
        if (r.provider.value && !r.model.value.trim()) {status.textContent=errors.BAD_MODEL;return}
      }
    }
    // Pausing recall must not turn an exact pin into preset-wide access on resume.
    if (recall.checked) Object.assign(values,{recallPreset:preset.value.trim(),recallSessionId:session.value.trim()})
    const patch=Object.fromEntries(Object.entries(values).filter(([k,v])=>v!==p[k]))
    if (!Object.keys(patch).length) {sheet.close();return}
    if (values.enabled && (!values.model || !values.provider)) {status.textContent=errors.BAD_MODEL;return}
    if (values.recallEnabled && !values.recallPreset) {
      status.textContent=errors.BAD_PRESET
      preset.focus()
      return
    }
    const confirmation=[]
    if (values.enabled) confirmation.push('确认使用 '+values.provider+' / '+values.model+' 每晚生成最多 '+values.nightly+' 段对话？可能产生费用。')
    if (values.enabled && values.directorEnabled) {
      const route=r=>(r.provider.value||values.provider)+' / '+(r.provider.value?r.model.value.trim():values.model)
      confirmation.push('每晚最多 '+requestLimit()+' 次模型请求。',
        '导演使用 '+route(outline)+(values.remeMode==='summary'?'，会收到 ReMe 摘要。':'。'),
        '模拟小瑠使用 '+route(speaker)+'，会收到已确认的角色卡。两位角色会看到此前的台词。')
      if (judge.checked) confirmation.push('评审使用 '+route(judgeRoute)+'，会收到完整合成对话。')
    }
    if (values.recallEnabled && (values.enabled || !p.recallEnabled || 'recallPreset' in patch || 'recallSessionId' in patch)) {
      if (values.recallSessionId) {
        confirmation.push('请确认这是你和瑠璃子的私聊。',values.recallPreset+' · '+values.recallSessionId)
      } else {
        if (p.recallSessionId) confirmation.push('将解除单个会话的限制。')
        confirmation.push('同样使用「'+values.recallPreset+'」的其他会话也可能读到梦境，包括 /new 后的新会话。请确认这是你的个人专用预设。')
      }
      confirmation.push('瑠璃子可以自行调用工具。梦境片段会发给聊天模型并留在会话历史里。ReMe 可能采集聊天内容。')
    }
    if (confirmation.length && !window.confirm(confirmation.join('\n'))) return
    save.disabled=true
    inputs.disabled=true
    try {
      state.view=await request('save',{version:view.version,plan:patch})
      state.recall=await recallInfo()
      summary()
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
    const [view,recall]=await Promise.all([request('plan'),recallInfo()])
    state.view=view
    state.recall=recall
    summary()
    if(sheet.open && panel.contains(wait)) modal('夜间计划',planForm(state.view))
  } catch(e) { wait.textContent=explain(e) }
}
function openChat() {
  if (state.busy || !state.view?.plan.enabled || !state.view.plan.journalChatEnabled || !state.recall?.available) return
  const {plan,version}=state.view
  const consent=make('div','form dream-consent',
    make('p','','让瑠璃子讲讲昨晚的梦？'),
    make('p','hint','开场和每次回复都会将人物材料、梦境和本段对话发给 '+plan.provider+' / '+plan.model+'，可能产生费用。'),
    make('p','hint','可以追问 5 次。聊天只在内存中保留 20 分钟，关闭后无法续聊。不会写入 ReMe、普通会话或训练集。'),
    make('p','hint',plan.recallEnabled?'私聊回忆已另外开启。瑠璃子也可在私聊中想起这个梦，私聊内容可能进入 ReMe。':'请把梦里的事留在这里。回到普通私聊时，只说希望她记住的现实。'),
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
for(const [id,key] of Object.entries({logo:'moon',persona:'persona',reload:'reload',export:'export',settings:'slider',close:'close'})) by(id).append(icon(key))
by('settings').onclick=by('schedule').onclick=openPlan
by('reload').onclick=()=>select(null,true)
by('persona').onclick=()=>window.openDreamPersona({request,modal,toast})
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
