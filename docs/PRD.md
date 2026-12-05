# Wati Inbox for Mac — 产品需求文档（PRD）

| 项 | 内容 |
| --- | --- |
| 产品名 | Wati Inbox（桌面端） |
| 代号 | `wati-desktop` / 仓库 `WatiInbox` |
| 版本 | v0.1（评审稿） |
| 日期 | 2026-12-04 |
| 状态 | 待评审：范围、API 契约、语音方案 |
| 技术底座 | NSH 0.8.1（TSX UI）+ Rust nshm（原生能力） |
| 关联文档 | [`api-map.md`](./api-map.md)（接口契约）、[`nsh-capability-matrix.md`](./nsh-capability-matrix.md)（框架能力与缺口） |
| 参照产品 | [Hoy](https://gethoy.app/)（菜单栏轻协作，macOS 原生派） |

---

## 1. 摘要

### 1.1 一句话

**把 Wati Team Inbox 从「浏览器里第 12 个标签页」变成「菜单栏上的一排头像」：按一下、看一眼、回一句，全程不离开当前工作。**

### 1.2 问题

Wati 的客服/销售坐席每天在 Team Inbox 里处理 60–150 个 WhatsApp 会话。现状是把一个为「宽屏 + 鼠标 + 多面板」设计的 Web 应用塞进浏览器：

- **唤起成本高**：切标签 → 等首屏 → 找会话 → 定位输入框，一条 8 个字的回复要 10 秒以上。
- **注意力被绑架**：常驻标签页、红点、浏览器通知，与其它 20 个标签竞争。
- **窗口一关就失忆**：刷新后列表重排、草稿丢失、滚动位置丢失。
- **做不到「顺手」**：截图/文件要先存盘，再点附件，再选文件——三步换一次粘贴。
- **浏览器不可控**：无法全局热键、无法常驻置顶、无法把附件拖到桌面、无法在系统层面做 SLA 提醒。

### 1.3 方案

一个 macOS 原生（AppKit 宿主，NSH 渲染）的 Wati 客户端，采用 Hoy 验证过的四条机制，替换掉 Hoy 的 CloudKit 后端：

| Hoy 的机制 | 在 Wati 里的对应物 |
| --- | --- |
| 菜单栏头像条（Face Strip） | **Inbox Rail**：托盘常驻 + 弹层顶部的一排「此刻值得回」的会话头像 |
| Drop（随手一扔） | **Sling**：拖文件/截图/语音/链接到会话，一次手势发出 |
| 自动清理 + Keep | **收件箱卫生**：队列模式、解决即前进、置顶关注、本地缓存预算 |
| Finder 虚拟卷 | **Drop Folder**：`~/WatiInbox/` 双向文件夹（文件进=消息出） |

一句话差异：**Hoy 是「小团队的轻协作」，Wati Inbox 是「专业坐席的轻前端」——数据仍然全部在 Wati 服务端，客户端只负责把那 3 秒的摩擦消掉。**

### 1.4 不做什么

- 不做 WhatsApp 语音/视频通话（WebRTC + 媒体服务器，另立项）。
- 不做广播（Broadcast）编排、模板编辑器、Bot/Flow 搭建器。
- 不做服务端新能力，不改 Wati 数据模型；只消费现有 Team Inbox 接口。
- v1 不做 Windows / Linux（NSH 可跨端，但先把 macOS 做透）。
- 不做「消息云端删除 / 阅后即焚」——Wati 的会话历史是业务记录，不可由客户端删除。

---

## 2. 用户与场景

### 2.1 三类用户

| 画像 | 特征 | 关键任务（JTBD） |
| --- | --- | --- |
| **一线坐席 Ana**（主用户） | 8 小时轮班，同时管 1–3 个 WhatsApp 号码，日处理 80–120 会话，被 SLA 追着跑 | 「新消息进来时，我 3 秒内能回掉一句；不用记快捷键表也能安全操作」 |
| **团队主管 Ravi** | 管 6–15 人，关心未分配、超时未回、团队负载 | 「谁在闲着？哪些会话快超时了？一键分给对人」 |
| **小团队老板/售前 Diego** | 2–5 人，用 Wati 当售前入口，经常在外面 | 「客户发的图/规格书，我要能秒存到本地、秒转给同事」 |

### 2.2 核心场景（按频次排序）

1. **秒回**（每天 200+ 次）：全局热键 → 弹层 → 打一句 → `⌘⏎`。目标 3 秒内完成。
2. **交接**（每天 20–40 次）：把截图/PDF 丢给某个会话，而不是先存桌面再上传。
3. **清队**（每班 2–3 次）：队列模式下连续处理 20 个未分配会话，解决一个自动跳下一个。
4. **回查**（每天 10+ 次）：客户说「上次那个报价」，本地全文搜索 3 个月前的话术和附件。
5. **盯盘**（主管，每小时）：一眼看未分配数、超时数、团队在手量。
6. **归档**（每天 1–2 次）：把某个会话的所有素材一次性落到本地文件夹，交给设计/财务。

### 2.3 与其他方案对比

| 方案 | 唤起 | 常驻 | 键盘 | 离线 | 附件流转 | 结论 |
| --- | --- | --- | --- | --- | --- | --- |
| 浏览器标签页（现状） | 差 | 差 | 弱 | 无 | 三步 | 基线 |
| PWA / 独立浏览器窗口 | 中 | 中 | 弱 | 无 | 三步 | 只解决一半 |
| Electron 壳 | 好 | 好 | 好 | 可 | 好 | 包体 150MB+，毛玻璃/拖拽仍不原生 |
| **NSH（AppKit + Rust）** | 好 | 好 | 好 | 可 | 好 | **包体 ~15MB，原生材质、原生菜单、原生托盘** |

---

## 3. 定位与设计原则

### 3.1 定位声明

> 给每天要回上百条 WhatsApp 的人，一个**常驻、键盘优先、离线可用**的桌面收件箱。
> 它不替代 Wati 后台，只替代「一天开 40 次浏览器」这件事。

### 3.2 六条原则

1. **一次手势，不要两步。** 任何高频动作（回复、转发、解决、指派）都必须能在不移动鼠标的情况下完成。
2. **默认活在系统边缘。** 关窗=隐藏，不退出；托盘常驻；`⌥Space` 从任何 App 唤起。
3. **服务端是唯一真相。** 本地只做缓存与队列；任何冲突以服务端回包为准，绝不本地猜测业务状态。
4. **不制造新的焦虑。** 不做红点数字轰炸：用一条细环、一个数字、一档颜色表达紧急度（Hoy 的「无红点」原则）。
5. **离线不假装在线。** 断网时输入框可用、消息进发件箱并明确标注「待发送」，恢复后按原顺序补发。
6. **不埋点、不外传。** 除 Wati 自身域名外不发起任何网络请求；凭证进 Keychain；诊断日志本地留存、手动导出。

### 3.3 成功指标

| 层级 | 指标 | 目标（GA 后 8 周） |
| --- | --- | --- |
| North Star | 每个坐席每日「从唤起弹层到发出消息」的会话数 | ≥ 40 |
| 效率 | 从热键到首条消息发出 p50 | ≤ 6s（现状 ≥ 18s） |
| 效率 | 单会话平均处理时长 | −15% |
| 质量 | 首次响应时间（FRT）中位数 | −20% |
| 留存 | 日活坐席 / 已安装坐席 | ≥ 80% |
| 稳定 | 崩溃自由会话率 | ≥ 99.5% |
| 护栏 | 因客户端导致的重复发送 | < 0.05% |
| 护栏 | 空闲 CPU / 内存 | < 0.5% / < 250MB |

---

## 4. Hoy 机制的迁移与不迁移

### 4.1 可迁移（四条）

| # | Hoy 机制 | 迁移方式 | 为什么成立 |
| --- | --- | --- | --- |
| M1 | 菜单栏常驻的头像条 | 托盘单入口 + 弹层顶部 Inbox Rail（≤6 个头像，按「需要我」排序） | 把「谁在等我」放到操作系统最上层，绕开窗口切换 |
| M2 | Drop（一拖即发） | 拖文件/文本/链接到 Rail 头像或线程；拖入即上传、即发送 | 与 Web 端「附件三步走」相比是数量级差异 |
| M3 | Keep + 自动清理 | 置顶（Pin）、关注（Watch）、我的队列；本地缓存 TTL 与磁盘预算 | 频道不清理，但**注意力**需要清理 |
| M4 | Finder 双向文件夹 | `~/WatiInbox/<联系人>/`：拖进=发消息，收到=落文件，附 `Conversation.md` | 设计师/财务的既有工作流在 Finder 里 |

### 4.2 不迁移（以及与 Hoy 的本质差异）

| Hoy 的做法 | 为什么不能照搬 | 我们的做法 |
| --- | --- | --- |
| 无服务器、纯 CloudKit | Wati 是多租户 SaaS，消息必须经服务端发往 WhatsApp | Bearer JWT + 既有 REST/SignalR |
| 频道「默认会消失」 | 会话是业务记录，审计/合规要求留存 | 只对本地缓存做预算与淘汰，不动服务端 |
| 点对点 1v1 / 小群模型 | Wati 是「联系人 + 工单 + 团队 + 号码」模型 | 保留 assignee/team/status/tag 语义 |
| FaceTime 一键呼叫 | 需要 WebRTC 与媒体网关 | v1 只展示通话事件，不发起 |
| 画中画录屏 | NSH 无屏幕采集能力（见能力矩阵） | 移出 v1；Phase 4 评估 ScreenCaptureKit nshm |
| 从灯箱把文件拖到桌面 | NSH 无「拖出」能力 | 用 `⌘S` 另存 / `⌘C` 复制 / 「在 Finder 中显示」 |
| 多枚菜单栏状态项（一排头像） | NSH `Tray` 是单实例 | 单托盘 + 弹层内 Rail；多状态项列为 Phase 4 探针 |

> 结论：**借 Hoy 的「摩擦预算」与「系统级寄生」，不借它的「无服务器」与「易逝数据」。**

---

## 5. 信息架构

### 5.1 五个表面

```
Wati Inbox (macOS)
├── ① Tray（菜单栏常驻）
│   ├── 图标 + 未读数字（1 个 status item）
│   ├── 左键 → Popup；右键 → 原生菜单（队列/状态/静音/退出）
│   └── ⌥Space → 从任意 App 唤起 Popup
│
├── ② Popup（420×620，锚定托盘图标）
│   ├── Header: Inbox Rail（≤6 头像）+ 搜索 + 展开为主窗口
│   ├── Body:   当前会话线程（紧凑气泡，虚拟列表）
│   ├── Banner: 24h 窗口关闭 / 未分配 / 有人正在输入 / 断网
│   └── Footer: 输入框 + 附件/快捷回复/模板/语音/私密备注 + 发送
│
├── ③ Main Window（1180×760，可缩放）
│   ├── TitleBar（自绘）
│   ├── 左栏: 过滤分段 + 会话列表（虚拟列表、日期分组、SLA 倒计时）
│   ├── 中栏: 线程 + 输入区 + 右侧联系人气泡
│   └── 右栏: 联系人 / 属性 / 标签 / 历史工单（可收起）
│
├── ④ Lightbox（窗口内浮层）
│   └── 图片/视频查看、键盘翻页、另存、复制、在 Finder 显示
│
└── ⑤ Drop Folder（Pro 级开关，默认开）
    └── ~/WatiInbox/
        ├── outbox/<会话名>/   拖入即发送
        └── inbox/<会话名>/    收到的媒体 + Conversation.md
```

### 5.2 状态机（Popup）

```
hidden ──(tray click / ⌥Space)──▶ list ──(click row / digit 1-6)──▶ thread
   ▲                                │                                  │
   │                                └──(esc)──────────────────────────┘
   └──(esc / blur / 关闭)────────────┴──(⌘⏎ 发送后 700ms)──▶ list
```

规则：
- **Esc 永远往回退一层**，退到 list 再按 Esc 关闭。
- 关闭时保存：当前会话、滚动位置、草稿（每会话一份，落 SQLite）。
- 从通知点进来直接进 thread，且 Esc 关闭整个 Popup（不回 list）。

---

## 6. 功能需求

> 优先级：**P0** = MVP 必须；**P1** = 公测必须；**P2** = GA 后。
> 每条含验收标准（AC），QA 直接按 AC 建用例。

### FR-1 登录、环境与凭证 【P0】

**描述**
- 支持两种入口：① 邮箱+密码（`POST /api/v1/accounts/auth/token`）；② 已有 Web 会话的**一次性导入**（用户在浏览器登录后，把 JWT 粘进客户端一次）。
- 多环境（prod / stage / dev）+ 多租户（`profile.watiAccountList`）：一个客户端可保存多份「环境×租户×账号」档案，切换不重启。
- Token 存 **macOS Keychain**（`kSecClassGenericPassword`，service = `app.wati.inbox`，account = `env|tenant|email`）。
- 401 → 自动 `POST /api/v1/accounts/refreshToken` 一次 → 仍失败则回登录页并保留本地缓存。
- 2FA（`is2FAEnabled` / `preToken`）v1 只做提示，「请在浏览器完成 2FA 后导入 token」。
- SSO/OIDC 走深链：`wati-inbox://auth/callback?token=…`（`UrlScheme` + `nsh.json` schemes）。

**AC**
- [ ] 冷启动到 Popup 可交互 ≤ 600ms（已登录、有本地库）。
- [ ] 凭证不出现在任何日志、崩溃报告、SQLite 文件中（可用 `strings` 抽查）。
- [ ] 切换账号后 1.5s 内列表刷新为该账号数据，不串号（含 SignalR 重连）。
- [ ] 断网启动进入「离线只读」并在 3s 内给出明确横幅。

**依赖**：`watiinbox-secure`（Rust nshm，Security.framework）。

---

### FR-2 托盘常驻与全局唤起 【P0】

**描述**
- 单个 `Tray`：模板图标 + 动态标题（未读数，最多 `99+`），颜色随紧急度（正常/临近超时/超时）。
- 左键 → Popup 显示并聚焦输入框；再点 → 隐藏。
- 右键 → 原生菜单：`打开主窗口` / `队列：未分配 (12)` / `状态：在线 ▸` / `静音 1 小时` / `开机启动 ✓` / `退出`。
- `GlobalShortcut.register("alt+space")`：任意 App 前台时唤起；被占用时降级为 `⌥⌘I` 并提示。
- 关窗 = `hide()`（`closeOnPress:false` + `Application.setQuitMode("explicit")`）；`⌘Q` 才退出。
- 首次启动询问「开机自动启动」（`setLaunchAtLogin`），默认开。

**AC**
- [ ] `⌥Space` 从全屏 App（含 Keynote 演示）唤起后 Popup 在 150ms 内可见并聚焦。
- [ ] 托盘未读数与左侧 `UNREAD` 过滤计数一致（±1s）。
- [ ] 关闭主窗口后进程仍在，托盘可再次打开；内存不增长（连续 20 次开关 ΔRSS < 15MB）。
- [ ] 快捷键冲突时给出可操作提示，不静默失败。

**备注**：多头像 status item 需要 nshm 直接操作 `NSStatusBar`，v1 不做。

---

### FR-3 Popup 快收件箱 【P0】

**描述**
- 顶部 **Inbox Rail**：最多 6 个头像，排序 = `f(未读, 是否指派给我, 是否临近超时, 最近消息时间)`；每个头像左上角细环表示未读，右下角小图标表示渠道（WA / IG / Web）。
- 键盘：`1–6` 直选头像，`↑↓` 在列表移动，`⏎` 进入线程，`⌘K` 搜索，`⌘⇧M` 展开主窗口。
- 线程区只显示最近 30 条 + 顶部「加载更早」；进入时自动定位到「未读分割线」。
- 输入区：单行自动增高（≤5 行）；`⏎` 发送、`⇧⏎` 换行（与 Web 端一致）；`@` 提及（私密备注内）、`/` 快捷回复。
- 发送后 700ms 自动回到列表并前移下一条（可设置关闭）。

**AC**
- [ ] 头像点击到线程首帧 ≤ 100ms（本地库命中）。
- [ ] 发送后本地气泡 16ms 内出现（乐观更新），状态从 `PENDING → SENT → DELIVERED → READ` 逐级更新。
- [ ] 30 条线程滚动 60fps（虚拟列表，不一次性全渲染）。
- [ ] Popup 宽度在 360–520 之间可拖拽调整并记忆。

---

### FR-4 主窗口 【P0】

**描述**
- 自绘 TitleBar（`titleBar:{style:"hidden"}` + `TitleBar` 组件），左侧留出红绿灯安全区（`WindowRef.titleBar()`）。
- 三栏 + 可折叠联系人栏；栏宽可拖拽并记忆（`SplitView` / `ResizablePanel`）。
- 左栏：过滤分段（我的 / 未分配 / 未读 / 待处理 / 已解决 / 全部）+ 搜索入口 + 批量选择。
- 中栏：线程 + 输入区 + 顶部会话头（联系人、号码、渠道、SLA 倒计时、指派、状态）。
- 右栏：联系人信息、自定义属性（可编辑）、标签、团队、最近工单、媒体墙。
- 状态记忆：窗口尺寸/位置、当前会话、栏宽、过滤、滚动位置。

**AC**
- [ ] 900×600 到全屏之间布局不破（三栏在 <980 时自动折叠联系人栏）。
- [ ] 冷启动恢复上次会话，且该会话在列表中的位置正确。
- [ ] 2000 个会话的过滤切换 ≤ 120ms（本地 SQL 查询 + 虚拟渲染）。

---

### FR-5 会话列表 【P0】

**描述**
- 数据源：`POST /api/v3/conversations/list`（`pageSize ≤ 200`、`continuationToken`、`olderFirst`），本地镜像到 SQLite。
- 行内容：头像（含渠道角标）、名称、最后一条摘要（类型图标：语音时长/图片/文档/模板）、时间（今天显示 `HH:mm`，更早显示日期）、未读环、指派头像、标签色点、**SLA 倒计时**（`ReplyDeadline` 或 24h 窗口剩余，最后 30 分钟变琥珀、超时变红）。
- 过滤模型：客户端把「我的 / 未分配 / 未读 / 待处理 / 已解决」翻译为 v3 `subConditions`（`assigneeId`、`unread`、`status`、`teamId`、`tag`、`lastMessageDate` 等）；支持保存为自定义过滤。
- 排序：默认 `lastMessageDate` 倒序；`⌥↑↓` 在「最新 / 最旧 / 超时优先」间切换。
- 未读计数：`POST /api/v3/conversations/count`，与托盘数字同源。
- 分页：滚动到底自动加载；顶部下拉刷新。**列表重排只在 flush 时发生**（避免 Web 端「每条事件都重排」的抖动）。

**AC**
- [ ] 首屏 50 条渲染 ≤ 80ms；滚动加载 200 条无掉帧。
- [ ] 收到新消息时行上移有 160ms 位移过渡，不闪烁、不重复渲染整表。
- [ ] 空态区分「无数据」与「过滤被服务端 feature gate 屏蔽」（v3 对受限过滤会返回 200 + 空列表，见 api-map）。
- [ ] 手机号掩码策略生效时，列表与线程均不出现原始号码。

---

### FR-6 线程与消息渲染 【P0】

**描述**
- 数据源：`POST /api/v1/conversations/getbyconversation/{id}`，`pageSize=30`、`lastId` 向上翻页、`foundMessageId` 定位搜索命中、`includePrivateNotes:true`。
- 时间线按 `eventType` 分派（`message` / `ticket` / `privateNote` / `broadcastMessage` / `new_message` / `aiSummary` / `handoffSummary`），消息体再按 `type` 分派。
- v1 必须渲染的消息类型：

| `type` | 渲染 | 备注 |
| --- | --- | --- |
| `text` | 文本气泡，链接可点，超长折叠 | RTL 自动方向 |
| `image` / `sticker` | 缩略图，点击进 Lightbox | 贴纸小尺寸、无气泡底 |
| `video` | 首帧 + 时长 + 播放 | `Video` 组件 |
| `audio` / `voice` | 波形 + 时长 + 倍速 + 转写折叠 | 波形本地解码（Rust） |
| `document` | 文件名/大小/类型图标 + 另存 | 下载走 `/api/file/download` |
| `location` | 静态地图占位 + 坐标 + 「在 Apple 地图打开」 | 不嵌第三方地图 |
| `template` / `broadcastMessage` | 头部（图/视频/文档）+ 正文 + 页脚 + 按钮（≤2 + 展开） | 轮播卡支持左右滑 |
| `interactive`（button/list/flow/cta） | 正文 + 按钮组，点击只做「展示回执」不代发 | 与 Web 端一致 |
| `contacts` | 名片列表 | |
| `reaction` | 气泡右下角聚合 Emoji | |
| `call` / `call_permission_request` | 通话事件行 + 时长 + 接听/拒绝请求状态 | 不可发起通话 |
| `unsupported` | 灰条「此消息类型暂不支持」+ 原始类型名 | 不崩溃 |
| `ticket` 事件 | 居中系统行（指派/状态/团队/到期） | 细线 + 小字 |
| `privateNote` | 黄色便签块 + 作者 + @提及高亮 | 仅内部可见标识 |

- 状态：`PENDING`（本地）/`SENT`/`DELIVERED`/`READ`/`FAILED`；失败显示原因（`FailedDetail`）与「重发」。
- 回复引用：`ReplyContextId` 渲染引用块，点击滚动到原消息。
- 消息操作：右键原生菜单（复制/引用/转发/反应/另存/在 Finder 显示/设为提醒/复制链接）。

**AC**
- [ ] 20 种类型全覆盖，未知类型降级不崩。
- [ ] 1000 条历史滚动内存稳定（≤ 350MB），离开会话后释放视口外节点。
- [ ] 图片从滚动进入到清晰 ≤ 120ms（本地缓存命中）/ ≤ 800ms（首次下载）。
- [ ] 引用跳转定位误差 ≤ 1 行。

---

### FR-7 输入与发送 【P0】

**描述**
- 发送流程：本地乐观插入（`localMessageId = uuidv4`）→ `POST /api/v1/conversations/whatsapp/sendMessage` → 用回包 `id`/`whatsappMessageId` 对账；回包缺 `localMessageId` 时按「同会话最近 PENDING」兜底，再不行重取线程尾部 10 条。
- 字段语义、附件形态**必须与 Web 端逐字段对齐**（Phase 0 用 HAR 抓一次真实请求，见 Open Question Q2）。
- 发送前预检（本地）：
  1. 24h 窗口是否关闭 → 关闭则锁输入，展示模板选择；
  2. 号码/渠道是否可用（会话的 `channelId` 与当前账号的号码是否一致）；
  3. 附件大小/类型是否符合 WhatsApp 限制（图 5MB、音视频 16MB、文档 75MB、贴纸 100KB）；
  4. 是否被他人抢单（`ticket.assignedId` 变了）→ 提示但不阻断。
- 快捷键：`⏎` 发送、`⇧⏎` 换行、`⌘⏎` 强制发送（跳过「发送后返回列表」）、`Esc` 取消回复引用。
- 草稿：每会话自动保存（300ms 防抖），切换不丢；`⌘⇧D` 清空草稿。
- 快捷回复：输入 `/` 弹出列表，`Tab` 补全，支持搜索；**仅文本**（含媒体快捷回复时走「快捷回复 → 附件」路径）。
- Emoji：内置选择器（最近使用 12 个 + 分类），插入不打断光标。
- 模板：`GET /api/v1/templates`，按名称/分类搜索，变量填充表单（`{{1}}`），预览后发送。

**AC**
- [ ] 输入到发出 ≤ 3 次按键（热键场景：`⌥Space` → 输入 → `⌘⏎`）。
- [ ] 网络失败时消息保留在发件箱，UI 明确「待发送 · 重试」，重试不产生重复消息。
- [ ] 窗口关闭再打开，草稿与光标位置恢复。
- [ ] 粘贴 3 张截图 → 3 条媒体消息（或 1 条网格，见设置），顺序与剪贴板一致。

---

### FR-8 24 小时窗口与模板兜底 【P0】

**描述**
- 以服务端字段为准（`ReplyDeadline` / 会话 `lastIncomingDate`），客户端只做展示与倒计时，**不自行推断业务规则**。
- 顶部常驻胶囊：`剩 2h 14m`（绿）/ `剩 28m`（琥珀）/ `窗口已关闭`（红）。
- 关闭时：输入框变为「选择模板继续对话」按钮 + 说明；仍允许写私密备注与内部 @。
- 倒计时每 60s 刷新一次（Web 端不刷新，见 api-map §5 说明），并在跨阈值时发本地提醒。

**AC**
- [ ] 倒计时与服务端时间偏差 ≤ 60s（用服务器 `Date` 头校正时钟偏移）。
- [ ] 窗口关闭状态下无法发出自由文本（本地拦截 + 服务端错误兜底）。
- [ ] 从模板发送成功后，UI 立刻恢复普通输入（若服务端窗口已重开）。

---

### FR-9 附件、媒体与 Drop 【P0】

**描述**
- 入口：附件按钮、粘贴（`⌘V` 文件/图片）、拖入窗口（`onFileDrop`）、Drop Folder、截图后直接拖入。
- 上传策略：
  - ≤ 8MB：`sendMessage.media.data`（base64）单请求；
  - 8–75MB：`POST /api/v1/conversations/whatsapp/uploadChunk`（分片、`lastChunk=true`）→ `sendMessage` 引用 `filePath`；
  - > 75MB 或需要断点续传：`POST /api/file/sign/upload` → 直传 GCS → `serverFile:true`。
- 进度：缩略图环形进度 + 可取消；上传与发送解耦（先传后发，失败只重传未完成分片）。
- 图片预览：本地生成 64/512 两档缩略图缓存（服务端无缩略图接口），首次下载后落 `~/Library/Caches/app.wati.inbox/media/`。
- 媒体操作：Lightbox（`←/→` 翻页、`⌘S` 另存、`⌘C` 复制、`⌘⇧R` 在 Finder 显示、`⌘+/-` 缩放）。
- **不支持从应用拖出到 Finder**（框架限制），UI 不暗示可拖。

**AC**
- [ ] 拖 3 个文件进线程 → 3 条消息按拖入顺序到达，任一失败可单独重试。
- [ ] 20MB PDF 上传断网后续传成功，不重头开始。
- [ ] 1000 条含图线程的磁盘占用 ≤ 400MB（缩略图优先，原图按需）。
- [ ] Lightbox 打开 ≤ 100ms（缓存）/ ≤ 600ms（首次）。

---

### FR-10 私密备注与 @提及 【P0】

**描述**
- `POST /api/v1/conversations/{id}/privateNotes`，`ReplyContextId` 支持引用。
- 输入框「便签」开关（`⌘⇧N`）切换为备注模式：黄色边框 + `仅内部可见` 标签，`⏎` 发送。
- `@` 唤起成员列表（`GET /api/v1/operators`），命中后高亮并触发服务端通知。
- 备注可加 Emoji 反应（`privateNotesReaction`），参与「提到我的」未读计数（`mentionedPrivateNoteUnreadCount`）。
- 受限视图：服务端返回 `restrictedView:true` 时，只展示被 @ 的备注并顶部提示。

**AC**
- [ ] 备注绝不进入 WhatsApp 出站队列（网络层断言：备注请求不含 `sendMessage`）。
- [ ] @ 提及后对方 5s 内收到桌面通知（同账号多端场景）。
- [ ] `restrictedView` 下线程不显示客户消息，且无法切回普通视图。

---

### FR-11 指派、状态、标签、团队 【P0】

**描述**
- 指派：`POST /api/v1/ticket/assign?agentId=`；`a` 打开成员搜索面板（在线优先、显示在手会话数）；`⌥a` 指派给团队（`updateConversationTeams`）。
- 状态：`e` 解决（`/ticket/close/{id}`）、`p` 待处理、`o` 重新打开（`startNewChat/{agentId}`）、`⌘⇧B` 拉黑。
- 标签：`t` 打开标签面板，支持搜索/新建/删除；`TagListUpdated` 实时刷新。
- 主题（Topic）：`⌘⇧T` 编辑。
- 所有写操作**乐观 + 回滚**：先改本地 UI，失败弹 Toast 并回滚，保留错误原因。
- 被抢占：服务端推送 `chatUnassignedFromOperator` / `NewChatAssigned` 时，若当前会话被他人接管，顶部横幅提示「Ana 已接手」，输入框降级为只读（可继续看）。

**AC**
- [ ] 解决后自动前进到下一条（队列模式），列表无跳动。
- [ ] 网络失败回滚在 400ms 内完成，且不丢用户输入。
- [ ] 被抢占的会话上不再允许发送（服务端 403 兜底 + 本地只读）。

---

### FR-12 搜索 【P1】

**描述**
- 全局 `⌘K`：命令面板 + 搜索二合一。
  - 输入 <2 字符：显示命令（跳转过滤、切换账号、打开设置、指派…）。
  - ≥2 字符：并行三路——本地 FTS（消息/备注/文件名）、`POST /api/v3/conversations/search/list`（服务端全量）、联系人（`/api/v1/contacts`）。
- 结果分组：会话 / 消息 / 联系人 / 命令；消息命中带高亮片段，回车跳到该消息（`foundMessageId`）。
- 范围过滤：全部时间 / 今天 / 7 天 / 30 天 / 3 个月；类型（文本/媒体/备注）。
- 本地索引：SQLite FTS5（`messages_fts`），含转写文本、文件名、备注；索引延迟 ≤ 2s。

**AC**
- [ ] 10 万条消息库内本地搜索 p95 ≤ 60ms。
- [ ] 服务端搜索 1.2s 内出首屏，本地结果先显示（渐进增强）。
- [ ] 命中跳转后目标消息高亮 2s 并居中。

---

### FR-13 通知与提醒 【P1】

**描述**
- 本地通知（`Notifications.show`）：新消息（可配置「仅指派给我 / 仅未读 / 全部」）、新会话指派、@提及、SLA 预警（剩 15/5 分钟）、发件箱失败。
- 通知内容不含敏感正文（默认只显示「Ana · 2 条新消息」），点开直达会话（深链 `wati-inbox://open?conversationId=`）。
- 免打扰：跟随系统专注模式；「静音 1 小时 / 到明早」。
- 消息级提醒（Hoy 的 Remind me 迁移）：右键 → `1 小时后 / 明天 9:00 / 下周一 9:00 / 自选`，仅本地，存 SQLite，到点本地通知；不做服务端同步。
- 托盘标题随未读变化；`Notifications.setBadge` 仅在常规 App 模式生效（accessory 模式下不依赖它）。

**AC**
- [ ] 通知点击 300ms 内打开对应会话（应用已运行）。
- [ ] 免打扰期间零通知，结束后给一条汇总。
- [ ] 提醒跨重启存活。
- [ ] 通知权限被拒时，应用内仍有未读提示，不重复弹系统授权框。

**注意**：NSH 的通知在**未签名的开发构建里返回 `unavailable`**，通知相关 QA 必须在 `nsh package` 产物上做。

---

### FR-14 语音消息 【P1】

**描述**
- 按住 `⌥` + 点麦克风（或 `⌘⇧V` 开始/结束）录制，`m4a/aac`，上限 16MB（≈ 数分钟），显示电平波形。
- 支持试听、重录、取消；发送走 `type:"voice"`（或 `audio`，按 Web 端一致）。
- 端侧转写（可选）：macOS `Speech`（`nsh-extra` speech feature）产出文本，仅本地展示与索引，不改变消息体。
- 录屏/摄像头：**不在 v1**（框架无能力，见矩阵）。

**AC**
- [ ] 录音启动 ≤ 200ms，停止到可发送 ≤ 300ms。
- [ ] 麦克风权限被拒时给出「去系统设置」深链，不崩溃。
- [ ] 转写失败不影响发送。

**依赖**：`watiinbox-audio`（Rust nshm，AVAudioRecorder）。若排期紧，降级方案为内嵌 WebView `getUserMedia` 录制（体验差一档）。

---

### FR-15 Drop Folder（文件系统双向流）【P2】

**描述**
- 首次开启时创建 `~/WatiInbox/`：
  - `outbox/<会话显示名>/`：拖入文件 → 200ms 去抖后开始上传并发送（按扩展名推断类型），成功后文件移动到 `outbox/_sent/`；
  - `inbox/<会话显示名>/`：收到的媒体以 `YYYY-MM-DD_HHmm_<type>.<ext>` 落盘；
  - 每个会话目录有 `Conversation.md`（追加式：时间、发送方、文本/转写/文件名），只读生成；
  - `README.md` 说明规则与「删除文件夹≠删除会话」。
- 冲突：同名文件自动加 ` (2)`；会话改名时目录跟随（避免重复）。
- 安全：只写 `~/WatiInbox` 下；`.app`/`.command`/`.sh` 等可执行文件默认拒绝并提示。

**AC**
- [ ] 拖 2 个文件到 outbox → 3s 内出现在该会话（含上传进度）。
- [ ] 收到的图片 5s 内落盘，`Conversation.md` 同事务更新。
- [ ] 目录名含 `/`、emoji、超长字符时正确转义。
- [ ] 关闭开关后不再监听，且不删除既有目录。

**说明**：这是 Hoy「Finder 虚拟卷」的**诚实替代**——不是 File Provider 挂载，是一个被监听的普通目录（`notify` + FSEvents）。

---

### FR-16 命令面板与键位 【P1】

**描述**
- `⌘K` 命令面板（`nsh/base` 的 `Command`），支持模糊匹配、最近使用、参数化命令（如「指派给…」）。
- 全局键位（节选，完整表在 §7.4）：

| 键 | 动作 |
| --- | --- |
| `⌥Space` | 唤起/隐藏 Popup |
| `⌘⇧M` | Popup ↔ 主窗口 |
| `⌘K` | 命令面板 / 搜索 |
| `j` / `k` | 列表上下移动 |
| `⏎` | 进入会话 / 发送 |
| `⌘⏎` | 发送并留在会话 |
| `e` | 解决 |
| `p` | 待处理 |
| `a` | 指派给成员 |
| `t` | 标签 |
| `⌘⇧N` | 私密备注 |
| `/` | 快捷回复 |
| `⌘⇧T` | 模板 |
| `]` | 下一条（队列模式） |
| `⌘⇧A` | 批量选择模式 |
| `⌘Z` | 撤销上一次状态变更（3s 内） |

- 键位全部可在设置中改（`keymap.bind`，冲突检测）。

**AC**
- [ ] 所有键位在输入框聚焦时不误触发（`when: "notEditing"`）。
- [ ] 命令面板 200 条命令内搜索 p95 ≤ 30ms。
- [ ] 键位改绑后即时生效并持久化。

---

### FR-17 离线、发件箱与同步 【P0】

**描述**
- 本地库是读路径的唯一来源（先渲染缓存，再后台校准）。
- 写路径：所有发送/状态变更进 `outbox` 表（含 payload、重试次数、依赖的本地媒体），按会话串行、跨会话并行（≤3）。
- 幂等：`localMessageId` 贯穿重试；服务端按该字段去重（Web 端即依赖此行为）。
- 网络状态机：`online / degraded(>3s 无 ack) / offline`；degraded 时不弹「离线」，只把发送按钮变「重试中」。
- 恢复：先 `GET /api/v1/accounts/auth/profile` 校验 token，再重连 WS，再 flush outbox（按入队顺序），最后拉增量。
- 冲突：服务端回包优先；本地 PENDING 消息若 30s 未 ack 标黄「可能未送达」。

**AC**
- [ ] 断网 30 分钟，期间发送 20 条，恢复后全部按序送达且无重复。
- [ ] 断网期间可浏览 30 天历史、可搜索、可看已缓存媒体。
- [ ] `degraded` 状态不误报离线（连续 3 次心跳失败才降级）。

---

### FR-18 多账号 / 多租户 / 多号码 【P1】

**描述**
- 账号切换（`⌘⇧1..9`），每个账号独立：本地库分库（`store-<hash>.sqlite`）、WS 连接、未读计数、托盘数字（汇总或当前账号，可配）。
- 号码/渠道过滤：同一租户多 WhatsApp 号码时，列表顶部可切「全部号码 / 号码 A / 号码 B」（`FilterChannelIds`）。
- 会话内明确显示当前渠道（避免用错号码发）。

**AC**
- [ ] 切换账号 ≤ 800ms 出列表（缓存命中）。
- [ ] 两个账号同时在线时，通知带账号前缀，不串会话。
- [ ] 号码过滤与托盘计数一致。

---

### FR-19 设置 【P1】

分组：账号 / 外观（主题、密度、Face Colors 开关）/ 通知 / 快捷键 / Drop Folder / 存储（缓存上限、清理）/ 隐私（诊断日志导出）/ 关于（版本、更新通道）。

**AC**
- [ ] 所有设置有默认值，重置可用。
- [ ] 存储清理显示「将释放 X GB」，执行后实际释放误差 ≤ 5%。

---

### FR-20 自动更新 【P1】

**描述**
- `nsh/updater`：检查/下载/安装，签名校验，支持「跳过此版本 / 稍后提醒 / 立即安装」。
- 通道：`stable` / `beta`；灰度按租户白名单。
- 静默更新：`installOnQuit`，下次启动生效。

**AC**
- [ ] 更新失败可回滚到上一版本并保留本地库（迁移失败自动备份）。
- [ ] 数据库迁移具备版本号与向下兼容（旧客户端读新库不崩）。

---

## 7. 关键流程规范

### 7.1 「3 秒回复」（核心路径）

```
⌥Space                    → Popup 出现在托盘下方，list 视图，焦点在搜索/输入
数字键 1                  → 进入第 1 个 Inbox Rail 会话（预取线程已就绪）
输入 "好的，马上安排"       → 本地草稿
⌘⏎                       → 乐观插入 PENDING → POST sendMessage → 700ms 后回 list
Esc                       → 隐藏 Popup，焦点回到原 App
```
预算：唤起 150ms + 切会话 100ms + 发送 50ms（本地），端到端 ≤ 3s（含打字）。

### 7.2 队列模式（清队）

```
g q            → 进入队列（默认：未分配 + 未读，按最旧优先）
e              → 解决 → 300ms 后自动载入下一条，列表行淡出
]              → 跳过（不改变状态，移到队尾）
⌘⇧A            → 批量选择 → 指派/解决/打标签
```
约束：队列内任何写操作失败 → 不前进，Toast + 重试按钮。

### 7.3 被抢占 / 权限变化

| 事件 | UI |
| --- | --- |
| `NewChatAssigned` 指向他人 | 顶部横幅「Ravi 已接手」，输入框只读，保留「关注」 |
| `chatUnassignedFromOperator` | 横幅「已从你的队列移出」，会话从「我的」消失但有 5s 撤销 |
| `accessControl` 收紧 | 会话变灰 + 「无访问权限」，不本地删除缓存 |
| `logout` 事件 | 立即断连、清空内存、保留加密缓存、回登录页 |

### 7.4 完整键位表

见 §6 FR-16 表 + 以下补充：`⌘R` 刷新当前会话；`⌘⇧R` 在 Finder 显示当前附件；`⌘F` 线程内搜索；`⌘↑/↓` 上一条/下一条未读；`⌘.` 取消当前上传；`⌘,` 设置；`⌘/` 快捷键帮助。

### 7.5 错误与空态文案规范

- 发送失败：`未发出 · 网络中断，点此重试`（不写「错误 500」）。
- 无权限：`你没有这个会话的访问权限。请联系管理员。`
- 窗口关闭：`24 小时回复窗口已关闭。发一条模板消息重新开启对话。`
- 服务端空列表（feature gate）：`此过滤在当前套餐不可用。`
- 离线：`离线 · 显示本地缓存`。

---

## 8. 技术架构

### 8.1 组件图

```
┌──────────────────────────── NSH 宿主（AppKit / GPUI 目标）───────────────────────────┐
│  TSX UI（热更新）                                                                    │
│  ├─ ui/        组件（Rail / Thread / Composer / Lightbox / Palette）                 │
│  ├─ store/     规范化实体 + 选择器（conversations / messages / contacts / outbox）     │
│  ├─ api/       REST 客户端（fetch + 统一错误/重试/时钟偏移）                            │
│  ├─ realtime/  SignalR-over-WebSocket 客户端（帧编解码、重连、事件归并）                │
│  └─ domain/    过滤器翻译、窗口计算、乐观更新、命令注册                                  │
│                                                                                     │
│  Rust nshm: watiinbox-native                                                        │
│  ├─ Store    rusqlite（WAL）+ FTS5 + 迁移 + 事务批量写                                │
│  ├─ Secure   Security.framework（Keychain 读写）                                     │
│  ├─ Media    image（缩略图）+ 调色板（Face Colors）+ EXIF 清理                        │
│  ├─ Watch    notify（Drop Folder 监听）                                              │
│  └─ Audio    AVAudioRecorder（语音）+ 波形峰值                                       │
└─────────────────────────────────────────────────────────────────────────────────────┘
        │ HTTPS (Bearer)                         │ WSS (SignalR JSON)
        ▼                                        ▼
   Wati REST API                          /{tenantId}/chat
```

### 8.2 为什么「协议在 TS、原语在 Rust」

NSH 的 Rust↔TS 边界是**类型化 JSON**（无零拷贝字节通道）。因此：

- **放 TS**：API 编排、事件归并、乐观更新、过滤器翻译、键位/命令——这些改得最频繁，TSX 热更新保留状态，迭代成本低；且 NSH 内置 `fetch` / `WebSocket` / `AbortController`，够用。
- **放 Rust**：SQLite、Keychain、文件监听、录音、图像解码——TS 侧完全没有或只有 5MB 上限的能力，且都是长生命周期、低调用频次。
- **禁止**：把大块二进制（图片/音频）跨边界传。媒体**只传路径**，解码与缩略图都在 Rust 内完成。

### 8.3 SignalR 客户端规格（关键风险项）

Wati 的实时层是 ASP.NET Core SignalR（`ChatHub`，映射在 `/{TenantId}/chat`，见 api-map §4）。Web 端用 `skipNegotiation: true` + `WebSockets`，即**允许直接建 WS**，不经过 `/negotiate`。

NSH 只有裸 WebSocket，因此需要手写最小 SignalR 客户端（约 300 行 TS）：

```
连接   wss://{apiHost}/{tenantId}/chat
         ?sessionId={uuid}&clientType=web&access_token={jwt}   // token 必 URL 编码；clientType 沿用 web（服务端未校验，改值需先验证）
握手   客户端 → {"protocol":"json","version":1}\u001e
       服务端 → {}\u001e                                            // 失败则整条连接关闭
帧     每条 UTF-8 记录以 0x1E 结尾；type: 1=Invocation 6=Ping 7=Close
收      {"type":1,"target":"sendTextMessage","arguments":[...]}
发      {"type":1,"invocationId":"42","target":"SayWhoIsTyping","arguments":[{...}]}
心跳   每 15s 发 {"type":6}\u001e；服务端 240s 无活动会断开
重连   1s,2s,4s,…(≤30s) 指数退避 + 抖动；401/403 不重试，直接刷新 token 或登出
```

必须按**位置参数**消费 `NewChatNotification` / `messageFromOperator`（服务端发的是 `SendAsync(name, arg1, arg2)`，没有命名参数）。

### 8.4 事件归并模型（取代 Web 端的三层节流）

Web 端为了扛住事件风暴，叠了「React batch 3s + 250ms 消息节流 + 250ms 会话节流 + 服务端 batching」四层（见 api-map §5）。客户端改为**单入口队列**：

```
WS 事件 → normalize(event) → 按 conversationId 入队
        → 每 50ms 或每 200 条 flush 一次
        → 每会话合并：保留最新 n 条消息 + 最后一次会话摘要
        → 单事务写 SQLite + 单次 store 提交 + 一次虚拟列表 patch
```

规则：
- 同一会话的连续消息保留顺序，跨会话按时间归并。
- `updatingConversationList` 这类「请重取」事件 → 只标脏，150ms 去抖后拉第一页（不整表重排）。
- 自己发出的消息：`localMessageId` 命中即替换，不新增。
- 服务端未回显 `localMessageId` 时，按「同会话、同文本、时间窗 ±30s、PENDING」匹配，仅一次。

### 8.5 本地库 schema（SQLite）

```sql
PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;

CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE conversations (
  id TEXT PRIMARY KEY,
  channel_id TEXT, channel_type TEXT,
  contact_id TEXT, name TEXT, avatar_url TEXT, accent_hex TEXT,
  last_message_at INTEGER, last_text TEXT, last_type TEXT,
  unread INTEGER DEFAULT 0, mentioned_unread INTEGER DEFAULT 0,
  status INTEGER, assigned_id TEXT, assigned_name TEXT,
  team_ids TEXT, tags TEXT, is_star INTEGER DEFAULT 0, is_blocked INTEGER DEFAULT 0,
  reply_deadline INTEGER, window_closes_at INTEGER,
  raw_json TEXT NOT NULL,          -- 服务端原样，字段演进不丢信息
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_conv_last ON conversations(last_message_at DESC);
CREATE INDEX idx_conv_status ON conversations(status, assigned_id);

CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  local_id TEXT,                    -- 乐观消息
  event_type TEXT NOT NULL,         -- message | ticket | privateNote | broadcast | ...
  type TEXT,                        -- text | image | voice | template | ...
  sender_id TEXT, sender_name TEXT, is_owner INTEGER,
  text TEXT, transcript TEXT,
  media_path TEXT, media_mime TEXT, media_name TEXT, media_size INTEGER, media_w INTEGER, media_h INTEGER, duration_ms INTEGER,
  status TEXT, failed_code TEXT, failed_detail TEXT,
  reply_to TEXT, reactions TEXT, created_at INTEGER NOT NULL,
  raw_json TEXT
);
CREATE INDEX idx_msg_conv ON messages(conversation_id, created_at DESC);
CREATE UNIQUE INDEX idx_msg_local ON messages(local_id) WHERE local_id IS NOT NULL;

CREATE VIRTUAL TABLE messages_fts USING fts5(
  text, transcript, media_name, content='messages', content_rowid='rowid'   -- 默认分词器即可（多语言友好；如需前缀匹配另建 trigram 表）
);

CREATE TABLE outbox (
  id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL,
  kind TEXT NOT NULL,               -- send | status | assign | tag | note | reaction | read
  payload TEXT NOT NULL, local_id TEXT, attempts INTEGER DEFAULT 0,
  next_attempt_at INTEGER, last_error TEXT, created_at INTEGER NOT NULL
);
CREATE INDEX idx_outbox_conv ON outbox(conversation_id, created_at);

CREATE TABLE drafts (conversation_id TEXT PRIMARY KEY, text TEXT, mode TEXT, updated_at INTEGER);

CREATE TABLE reminders (
  id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, message_id TEXT,
  fire_at INTEGER NOT NULL, note TEXT, fired INTEGER DEFAULT 0
);

CREATE TABLE media_cache (path TEXT PRIMARY KEY, bytes INTEGER, last_used INTEGER, pinned INTEGER DEFAULT 0);
```

容量策略：消息保留 90 天（可配）；媒体 LRU 2GB 上限；`meta` 里存 sync cursor 与 schema 版本。

### 8.6 发件箱与幂等

| kind | 幂等键 | 失败重试 |
| --- | --- | --- |
| `send`（文本/媒体） | `localMessageId` | 1s/3s/10s/30s，最多 6 次；4xx 不重试 |
| `status` / `assign` / `tag` | 目标状态（同值幂等） | 3 次 |
| `note` | `localMessageId` | 3 次 |
| `read` | conversationId + 最大消息 id | 合并丢弃 |

### 8.7 Face Colors

Rust 侧取联系人头像 64px 缩略图 → 去掉近灰/近白像素 → 取饱和度加权主色 → 提亮/降饱和到可读区间 → 存 `accent_hex`。用途：列表左侧 3px 竖条、Popup 背景 6% 染色、发送按钮 hover 环。关闭开关后回退到品牌色。

---

## 9. API 契约

完整表见 [`api-map.md`](./api-map.md)。摘要：

| 能力 | 方法 + 路径（省略 `/{tenantId}` 前缀） |
| --- | --- |
| 登录 / 刷新 / 档案 | `POST /api/v1/accounts/auth/token`、`/refreshToken`、`/profile` |
| 会话列表 / 计数 | `POST /api/v3/conversations/list`、`/count` |
| 搜索 | `POST /api/v3/conversations/search/list` |
| 会话详情 | `GET /api/v1/conversations/getconversation/{id}` |
| 消息时间线 | `POST /api/v1/conversations/getbyconversation/{id}` |
| 发送 | `POST /api/v1/conversations/whatsapp/sendMessage` |
| 上传 | `/uploadChunk`、`/attachment/upload`、`POST /api/file/sign/upload` |
| 下载 | `GET /api/file/download?fileName=` |
| 指派 / 状态 | `POST /api/v1/ticket/assign`、`/close/{id}`、`/pending/{id}`、`/startNewChat/{agentId}` |
| 团队 / 标签 / 主题 | `/updateConversationTeams`、`/api/v1/tags/*`、`/ticket/editTopic/{id}` |
| 私密备注 | `POST /api/v1/conversations/{id}/privateNotes` |
| 快捷回复 | `POST /api/v1/replies` |
| 联系人 | `GET /api/v1/contacts/{id}`、`/updateContactCustomParams/{id}` |
| 实时 | `WSS /{tenantId}/chat` (SignalR) |

**契约风险**：这些都是**内部 UI 接口**（`[ApiExplorerSettings(IgnoreApi=true)]`），不是对外承诺的公开 API。缓解：
1. Phase 0 起把用到的每个接口写成**契约测试**（fixture 驱动，跑在 CI）；
2. 服务端 DTO 变更走 code review 提醒；
3. 长期方案：推动 BE 提供 `/api/desktop/v1` 薄 BFF，或把客户端迁到 `api/ext/v3`（需 API token 与 scope，语义是「租户机器人」而非「坐席」，见 api-map §6 的取舍）。

---

## 10. 工程约束（来自 NSH 的硬边界）

| 约束 | 影响 | 方案 |
| --- | --- | --- |
| 无本地数据库（`Storage` 仅 5MB） | 消息缓存不可能 | Rust `rusqlite` nshm（已在 schema 中设计） |
| 无 Keychain | token 明文落盘不可接受 | Rust `security-framework` nshm |
| 无文件系统监听 | Drop Folder 无法工作 | Rust `notify` nshm |
| 无麦克风/录音 API | 语音消息缺失 | Rust `AVAudioRecorder` nshm（降级：WebView getUserMedia） |
| 无屏幕采集 | Hoy 式画中画录屏 | 移出 v1 |
| 无「拖出」 | 不能把附件拖到桌面 | `⌘S` / `⌘C` / 在 Finder 显示 |
| 不能做 HTTP/WS 服务端 | 无本地回调服务 | OIDC 用深链回调替代 |
| 通知在未签名构建不可用 | 开发期测不了通知 | QA 走 `nsh package` |
| macOS 14 起 | 放弃更老系统 | 明确支持矩阵 |
| `capabilities` 一旦声明即默认拒绝 | 漏配 = 运行时 403 | manifest 一次写全 + 启动自检 |
| Rust↔TS 只走 JSON | 二进制开销 | 媒体只传路径 |
| `nsh package` 不做公证 | 首次分发被 Gatekeeper 拦 | CI 加 `notarytool` + `stapler` |

详见 [`nsh-capability-matrix.md`](./nsh-capability-matrix.md)。

---

## 11. 非功能需求

| 类别 | 指标 |
| --- | --- |
| 冷启动 | 到 Popup 可交互：≤ 600ms（10 万消息库） |
| 热唤起 | 托盘/热键 → 可见：≤ 150ms |
| 内存 | 空闲 ≤ 150MB；50 会话 + 5k 消息 ≤ 250MB；峰值 ≤ 400MB |
| CPU | 空闲 ≤ 0.5%；滚动 ≤ 12%；发送峰值 ≤ 25%（1s 内回落） |
| 磁盘 | 应用 ≤ 30MB；缓存默认上限 2GB（可调 500MB–10GB） |
| 电池 | 无轮询；仅 1 条 WS + 15s 心跳；后台无定时器（除提醒） |
| 网络 | 单会话切换 0 请求（本地命中）；进入会话 ≤ 1 请求；离线可用 |
| 可用性 | 崩溃自由会话 ≥ 99.5%；WS 断线 5s 内自愈 |
| 可访问性 | 全键盘可达；VoiceOver 标签；对比度 AA；`prefers-reduced-motion` 生效 |
| 国际化 | en / es / pt-BR（Wati 主要市场）+ zh-CN；日期/数字本地化 |

---

## 12. 安全、隐私、合规

- **凭证**：Keychain（`kSecAttrAccessibleAfterFirstUnlock`）；内存中不常驻明文 token（用引用计数封装，登出即清零）；日志脱敏（`token`、`authorization`、`phone` 强制替换）。
- **网络**：仅允许 `*.wati.io` 与配置的 API host（`capabilities.network.hosts` 白名单）；不使用第三方 CDN/字体/分析。
- **数据**：本地库文件权限 `0600`；可选「退出时清除缓存」；导出诊断包需二次确认，默认剔除消息正文与号码。
- **掩码**：服务端开启联系人掩码（`isMaskedContacts`）时，UI 不得缓存原始号码（入库前替换）。
- **WhatsApp 政策**：仅人工发送；不做自动回复/群发；模板必须经服务端审核；窗口关闭时禁止自由文本（本地 + 服务端双保险）。
- **权限申请时机**：通知（首次有新消息时）、麦克风（首次录音）、文件（首次拖入/开启 Drop Folder）；不申请全盘访问、不申请辅助功能。
- **供应链**：nshm 的 `build.rs` 在构建期执行且能注入 entitlement，`nsh.lock` 变更必须 review。

---

## 13. 发布与运维

| 项 | 方案 |
| --- | --- |
| 构建 | `nsh package --target macos --arch universal --sign "Developer ID Application: …"` |
| 公证 | CI：`ditto` → `xcrun notarytool submit --wait` → `xcrun stapler staple` → `spctl --assess` |
| 更新 | `nsh/updater`，GitHub Releases 或内网 OSS；appcast 签名；`stable`/`beta` 双通道 |
| 灰度 | 租户白名单 + 版本门（服务端返回 `minSupportedVersion`） |
| 遥测 | 默认关闭；崩溃仅本地留存，手动导出；产品指标走 Wati 服务端既有统计 |
| 日志 | 本地滚动 7 天，`~/Library/Logs/app.wati.inbox/`；`⌘⇧L` 打开 |
| 支持 | 「复制诊断信息」按钮（版本、OS、租户、最近 50 条错误码，无正文） |

---

## 14. 里程碑

| 阶段 | 周期 | 交付 | 出口标准 |
| --- | --- | --- | --- |
| **M0 技术验证** | 1 周 | 登录 + 列表 + 线程（只读）+ SignalR 原型 + 签名包 | 真机跑通 1 小时不掉线；通知在签名包可用 |
| **M1 可读** | 3 周 | 主窗口三栏、消息全类型、媒体、搜索、托盘 Popup | 10 名内部坐席日常可只读使用 |
| **M2 可写** | 3 周 | 发送（文本/媒体/模板/快捷回复）、乐观 + 发件箱、指派/状态/标签、私密备注 | 内部坐席全天替代浏览器（FRT 不劣化） |
| **M3 提效** | 3 周 | 队列模式、命令面板、键位体系、提醒、Drop Folder、多账号 | 3 秒回复路径达标；周活 ≥ 80% |
| **M4 上线** | 2 周 | 语音、公证分发、自动更新、灰度、文档 | 50 人 beta 两周无 P0 级缺陷 |

人力假设：2 名 TSX/前端、1.5 名 Rust（SQLite/Keychain/音频/媒体）、1 名设计、0.5 名 QA、0.3 名后端支持（契约确认）。合计约 12 周。

---

## 15. 风险

| # | 风险 | 概率 | 影响 | 缓解 |
| --- | --- | --- | --- | --- |
| R1 | SignalR 手写客户端兼容性（握手/心跳/批量帧） | 中 | 高 | Phase 0 专项 spike；失败降级为 5s 轮询 `/list` + `/getbyconversation` |
| R2 | 内部 API 无契约，服务端改动打穿客户端 | 高 | 高 | 契约测试 + 版本门 + 推动 BFF；关键路径做「字段缺失降级」 |
| R3 | `sendMessage` payload 语义与 Web 不一致（`id`/`contactId`/`media`） | 中 | 高 | Phase 0 抓 HAR 逐字段比对；写回放式集成测试 |
| R4 | 无 Keychain/DB nshm 排期超预期 | 中 | 中 | 先做 Keychain（安全不可妥协），SQLite 可临时降级为 JSON+内存（体验降级但不阻塞） |
| R5 | 语音录音 nshm（AVAudioRecorder）踩 AVFoundation 权限坑 | 中 | 中 | 备选 WebView `getUserMedia`；v1 可不发语音 |
| R6 | 公证/签名证书流程 | 低 | 中 | 提前一周走通 CI |
| R7 | 24h 窗口判断与服务端不一致 | 中 | 高 | 只信服务端字段；发送失败按 `FailedDetail` 展示并引导模板 |
| R8 | 事件风暴下内存/CPU 抖动 | 中 | 中 | 单入口归并 + 批量事务 + 压力测试（100 msg/s × 200 会话） |
| R9 | 多租户切换串号（WS 未断开导致串消息） | 低 | 高 | 切换时先 `close(1000)` 并等待 `onclose` 再建连；事件带 tenant 校验 |

---

## 16. 待决问题（需决策）

1. **API 策略**：直连内部 v1/v3，还是让 BE 提供 `/api/desktop` BFF？（影响 R2 与排期）
2. **登录形态**：是否支持邮箱密码直登？2FA 怎么过？（当前方案是「浏览器登录 + 导入 token」）
3. **语音方案**：Rust nshm 录音 vs WebView 录制？v1 是否必须？
4. **Drop Folder** 是否进 v1（它需要 `notify` nshm 与目录命名规则，收益高但非核心）。
5. **多状态项**：是否值得为「菜单栏一排头像」写 `NSStatusBar` nshm？（Hoy 的灵魂，但工作量与稳定性未知）
6. **`MENTIONS` 过滤**：前端常量 22 与服务端 24 不一致，客户端以哪个为准？
7. **会话被抢占**时是否允许「强制回复」（部分团队希望主管可越权）。
8. **退出行为**：`⌘Q` 时有未发送消息是否阻断退出？
9. **i18n 范围**：en/es/pt-BR/zh-CN 是否都要在 GA 前完成？

---

## 附录 A：Hoy 逐帧 → Wati 对照

| Hoy 时间轴 | 原始交互 | Wati 对应 | 可行性 |
| --- | --- | --- | --- |
| 00:00–02 | 菜单栏头像组，悬停高亮 | 单托盘 + 弹层 Rail（≤6）；悬停显示「未读/超时」浮标 | ✅（多状态项需 nshm） |
| 00:03–05 | 点头像出 Popover，个人频道多模态流 | 点托盘出 Popup，默认落在「需要我」队列首条 | ✅ |
| 00:06–08 | 「Drops here never clear」点击改清理周期 | 「保留 90 天 / 缓存上限」设置；置顶与关注 | ✅（作用域改为本地） |
| 00:09–11 | Popover 放大为主窗口，带搜索与频道预览条 | `⌘⇧M` 展开主窗口；列表行带最后一条摘要与类型图标 | ✅ |
| 00:12–13 | 切换联系人，毛玻璃随头像主色变化 | Face Colors：列表竖条 + Popup 6% 染色 | ✅（Rust 取色） |
| 00:14–17 | 右键：6 Emoji / Reply / Forward / Keep / Remind / Copy / Share / Delete | 右键原生菜单：反应 / 引用 / 转发 / 置顶 / 提醒 / 复制 / 另存 / 解决 | ✅（Delete 改为「关闭会话」，不删历史） |
| 00:18–21 | GIF 右键多出 Save / Show in Finder；Keep 后出图钉 | 媒体菜单：另存 / 在 Finder 显示 / 加入 Drop Folder；「关注」出图钉 | ✅ |
| 00:22–29 | 灯箱 + 队列视图 + 拖到桌面 | 灯箱 + `⌘S` / `⌘C`；**无拖出** | ⚠️ 拖出不可行 |
| 00:30–33 | Finder 出现 Hoy 卷，文件夹是头像 | `~/WatiInbox/inbox/<会话>/`，目录图标可设（Finder 侧自定义图标） | ⚠️ 非真挂载 |
| 00:34–38 | 拖截图进文件夹 = 发消息，出现上传环 | 拖进 `outbox/<会话>/` = 发送；线程出现上传进度 | ✅（notify nshm） |
| 00:39–42 | 文件夹内是原文件 + Conversation.md | 同左；`Conversation.md` 由本地事件渲染 | ✅ |

## 附录 B：角色与权限（客户端需遵守）

| 角色 | 能做 | 客户端表现 |
| --- | --- | --- |
| `OPERATOR` | 自己的会话、备注、发送 | 默认视图 |
| `ADMINISTRATOR` / `PARTNER_ADMINISTRATOR` / `EXTERNAL_ADMINISTRATOR` | 全部会话、批量、团队、设置 | 多出「全部/团队」过滤与批量条 |
| `TRIAL` / `TRIALPAID` | 受限，功能门控 | 命中 gate 的入口置灰并说明 |
| `AI_OPERATOR` / `DEVELOPER` / `AUTOMATION_MANAGER` | 部分接口 | 只读或隐藏写入口 |
| 联系人访问控制开启 | 仅可见被授权联系人 | 会话灰化 + 无权限提示 |
| 联系人掩码开启 | 号码不可见 | 全部脱敏，不写库 |

## 附录 C：术语

| 词 | 含义 |
| --- | --- |
| Drop | 一次「把内容交给某个会话」的动作（文本/文件/语音/链接） |
| Sling | 本文对 Drop 的内部叫法（避免与 Wati「Drop」混淆） |
| Rail | 弹层顶部那排会话头像 |
| 队列模式 | 连续处理模式下，解决一条自动前进下一条 |
| 24h 窗口 | WhatsApp 客户服务窗口，超时后只能发模板 |
| Face Colors | 依据联系人头像生成会话强调色 |
| 发件箱（outbox） | 本地待发送队列，断网/失败时持久化 |
