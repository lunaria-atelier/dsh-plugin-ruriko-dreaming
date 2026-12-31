# Ruriko Dreaming

让 DSH 在夜间生成几段虚构的多轮私聊，留作本地小模型的人格训练候选。可以沿用 [chara-v2](https://github.com/lunaria-atelier/dsh-plugin-chara-v2) 的角色卡，并从 [ReMe 0.4.2.3](https://github.com/agentscope-ai/ReMe/tree/v0.4.2.3) 当天的对话卡中寻找灵感。

**新装后日记可用，定时生成和 ReMe 取材默认关闭。** 生成时调用指定模型，可能产生费用。插件不启动训练、不发主动消息、不创建聊天会话、不向 ReMe 写回梦境。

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

### 数据和权限

- 审核记录单独保存在 `~/.ruriko-dreaming/reviews/`，只含原样本摘要值和决定。主机目录需支持本地硬链接。原始 JSONL 始终保留为 pending，导出请用日记的下载功能。并发修改同一条时会提示刷新。
- Web 端按需请求合成对话和简化状态，未提供任意文件读取、令牌、角色卡正文、会话 ID 或自定义服务地址的编辑接口。使用同一个输出目录的多个 profile 共享日记与审核记录。需要分开时为各服务指定不同的 `RURIKO_DREAM_DIR`。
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
dsh plugin --profile web add "$PWD/dsh-plugin-ruriko-dreaming-0.4.0.tgz"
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
```

1. 填入日常使用的 DSH 提供方和模型 ID。复用 DSH 凭据，不要在此填写密钥。请选择允许生成和使用训练语料的服务。
2. 用 `/chara-status` 确认角色卡已加载。若只需要独立虚构场景，将 `remeMode` 设为 `off`。
3. 确认下方的取材和发送范围。共享 ReMe 工作区建议先限制会话。将 `enabled` 设为 `true`，按原来的方式重启服务。不要额外启动第二个实例。
4. 想立即试一段，可以把 `at` 暂设为当前本地时间，`remeDay` 暂设为 `previous`，保留 `nightly: 1`。试跑会占用当天批次。确认后改回夜间计划，重启生效。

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

验证环境为 Linux、Node.js 24.24.0、chara-v2 0.1.0、ReMe 0.4.2.3。DSH 0.2.2-rc.5 可组合官方 ReMe 插件 0.1.3。DSH 0.3.0-rc.5 和 0.4.0-rc.2 拒绝安装这版官方插件，可改用显式服务地址。测试使用模拟模型和合成笔记，不需要云端密钥。宿主安装可能访问软件包仓库。
