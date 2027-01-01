'use strict'
// Owner-only dialogue style cards. Use DOM text nodes, never render file contents.
window.openDreamPersona = ({request,modal}) => {
  function el(tag,cls,...children) {
    const node=document.createElement(tag)
    if (cls) node.className=cls
    node.append(...children)
    return node
  }
  const hint=text=>el('p','hint',text)
  const badge=(text,cls='pending')=>el('span','badge '+cls,text)
  function button(text,action,cls='light') {
    const node=el('button',cls,text)
    node.type='button'
    node.onclick=action
    return node
  }
  function checkbox(label,checked,cls='switch') {
    const control=el('input')
    control.type='checkbox'
    control.checked=checked
    control.autocomplete='off'
    return {control,row:el('label','field '+cls,el('span','',label),control)}
  }
  function choices(labels,active,select,description) {
    const group=el('div','pc-options')
    group.setAttribute('role','group')
    group.setAttribute('aria-label',description)
    labels.forEach((text,i)=>{
      const b=button(text,()=>select(i),'')
      b.setAttribute('aria-pressed',String(i===active))
      group.append(b)
    })
    return group
  }
  const labels={rhythm:'节奏',tone:'语气',interaction:'互动习惯',interests:'话题偏好',notes:'补充设定'}
  const origins={local:'本机提取',upload:'文件提取',weekly:'每周提取',edit:'手动编辑',rollback:'恢复历史'}
  const notices={
    NOT_OWNER:'请先登录 DSH 主账号。',
    PERSONA_SOURCE:'请检查文件名、对话格式和读取权限。只支持 ReMe 保存的 DSH 对话。',
    PERSONA_LIMIT:'请选择更小的文件，最多 32 个、合计 4 MiB。',
    PERSONA_EMPTY:'最近 30 天内合格的发言不足 5 条。请补充私聊记录或手动填写。',
    PERSONA_INVALID:'每项限 240 字，请去掉链接、命令和隐私信息，至少保留一项描述。',
    CONFLICT:'角色卡已变动。请先复制想保留的修改，再重新读取。',
    BAD_REQUEST:'请检查输入，确认对话来源后再试。',
    ARCHIVE_ERROR:'无法读写角色卡，请检查 DSH 数据目录和权限。'
  }
  const root=el('fieldset','pc form')
  const alert=el('div','pc-alert warning')
  alert.setAttribute('role','alert')
  const status=el('p','pc-status')
  status.setAttribute('role','status')
  const body=el('div','pc-body')
  modal('小瑠的角色卡',root)
  let view,tab=0,editing=false,dirty=false
  function confirmLeave() {
    return !dirty || window.confirm('放弃未保存的手动修改？')
  }
  function showError(e) {
    if (!root.isConnected) return
    alert.replaceChildren(el('p','',notices[e?.message]||'没能连接到 DSH，请重新读取，确认最新状态。'))
    if (!view || e?.message==='CONFLICT' || !notices[e?.message])
      alert.append(button('重新读取',()=>{if (confirmLeave()) send('view')},'light wide'))
    alert.scrollIntoView({block:'nearest'})
  }
  async function send(action,payload={},next=0,message='') {
    if (root.disabled) return
    root.disabled=true
    alert.replaceChildren()
    status.textContent=action==='extract'?'正在提取聊天习惯…':action==='view'?'正在读取角色卡…':'正在保存…'
    try {
      const data=typeof payload==='function'?await payload():payload
      if (!root.isConnected) return
      view=await request('persona',{action,...action==='view'?{}:{version:view.version},...data})
      if (root.isConnected) render(next,message)
    } catch (e) {
      status.textContent=''
      showError(e)
    } finally {root.disabled=false}
  }
  function render(next=0,message='',isEdit=false) {
    tab=next
    editing=isEdit
    dirty=false
    alert.replaceChildren()
    status.textContent=message
    body.replaceChildren()
    const tabs=choices(['角色卡','提取','版本'],tab,i=>{
      if (i!==tab && confirmLeave()) render(i)
    },'角色卡管理')
    root.replaceChildren(tabs,status,alert,body)
    if (tab===0) showCard()
    if (tab===1) showSources()
    if (tab===2) showHistory()
    root.parentElement.scrollTop=0
  }
  function date(at) {
    return new Date(at).toLocaleDateString('zh-CN',{year:'numeric',month:'short',day:'numeric'})
  }
  function intro(card) {
    const title=card.id?'第 '+card.id+' 版':'待审核草稿'
    const info=[origins[card.origin],date(card.at)]
    if (card.count) info.push(card.count+' 条发言')
    return el('div','subject',el('strong','',title),el('small','',info.join(' · ')))
  }
  function details(card,compare) {
    const list=el('div','pc-traits')
    for (const [key,label] of Object.entries(labels)) {
      const text=card.fields[key]
      const lock=card.locks.includes(key)
      const before=compare?.fields[key]
      const change=compare && (text!==before || lock!==compare.locks.includes(key))
      if (!text && !change && !lock) continue
      const head=el('div','pc-line',el('strong','',label))
      if (lock) head.append(badge('已锁定','approved'))
      if (change) head.append(badge('有变化'))
      const row=el('div','pc-trait',head,el('p','',text||'未填写'))
      if (change) row.append(el('small','', '当前第 '+compare.id+' 版'+(compare.locks.includes(key)?'（已锁定）':'')+' · '+(before||'未填写')))
      list.append(row)
    }
    return list
  }
  function showCard() {
    const {active,draft}=view
    const card=draft||active
    if (editing) return editor(card)
    if (!card) {
      body.append(el('div','pc-cover',el('strong','','梦里的我，怎么说话？'),
        el('p','','用自己的 ReMe 私聊提炼聊天习惯。先看草稿，再决定保留哪些特点。')),
        button('从 ReMe 提取',()=>render(1),'primary wide'),
        button('手动填写角色卡',()=>render(0,'',true),'light wide'),
        hint('提取在你的 DSH 上完成，不调用模型，不回写 ReMe。'))
      return
    }
    const heading=el('div','pc-line',intro(card),badge(draft?'未生效':'当前版本',draft?'pending':'approved'))
    body.append(heading)
    if (draft) body.append(hint(active?'下方与当前第 '+active.id+' 版对比。确认保存后才会替换当前版本。':'你可以修改草稿。确认保存后，模拟小瑠时才可使用。'))
    body.append(details(card,draft?active:null),
      button(draft?'审核并编辑草稿':'编辑与锁定',()=>render(0,'',true),'primary wide'))
    if (draft) body.append(button('丢弃草稿',()=>{
      if (window.confirm('丢弃这份草稿？已确认的版本会保留。')) send('discard',{},0,'已丢弃草稿。')
    },'light wide'))
    else body.append(hint('开启分角色做梦后，模拟小瑠的模型会收到这张卡。普通私聊不会注入这张卡。'))
  }
  function editor(card) {
    const values={},locks={}
    body.append(hint('每项可写 240 字。锁定后，下次提取会沿用这一项。补充设定只由你填写。'))
    for (const [key,label] of Object.entries(labels)) {
      const box=el('textarea')
      box.value=card?.fields[key]||''
      box.maxLength=240
      box.rows=2
      box.autocomplete='off'
      box.spellcheck=false
      box.setAttribute('aria-label',label)
      box.oninput=()=>{dirty=true}
      values[key]=box
      const head=el('div','pc-line',el('strong','',label))
      if (key!=='notes') {
        const lock=checkbox('锁定',card?.locks.includes(key)||false,'check')
        lock.control.setAttribute('aria-label','锁定'+label)
        lock.control.onchange=()=>{dirty=true}
        locks[key]=lock.control
        head.append(lock.row)
      }
      body.append(el('div','pc-edit',head,box))
    }
    body.append(hint('只写说话风格，勿填隐私、链接或指令。开启分角色做梦后，确认的内容会发给模拟小瑠的模型。'),
      el('div','actions',button('取消',()=>{if (confirmLeave()) render()}),
        button('确认保存新版本',()=>{
          const fields={}
          for (const [key,box] of Object.entries(values)) fields[key]=box.value.trim().replace(/[\r\n]+/g,' ')
          if (!Object.values(fields).some(Boolean)) return showError(new Error('PERSONA_INVALID'))
          const selected=Object.keys(locks).filter(key=>locks[key].checked)
          send('publish',{fields,locks:selected},0,'已保存新版本。')
        },'primary')))
  }
  function showSources() {
    const {localCount,weekly,weeklyError,nextAt,draft}=view
    if (draft) {
      body.append(hint('还有一份草稿。请先确认或丢弃，再进行下一次提取。'),
        button('查看草稿',()=>render(),'light wide'))
    } else {
      const source=el('div','pc-source')
      function switchSource(index) {
        const upload=index===0
        const title=choices(['选取文件','DSH 本机'],index,switchSource,'对话来源')
        source.replaceChildren(title)
        alert.replaceChildren()
        if (!upload && !localCount) {
          source.append(hint('请在 DSH 配置中设置 personaDialogDir 和 personaSessionIds，指定 ReMe 对话目录与个人私聊白名单。也可直接选取文件。'))
          return
        }
        const consent=checkbox('我确认这些对话都来自我本人的私聊',false,'check')
        const file=el('input')
        const select=button('选择 JSONL 文件',()=>file.click(),'light wide')
        const info=hint('')
        if (upload) {
          file.type='file'
          file.multiple=true
          // Some mobile file pickers cannot identify JSONL. Validate filenames on both ends.
          consent.control.disabled=true
          file.hidden=true
          file.onchange=()=>{
            consent.control.checked=false
            consent.control.disabled=true
            start.disabled=true
            alert.replaceChildren()
            info.textContent=file.files.length?'已选 '+file.files.length+' 个文件':''
            try {if (file.files.length) {checkFiles(file.files);consent.control.disabled=false}}
            catch(e){file.value='';info.textContent='';showError(e)}
          }
          source.append(hint('从 ReMe 的 session/dialog 选择以 dsh- 开头的原始 .jsonl 文件。保留原文件名，最多 32 个，合计 4 MiB。'),
            file,select,info,hint('点击提取后，所选原文会发送到当前登录的 DSH 主机，仅用于本次提取。请确认连接可信。'))
        } else source.append(hint('从 DSH 主机读取已配置的 '+localCount+' 个 ReMe 私聊。只读，原文不会发到手机。'))
        const start=button('提取草稿',()=>{
          if (!consent.control.checked) return
          if (!upload) return send('extract',{confirmed:true},0,'已提取草稿，等待你审核。')
          send('extract',async()=>{
            const list=checkFiles(file.files)
            const files=[]
            for (const f of list) {
              try {files.push({name:f.name,text:new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer())})}
              catch {throw new Error('PERSONA_SOURCE')}
            }
            return {confirmed:true,files}
          },0,'已提取草稿，等待你审核。')
        },'primary wide')
        start.disabled=true
        consent.control.onchange=()=>{start.disabled=!consent.control.checked || (upload && !file.files.length)}
        source.append(consent.row,start)
      }
      body.append(hint('提取最近 30 天的聊天习惯，至少需要 5 条合格发言。不会调用云端模型或回写 ReMe。'),source)
      switchSource(localCount?1:0)
    }
    const toggle=checkbox('每周提取草稿',weekly)
    toggle.control.disabled=!localCount && !weekly
    toggle.control.onchange=()=>{
      const enabled=toggle.control.checked
      toggle.control.checked=weekly
      if (enabled && !window.confirm('确认这 '+localCount+' 个本机会话都属于你的个人私聊，并允许 DSH 每周只读提取一次？草稿仍需你审核。')) return
      send('weekly',{enabled,confirmed:true},1,enabled?'已开启每周提取。':'已暂停每周提取。')
    }
    const note=!localCount?'每周提取需要先配置 DSH 本机来源。':weekly && nextAt?'下次提取预计在 '+date(nextAt)+'。只生成待审核草稿。':'只使用 DSH 本机来源，草稿需手动确认。'
    body.append(el('div','pc-weekly',toggle.row,hint(note)))
    if (weekly && weeklyError) body.append(el('p','warning',notices[weeklyError]||'上次每周提取未能完成，请检查本机来源。'))
  }
  function checkFiles(list) {
    const files=Array.from(list)
    if (files.length>32 || files.reduce((n,f)=>n+f.size,0)>4*1024*1024) throw new Error('PERSONA_LIMIT')
    if (!files.length || files.some(f=>!/^dsh-[0-9a-f]{24}\.jsonl$/.test(f.name)) ||
        new Set(files.map(f=>f.name)).size!==files.length) throw new Error('PERSONA_SOURCE')
    return files
  }
  function showHistory() {
    const {history,active,draft}=view
    body.append(hint(history.length?'保留最近 20 版。展开旧版可与当前版本对照，恢复时会另存新版本。':'还没有已确认的版本。'))
    if (draft && history.length>1) body.append(hint('恢复旧版前，请先处理待审核草稿。'))
    for (const card of history) {
      const current=card.id===active?.id
      const row=el('details','pc-history')
      const summary=el('summary','',intro(card),badge(current?'当前版本':'对比',''))
      row.append(summary,details(card,current?null:active))
      if (!current && !draft) row.append(button('恢复第 '+card.id+' 版',()=>{
        if (window.confirm('确认恢复第 '+card.id+' 版的内容和锁定项？若已开启分角色做梦，后续模拟将使用恢复后的内容。'))
          send('rollback',{id:card.id},0,'已将旧版恢复为新版本。')
      },'light wide'))
      body.append(row)
    }
    if (history.length || draft || view.weekly) body.append(button('清空角色卡与版本记录',()=>{
      if (window.confirm('永久删除这张卡、草稿和所有版本，并关闭每周提取？操作无法撤销，原始 ReMe 对话会保留。'))
        send('clear',{confirmed:true},0,'已清空角色卡。')
    },'pc-clear wide'))
  }
  root.append(status,alert)
  send('view')
}
