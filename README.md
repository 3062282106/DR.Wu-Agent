# DR.Wu-Agent

面向护肤科传专业人员的科学研究与可视化助手。Windows 本机运行，使用 Pi 处理对话和工具调用，支持私聊及内部群聊 @ 机器人。

- 根据问题选择基础科学、应用科学或临床科学视角。可直接提问，或说「以后默认从临床科学视角回答」。视角影响解释侧重，不限制来源。
- 主题检索覆盖 PubMed、Europe PMC 和 OpenAlex。核对指定论文可发 PMID、DOI 或对应的标准链接，每轮最多识别四个编号，按 PubMed 收录记录精确匹配。只有摘要时不推断正文细节。
- 飞书品牌资料按相关性读取，引用单列。教材与指南支持按需检索书目及已授权的正文摘录。只有书目时，仅引用清单所列信息。社媒数据不参与默认检索和每日维护。
- 通过自然语言选定方向后，按需调用 Codex ImageGen 或生成离线 Three.js 交互场景。预演不能替代真实产品测量。
- 支持视频采样、流式回复、话题隔离、用户偏好和多维表格状态同步。

## 教材与指南

飞书中可发「教材库状态」「查书目 药剂学」，管理员私聊可发「刷新教材库」。这些操作不调用模型。自然提问时 Pi 按需使用 `book_search`，指定文档、`/文献` 和 `/搜索` 不加载该工具。回复中的 [B1] 等编号对应清单分表、行号、修订号和可用的章节页码。清单备注、候选章节关系均不可作为科学证据。

使用飞书 CLI 的 `dw-science` 应用身份只读清单。在本机 `local/books.json` 设置 `{"token":"工作簿标识","sheets":{"分表ID":"分表名称"}}`，可列多个分表。第 3 行 A 至 I 列依次为序号、类别、教材名称、版本、作者/主编、出版社、年份、所属系列/方向、备注。第 2 行的汇总只用于提示差异。

查询时按需检查修订号，成功后 5 分钟内复用。无定时任务。版本变化时完整读取配置的分表，全部校验通过才在本机 SQLite 事务中切换索引。存储位置为 `%LOCALAPPDATA%\DWScienceBot\books.sqlite`。历史仅包含本机实际同步过的清单快照。同分表按书名匹配修改，改名或跨表移动可能显示为移出和新增。书名、版次、作者、出版社、年份共同决定书目编号。修改身份字段后需重新核对正文和关联。

```powershell
node scripts/books.mjs sync
node scripts/books.mjs status
node scripts/books.mjs search "药剂学"
node scripts/books.mjs changes
node scripts/books.mjs history 78
```

正文与关联由本机操作员管理。导入文件用 UTF-8 JSON 数组，保存在不入库的 `local/` 下。只导入获准本机保存、向机器人团队展示和用于模型检索的内容。数据库和摘录均为本地明文，按内部资料管理。

- 用 `search` 取得精确版本的 `BK-` 编号。`node scripts/books.mjs link local/links.json` 按书目替换其手工关联。每项包含 `book` 和 `related` 数组，后者最多 12 个目录编号、`PMID:数字` 或 `DOI:编号`，只作检索线索。
- `node scripts/books.mjs import local/passages.json` 接收 `book`、`chapter`、`page`、`text` 四个字符串及 `teamApproved: true`，可选 `related`。每段上限 2400 字，同版同章同页覆盖更新。多段请在页码中标注段号。整批校验失败将回滚。
- 默认显示「已有正文，未核实」。人工逐条核对原书版本、页码、内容和来源后，用 `node scripts/books.mjs hash local/passages.json` 取得对应值，填入已核对条目的 `verifiedHash` 并重新导入。哈希仅用于发现内容变化，无法代替审核。改动后须去掉旧值或重新审核。

### 正文自动检索与采集

`node scripts/discover-books.mjs` 用 OpenAlex 按书名和年份搜索，并只把元数据中标注允许再利用许可、且有直接 PDF 的命中写成候选。普通付费教材、带 NC/ND 的许可和只有摘要的记录不会自动转为正文来源。再次运行可读取缓存的公开检索结果并增量处理清单中的新书目。`local/acquisition/sources.json` 保存逐项来源、许可依据、下载校验、正文字符数、分段数、入库修订号和业务待办；这是人工核对与自动检索的合并清单。标注为官方公开全文的条目仅用于内部研究检索，不等同于开放再利用许可。

`node scripts/acquire-books.mjs --ingest` 只处理已核验来源，校验 PDF 文件头，按页识别中英文双栏阅读顺序，解析 PDF/HTML/JATS XML/DOCX，切分到每段不超过 2400 字。下载失败、返回购买页、扫描件无文字层或正文过短均停在对应状态，不写入数据库。全部合格分段先在同一事务校验，再按书目编号和段落定位覆盖写入。重复运行先复用 `local/acquisition/files/` 中已下载文件，不重复下载。`--refresh` 才重新抓取。

`node scripts/book-report.mjs` 从当前书目快照和采集清单生成 `output/教材与指南正文采集报告.md`，列出已入库正文、待补版本及需要业务或采购处理的条目。自动采集需要 Windows `curl.exe`、本机代理和 `npm ci` 安装的解析依赖。原文、解析文件、书目映射和报告保存在不入库的 `local/`、`output/`；本机数据库只用于检索，不向外部发布全文。

## 开始使用

在 Windows 上安装 Node.js 22.19 或更高版本、PowerShell、飞书 CLI 和 Pi。图片与网页检索依赖本地登录的 Codex，视频分析需要 FFmpeg 和 FFprobe。

```powershell
npm ci
npm test
node scripts/studio.mjs
Copy-Item docs/feishu-sources.example.json docs/feishu-sources.json -NoClobber
```

将本地资料索引中的示例地址替换为同一飞书企业下有权访问的文档。保留资料代号，替换标题，删除不需要的 redirect 字段。测试固定使用示例索引。默认模型见 src/bridge.mjs，可以用 DW_PI_MODEL 和 DW_PI_PROVIDER 调整。

## 账号和运行条件

Pi SDK 由项目本地依赖提供。全局安装 `@earendil-works/pi-coding-agent` 供手动登录，`@larksuite/cli` 用于飞书查询。项目独立 Pi 目录为 `%LOCALAPPDATA%\DWScienceBot\pi`。若需刷新 `openai-codex` 登录，在 PowerShell 中执行以下两行。

```powershell
$env:PI_CODING_AGENT_DIR = Join-Path $env:LOCALAPPDATA 'DWScienceBot\pi'
pi auth login openai-codex
```

飞书使用独立的 `dw-science` profile，默认 profile 保持不变。需要重新授权时需包含原有的文档和多维表格范围，避免仅授予只读权限而丢失回写能力。请使用 `lark-cli --profile dw-science auth login --scope "wiki:wiki:readonly docx:document:readonly docx:document base:app:read base:table:read base:field:read base:view:read base:record:read base:record:create base:record:update offline_access base:app:create base:table:create base:table:update base:field:create base:field:update base:view:write_only docx:document:create docx:document:write_only docs:document.media:upload docs:document:import"`。重新登录会改变实际授权账号，仅使用应用所有者身份。服务首次处理业务消息时核对应用、授权账号和企业，后续每轮复核应用及授权账号。若切换服务账号，需要重启机器人以重新确认身份。不要把凭证或授权结果粘贴到聊天中。


## 首次接入

2. 双击 `setup.cmd`，把新自建应用的 App ID 与 App Secret 输入本地窗口。点击「验证并启动」，等到提示长连接已建立。凭证只发往飞书官方认证接口，App Secret 由 Windows 当前用户加密保存到 `%LOCALAPPDATA%\DWScienceBot\credentials.xml`。不要上传或分享该文件。
3. 飞书开发者后台 → 应用 → 事件与回调。在事件配置选择长连接，添加应用身份的「接收消息」`im.message.receive_v1`。在回调配置选择长连接，添加「卡片回传交互」`card.action.trigger`。两处均保存。如控制台显示版本变更未生效，根据后台要求发布。
4. 在与机器人的私聊中发送 `/ping` 或「接入测试」。收到测试卡片后点击「验证卡片回调」，应看到成功提示。再发送一个达尔肤产品问题。状态中的 `sources_read`、`pi_answered`、`answer_replied` 分别表示读取到正文、模型回答成功、飞书回复成功。

私聊中说“给我两个能实拍的护肤科普方向”，再回复“就第二个，做个预演”。使用 status.cmd 查看连接，stop.cmd 停止，start.cmd 启动。

## 数据与部署

团队会共享机器人账号能读取的目录内容。只在具备相应访问授权的团队中部署。对话、账号凭证和多维表格配置保存在本机。创建新库需通过 scripts/init-library.ps1 指定 --folder，或用 --base 和 --digest 接入已有资源。可选的首批创意放在 local/plans.json，字段顺序见 src/intake.mjs。仓库不包含实际文档索引、创意数据、模型登录状态或生成结果。

[运行手册](docs/运行采集与预演.md) · [飞书权限](docs/feishu-scopes.json) · [资料库权限](docs/feishu-library-scopes.json) · [资料配置示例](docs/feishu-sources.example.json)

## 群聊话题

- 飞书应用需有应用身份权限 `im:message.group_at_msg:readonly` 和 `im:chat:read`，发布后将机器人加入公司内部群。先在群内 @ 机器人发送 /ping。每次收到本机器人被 @ 的消息时，通过群信息核对是否为内部群。外部群不处理，权限不足或无法确认时仅提示检查权限。无需订阅全群聊天记录。
- 在群中直接 @ 机器人提出完整需求即可开始。回复某条讨论消息、机器人的卡片或图片并 @ 机器人，可以由另一位同事接着做。原生话题内沿用该话题。发送「新开一个话题 抗衰实验」或「/new 抗衰实验」可以分开讨论，保留之前的记录。建议在群主界面开新讨论，避免在同一个原生话题里分叉。只处理 @ 的纯文字，不追溯普通群消息。
- 未引用的跟进请求只匹配本人在本群参与的话题。模糊文字可由 Pi 根据问题和标题判断，模型没有工具权限。存在歧义时列出最近最多 8 个候选，原发起人 10 分钟内 @ 机器人并发送序号。生图和同步不会让模型代选。等待确认时若目标话题有新消息，请重新确认。服务重启后待确认请求失效。
- 群中所有人共用该话题的讨论记录和灵感编号。所有者在群中也只能检索团队目录。群内回答对全群可见，可能包含成员无法直接打开的项目资料内容。只在允许全员查阅项目内容的内部群使用。私聊、个人偏好和其他群聊隔离。同一话题按序处理，不同话题可并行，共用 5 个处理名额及一个生图名额。
- 群话题索引和问答通过 Windows DPAPI 加密，14 天不活跃失效。用户只能在同群内续接话题。状态中的 group_request、group_topic、group_choice 和 group_unverified 分别表示通过群校验、进入话题、等待选项和无法验证内部群。

## 作品交付与反馈

- 飞书交付成功后，机器人用后台队列把作品同步到妙搭。动态封面复用试播帧。单文件上限 8 MB。待补发文件按当前 Windows 账号加密，本话题原发送人 24 小时内可发「补发图片」或「补发交互文件」，可在后面加任务编号。生成中断不自动重新扣费。已交付文件同步成功后清除缓存，同步异常最长保留约三天。
- 「任务状态」查看本话题最近任务。上传失败自动退避重试，确认失败后可发「重试同步 DW-xxxxxxxx-xxx」。作品创建请求结果不明会显示「需核对」，先在妙搭按任务编号核对。负责人私聊「同步状态」查看汇总。
- 「查看依据 DW-xxxxxxxx-xxx」查看任务关联的检索线索。回复「DW-xxxxxxxx-xxx 淘汰 实验周期过长」或「DW-xxxxxxxx-xxx 采用」记录本话题判断。试拍结果用「/试拍反馈 任务编号 成功 条件｜观察」。明确要将灵感库作品反馈写入团队表时用「共享试拍反馈 Demo编号 成功 条件｜观察」。
- 「生成近三年杏仁酸粉刺的 Google Scholar 检索式」可直接生成链接。未自动检索 Google Scholar，不用该链接充当证据。

## 可选运行设置

运行 `./scripts/options.ps1` 仅查看当前设置。`-Login On` 和 `-Daily On` 分别开启当前用户登录启动、在线空闲约五分钟后每日一次维护。各项可单独设为 `Off`，每日维护开关重启机器人后生效。默认均关闭。

每日维护运行 `scripts/index-visuals.mjs` 和 `scripts/collect.mjs --daily --apply`，只索引飞书图片说明和方法线索，三库增量筛选后写入文献研究库，不调用模型。清单、图注与关键词匹配需人工核对。`node scripts/diagnostics.mjs` 查看近期请求耗时，`status.cmd` 查看机器人事件和最近同步耗时。
