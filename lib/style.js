// Local, deterministic observations. User-supplied tokens never become examples.
// Counts refer to messages containing a marker, not the number of repetitions.
export const traits = {rhythm:'节奏',tone:'语气',interaction:'互动习惯',interests:'话题偏好',notes:'补充设定'}
const markers = [
  ['诶',/^(?:诶|欸)/u],['哎',/^哎/u],['哈哈',/哈{2,}/u],['（x',/[（(]\s*[xX]/u],
  ['句末留半个括号',/[（(]$/u],['我草',/我[草艹]/u],['哇',/^哇/u],['我想想',/我想想/u],
  ['说回来',/说回来/u],['波浪号',/[~～]/u],['省略号',/…|\.{3}/u],['叠用问号和感叹号',/[？！!?]{2,}/u],
  ['语气词收尾',/[啊哦啦嘛呢呀吧诶哇～嗯][。？！?!~]*$/u],['表情符号',/\p{Extended_Pictographic}/u],
]
const behaviors = [
  ['先提一个假设，邀请对方一起推演',/如果|假如|我在想|有个想法|要不|能不能/u],
  ['顺着讨论追加条件',/顺便|再加|还有个|补充|还有一|另外|同时/u],
  ['停下来重新考虑或纠正',/等等|等一下|不对|打错|我想想|我说的是|先别|再琢磨/u],
  ['用简短回应接住话题',/^(?:好|嗯|对|行|可以|确实|好呀|收到|好嘞|懂了|没错|嘿嘿)[好嗯啊呀啦的呢哦～~！!。]*$/u],
  ['主动切换话题',/说回来|话说|说起来|换个话题|对了/u],
  ['主动问对方的看法',/你觉得|你怎么想|你怎么看|你的想法|你认为/u],
  ['追问做法或原因',/为什么|是因为|怎么|如何|为啥/u],
  ['比较几个选项',/相比|对比|比较一下|哪个好|怎么选|有什么区别/u],
]
const topics = [
  ['音乐创作',/旋律|和弦|合成器|编曲|作曲|音轨|钢琴|midi|音色|写歌/iu],
  ['模型与角色互动',/模型|微调|推理|角色卡|智能体|提示词|蒸馏|记忆系统|llm/iu],
  ['开发与自动化',/插件|开发|代码|接口|仓库|自动化|脚本|编程|github|api/iu],
  ['自托管和网络',/部署|主机|服务器|代理|域名|容器|内网|网络|docker/iu],
  ['数码设备',/手机|电脑|平板|耳机|电池|键盘|相机|安卓|显卡|iphone|ipad/iu],
  ['游戏',/游戏|通关|关卡|掌机|手柄|存档/u],['日常生活',/天气|吃饭|睡觉|睡不着|散步|晚安|早安|做饭/u],
  ['创作和设计',/设计|配色|插画|画画|排版|动画|写作|小说/u],['工作与学习',/上班|下班|开会|同事|考试|作业|课程/u],
]
export function characterize(lines) {
  const n = lines.length
  if (n<5) throw new Error('PERSONA_EMPTY')
  const count = re => lines.reduce((a,s)=>a+Number(re.test(s)),0)
  const pct = a => Math.round(a*100/n)+'%'
  const top = (rules,limit) => rules.map(([label,re])=>[label,count(re)])
    .filter(([,c])=>c>=Math.max(2,Math.ceil(n*0.025))).sort((a,b)=>b[1]-a[1]).slice(0,limit)
  const sizes = lines.map(s=>Array.from(s).length).sort((a,b)=>a-b)
  const typical = sizes[Math.floor(n/2)]
  const rhythm = '每条通常约 '+typical+' 字（中位数），12 字以内占 '+pct(sizes.filter(k=>k<=12).length)+
    '，50 字以上占 '+pct(sizes.filter(k=>k>=50).length)+'。'+(typical<=12?'多用简短回应。':typical>=50?'习惯一次说清背景与条件。':'按话题切换长短句。')
  const common = top(markers,4).map(([label,hits])=>'「'+label+'」占 '+pct(hits))
  const pattern = top(behaviors,3).map(([label])=>label)
  const interests = top(topics,4).map(([label])=>label)
  return {
    rhythm,
    tone:common.length?'常见表达有'+common.join('、')+'。按语境自然使用，不必每句都带。':'暂未观察到稳定口头禅，保留自然表达。',
    interaction:'有 '+pct(count(/[？?]|(?:吗|嘛|呢)[。～~]*$/u))+' 的消息带有疑问语气。'+(pattern.length?'有时会'+pattern.join('，也会')+'。':'按上下文自然接话。'),
    interests:interests.length?'近期常聊'+interests.join('、')+'，不必主动提起。':'暂时没有反复出现的话题，顺着当下情境交流。',
    notes:'',
  }
}
