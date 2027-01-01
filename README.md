# Ruriko Dreaming

让 DSH 在夜间生成几段虚构的多轮私聊，留作本地小模型的人格训练候选。可以沿用 [chara-v2](https://github.com/lunaria-atelier/dsh-plugin-chara-v2) 的角色卡，并从 [ReMe 0.4.2.3](https://github.com/agentscope-ai/ReMe/tree/v0.4.2.3) 当天的对话卡中寻找灵感。

**0.7.2 可以在手机日记和离线脚本里查看夜间任务的失败阶段与错误码。** 具体含义见[运行与排错](#运行与排错)。

私聊回忆可以只绑定聊天预设。 在 Discord 私信里用 `/new` 后，只要新会话仍使用同一预设，瑠璃子就能按需回忆昨晚的梦。旧版已填写的会话 ID 会保留。想切换到仅绑定预设，请看[手机设置](#用手机绑定私聊)。

新装后可打开日记。每晚做梦、ReMe 取材、私聊回忆和日记内聊梦均默认关闭。生成和聊天可能产生模型费用。Dreaming 只读 ReMe，不启动训练。普通私聊仍可能被 ReMe 采集。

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
| 夜间生成训练候选 | **梦境日记 → 夜间计划 → 做梦模型** 里的 DSH 提供方和模型 ID，对应 `provider` 和 `model`。新装时两项为空，需要自行指定 |
| 日记里点「听她讲梦」及追问 | 使用当前夜间计划的模型。换过模型时，可能和原来生成这段梦的模型不同 |
| 私聊回忆和讲述 | 当前 DSH 会话的模型和预设。工具只读取本地素材。调用后，聊天模型会收到片段并继续生成回复 |
| ReMe 提取记忆 | 由 ReMe 服务端独立配置 |

**要查某一晚**，展开那段梦的标题，查看「做梦模型」。这里显示生成当时保存在样本 `teacher` 里的请求提供方和模型 ID。没有记录的旧样本不显示。路由器在后台实际选用的部署或模型版本可能不同。人物材料来自角色卡或手工摘录，不指定模型。

## 在私聊里回忆昨晚的梦

> 你　我又开始看合成器了。
>
> 瑠璃子　说到合成器，昨晚我梦见你买了一台会自己写歌的。
>
> 你　速速展开，让我也乐一哈（
>
> 瑠璃子　梦里你按下第一个和弦，它就问「咱们今天还弹这个啊？」

在这个例子里，聊天模型可以顺着话题调用 `ruriko_recall_dream`，也可以整天不提梦。**一旦启用，模型就能自行读取片段，无需你每次先答应听梦。** 如果希望自己决定何时打开梦境，可只用日记里的独立聊梦。

### 用手机绑定私聊

1. 在瑠璃子的日常私聊里确认当前预设和模型支持工具调用。
2. 在 **梦境日记 → 夜间计划** 打开 **启用每晚做梦** 和 **允许在私聊中回忆**。点 **从活跃会话填入**，选择需要的范围。没有活跃候选时，可手填 DSH 的预设 ID。请勿填写预设显示名、Discord 频道号或 ReMe 的会话摘要。
3. 确认授权范围并保存。想先审核再让她讲，勾选 **只聊已收录的梦**。有可用梦境时，回到私聊直接问「你昨晚梦到什么了？」即可。

| 范围 | 私聊会话 ID | 在 Discord 私信里执行 `/new` 后 |
| --- | --- | --- |
| 仅绑定预设 | 留空 | 新会话沿用该预设时可直接使用，旧会话的聊天历史不会由插件搬过来 |
| 同时绑定会话 | 填入具体的 DSH 会话 ID | 只有原会话可用，需要重新选择或清空 ID 才能换到新会话 |

**从 0.7.0 升级**时不会自动放宽已有绑定。选「仅绑定预设」或手动清空旧的会话 ID，保留预设 ID，确认保存一次即可。暂停和恢复私聊回忆也会保留原有绑定。此选项不修改 ReMe 的取材范围 `remeSessionIds`。

**仅绑定预设时，请选个人专用预设。** 同预设的其他私聊及普通 Web 会话也可能读取梦境。预设无法验证 Discord 用户身份。如果这个预设也对其他人开放，请为自己单独建一个预设，或保留会话 ID 限制。

### 工具能读到什么

- 你发送纯文字消息时，插件会核对当前生效的预设、可选的会话 ID 和可用梦境。每个工具调用只属于发起它的会话和当前轮次。子代理、图片等非纯文字消息、插件唤醒都不会获得工具。
- 如宿主提供 [dsh-im 的会话查询接口](https://github.com/xmanrui/dsh-im/blob/main/plugin-src/host/index.mjs)，插件会在本地查询当前会话类型。已识别的群聊、线程和带群聊标记的消息不能调用工具。如果桥接端既没有返回会话信息，也没有标记群聊，插件无法将它与普通 Web 消息区分开。请勿在不同聊天间共用同一 DSH 会话。
- 工具不接受参数，不能指定日期、关键词、历史记录或文件路径。调用前不会通过工具描述把剧情发给聊天模型。调用时再核对当前绑定、人物材料和样本，返回一段标明 `fictional_dream` 的虚构台词，最多 4 条，每条最多 180 个字符。角色卡、取材原文和日记路径不会作为额外字段返回。
- 片段会随工具结果发给聊天模型，可能留在 DSH 会话历史里。模型自己决定讲多少，可能补充细节、误判意愿或漏掉「梦里」的限定。关闭功能只影响后续读取，无法删除模型已看到的片段或 DSH、IM、ReMe 中已有的记录。

### 在日记里独立聊梦

在 **梦境日记 → 夜间计划** 开启 **在日记里独立聊梦**。有合适梦境时，点 **聊聊昨晚 → 听她讲梦**，可以追问 5 次。打开确认页不调用模型。开场和每次追问都会把人物材料、选中的合成对话和本段聊梦内容发给夜间计划所选的模型。

想让私聊知道聊过梦，可以点 **带回私聊 → 只复制这句话**。固定内容为「我刚听瑠璃子讲了她昨晚的梦，梦里的情节都是虚构的。」由你决定是否发回原会话。这个按钮不会复制剧情、追问、人物材料或文件路径。

### 设置与选梦规则

| 设置 | 默认 | 作用 |
| --- | --- | --- |
| `enabled` | false | 每晚做梦的总开关。暂停时，两种聊梦也会暂停，仍可查看和审核已有记录 |
| `recallEnabled` | false | 允许私聊模型按需回忆 |
| `recallPreset` | 空 | 私聊绑定的 DSH 预设 ID，启用私聊回忆时必填 |
| `recallSessionId` | 空 | 选填。留空或省略时只要求预设匹配，填写时额外限定这条 DSH 私聊 |
| `journalChatEnabled` | false | 在日记里单独聊梦，无需绑定私聊。可与私聊回忆分别开启或同时开启 |
| `recallApprovedOnly` | false | 两种方式共用。默认优先已收录，也允许待审。开启后只选已收录 |

以夜间计划的时区为准，午夜换日。计划在 00:00–11:59 开始时读取当天批次，在 12:00–23:59 开始时读取前一天批次。例如早上打开日记，02:30 的计划对应今天凌晨，23:30 的计划对应昨天深夜。夜间生成结束后，后台通常在 30 秒左右更新可用状态。在日记中保存设置、审核或刷新也会重新检查。插件不会往更早的日期翻找。

只选已完成或部分完成的批次。人物材料必须与生成时一致，样本来源限虚构题库或本地改编的 ReMe 主题。略过的梦、摘要模式样本、缺少来源或人物指纹的旧记录都不会用于聊梦。两种方式都不会把追问和回答追加到训练语料。

### 两种聊天的记忆边界

[ReMe 官方 DSH 适配器 0.1.3](https://github.com/agentscope-ai/ReMe/blob/v0.4.2.3/integrations/dsh/src/messages.ts) 的消息采集逻辑会跳过工具结果。你和瑠璃子在私聊里实际说出的文字仍可能[进入自动记忆队列](https://github.com/agentscope-ai/ReMe/blob/v0.4.2.3/integrations/dsh/src/runtime.ts)。分批采集追问时尤其容易丢掉「梦里」的限定。下方提供了可选的 ReMe 记忆提取提示词。

日记里的「聊聊昨晚」直接使用模型服务，没有 DSH 会话、工具或 ReMe 请求。插件只在内存中暂存一段聊梦，最多 20 分钟，关闭、开新段或用完 5 次追问后清除服务端对话。意外断网时由超时清理。切卡、换模型或变更所选样本后请重新开始。模型服务和网关仍可能记录请求。

普通会话的记忆开关保持原样。手动复制回私聊的陈述也要经过 ReMe 自己的筛选，不能保证一定记住。若把剧情贴回私聊，或允许其他工具读取日记目录，内容仍可能进入普通记忆。需要严格隔离时，请另外限制文件和命令工具对数据目录的访问。

## 从 0.5.0 或 0.6.0 升级

1. 如果曾在 **dsh-proactive → 主动唤醒** 添加指向 `~/.ruriko-dreaming/morning/schedule.json` 的文件表闹钟，请先停用那一条。自定义了 `RURIKO_DREAM_DIR` 时按实际路径核对。已经进入队列的旧消息仍可能发出。
2. 保留原数据目录和夜间计划，更新插件。0.7.0 及以上版本启动时会清空可识别的旧版邀约文件表，不再创建邀约。它不会修改 dsh-proactive 的闹钟或其他设置。如果清理失败，请确认旧闹钟已停用，并检查原数据目录和文件权限。
3. 旧版 `morning*` 配置不再控制聊梦，也不会自动授予私聊读取权限。按需重新打开私聊回忆或独立聊梦。原来只分享已收录样本的用户，请在保存前重新勾选 **只聊已收录的梦**。

## 数据和权限

- 审核记录单独保存在 `~/.ruriko-dreaming/reviews/`，只含原样本摘要值和决定。主机目录需支持本地硬链接。原始 JSONL 始终保留为 pending，导出请用日记的下载功能。并发修改同一条时会提示刷新。
- Web 端按需请求合成对话和简化状态，仅主账号可查看活跃会话候选并设置私聊绑定。未提供任意文件读取、令牌、角色卡正文、ReMe 取材会话范围或自定义服务地址的编辑接口。使用同一个输出目录的多个 profile 共享日记与审核记录。需要分开时为各服务指定不同的 `RURIKO_DREAM_DIR`。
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
dsh plugin --profile web add "$PWD/dsh-plugin-ruriko-dreaming-0.7.2.tgz"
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
    recallEnabled: false
    recallPreset: ""
    recallSessionId: ""
    recallApprovedOnly: false
    journalChatEnabled: false
```

1. 填入日常使用的 DSH 提供方和模型 ID。复用 DSH 凭据，不要在此填写密钥。请选择允许生成和使用训练语料的服务。
2. 用 `/chara-status` 确认角色卡已加载。若只需要独立虚构场景，将 `remeMode` 设为 `off`。
3. 确认下方的取材和发送范围。共享 ReMe 工作区建议先限制会话。将 `enabled` 设为 `true`，按原来的方式重启服务。不要额外启动第二个实例。
4. 想立即试一段，可以把 `at` 暂设为当前本地时间，`remeDay` 暂设为 `previous`，保留 `nightly: 1`。试跑会占用当天批次。确认后改回夜间计划，重启生效。

## ReMe 记忆提取提示词（可选，需手动设置）

私聊中的讲梦和追问会进入普通会话。Dreaming 不会自动修改 ReMe。想让 ReMe 记住「一起聊过梦」并保留梦境归属，可以把下面这段加到记忆提取提示词末尾。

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

排错时先打开手机日记中对应的日期，或用 `node "$review" list` 只看摘要。比如手机显示「检查语料 · BAD_JSON」，命令行会显示 `failed` 和 `阶段 archive 错误码 BAD_JSON`。这时先查近期的 JSONL 文件。若只有单条结果为 `BAD_JSON`，则是这次模型返回的对话无法解析。

从 0.7.2 起，批次失败时的 `error.stage` 和 `error.code` 只保存预先列出的值。未知异常用 `UNEXPECTED_ERROR`，角色卡和 ReMe 的未知异常分别用 `CARD_ERROR` 和 `REME_ERROR`。诊断信息不包含异常原文、堆栈、文件路径、请求头或模型响应。旧记录仍可读，无法从旧的 `storage_error` 还原原因。

没有当夜记录时，先查看 DSH 日志的 `[ruriko-dreaming]`。角色卡和 ReMe 连接配置在领取批次前检查，预检失败不会占用当晚名额。若连运行记录也无法写入，日记可能停在「生成中」。插件只尝试补写状态，保留原占位，不重试模型请求。请勿删除当夜占位文件。

| 现象 | 排查方向 |
| --- | --- |
| 私聊没有出现工具 | 核实每晚做梦与私聊回忆均已启用、当前预设 ID 匹配且本批次有合格的梦。`/new` 后检查是否残留旧会话 ID、是否仍用原预设。若 IM 来源块缺少会话类型，检查 dsh-im 是否能识别为私聊，或在上下文增强中包含 `conversationType` |
| 有工具但没有讲梦 | 模型可能选择不用。直接询问昨晚的梦，检查模型能否调用工具。也可以开启独立聊梦，在日记中点「听她讲梦」 |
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
| failed · archive | `EXISTING_DATA` 表示当晚已有同名文件，插件不会覆盖。检查最近 30 个语料文件，`BAD_ARCHIVE` 表示文件类型或大小不合要求，`BAD_JSON` 和 `BAD_SHAPE` 分别表示 JSON 语法和对话结构有误 |
| failed · card / reme / scene / generate / validate | 依次对应角色卡、ReMe 取材、场景准备、模型调用和对话校验。结合错误码检查相应环节 |
| storage_error · archive / save / checkpoint / finalize | 读取语料、保存语料、记录进度或保存最终状态时遇到文件系统错误。遇到 `ENOSPC` 检查磁盘空间，`EACCES` 检查运行账号权限，`ENOENT` 检查目录和文件是否仍在 |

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
- `DREAM_TEST_PROACTIVE_LIB` 指向解包后的 dsh-proactive 0.3.2 的 lib 目录，用于验证升级后撤销旧邀约。无需在 DSH 中安装它。
- `DREAM_TEST_REME_DIST` 指向官方 ReMe 适配器 0.1.3 的 dist 目录，用于检查模拟对话的自动采集范围。

0.7.2 在 Linux、Node.js 24.24.0 下使用 DSH 0.2.1-rc.2 和 0.2.2-rc.5 验证。故障测试覆盖损坏的语料、同名文件、目录丢失、磁盘写满和网关异常。Web 联调用模拟模型检查了绑定范围切换、同预设新会话、工具调用前后的请求内容和恢复单会话限制。未经实际云模型和 IM 平台验证。角色卡测试使用 chara-v2 0.1.0。DSH 0.2.2-rc.5 可组合官方 ReMe 插件 0.1.3。DSH 0.3.0-rc.5 和 0.4.0-rc.2 拒绝安装这版官方插件，可改用显式服务地址。测试使用模拟模型和合成笔记，不需要云端密钥。宿主安装可能访问软件包仓库。
