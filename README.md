# DR.Wu-Agent

面向护肤科传专业人员的科学研究与可视化助手。Windows 本机运行，使用 Pi 处理对话和工具调用，支持私聊及内部群聊 @ 机器人。

- 根据问题选择基础科学、应用科学或临床科学视角。可直接提问，或说「以后默认从临床科学视角回答」。视角影响解释侧重，不限制来源。
- 主题检索覆盖 PubMed、Europe PMC 和 OpenAlex。核对指定论文可发 PMID、DOI 或对应的标准链接，每轮最多识别四个编号，按 PubMed 收录记录精确匹配。只有摘要时不推断正文细节。
- 飞书品牌资料按相关性读取，引用单列。教材与指南支持按需检索书目及已授权的正文摘录。只有书目时，仅引用清单所列信息。社媒数据不参与默认检索和每日维护。
- 可视化需求宽泛时，模型先给两三个方向并使用自然语言对齐，用户明确确认后再调用 Codex ImageGen 或生成离线 Three.js 交互场景。需求清楚或明确要求直接制作时可直接执行。预演不能替代真实产品测量。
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

### 本地三维预演

运行 `node scripts/material-studies.mjs --check` 会生成纤维束、脂质片层、局部组织和曲面剖面四个独立 HTML，并通过离线 Chrome 输出 `output/material-check.html`。对照每个场景的起点、中段和末态，观察运动范围、遮挡、边界和光照是否稳定。不加 `--check` 仅生成场景。样例与机器人共用渲染器，不调用模型。已发出的 HTML 内置生成时的渲染器，升级只影响新文件。

`mosaic` 通过共用曲面生成不规则的多边形组织。可用 `gap/endGap`、`ripple/endRipple`、`bend/endBend` 调节几何变化，`region` 将变化限制在局部。各层共计最多 900 个单元。灰度反射示意可设置 `optics: "reflectance"`，需要按原色比较时使用 `optics: "natural"`。示意材质无法恢复显微仪器的测量信号。

场景可以选中性浅底或深底。纤维可用 `trace` 与 `endTrace` 给出同一结构的初末曲线，`strands`、`splay` 控制细丝数量和松散程度。曲线插值用于演示空间关系，不构成实验观测或力学计算。默认本地试播比较起点和终点，完全相同时再看中段。试播通过只表示页面可运行且抽样帧有变化，仍需人工核对科学含义。

## 回答评价与 Badcase

负责人私聊发送 `/反馈 统计` 可查看近 14 天已保留回答中有多少收到了评价，以及已评价回答中有多少被选为有帮助。未选原因的需改进记录单独计数。生成等待时间和动画播放速度使用不同标签，均可不选。

- 最终回答或生成结果送达后，卡片末尾出现「👍 有帮助 / 👎 需改进」。评价只允许原提问人在原会话点击；点击“需改进”后会立即记录，并可选择偏题、太基础、依据可疑、需求未对齐等快捷标签，图像、Three.js、选题和试拍方案使用各自的视觉或专业原因标签。原因不是必填，用户不点原因也可以继续用自然语言说明问题。回调不调用模型，也不进入 Pi 的对话上下文。
- 点击即把评价写入 `%LOCALAPPDATA%\DWScienceBot\feedback.sqlite`。提问、回答、卡片快照和补充说明均以当前 Windows 账号 DPAPI 加密；数据库只额外保存单向哈希、回答类型、评价和原因。未评价记录保存 14 天，“有帮助”保存 30 天，“需改进”保存 180 天；一次差评不会自动改写用户或团队记忆。
- 原提问人可发送「/反馈 反馈编号 具体说明」补充意见，最多 5 条，每条 800 字。负责人私聊发送「/反馈 统计」查看近 14 天送达回答的评价，分母仅含已评价记录。历史需改进记录另列。发送「/反馈 反馈编号」查看对应快照。群聊只处理按钮和补充说明。
- 持续优化时应按原因归类后人工核对：事实或证据类先对照原文，再补知识库或纠正回答约束；需求对齐类修改规划流程；视觉类检查参考图、几何和材质；稳定缺陷补为回归测试。正向点击只说明业务满意，不自动代表科学结论已被验证。

### 自然反馈、偏好与团队经验

- 在原话题 30 分钟内直接说「这张图塑料感太重，重新做」，机器人可将意见关联到此前收到的结果。自然语言识别单列，满意率只看显式按钮。改稿关联表示有后续交付，是否解决还要看评价。识别可能有误，私聊 `/反馈 我的` 查看，`/反馈 FB-编号 撤销识别` 清除自动记录，保留手动评价和对话。
- 说「以后回答少用第一人称」可保存个人偏好。「这次简短一点」仅用于当轮。重复倾向可产生候选，确认后才会跨会话使用。私聊 `/偏好` 查看，发送「确认偏好 P-编号」或「忘掉偏好 P-编号」。群聊用 `/群内偏好`，默认与私聊隔离。显式 `/群内偏好 沿用私聊` 后，群内生成的内容可能体现私聊偏好。每回合最多召回 4 条、共 180 字扩展偏好。
- 试拍草稿 10 分钟有效。在原话题回复「确认加入团队记忆」才提交，或发送「取消经验草稿」。普通成员提交的经验需审核。负责人私聊 `/团队记忆 待审`，再用 `/团队记忆 确认 M-编号` 或 `/团队记忆 停用 M-编号`。负责人可设置 `/团队偏好 表达=先给结论` 或在群中设置 `/群偏好 视觉=中性背景`。当轮明确要求优先，其次是个人、群和团队默认偏好。
- 负责人私聊用 `/反馈 趋势`、`/反馈 案例`、`/反馈 好评` 和 `/反馈 改稿` 复盘。运行 `node scripts/feedback-report.mjs` 生成本机汇总，默认不联网。妙搭需先完成[负责人接口改造](docs/妙搭反馈与优化接入提示词.md)，才支持手动同步汇总。
- 扩展偏好和草稿保存在本机 `profiles.sqlite`，正文用 Windows DPAPI 加密。设置 `DW_LEARNING=off` 后重启可停用自动识别和扩展偏好，保留原有结构化偏好和评价按钮。详见[实施计划](docs/科传机器人记忆与反馈实施计划.md)。

## 科学可视化案例与复盘

三种生成形式按需从 [科学可视化 Skill](skills/science-visual/SKILL.md) 的 [案例库](skills/science-visual/cases.json) 取最多一条匹配经验。只把构图、失败原因和必要参数给生成器。用户指定的表达和参考图优先。说「不用案例」可跳过本次检索，环境变量 `DW_VISUAL_CASES=off` 可关闭案例检索。案例不提供科学证据。

本机有对应样片时，运行 `node scripts/visual-gallery.mjs` 可重新生成 `output/visual-library/index.html`。截图和原始作品留在本机。普通三维生成复用试播帧检查信号可见性，严格复审时取景、遮挡、过强高光可优先局部调整。负责人私聊 `/反馈 视觉` 复盘已评价作品，再按编号查设计参考。共享经验仅通过人工评审更新案例库。

## 可选运行设置

运行 `./scripts/options.ps1` 仅查看当前设置。`-Login On` 和 `-Daily On` 分别开启当前用户登录启动、在线空闲约五分钟后每日一次维护。各项可单独设为 `Off`，每日维护开关重启机器人后生效。默认均关闭。

每日维护运行 `scripts/index-visuals.mjs` 和 `scripts/collect.mjs --daily --apply`，只索引飞书图片说明和方法线索，三库增量筛选后写入文献研究库，不调用模型。清单、图注与关键词匹配需人工核对。`node scripts/diagnostics.mjs` 查看近期请求耗时，`status.cmd` 查看机器人事件和最近同步耗时。
## 本地科学资料
在项目根目录执行 node scripts/knowledge.mjs，批量处理 local/approved-books/ 中已经授权供团队查询的文字 PDF，文件名必须为清单对应的 BK 编号加 .pdf。放入前核对版权页和版本。扫描件须先本地 OCR。以文件哈希跳过未变更版本，移走文件不会自动撤销索引。章节按页内标题启发式定位，引用请复核 PDF 页码。
加 --collect 采集 Europe PMC 开放论文候选，加 --sync 使用统一云端同步入口。采集和索引独立于聊天，不注册定时任务。代理网络下应设置 HTTPS_PROXY 与 NODE_USE_ENV_PROXY=1。
开放论文按正文段定位，图注不代表已读取图像。原始 XML、元数据在 local/open/，检索用 foundation.sqlite。清单和授权教材仍在 books.sqlite。

手动执行 node scripts/check-foundation.mjs 可在已建库的机器上抽查教材、综述和图注检索，输出本机耗时。开放教材取自 OpenStax Anatomy and Physiology 2e 固定历史版本的四章，按小节索引。仅用于补充基础科学，不能代替清单中的指定版本。综述按 Europe PMC 文献类型筛选。图注可链接 PMC 图页，未读取原图时不推断图像细节。

## 开放资料扩充和本机图库

在项目根目录运行 `node scripts/knowledge.mjs --expand --gallery --coverage`。扩充模式会尝试尚未缓存的 Europe PMC 候选，并读取固定 CC BY 快照中的 OpenStax 解剖生理学、生物学选章、化学和统计学。采集与聊天分开运行，未启用定时任务。目录同步需显式加 --sync，仅提交目录。
图库按论文和图号保存在 output/science-images，入口为 output/科学图库.html。图片仅供内部筛选，分类来自英文图注关键词，未做图像内容或单图权属审核。机器人 foundation_search 的 image 范围仅返回缓存图注和原图出处，不发送图片像素。对照表使用 local/science-topics.json 中按 BK 编号维护的主题关键词，缺少该文件时省略 --coverage。候选不能代替指定版本。

### 生成时的科学图片参考

自动选图先查缩略图索引，未命中再查本地正文。标题和图注中的物种以及成像方法用于排除明显不合适的候选。用户直接指定图号时保留原图入口，提示已识别的动物来源。未识别出动物不能证明样本来自人体。

通过 node scripts/knowledge.mjs --gallery 构建图库及长边不超过 640px 的 JPEG 缩略图。只补缩略图可用 node scripts/science-thumbs.mjs。普通对话不附图。visual_demo 可选 referenceQuery 指定精确主题或本轮图注引用 [P1]。跳过规划的直接生成命令使用词表识别具体主题。上一版改图优先，限定来源和未匹配时不增加科学附图。
仅在生成阶段附一张图片，静态图使用 GPT Image，Three.js 首次设计接收图片，若需底图则复用同一张参考。参考图不写入对话记忆。作品保留论文图页链接供追溯，不能视为效果证明。

### 云端资料索引

在项目根目录运行 `node scripts/sync-cloud-library.mjs`，会把现有科学资料同步到已有飞书多维表格和妙搭。四张索引表分别是教材与指南、开放论文、开放教材章节和科学图库，按稳定编号增量新增或更新，重复运行不会重复建行。

妙搭新版接口见 [工作台改造合同](docs/妙搭科传工作台升级提示词.md)。先运行 `npm run sync-cloud-library`，以每批 50 条上传目录和品牌入口，确认 capabilities 记录数和版本一致后才启用 team_search。老版已有目录快照在新接口未发布时保留，内容变化时提示升级。飞书云文档会优先尝试新建总览，若租户文档创建额度受限，则在现有《可视化选题精选》云文档中新增或更新一条“科学资料库”摘要，保留原来的自动精选内容。云端只保存书目、状态、论文与图注元数据、原文链接和页面入口，不上传受版权或内部权限限制的全文与 PDF。本机 SQLite 继续负责机器人内部检索。

### 团队接入与恢复

- `npm run team-inbox` 在新接口上线后手动解析最多 25 份已授权全团队查阅的 PDF、DOCX 和 TXT，每份最多 8 MiB。授权、版本校验和撤回由妙搭服务端执行。片段分批回写妙搭，不导入公共文献库。遇到失败先检查状态和重试，不注册定时任务。已有对话及作品引用不因来源撤回自动删除。
- `npm run science-images` 把 `output/science-images/thumbs` 中已有许可记录的 460 张预览图同步到妙搭自有存储，并写入被 Git 忽略的 `miaoda-urls.json`。统一同步时优先写自有存储地址，原图页、原论文链接和许可仍保留；后续单图失败可重复运行，只补缺失项。该操作不上传未获许可的品牌资料，也不调用模型。
- `npm run science-backup` 仅导出标记 CC BY 的开放论文和章节正文、元数据和图注至 output。图片原件、品牌文档、团队上传、受限 PDF、凭据和对话均不在包内。加 `-- --upload 文件夹token` 指定已授权的飞书项目文件夹，CLI 需 drive:file:upload 和 drive:drive.metadata:readonly。回执不明时核对云盘再继续。用 `npm run science-backup -- --restore 备份路径` 恢复到 output 独立数据库，校验通过后再考虑切换，绝不直接替换在线库。
- 科研方法在 skills 中，按需加载。普通自然语言与线上生图命令先由 Pi 判断，明确快速预览和定向改图保留捷径。待确认只在原话题由同一发起人确认，时限 30 分钟。近 30 分钟最新提案的简短负反馈作为本话题需深化标记，不自动共享。使用「任务编号 需深化 原因」或「任务编号 值得复用 原因」明确评价。团队标杆须由业务审核后经妙搭共享。
- `node scripts/diagnostics.mjs` 统计最近 100 条日志中有明细的调用，分母为 input + read + write。这里只统计 Pi，图片生成调用不计入。
## 本地 PMC 候选论文

将 PMC EFetch 返回的 articleset XML 保存在固定的本机目录。依次从项目根目录执行下列离线步骤，检查每步结果后再继续。

```powershell
node scripts/import-pmc.mjs "C:\path\batch.xml" "C:\path\batch2.xml"
node scripts/index-pmc.mjs
node scripts/science-gallery.mjs --pmc
node scripts/science-thumbs.mjs --pmc
```

正文库 `local/pmc-library.sqlite` 按 PMCID 更新。原始 XML 用于核对作者、分节摘要、配图和许可。最后一步重建 `local/pmc-index.sqlite`，与主库及备份分开。保留原始 XML 和两个本机数据库。仓库不包含数据。

Pi 按需使用 `foundation_search` 联查两个本机库，按 PMCID 或 DOI 去重，每次最多返回三条。支持中英文关键词、PMCID 和 DOI。历史 OCR、仅摘要和候选正文采用不同标记，引用时需核对原文。图片依据论文 CC BY 链接和图注自动初筛，单图权属与科研适用性仍需人工复核。

确认资料可供团队查阅后，先运行 `npm run science-images` 上传缺少的缩略图，再运行 `npm run sync-cloud-library` 更新既有多维表格、飞书总览和妙搭目录。遇到限流会退避，重新运行时复用已有缩略图映射。云端只接收论文目录、出处、图注和缩略图，PMC 正文、原始 XML 和本机路径留在本机。

## 科传质量与本机维护

| 命令 | 用途 |
| --- | --- |
| `node scripts/local-backup.mjs` | 在 output/knowledge-backups 下单独保存教材、开放库、PMC 正文及索引的 SQLite 快照、原始 XML、专题和配图。不含凭证、会话、评价和云端业务库。资料留在本机。 |
| `node scripts/local-backup.mjs --verify 备份目录` | 核对清单内的 SHA-256 和 SQLite 完整性。恢复时先停写，另存当前版本。books、foundation 对应本机 DWScienceBot 目录，两个 PMC 库对应 local，wiki 对应 local/wiki，science-images 对应 output/science-images。跨机使用原始 XML 时依照 manifest.json 的 xml 映射重新定位源文件。 |
| `node scripts/check-notices.mjs` | 向 Europe PMC 核查公开论文的撤稿、关注声明、勘误及更新记录，七天内已核查的跳过。可用 --force 重查或 --wiki-only 限定 Wiki 引用。未匹配或未标注的记录仍需核对。 |
| `node scripts/wiki.mjs --audit` | 离线比对候选增减、选读版本和跨研究分歧。查看 local/wiki/review.md 和 audit-history.jsonl。完整刷新时可给 refresh-wiki.mjs 加 --check-notices，发布仍须显式 --publish。 |
| `node scripts/visual-assets.mjs` | 从缓存配图及原图注生成 output/science-images/科学视觉索引.csv 与 assets.json。标尺、成像方式、样本和结构仅作为识别线索。 |
| `node scripts/evaluate.mjs` | 按匿名差评类别匹配 eval/communication.mjs 的业务回归题。--badcases 只列相关题，--answers=文件 接受题号到答复文本的 JSON 对象。结果写入 output/science-review.json，程序仅筛查表达问题，科学性及视觉质量需人工复核。 |
| `node scripts/diagnostics.mjs` | 最近 100 条请求中，仅对已标记的同话题第二轮及以后计算缓存指标。hitPercent 表示有缓存读取的调用比例，percent 按输入 token 加权。首调与轮内续调分列。pre、modelEvent、firstText、visible 分别查看请求准备、模型首事件相对发起模型请求的等待、首段文本和飞书首次成功显示正文的时间。 |
| `node scripts/benchmark-chat.mjs` | 合成话题真实调用 Pi，消耗模型额度。默认六轮，--style 使用四轮风格题，加 --one 只试首题。--compare 用六轮相同题目测试选方向、工具清单切换和原文检索。使用模拟身份，不向飞书发送消息，首段计时不含客户端显示。 |

新增的选题资料只在首次开放式讨论、匹配本机专题时按需带入最多两段有来源的原文。受限问题、明确不查资料、指定来源和后续追问跳过预取。未采用的预取论文不列入回答的引用。保留 Pi 原生工具定义和会话隔离，常用工具在前，按需工具在后，当前问题放在历史之后。对比性能时应同时看未复用的输入量、首段时间和回答质量，不以增加上下文换取更高命中率。

以上均按需手动运行。聊天中本地原文检索在工作线程执行，公开论文检索成功结果短暂复用，引用编号按请求分配。study_evidence 仅按本轮论文编号提取候选原句，需核对人群、组别及统计口径。撤稿或关注声明涉及的论文退出自动选读及配图候选，勘误需按通知复核。已发布的云端静态页面不会随本地更新自动改动。

## LLM Wiki 科学专题

在飞书发送「打开科学专题」可获取已发布的妙搭链接。普通问答中 Pi 自主选择 `wiki_search`，按主题读最多两页的简报，按 PMCID 回读专题实际选取的摘录。查更广的原文用 `foundation_search` 或外部检索。用户限定资料时沿用原有范围。专题不写入团队记忆，也不参与产品功效认证。

专题只选用能识别 CC BY 许可的 PMC 论文片段。每页最多选读四篇，包含独立的来源编号、原文定位、研究差异、未决问题、双向关联和配图。原文撤回状态、科学结论、图像内容和单图权属仍需人工核实。没有检测到分歧不代表已有定论。

### 更新方法

在项目根目录运行。整理任务独立于聊天，不自动注册定时任务。命令失败时先检查报错，已验证的版本和已上传的缩略图可复用。

| 命令 | 用途 |
|---|---|
| `npm run wiki -- --preview` | 仅核对专题可用来源数，无模型调用 |
| `npm run wiki` | 按变化重建 Markdown 和关联索引，默认最多 24 个变化专题，每三个一批调用已配置的 Pi 模型 |
| `node scripts/publish-wiki.mjs` | 校验引用与双向链接，生成可离线浏览的 `output/科学专题Wiki.html` |
| `npm run wiki:publish -- --overview` | 在原有目录已同步后发布妙搭 HTML 作品，并更新飞书原有总览。相同版本跳过 |
| `npm run wiki:refresh -- --collect=200 --publish` | 从 Europe PMC 找候选，经 PMC 公开云下载并核对原文，增量入库、整理专题、更新图库并同步。去掉 `--publish` 只在本机执行 |
| `npm run wiki:refresh -- "D:\资料\batch.xml"` | 用自备 PMC articleset XML 更新本机索引、配图和专题 |

新增主题可写在本机 `local/wiki/topics.json` 数组，字段与 `src/wiki-topics.mjs` 导出的对象一致。用稳定的英文 id，title 为中文题名，keywords 为英文论文标题关键词，aliases 为中英文别名，links 为相关专题 id。相同 id 覆盖默认配置。研究摘录未变时复用上次分析，图片和关联变化单独更新。

生成的 Markdown 位于 `local/wiki/`，`published.json` 是机器人读取的已校验快照，`versions/` 保留历史分析，`history.jsonl` 记录版本变化。避免直接修改生成文件。妙搭使用已有文件与作品接口，团队可从飞书总览进入。Wiki 的 HTML 包含选读摘录和出处，不含私聊、企业原文、凭据或整篇论文。迁移电脑需另行迁移本机资料和索引，Git 只保存代码。
