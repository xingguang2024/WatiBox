# 开发进度 — 2026-12-05

一句话：**菜单栏收件箱已经能跑完整闭环**（列表 → 会话 → 发文本/文件/语音/模板 → 处理工单），44 个测试通过。2026-12-05 晚用真实坐席 token 跑了一轮冒烟：**读取类接口全部 200，SignalR 握手成功**；发送类接口因为会真的发到客户手机上，没有触发。

---

## 一、能力矩阵

图例：✅ 已实现 + 有自动化覆盖 · 🌐 已实现 + 真实环境验证过 · ⏳ 已实现 + 缺 token/设备未验证 · ⛔ 未做

### 外壳

| 能力 | 状态 | 说明 |
| --- | --- | --- |
| 菜单栏堆叠头像 | ✅ | 单个 `NSStatusItem`：图标 + 5 个头像 + 未读数都在同一条 strip 里 |
| 头像 hover 显示名字 | ✅ | `addToolTipRect`，不用 `NSTrackingArea`（会整项消失） |
| 新消息头像抖动 | ✅ | `MenuFaces.shake(id, dx)` 逐帧重绘 |
| 菜单栏右键菜单 | ✅ | `Menu.popup` 弹出：打开收件箱 / 退出 |
| 面板居中于头像下方 | ✅ | `x = anchor.center - 392/2`，并夹在屏幕内 |
| 面板可拖拽 | ✅ | `desktop={{ windowDrag: true }}` |
| 面板开合动效 | ✅ | 卡片 `opacity + scale + translateY`，隐藏延后 150ms |
| 设置面板 | ✅ | 齿轮按钮（右下角）打开：语言 / 主题 / Wati token，存 `Storage` |
| 语言 | ✅ | 8 种（en/es/pt/简繁/de/id/ar），**默认英文**，下拉选择，阿拉伯语镜像布局 |
| 主题 | ✅ | 跟随系统 / 明亮 / 暗黑，手动选择后不再跟随系统 |
| 全局快捷键 | ⏳ | 见 `docs/PRD.md`；未接 |

### 列表

| 能力 | 状态 | 说明 |
| --- | --- | --- |
| 会话列表 | 🌐 | 200；行里带 `channelId`、`avatar`、`tags`、`ticket`、`whatsappId` |
| 6 段过滤 + 每段计数 | 🌐 | `POST /api/v3/conversations/count` 返回 `{"count":94}`，解析对得上 |
| 搜索 | 🌐 | `search/list`；**`filterChannelIds: []` 会返回空**（已实测），现在传列表里的真实 channelId |
| 分页加载更多 | ⏳ | `continuationToken` → 追加而非替换 |
| 头像轨 + hover 气泡 | ✅ | 6 个，超出折叠 |

### 会话

| 能力 | 状态 | 说明 |
| --- | --- | --- |
| 读消息 | 🌐 | 200，`result.items`，元素是 event 形状（`eventType`/`timelineAt`/`ticketId`）；图片/文件/语音/模板各自落到自己的卡片 |
| 往上翻历史 | ⏳ | `lastId` = 当前最早一条 |
| 发文本 | 🌐 | `sendMessage`，带 `localMessageId` 幂等键 |
| 发文件 | ⏳ | base64 内联，8MB 上限；拖拽进对话区可用；自己发的文件点开即看 |
| 发语音 | ⏳ | `AVAudioRecorder` nshm 已通（JS 线程直接录，不要求主线程）；`NSMicrophoneUsageDescription` 写进 `nsh.json`，未询问时自动弹权限并接着录；录音中可「停止并发送」或「取消」（`Voice.cancel()`）；**语音条可点击播放**（`AudioPlayer`，自己发的用缓存、收到的走 `/api/file/download`） |
| 发模板 | ⏳ | `createNewMessageByIdentifier`，header/body/footer/按钮/轮播都渲染 |
| 模板交互 | ✅ | URL/CALL 用系统打开，COPY_CODE 写入剪贴板并回「已复制」，FLOW/结账提示在 WhatsApp 内完成；轮播卡片各自的按钮；正文/头尾/卡片里的链接、邮箱、电话可点（`tel:`/`mailto:`）；轮播左右箭头翻页 + 横向滚动 |
| 目录 / 订单 | ✅ | `products` 列表（图/名/价/跳转，超 4 条在 280pt 内纵向滚动）、`order` 明细（行项/小计/运费/税/合计/状态）、限时优惠胶囊 |
| 图片预览 | ✅ | 缩略图 + 点击整屏 lightbox（`docs/shots/lightbox.png`） |
| 文件打开 | ✅ | 点卡片或右键：默认应用打开 / 在 Finder 中显示，字节按 `fileName` 下载并缓存 |
| 引用 / 回应 / 重发 | ⏳ | 右键原生菜单；回应的 `from` 暂传 `null`，可能被拒 |
| 快捷回复 | 🌐 | `{items:[{id,name,text,media}]}`，与解析一致 |
| 联系人侧栏 | 🌐 | 200，字段是 `firstName`/`fullName`/`phone` |
| 标签 | 🌐 | 读/加/删全 200；`create` 返回的是**整条会话的新标签列表**，不是单个对象 |
| 解决 / 待处理 / 指派 | ⏳ | 全部按 **ticket id**，不是 conversation id |

### 实时

| 能力 | 状态 | 说明 |
| --- | --- | --- |
| SignalR `/chat` hub | 🤝 | **握手实测成功**：`{}` 回执后立刻收到 `changeOperatorOnlineStatus` 事件 |
| 事件合并刷新 | ✅ | 600ms 窗口合并，命中当前会话才刷新线程 |
| 轮询降级 | ✅ | 连上 60s / 断开 20s |

### 真实头像

⛔ 未做。列表行里**确实有 `avatar` 字段**，但这批数据全是 `null`（5/5），所以先保持「彩色首字母」占位；字段有值后 `Avatar` 和 `menu_faces.rs` 两处一起换。

---

## 二、质量指标

| 项目 | 数值 |
| --- | --- |
| 自动化测试 | **63 passed, 0 failed**（`nsh test`） |
| CI 打包 | ✅ GitHub Actions（macOS arm64）：check → test → package → 上传 zip；打 `v*` 标签自动发 Release |
| 类型检查 | 无警告（`nsh check`） |
| Rust clippy | `src/` 下 0 警告 |
| 截图 | `docs/shots/` 24 张（列表/会话/模板/目录/订单/限时优惠/图片 lightbox/语音/标签/搜索/深色…） |
| 代码量 | 41 个源文件，约 6.1k 行（含 Rust 与文档） |

### 测试都在测什么

| 文件 | 覆盖 |
| --- | --- |
| `App.test.tsx` | 面板渲染、展开会话、模板渲染 |
| `src/live.test.ts` | 字段映射、host 推导、profile 解析、时间格式 |
| `src/signalr.test.ts` | hub URL、0x1E 分包（含不完整尾帧） |
| `src/state.test.ts` | 分页追加 vs 刷新替换、搜索频道 id 收集 |
| `src/templates.test.ts` | 模板规范化 |
| `tools/drop.test.tsx` | 真拖一个 PDF 进去，断言文件名和 `69 B` |
| `tools/features.test.tsx` | 搜索、快捷回复、右键菜单项、加标签、浮层不透明、设置面板/语言/主题 |
| `tools/shots.test.tsx` | 17 张截图 |

---

## 三、第二轮审查（2026-12-15）

逐文件审阅 App.tsx、src/*.ts、src/ui/*、ext/ 原生代码、CI。**token 仍明文存于 `Storage`**（用户决定，不接 Keychain），其余问题逐项修：

### 严重

1. **`refreshToken` 无超时、无单飞，且打错了端点**：六个并发 401 触发六次刷新；更重要的是它用**已过期的 access token** 去调租户的 `/refreshToken`——那个端点只在 token 活着时才肯换发，于是在真正需要续期时必然 401。→ 改走前端同款的 OIDC `refresh_token` grant（`{authority}/api/oauth/token`，`doTokenRefresh` 在 wati-frontend-app），新旧 token 一起轮换回写；没有 refresh 材料（只粘贴了 access token）时回退到租户端点。加 15s 超时 + 单飞锁；结果三态：`rejected`（OIDC `invalid_grant` 或租户续期 401，会话结束 → `sessionLost`）/ `transient`（超时、5xx，退避重试，不登出）/ `ok`。另外加后台主动续期（`renewIfDue`，60s 检查，提前量取有效期的一半与 5 分钟中的较小值）——等到 401 再刷已经晚了。
2. **`refreshList` 空结果冻结**：服务端返回空就跳过更新，幽灵会话永不消失。→ 改用服务端 `unavailableConversationCount` 判定门控，真正的空页就清空。
3. **列表/搜索竞态**：慢请求期间切换筛选，旧响应覆盖新列表；搜索每次按键发请求。→ `listSeq` 请求序号 + `AbortController`，`runSearch` 200ms 防抖。
4. **SignalR 盲目重连**：握手失败、关闭帧、401 一律指数退避重试。→ `classifyFrame` 区分 type 3/7；认证失败走 `onAuthLost`（刷新或登出），`allowReconnect:false` 不再重连；握手 `{}` 到达才算 connected。
5. **零日志、零全局错误处理**：→ `src/log.ts` 环形缓冲 + console；`<ErrorBoundary>` 包裹面板。
6. **CI 跳过了 check 和 test**（commit f087cb1）：→ 恢复。

### 资源

7. **媒体缓存无上限**：→ nshm `trim_cache` 按 mtime 淘汰到 500MB。
8. **图片全部 eager 下载**：→ `media.ensure` 最多 4 并发，气泡离开视口 150ms 内取消；点击重试时清除失败标记。
9. **拖入文件不限大小**：→ nshm 读取前检查，> 64MB 返回 `too_big`，面板显示大小。
10. **托盘 80ms 轮询**：→ 面板可见 100ms / 隐藏 350ms。

### 正确性

11. `toMs` 的 `1e12` 阈值把 2001 年前的毫秒时间戳当秒：→ `1e11`。
12. `parseLocation` 对整段 URL 跑裸正则（`?q=Paris&zoom=15,2` → 15,2）：→ 只读 `q`/`query`/`center`/`@lat,lng`。
13. `loadOlder` 用 `>= 30` 而 `openThread` 用 `hasNextPage`：→ 统一走 `moreHistory`。
14. 加载旧页失败后 `anchorOffset` 不清：→ catch 中清空。

### 代码质量

15. **Rust 手写 base64/json/percent-decode**：`json_string` 不转义控制字符，`file_path` 按单字节解码把中文路径变成乱码：→ `base64` + `serde_json` crate，UTF-8 正确解码，4 个单元测试；删除脚手架 `Badge/Counter/Format` 和 `nsh-base` 依赖（lock 文件少了 680 行）；clippy `-D warnings` 零告警。
16. **20 处硬编码中文**（`未命名`、`加载中…`、`回应失败`…）：→ 17 个 key × 8 种语言。
17. **聊天无虚拟化，`Scroll + Each` 全量渲染，手动维护滚动锚点**（`lastOffset/contentHeight/anchorOffset` 四个模块级变量 + `onScroll/onLayout` 联动）：→ 换成 nsh `List inverted`，只有视口附近的行存在；打开即停在最新，新消息到达时保持阅读位置，旧页由 `onLoadMore` 在接近顶部时自动加载（`footer` 在 inverted 列表里就是视觉顶部，放"更早的消息"按钮）。删掉约 60 行锚点代码。macOS 实机截图验证：打开停在最新、滚上去自动加载三页、日期分隔符在正确的位置。

### 测试

新增 `src/log.test.ts`、`signalr.test.ts` 4 条、`live.test.ts` 的 `toMs`/`parseLocation` 边界用例。**95 → 95 通过**（搜索测试加了防抖等待，快捷回复断言随 i18n 改为英文）。

---

## 四、第二轮审查前的记录（2026-12-05 晚）

扫了 41 个文件、跑 clippy、逐条对计时器与 promise。**没有 TODO / console.log / `any`**。发现并修掉三个真问题：

### 1. 列表分页会吞掉第一页（严重）

`loadMoreList()` 用了 `mergeChannels()`，而它的语义是**整体替换**（`replaceChannels(list.map(...))`）。加载第二页等于把第一页扔掉。

修法：新增 `appendChannels()`（按 id 去重追加、保留已加载的消息），分页走它，刷新继续走替换。加了 `src/state.test.ts` 两条用例钉住两种语义。

### 2. 四个 `void promise` 没有 catch

`void loadOlder()`、`void reactTo(...)`、`void loadMoreList()`、`void removeTag(...)`——这些函数在失败时会 reject，`void` 只是丢掉返回值，不吞异常。轻则控制台报错，重则中断后续逻辑。

修法：全部补 `.catch()`，并把用户可见的失败写进已有的错误行（「更早的消息加载失败」「回应发送失败」「删除标签失败」）。

### 3. 断线不清会话级状态

`disconnect()` 只清了 session 和视图，`tags` / `replies` / `quote` / `hasOlder` / `listToken` / `searchHits` 全都留着——换账号登录会看到上一个人的标签和草稿引用。

修法：抽出 `resetSessionState()`，`connect()` 和 `disconnect()` 各调一次。

---

## 五、已知限制

| 限制 | 影响 | 出路 |
| --- | --- | --- |
| 发送类接口未验证 | 会真的发到客户手机 | 需要一个测试专用会话再跑 |
| 回应的 `from` 传 `null` | 可能被服务端拒绝 | 拿到 `currentUser` 结构后补 |
| 语音发出去是 m4a 文件 | 对方看到文件而不是语音条 | 转 ogg/opus，需要编码器 |
| 麦克风权限 | dev host 无 `NSMicrophoneUsageDescription`（打包后的 app 才有，`nsh.json` 里配） | 只在打包版测；`tccutil reset Microphone com.watibox.app` 可清掉旧拒绝 |
| 菜单栏图标多了会折叠成 `«` | 96pt 的 strip 被系统挤掉 | 减到 3 个头像或清掉别的图标 |
| 测试引擎无法往多行 `Input` 输入 | 「快捷回复填进草稿」缺自动化 | 只能等引擎支持或换单行输入 |
| Keychain 未接 | token 存在会话文件里 | 用户已明确说「不用」 |

---

## 六、下一步（按性价比）

1. **真实环境冒烟**：一个有效 token，把 ⏳ 的 12 项逐个跑通，把结果填回上面的表。
2. **菜单栏溢出**：现在 5 个头像 + 系统其他图标会触发 `«`，这是用户能直接看到的缺陷。
3. **真实头像**：列表和菜单栏一起换，视觉提升最大。
4. **语音转码**：让语音真的成为语音条。
5. **快捷回复填草稿的自动化**：要么等引擎，要么把输入框换成可控组件。

### 凭证续期与唤醒

- Profile 和已存会话缺少时间时，从 JWT 补读 `iat`、`exp`，只用于调度。无法判断到期时间时，从导入或上次成功刷新起每 15 分钟尝试一次。系统唤醒后立即检查。
- 有 `refreshToken` 时只用 OIDC。遇到临时错误，分别等待 1 秒和 3 秒重试，三次失败后暂停 30 秒。只有 access token 时使用租户端点，已失效的凭证仍需重新导入。
- 同一会话的并发请求共享刷新任务。换账号后丢弃旧响应。REST、定时器和 SignalR 续期后同步连接，旧 socket 的回调不影响新连接。
- 设置页显示有效期、上次成功时间、预计下次续期时间和错误状态。多个客户端仍可能轮换同一个 refresh token，桌面端无法同步浏览器后来取得的凭证。

## Wati AI

WatiBox 在搜索框下方固定显示 Wati AI。打开联系人后可发送文字、按回车追问、停止生成或开始新对话。未登录时显示设置入口。AI 对话不写入客户会话，不影响客户未读数或筛选。

### Web 端调用链

- `wati-frontend-app/packages/layouts/src/HeaderNavBar/AskWati/useWorkforceBridge.ts` 将 `ASK_WATI_PANEL_URL` 作为跨域 iframe 的地址，通过 `WF_AUTH` 传递 `tenantId` 和当前 access token。续期后宿主重新推送凭证。
- `wati-agent-platform/web/src/bridge.ts` 和 `web/src/api.ts` 调用面板同源的 `GET /me` 校验租户，使用 `verified_user_id`。后续调用携带 `X-Tenant-Id`、`X-User-Id`、`X-Wati-Token` 和 `X-Wati-Task-Authorization`。
- `web/src/port/AskWatiPort.tsx` 普通 Ask 对话首条消息通过 `POST /threads` 创建 `kind=recent` 的线程，向 `POST /chat/stream` 发送 `thread_id`、`input_key`、`timezone`、`text`。只有指定 Workforce 自定义智能体才需要 `agent_id`。

### 原生接入

`src/watiAI.ts` 直接调用上述服务，复用登录会话和 401 续期。开发环境 `mt-dev-*.watiapp.io` 对应 `https://mt-dev-inbox-wati-agent-platform.watiapp.io`，生产 `*.wati.io` 对应 `https://wati-agent-platform.wati.io`。未知环境不转发凭证。服务端决定账号是否可访问。只保存按环境、API 主机、租户和已验证用户区分的最近线程 ID。重新登录时通过 `GET /threads/{id}/messages?include_recent=1` 恢复该线程。新对话只清除本地指向，不删除平台历史。

### 生成、恢复与历史

- 请求遇到 401 或 `WORKSPACE_FORBIDDEN` 时最多续期一次。Access Token 变化后，先通过 `/me` 重新核对身份。用户或租户改变时清除当前对话和草稿，阻止重放旧提问。套餐限制不触发续期。
- `src/watiAITransport.ts` 处理 SSE 增量、草稿撤回、工具标签、最终消息和追问，也支持 JSON 回复。连续 90 秒未收到流数据时，转为查询任务状态。带轮次 ID 的错误事件也进入恢复流程。
- 点停止时若尚未收到首帧，先用 `input_key` 获取回执。仅在服务端确认 `stopped` 后显示已停止，`stopping` 表示仍在等待。若生成已完成则保留最终答案。
- 状态服务暂不可用时，保留部分回复，重试只查状态。确认找不到原轮次后，重发同一提问会复用输入键，修改提问则生成新键。重新打开应用时，若历史最后一条用户消息有轮次 ID 且没有答案，自动查询该轮结果。
- 历史列表显示最近 20 个对话。身份验证成功后即使历史加载失败，也可新建对话。支持基础 Markdown、HTTP(S) 链接、复制原文和追问预填，追问需用户确认后才发送。复杂交互卡片、审批和附件仍需在 Web 端处理。

回归测试使用 `nsh test tools/wati-ai.test.tsx` 和 `nsh test src/watiAITransport.test.ts`，网络均由模拟服务提供。

macOS 宿主截图使用模拟数据。[置顶联系人](shots/mac-list.png) · [AI 对话](shots/mac-wati-ai.png) · [历史列表](shots/mac-wati-ai-history.png)
