// Only closed vocabulary IDs cross the classification boundary. Source strings
// (including titles, tags, names and URLs) are never used as prompt templates.
const topics = [
  ['debug', /排查|修复|报错|故障|调试|调错|异常日志|闪退|崩溃问题|排错|定位问题|\b(?:bugs?|debug(?:ging)?|troubleshoot(?:ing)?)\b/i,
    ['找出夜间模式下按钮偶尔消失的原因', '排查进度条走到最后却停住的问题', '调试一个偶尔跑快的计时器', '修复保存后预览没有变化的小毛病']],
  ['music', /音乐|写歌|新歌|编曲|作曲|作词|旋律|和弦|乐曲|歌曲|音色|副歌|混音|钢琴|乐器|\b(?:music|midi|melody|songwriting)\b/i,
    ['给一段旋律配个不一样的结尾', '把哼出来的调子做成一段音乐', '给一段旋律找合适的和弦', '用两种音色演绎同一段旋律']],
  ['model', /模型|微调|蒸馏|语料|推理速度|智能体|提示词|聊天助手|\b(?:llms?|lora|agent|ai)\b/i,
    ['教聊天助手听懂一个冷笑话', '试试小模型能不能听出话里的犹豫', '给对话模型挑几组练习题', '比较两种提示词带来的语气差异']],
  ['infra', /服务器|部署|网络配置|家用网络|路由器|容器|运维|自托管|\b(?:docker|server|deploy(?:ment)?)\b/i,
    ['给小服务安排一次自动备份', '给家里的网络做个简单体检', '在空闲设备上搭个小服务', '让几台设备共享一份离线资料']],
  ['code', /编程|代码|写程序|脚本|插件|软件开发|重构|开源项目|\b(?:coding|code|plugin|software)\b/i,
    ['做一个整理文件的小脚本', '给常用的小工具加一个快捷键', '把一段绕口的代码改得容易读', '给插件加一个安静模式']],
  ['design', /排版|界面设计|改版|配色|插画|画画|绘画|摄影|拍照|修图|\b(?:ui|design|illustration)\b/i,
    ['给一张小海报选配色', '做一套只有两种颜色的图标', '给照片挑一个裁剪比例', '给一张卡片重新排版']],
  ['writing', /写作|写文|写小说|写故事|创作故事|文案|剧本|稿子|\b(?:writing|fiction)\b/i,
    ['给一篇小故事起标题', '替一段对话想结尾', '把绕口的介绍改短一点', '写一段只有声音的场景']],
  ['work', /工作项目|工作汇报|上班|下班|加班|开会|会议|周报|同事|项目进度|交付|\b(?:meeting|work)\b/i,
    ['把一周的进度压缩成三句话', '协调几个撞在一起的安排', '打磨一段简短的开场白', '整理一场临时讨论留下的笔记']],
  ['study', /学习|备考|考试|复习|课程|教程|练习题|读书|\b(?:study|learning|exam)\b/i,
    ['把一个新概念讲给外行听', '给自己出一道小练习题', '给一本书做一页笔记', '试着用自己的话复述一节课']],
  ['game', /游戏|通关|开荒|关卡|打本|\b(?:games?|gaming)\b/i,
    ['在游戏里挑战一条冷门路线', '试着用最普通的道具过关', '研究一个藏得很深的游戏机关', '给游戏里的小屋换一套摆设']],
  ['device', /平板|手机|耳机|键盘|电脑|硬件|设备选购|\b(?:hardware|tablet|headphones)\b/i,
    ['把旧设备改成桌面小屏幕', '给键盘找一个不占地方的位置', '给常用的设备调一套省电设置', '把手机主屏整理得顺手一点']],
  ['daily', /做饭|晚饭|晚餐|早餐|烘焙|散步|出游|旅行|家务|收拾房间|\b(?:cooking|travel)\b/i,
    ['给自己安排一个不赶时间的周末', '试着复刻一道家常菜', '找一条适合傍晚散步的小路', '把窗边腾出一小块休息的地方']],
]
const repeat = ['排查聊天助手为什么总是复读', '追查一条通知反复弹出的原因', '调试一个重复播放同一句话的功能', '让自动回复不再重复上一条消息']
const repetition = /复读|重复(?:回复|输出|发送|回答|消息)|反复(?:回答|发送|输出)|\brepetition\b/i

const progress = [
  ['blocked', /还没(?:有)?(?:做完|写完|完成|成功|修好)|未完成|没(?:能)?(?:成功|搞定|解决|完成|修好|做完|写完)|卡住|失败|无进展|不顺|没进展|没头绪|卡在|跑不通|\b(?:failed|stuck|blocked)\b/i,
    ['试过几个办法，还是差一点。', '忙了好一阵，麻烦又绕了回来。', '眼看就差最后一步，却一直没过去。']],
  ['done', /完成|做好|写完|做完|搞定|修好|解决了|成功|收工|通关|跑通|上线了|终于好了|\b(?:done|fixed|completed|success)\b/i,
    ['前后折腾了几轮，终于收工。', '这次总算做到了，用户想和瑠璃子说两句。', '最后一道坎也过去了，用户想给这件事留个小纪念。']],
  ['trying', /尝试|试了|研究|准备|计划|打算|正在|进行中|刚开始|\b(?:planning|trying|ongoing)\b/i,
    ['用户刚迈出第一步。', '用户还在试不同的做法。', '用户有个不太成熟的想法，想说来听听。']],
  ['open', null, ['用户挑了一个细节讲给瑠璃子听。', '话头从一个小插曲开始。', '用户想听听瑠璃子的第一反应。']],
]
const moods = [
  ['tired', /疲惫|疲倦|疲劳|很累|好累|太累|累了|累坏|累死|心累|困了|熬夜|筋疲力尽|精疲力竭|\b(?:tired|exhausted)\b/i,
    ['用户有些累，答得比平时短。', '用户说着说着打起哈欠。', '用户想歇一会儿，只想随口聊聊。']],
  ['low', /不开心|难过|失落|沮丧|低落|伤心|挫败|郁闷|烦躁|\b(?:sad|frustrated)\b/i,
    ['用户话里有点失落。', '用户有些泄气，不想听大道理。', '用户试着用玩笑藏住一点沮丧。']],
  ['uneasy', /紧张|忐忑|纠结|担心|焦虑|不安|犹豫|\b(?:anxious|worried)\b/i,
    ['用户有点拿不准自己的选择。', '用户对接下来会怎样有点紧张。', '用户先试探一句，才说起心里的担忧。']],
  ['happy', /开心|高兴|喜悦|兴奋|好耶|欣喜|成就感|松了口气|\b(?:excited|happy)\b/i,
    ['用户藏不住笑意。', '用户想找个人一起乐一乐。', '用户半开玩笑地给自己鼓掌。']],
  ['neutral', null, ['', '', '']],
]
const arcs = [
  '由用户补充一个新细节', '让瑠璃子给这件事取个绰号', '用一句很短的回应接住话头', '让话题转向一件身边的小事',
  '由用户澄清一句容易误会的话', '聊到合适的地方就停下', '让两人对同一件事有不同看法', '结尾轻轻呼应开头',
]

export function themesFor(text) {
  if (typeof text !== 'string') return []
  const found = new Map()
  let current, openingMood
  for (const part of text.slice(0, 32768).normalize('NFKC').split(/[，,。！？!?；;\n]+/u)) {
    let topic = topics.find(([, pattern]) => pattern.test(part))?.[0]
    const repeats = repetition.test(part)
    if (topic === 'model' && current?.theme.topic === 'debug' && repeats) topic = 'debug'
    const mood = moods.find(([, p]) => p?.test(part.replace(/不太累|不累了|不担心|不紧张|不焦虑/g, '')))
    if (topic) {
      if (!found.has(topic)) found.set(topic, {
        hits: 0, theme: { topic, mood: openingMood ?? 'neutral', progress: 'open', focus: 'general' },
      })
      openingMood = undefined
      current = found.get(topic)
      current.hits++
    }
    if (!current) {
      if (mood) openingMood = mood[0]
      continue
    }
    const { theme } = current
    if (repeats && (theme.topic === 'model' || theme.topic === 'debug')) theme.focus = 'repeat'
    const stage = progress.find(([, p]) => p?.test(part))
    if (stage && (stage[0] !== 'trying' || topic || theme.progress === 'open')) theme.progress = stage[0]
    if (mood) theme.mood = mood[0]
  }
  // Prefer a concrete event with a feeling or outcome over a passing tag.
  const score = ({ hits, theme: t }) => hits + (t.progress !== 'open') + (t.mood !== 'neutral') + (t.focus === 'repeat')
  return [...found.values()].sort((a, b) => score(b) - score(a)).slice(0, 3).map(item => item.theme)
}

export function themedScene(theme, day, slot) {
  const topic = topics.find(([id]) => id === theme?.topic)
  const stage = progress.find(([id]) => id === theme?.progress)
  const mood = moods.find(([id]) => id === theme?.mood)
  const stamp = typeof day === 'string' ? Date.parse(day + 'T00:00:00Z') : NaN
  if (!topic || !stage || !mood || !['general', 'repeat'].includes(theme.focus) ||
      !Number.isFinite(stamp) || new Date(stamp).toISOString().slice(0, 10) !== day ||
      !Number.isInteger(slot) || slot < 0 || slot > 7) throw new Error('BAD_SCENE')

  // Rebuild all wording from local tables, even if the caller supplied extra fields.
  const actions = theme.focus === 'repeat' && ['debug', 'model'].includes(topic[0]) ? repeat : topic[2]
  const n = ((stamp / 86400000 + slot * 37) % 288 + 288) % 288
  const a = n % 4
  const b = (a + Math.floor(n / 4)) % 3
  const c = (b + Math.floor(n / 12)) % 3
  const arc = arcs[(a + b + c + Math.floor(n / 36)) % arcs.length]
  return {
    id: 'reme-' + topic[0],
    brief: '这段虚构对话的起因是用户想' + actions[a] + '。' + stage[2][b] + mood[2][c] +
      '若合适，可以' + arc + '。不要把这件事说成两人的共同回忆。',
  }
}
