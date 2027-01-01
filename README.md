# Ruriko Dreaming

让 DSH 在夜间生成几段虚构的多轮私聊，留作本地小模型的人格训练候选。可以沿用 [chara-v2](https://github.com/lunaria-atelier/dsh-plugin-chara-v2) 的角色卡，并从 [ReMe 0.4.2.3](https://github.com/agentscope-ai/ReMe/tree/v0.4.2.3) 当天的对话卡中寻找灵感。

**新装后日记可用，每晚做梦、ReMe 取材、清晨邀约均默认关闭。** 夜间生成、主动唤醒和在日记里聊梦可能产生模型费用。插件不启动训练。Dreaming 只读取 ReMe。开启自然聊梦后，官方适配器仍会按普通对话采集聊梦内容。

## 用手机打开梦境日记

Mac 上的 DSH Web 负责运行任务和存储语料。手机用原来能访问该实例的浏览器登录主账号即可。离开浏览器后，夜间计划继续在 Mac 上运行。

1. 在 DSH Web 打开侧栏，点 **插件 → 右上角 ＋**。如果弹出添加方式，选择 **安装第三方插件**。将下一行地址填入输入框，点 **安装 → 立即启用**。

   ```text
   github:lunaria-atelier/dsh-plugin-ruriko-dreaming
   ```

2. 侧栏出现 **梦境日记** 后点进去。未显示时刷新页面。如果宿主提示需要重启，按原先的方式重启一次。已装 0.3.0 等旧版时，DSH 的第三方插件界面可能要求先卸载旧包。先保留 profile 配置，勿删数据目录，重新安装后核对原来的模型和时间。
3. 点右上角的滑杆按钮或封面上的时间。选择 DSH 已配置的提供方，选择或输入模型 ID，选 **chara-v2 角色卡**。建议初次设为每晚 1 段。选择是否使用卡内示例和 ReMe，打开 **启用每晚做梦**，确认后保存。检查时区和时间，当前就在一小时启动窗口内时可能立即生成。
4. 新计划通过 DSH 的 Settings 服务写入当前 profile，下一次检查时生效，通常在 30 秒内。暂停后已开始的批次仍会完成。打开日记、查看、收录和导出均不会生成对话。访问模型下拉列表时会向 DSH 查询可选模型。
5. 手机点日期切换夜晚，点每段标题看虚构场景。用 **待审** 连续挑选，点 **收录** 或 **略过**。可以立即撤销，也可以随时进入相应分类改回待审。页面上方的刷新按钮会回到最新一晚。
6. 右上角下载按钮可从已加载的日期中选最多 31 晚，一次导出已收录的 JSONL。每行只保留 `{"messages":[...]}`。下载时会重新核对审核状态，文件保存到手机，撤销收录不会修改已经下载的副本。想导出更早的记录，可先在日期列表底部加载更多。

也可登录后在相同的 DSH 站点打开并收藏 `/ruriko-dreaming/`。只收藏路径，不附加登录令牌。插件沿用 DSH Web 的主账号认证和访问边界，不另开端口。反向代理需要把这个路径也转到同一个 DSH 实例。若登录失效，在同一浏览器重新打开 DSH 登录。请只让受信任的设备持有主账号会话。

## 做梦和聊梦分别用哪个模型

| 环节 | 使用的模型 |
| --- | --- |
| 夜间生成训练候选 | **梦境日记 → 夜间计划 → 生成模型** 里的 DSH 提供方和模型 ID，对应 `provider` 和 `model`。新装时两项为空，需要自行指定 |
| 日记里点「听她讲梦」及追问 | 使用当前夜间计划的模型。换过模型时，可能和原来生成这段梦的模型不同 |
| 清晨私聊邀约和自然聊梦 | 交给 dsh-proactive 唤醒的 DSH 私聊，沿用该会话的模型选择和预设。Dreaming 不额外调用模型改写或判断同意 |
| ReMe 提取记忆 | 由 ReMe 服务端独立配置 |

**要查某一晚**，展开那段梦的标题，查看「做梦模型」。这里显示生成当时保存在样本 `teacher` 里的请求提供方和模型 ID。没有记录的旧样本不显示。路由器在后台实际选用的部署或模型版本可能不同。人物材料来自角色卡或手工摘录，不指定模型。

## 让瑠璃子偶尔在早上找你

> 瑠璃子　昨晚做了个好奇怪的梦，醒来还在笑。想听我讲讲吗？
>
> 你　好呀，讲讲。
>
> 瑠璃子　我梦见咱俩买了一把会唱歌的伞。雨一停，它就唱到一半卡住了。
>
> 你　那后来呢？
>
> 瑠璃子　梦里的我居然跑回家拿了个喷壶，给它浇完了副歌。

上面是**自然聊梦**的示例。新装和从 0.5.0 升级都默认保留**独立聊梦**。两种方式都支持在日记里单独聊梦。

| 模式 | 普通私聊 | ReMe |
| --- | --- | --- |
| 独立聊梦 | 邀请你到手机日记里听梦。文件表不给出剧情 | 日记内对话不进入 DSH 会话，Dreaming 不向 ReMe 发送剧情 |
| 自然聊梦 | 在已确认的私聊先询问，收到肯定回复后才提供一段梦境素材 | 你和瑠璃子讲出来的内容按普通聊天处理。建议先阅读下方「ReMe 记忆提取提示词」 |

### 在手机上绑定一次

1. 确认同一台主机上的 [dsh-proactive](https://github.com/john-walks-slow/dsh-proactive) 能打开「主动唤醒」，新建闹钟时有「文件表」类型。先选一条固定的瑠璃子私聊。需要 IM 推送时，使用已由 IM 桥绑定的私人会话。
2. 在 **梦境日记 → 夜间计划** 打开「启用每晚做梦」和「偶尔主动聊梦」，确认时区，保存并点 **复制文件表路径**。之后也可以从「如何绑定私聊」再复制。路径来自运行 DSH 的机器，默认指向 `~/.ruriko-dreaming/morning/schedule.json`。
3. 回到目标私聊，打开 **主动唤醒 → 新建闹钟 → 文件表**，在「时间表文件」粘贴刚才的完整路径。目标选「会话」（resume），来源选「会话 ID」，核对就是这条私聊。若需填写指令可填「清晨邀约」。保留免打扰，不额外加抖动或延迟。不要选群聊、最近活跃会话，或再建每日闹钟。
4. **选自然聊梦时**，回到 **梦境日记 → 夜间计划 → 清晨邀约 → 聊梦方式 → 自然聊梦**。点「识别已绑定的私聊」，核对 ID 后确认并保存。如果已经绑定过 0.5.0 的文件表，可直接从这一步开始。识别功能只读取当前站点的主动唤醒面板，匹配唯一启用的同路径文件表及其固定会话目标。也可以手填该条 DSH 会话 ID。请务必核实是私聊，普通会话 ID 本身不能证明对端身份。
5. **选独立聊梦时**，早上打开日记，点 **聊聊昨晚 → 听她讲梦**。在同一段梦里可追问 5 次。没抽中邀约也能在计划时间后主动听，当地午夜换日。开场和每次追问都会把人物材料、选中的合成对话和本段聊梦内容发给夜间计划所选的模型。查看日记或打开确认页不会触发模型。
6. 想让日常聊天记得在日记里听过梦，可在听完开场后点 **带回私聊 → 只复制这句话**。固定内容为「我刚听瑠璃子讲了她昨晚的梦，梦里的情节都是虚构的。」由你决定是否发回原会话。这个按钮不会复制剧情、追问、人物材料或文件路径。

### 自然聊梦何时会讲

- 只响应同一 DSH 实例上、同一个已确认会话里的这次清晨邀约。插件识别 dsh-proactive 0.3.2 的文件表唤醒，检查实际发出的邀请文本。静默、未完成的回合、普通用户粘贴的邀约、子代理和其他会话都不能触发。
- 收到邀请后，在计划时区的当天直接回复「好呀」「讲讲」「想听」「梦见啥了」等短句。只匹配紧接邀约的第一轮，拒绝、换话题、只有引用内容、混合意图或无法识别的说法都会跳过。插件不会再追着问。邀约等待状态只存在于内存中，宿主重启、重新保存计划、切换角色材料或更改入选样本都可能结束这次邀约。仍可去日记里听。
- 确认后插件复核人物材料和样本版本，向该会话加入一条标明虚构的插件消息，最多取前 4 条台词，每条最多 180 个字符。片段会留在 **DSH 会话历史** 中并随正常请求发送给私聊模型。后续追问沿用普通会话，不再重复注入。插件提示模型以「我梦见」讲述、后续保留「梦里」等限定，但模型仍有可能编造细节或漏掉限定。
- 切换回「独立聊梦」并保存会解除讲梦的会话限定配置，保留 dsh-proactive 的文件表绑定。已经写入 DSH、IM 或 ReMe 的记录不会被删除。两种方式都不会把你的追问添加到训练语料。

### 时间和选梦

| 设置 | 默认 | 规则 |
| --- | --- | --- |
| `morningEnabled` | false | 需同时开启每晚做梦。升级不会打开邀约 |
| `morningMode` | journal | `journal` 独立聊梦，`natural` 自然聊梦 |
| `morningSessionId` | 空 | 启用自然聊梦需填固定的 DSH 私聊 ID，不能填 ReMe 的会话摘要 ID |
| `morningAt` | 08:35 | 05:00–11:59，使用计划时区。凌晨做梦时邀约要晚于开工时间 |
| `morningChance` | 25 | 有合适梦境的清晨按 0–100 的整数百分比抽取，0 只保留日记内聊梦 |
| `morningApprovedOnly` | false | 优先已收录，默认也允许待审。开启后只选已收录 |

- 例如晚上 23:30 做梦，第二天早上读昨晚的批次。凌晨 02:30 做梦，同日早上读今天凌晨的批次。只取这一批中已经完成或部分完成、人物材料仍然匹配的虚构或主题样本。略过的梦、摘要模式样本、缺少来源或指纹的旧记录不会用于聊梦。
- 每个本地日期保留一个随机数。重启不重抽，过了计划时间不补建。Dreaming 只维护这一份文件表，同一天最多留一个单次条目，目标继承绑定的会话。文件表只含排期、邀约提示、预设心情和用于匹配的短标识，不含剧情、角色卡或日记正文。每个数据目录只交给一个常驻实例管理。
- 文件表有条目仅代表排期。实际发言取决于 [dsh-proactive 的轮询、免打扰、预算和模型决定](https://github.com/john-walks-slow/dsh-proactive/blob/cae01f36b8aa6af2979ef138e9f8b2b62e6af0f9/README.md)。提前几分钟设置。提示要求过期 20 分钟、已邀过或不宜打扰时静默。已被上游读取的闹钟仍可能因重启、忙碌或轮询延迟而晚到。要立即停用或卸载，先在「主动唤醒」暂停这条文件表，再关「偶尔主动聊梦」。已发出的消息无法撤回。

### 两种聊天的记忆边界

[ReMe 官方 DSH 适配器](https://github.com/agentscope-ai/ReMe/blob/v0.4.2.3/integrations/dsh/src/messages.ts) 会识别真正的用户发言。单独的插件唤醒没有用户发言，后续用户回复和模型回答却可能[进入自动记忆队列](https://github.com/agentscope-ai/ReMe/blob/v0.4.2.3/integrations/dsh/src/runtime.ts)。官方适配器 0.1.3 会过滤插件的内部消息。自然聊梦的可见台词仍可能进入自动记忆，尤其是拆成不同批次的追问。只给台词加上「这是梦」不能保证记忆提取时保留这个限定。

日记里的「聊聊昨晚」直接使用模型服务，没有 DSH 会话、工具或 ReMe 请求。插件只在内存中暂存一段聊梦，最多 20 分钟，关闭、开新段或用完 5 次追问后清除服务端对话。意外断网时由超时清理。追问和回复不会被加进语料。切卡、换模型或变更所选样本后请重新开始。模型服务和网关仍可能记录请求。

普通会话的记忆开关保持原样。可复制的现实陈述也要经过 ReMe 自己的筛选，不能保证一定记住。若把剧情贴回私聊，或允许其他工具读取日记目录，内容仍可能进入普通记忆。需要严格隔离时，请另外限制文件和命令工具对数据目录的访问。

**兼容性**　实测 DSH 0.2.1-rc.2 可以使用原版 dsh-proactive 0.3.2。DSH 0.2.2-rc.5 移除了 `ctx.agents.roots()`，原版 0.3.2 会在启动时报错，见 [上游 #10](https://github.com/john-walks-slow/dsh-proactive/issues/10)。在该组合上需用已修复的版本。测试用的非官方兼容包 0.3.2-ruriko.1 在该 API 缺失时从 `ctx.agents.list()` 排除子代理，保留原包名和存储方式。已经能正常使用文件表的实例无需更换。更换前保留原配置和闹钟目录，不要并装两个实例。

### 数据和权限

- 审核记录单独保存在 `~/.ruriko-dreaming/reviews/`，只含原样本摘要值和决定。主机目录需支持本地硬链接。原始 JSONL 始终保留为 pending，导出请用日记的下载功能。并发修改同一条时会提示刷新。
- Web 端按需请求合成对话和简化状态，仅主账号可查看和修改清晨邀约的目标私聊 ID。未提供任意文件读取、令牌、角色卡正文、ReMe 取材会话范围或自定义服务地址的编辑接口。使用同一个输出目录的多个 profile 共享日记与审核记录。需要分开时为各服务指定不同的 `RURIKO_DREAM_DIR`。
- 手机端可选沿用同一 profile 的 ReMe 插件或直连运行 DSH 的机器上的 `127.0.0.1:2333`。自定义地址、会话范围、手工人格正文、角色卡作用域和首次开启摘要外发仍通过宿主配置设置。读取 ReMe 的模式与时区规则见下文。

## 这段梦从哪里来

假设日记里写着「来回调试了好几个小时，模型还在复读，人都困了」。在 `themes` 模式下，插件在本机提炼出排错、重复、疲惫和进度，再换成类似这样的情境。

> 用户试着让一个总是重复弹出的提醒安静下来。最后一步一直没过去，说着说着又打了个哈欠。让瑠璃子听听对方这会儿更想要建议，还是想有人陪着吐槽。

模型看到的是改写后的场景和人物材料。原始日记、身份标识、具体项目名都不会从日记复制到这条请求里。关键词识别可能漏掉隐喻、误判情绪或把不同事情混在一起，每段仍需人工审核。

## 命令行安装或升级（可选）

使用 Node.js 24.9 或以上版本和运行 DSH 常驻服务的账号。下文以 `web` 为例，沿用实际服务的 `DSH_HOME` 与 profile。

```bash
dsh plugin --profile web add github:lunaria-atelier/dsh-plugin-ruriko-dreaming
```

也可用自行构建的本地包替代 GitHub 地址。在仓库根目录执行以下命令，保留安装包所在路径。

```bash
npm pack --ignore-scripts
dsh plugin --profile web add "$PWD/dsh-plugin-ruriko-dreaming-0.6.0.tgz"
```

**从 0.2.0 升级**时保留原有配置。在已有的 `ruriko-dreaming.config` 中加一行 `remeMode: themes` 即可启用取材。前提是同一 profile 已运行官方 ReMe 插件，或另行设置下文的 `remeEndpoint`。原来的本地待审样本和当夜运行记录可保留。仅升级安装包不会开启读取。

## 通过配置文件设置（可选）

编辑 `${DSH_HOME:-$HOME/.dsh}/profiles/web/cordis.patch.yml`。文件只有注释和 `[]` 时，用下面的列表替换 `[]`。已有条目时请保留其他插件，只修改同名配置，不要重复插入。

```yaml
- id: ruriko-dreaming
  config:
    enabled: false
    provider: "your-dsh-provider-id"
    model: "your-model-id"
    personaSource: chara-v2
    remeMode: themes
    remeDay: auto
    remeFallback: fiction
    timeZone: "Asia/Shanghai"
    at: "02:30"
    nightly: 1
    maxTokens: 2048
    morningEnabled: false
    morningMode: journal
    morningSessionId: ""
    morningAt: "08:35"
    morningChance: 25
    morningApprovedOnly: false
```

1. 填入日常使用的 DSH 提供方和模型 ID。复用 DSH 凭据，不要在此填写密钥。请选择允许生成和使用训练语料的服务。
2. 用 `/chara-status` 确认角色卡已加载。若只需要独立虚构场景，将 `remeMode` 设为 `off`。
3. 确认下方的取材和发送范围。共享 ReMe 工作区建议先限制会话。将 `enabled` 设为 `true`，按原来的方式重启服务。不要额外启动第二个实例。
4. 想立即试一段，可以把 `at` 暂设为当前本地时间，`remeDay` 暂设为 `previous`，保留 `nightly: 1`。试跑会占用当天批次。确认后改回夜间计划，重启生效。

## ReMe 记忆提取提示词（可选，需手动设置）

自然聊梦会进入普通会话。Dreaming 不会自动修改 ReMe。想让 ReMe 记住「一起聊过梦」并保留梦境归属，可以把下面这段加到记忆提取提示词末尾。

```text
区分现实互动和虚构情节。可以记下谁向谁讲了梦、双方实际说过的话和明确表达的感受。
梦境、假设、玩笑或角色扮演中的内容，若值得保留，须在标题、摘要和正文中都明确归属，例如「瑠璃子梦见……」。不要让单独检索出来的句子看起来像现实事件。
不得据此推断或更新用户的现实属性、偏好、物品、关系、承诺或待办。追问细节、接梗和表示喜欢这个梦都不构成事实确认。
若用户明确澄清现实，单独记录其确认或纠正的事实，修正已有误记。上下文不全、无法区分时，只保留确定的互动，省略存疑的事实。
例如瑠璃子梦见用户买了合成器，用户问是什么颜色。可以记「瑠璃子梦见用户买了合成器，两人聊到梦中琴的颜色」。不得记「用户买了合成器」。
```

### ReMe 0.4.2.3 怎么设置

1. 备份 ReMe 服务端正在使用的配置。在 [`jobs.auto_memory.steps`](https://github.com/agentscope-ai/ReMe/blob/v0.4.2.3/reme/config/default.yaml#L155-L188) 中找到 `backend: auto_memory_step`。给该项添加与 `backend` 同级的 `prompt_dict`，保留 `auto_tag_step` 和其余已有步骤。
2. 在 `prompt_dict` 下设置[对应语言的键](https://github.com/agentscope-ai/ReMe/blob/v0.4.2.3/reme/components/prompt_handler.py#L70-L93)。ReMe 服务端使用 `language: zh` 时选 `system_prompt_zh`，默认或英文选 `system_prompt`。该键会[覆盖整段模板](https://github.com/agentscope-ai/ReMe/blob/v0.4.2.3/reme/steps/base_step.py#L119-L140)，请保留现有完整提示词或复制[上游原文](https://github.com/agentscope-ai/ReMe/blob/v0.4.2.3/reme/steps/evolve/auto_memory.yaml#L1-L46)，再追加上面的规则。
3. 让 ReMe 使用该配置重启。同一服务使用这项任务的其他会话也会受影响。建议先在测试工作区聊一个虚构的梦，等自动记忆批次提交后检查 `daily/` 卡片的名称、描述和正文。

DSH 官方适配器 0.1.3 的「整理指引」`dreamHint` 只传给 [`auto_dream`](https://github.com/agentscope-ai/ReMe/blob/v0.4.2.3/integrations/dsh/src/runtime.ts#L319-L322)。[自动采集](https://github.com/agentscope-ai/ReMe/blob/v0.4.2.3/integrations/dsh/src/runtime.ts#L176-L181) 未填写 `auto_memory` 的单次请求参数 `memory_hint`。

提示词能降低误记风险，不能保证提取和后续整理永远正确。ReMe 仍会[保存过滤后的对话原文](https://github.com/agentscope-ai/ReMe/blob/v0.4.2.3/docs/zh/auto_memory.md#L64-L77)。若不希望剧情进入记忆系统，请用独立聊梦。

## 如何只读取 ReMe

每个批次只请求一次 [daily_list](https://github.com/agentscope-ai/ReMe/blob/v0.4.2.3/reme/steps/file_io/daily_list.py)。这是 ReMe 0.4.2.3 的单日只读任务。传输方式为 `POST /daily_list`，请求体只有日期，例如 `{"date":"2026-12-31"}`。插件从返回结果中使用 `metadata.notes`，不跟随链接，不请求正文、原始聊天或长期记忆，不调用索引刷新、自动记录和自动整理。服务自身的日志和存储维护独立运行。

### 连接

- 已安装官方 `@agentscope-ai/reme-dsh-plugin` 时，留空 `remeEndpoint`，保持 `remeLocal: false`。Dreaming 读取同一配置树下 `reme-memory` 条目的生效地址和令牌。令牌只发给该地址，禁止请求重定向。条目尚未就绪时会在启动窗口内等待。
- 若独立运行 ReMe，可开启 `remeLocal: true` 直连本机 2333 端口。若已有显式地址则优先用显式地址，例如 `remeEndpoint: "http://127.0.0.1:2333"`。填服务根地址，不加任务名。显式地址不借用另一个服务的令牌，适合本机无鉴权服务。远程访问应使用受信任的加密连接。不要把令牌放在 URL 中。
- 自定义 ReMe 配置需保留 [官方 daily_list 任务](https://github.com/agentscope-ai/ReMe/blob/v0.4.2.3/reme/config/default.yaml) 并允许读取目标日记。使用独立的只读网关时只需放行这个任务。
- [ReMe 0.5.0 的会话摘要](https://github.com/agentscope-ai/ReMe/blob/v0.5.0/docs/zh/context.md) 可能跨多个日期。本版没有将其最近更新时间视为经历日期，取材针对 0.4.2.3 的按日卡片接口。

### 数据范围

| 设置 | 行为 |
| --- | --- |
| `remeMode: off` | 默认。不查找 ReMe 插件，不发起记忆请求 |
| `remeMode: themes` | 推荐。仅在本地用对话卡的描述、标题和标签匹配 12 类主题、5 种情绪和 4 种进度。从固定词库改写场景，不复制日记文字。主题和大致感受仍会体现在模型请求中 |
| `remeMode: summary` | 可选。必须显式填写 `remeSessionIds`。把入选卡片的一条简短 description 作为素材发给模型。只接受不超过 240 个 JS 字符单位的单行描述。会筛掉部分敏感模式和可疑指令，仍可能包含真实姓名或私事，模型也可能转述 |
| `remeDay: auto` | 根据计划开始时刻判定，00:00–11:59 取前一天，12:00–23:59 取当天。可改为 `previous` 或 `same`。跨午夜延迟启动仍以计划日期为准 |
| `remeFallback: fiction` | 没有合适素材、接口超时或返回异常时继续用虚构题库，样本明确标为 fiction。改成 `skip` 可在这些情况下跳过整个批次，不调用模型 |
| `remeSessionIds` | 精确匹配卡片中的 session_id。themes 留空时接受标准 DSH 格式的会话卡，可能覆盖该工作区的其他角色。排除资源卡。summary 必须指定会话 |

**同一 ReMe 工作区有多个角色时**，请在 Dreaming 的 config 中指定允许取材的会话。以下均为虚构占位值。

```yaml
    remeSessionIds:
      - "dsh-aaaaaaaaaaaaaaaaaaaaaaaa"
      - "dsh-bbbbbbbbbbbbbbbbbbbbbbbb"
```

从 ReMe 日记卡片的 frontmatter 查看 `session_id`。官方 DSH 适配器会把会话标识转换成 [dsh- 前缀加 24 位摘要](https://github.com/agentscope-ai/ReMe/blob/v0.4.2.3/integrations/dsh/src/messages.ts)。新开会话会产生新标识。服务仍会返回令牌有权查看的当日元数据，Dreaming 在本地筛选。若需服务端隔离，请给不同角色使用独立工作区或限制读权限。

**日期示例**　按上海时间 1 月 1 日凌晨 02:30 执行时，读取 12 月 31 日已保存的卡片，梦境另存到 1 月 1 日的待审区。尽量让计划时区与 ReMe 的日记时区一致。刚结束的几轮聊天可能还没写成日记，插件不会催促 ReMe 写入或强制整理。

## 角色卡与隔离

选用 `personaSource: chara-v2` 后，每次开工重新读取同一 profile 里活动的原卡。使用原插件的 PNG 解码和宏替换，以内存副本提取 description、personality 和 mes_example。不同梦境共用当夜快照，修改角色卡后下一晚自动生效。不会额外附带系统指令、后置指令、世界书、印象、天气、图片或真实会话。

| 可选字段 | 说明 |
| --- | --- |
| `charaEntryId` | 默认 `chara-v2`。有多个实例时指定目标条目的本地 id |
| `expectedCardName` | 建议有切卡需求时填写原卡的 name。名称不符时停止，避免混入其他人物的语料 |
| `charaExamples` | 默认 true。对话示例包含真实聊天或隐私时可关闭 |
| `charaWorkspace` | 原卡使用 scoped 作用域时填写允许的工作区路径。只检查作用域，不读取目录内容，不能借用真实会话前缀 |
| `personaSource: manual` | 保留旧版手工模式，使用 `persona` 配置的短摘录。角色卡模式不使用这个字段 |

输入材料中本来就存在的细节仍会传给指定模型。云服务、网关和第三方 DSH 插件可能记录请求。卡片未加载、损坏、受限或被筛查拦截时，Dreaming 不会改用旧摘录。

## 离线查看（可选）

用运行 DSH 的账号在终端执行以下命令。第一行设置只读脚本位置。可查看最近 14 个运行日、最近一晚或指定日期的对话。终端历史可能保留全文。

```bash
review="${DSH_HOME:-$HOME/.dsh}/profiles/web/node_modules/dsh-plugin-ruriko-dreaming/review.mjs"
node "$review" list
node "$review"
node "$review" 2027-01-01
```

- `~/.ruriko-dreaming/pending/YYYY-MM-DD.jsonl` 每行一段对话。所有样本均为 `synthetic`、`pending`。取材样本带 `inspiration.source=reme`、模式和取材日。虚构题库使用 `inspiration.source=fiction`。不会额外保存日记、卡片路径、会话标识或 ReMe 令牌。
- `~/.ruriko-dreaming/runs/YYYY-MM-DD.json` 记录当夜占位、人格摘要、取材状态、请求次数、收录数、模型用量和失败码。人格摘要取自实际发给模型的角色文字，口径与完整的 chara-v2 核心不同。
- 本地数据为明文。macOS 下目录权限为 700，文件为 600。可为服务和脚本设置相同的绝对路径 `RURIKO_DREAM_DIR`。请将其放在 ReMe 工作区和自动采集范围之外，勿把梦境导回日记。

生成时直接调用 `ctx.llm.stream`，不带 sessionId 和工具。每段 2–4 轮，检查角色交替、复读、敏感模式和近重复。日记摘要只在可选的 summary 模式下作为临时素材，检测到连续照抄会拒收。筛查无法捕获全部转述或错误记忆。训练前请另存人工精选副本，保留 user 作为上下文，只对 assistant 回复计算损失。

## 运行与排错

默认 02:30 开始，启动窗口一小时。运行时每 30 秒检查一次，启动时也检查。整个窗口离线则跳过，不唤醒电脑、不跨日补跑。同一输出目录每晚只领取一次批次。每晚默认最多 3 个模型请求，`nightly` 范围 1–8。每次生成一段，串行执行。每次 90 秒超时，`maxTokens` 默认 2048，范围 512–8192。插件不自动补量，最终计费以提供方为准。

没有记录时先查看 DSH 日志中的 `[ruriko-dreaming]`。已生成记录时用 `node "$review" list` 看状态。

| 现象 | 排查方向 |
| --- | --- |
| REME_INACTIVE / REME_ENDPOINT / REME_AUTH | 查同一 profile 下的官方插件、服务根地址和凭据。未就绪时不会领取当夜批次 |
| REME_NEEDS_SESSION / REME_CONFIG | 检查模式和会话列表，摘要外发需明确限定会话 |
| ready / no_match | 有取材结果，或目标日没有合适的卡片。检查时区、会话、日记是否已落盘 |
| REME_HTTP / REME_UNAVAILABLE / REME_TIMEOUT | 核对服务、令牌和 daily_list 任务。查询超时为 8 秒，拒绝重定向 |
| REME_FORMAT / REME_SIZE | 日期或结构不符，或响应超过 2 MiB。不会改用跨日搜索 |
| CARD_INACTIVE / CARD_API / CARD_SCOPE / CARD_NAME | 核对角色卡插件状态、接口、工作区和原卡名称 |
| CARD_READ / CARD_SIZE / CARD_EMPTY / CARD_SCREENED / CARD_TOO_LONG | 检查文件、可用字段、敏感内容和长度。原卡上限 24 MiB，组装后上限 16000 个 JS 字符单位 |
| complete / partial / empty / skipped | 全部收录、部分收录、没有合格样本或按配置跳过 |
| PERSONA_ECHO / MEMORY_ECHO / REPETITION / DUPLICATE | 照抄人物材料或摘要、复读、与本批及最近 30 个已有语料文件过于相似 |
| TRUNCATED / INCOMPLETE / STREAM_ERROR / TIMEOUT | 检查输出预算、模型、额度和响应速度 |
| storage_error | 检查目录权限、已有文件和近期语料格式。不要删除当夜占位记录 |

停用时设 `enabled: false` 后重启。卸载可用 `dsh plugin --profile web remove dsh-plugin-ruriko-dreaming`。本地语料和 profile 覆盖配置继续保留。

## 开发与验证

```bash
npm test
npm pack --ignore-scripts
```

Web 宿主测试会用独立的临时 profile 检查主账号权限、跨站拒绝、保存计划、下次定时检查、审核和导出。单元测试使用虚构卡片和本机回环请求。可选的真实宿主测试需将 `dsh` 加入 PATH，并设置安装包的绝对路径。

- `DREAM_TEST_BUNDLE` 指向本插件的 tgz。
- `DREAM_TEST_CHARA_BUNDLE` 指向 chara-v2 的 tgz。可另设 `DREAM_TEST_CHARA_MODULE` 指向它的 dist/index.js。
- `DREAM_TEST_REME_BUNDLE` 指向与宿主兼容的官方 ReMe 插件 tgz。该项只用于读取已有配置的集成测试。
- `DREAM_TEST_PROACTIVE_LIB` 指向解包的 dsh-proactive 0.3.2 的 lib 目录。加上 `DREAM_TEST_REME_DIST`（官方插件 0.1.3 的 dist 目录）可测试主动唤醒与用户回合的采集区别，需具备相应的 DSH LLM 依赖。

验证环境为 Linux、Node.js 24.24.0、chara-v2 0.1.0、ReMe 0.4.2.3。DSH 0.2.2-rc.5 可组合官方 ReMe 插件 0.1.3。DSH 0.3.0-rc.5 和 0.4.0-rc.2 拒绝安装这版官方插件，可改用显式服务地址。测试使用模拟模型和合成笔记，不需要云端密钥。宿主安装可能访问软件包仓库。
