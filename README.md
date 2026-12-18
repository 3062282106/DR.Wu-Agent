# DR.Wu-Agent

面向护肤科传选题和拍摄预演的飞书机器人。Windows 本机运行，使用 Pi 处理对话和工具调用，支持私聊及内部群聊 @ 机器人。

- 根据公开网页、PubMed、Europe PMC、OpenAlex 与已授权的飞书文档提出选题。
- 通过自然语言选定方向后，按需调用 Codex ImageGen 或生成离线 Three.js 交互场景。预演不能替代真实产品测量。
- 支持视频采样、流式回复、话题隔离、用户偏好和多维表格状态同步。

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
