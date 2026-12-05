# Wati Team Inbox — 客户端接口契约（api-map）

> 配套 [`PRD.md`](./PRD.md) §9。本文只记录**桌面客户端实际会用到的**接口，以及它们的坑。
> 路径约定：`be:` = `whatsapp_inbox/netcore-mvc/`（web 工程在 `netcore-mvc/` 子目录，库在 `Wati.*` 子目录）；`fe:` = `wati-frontend-app/`。

---

## 0. 三条必须先知道的事

1. **所有接口都是「内部 UI 接口」**，不是对外承诺的公开 API。`ConversationController` 明确标了 `[ApiExplorerSettings(IgnoreApi = true)]`（`be:netcore-mvc/Controllers/ConversationController.cs:51-53`）。服务端重构不保证兼容 → 客户端必须有契约测试与降级。
2. **租户在路径里，不在 header 里。** `AdaptiveTenantIdResolvingMiddleware` 会把 host 里的租户前缀重写进 path（`be:netcore-mvc/Middlewares/AdaptiveTenantIdResolvingMiddleware.cs:57-62`），最终形态是 `https://{host}/{tenantId}/api/...`。没有 `X-Tenant` 之类的头。
3. **实时层是 SignalR，不是原生 WS。** `ChatHub` 映射在 `{TenantId}/chat`（`be:netcore-mvc/Startup.cs:2230-2231`），Web 端用 `skipNegotiation: true` 直连 WebSocket（`fe:packages/store/middlewares/signalRMiddleware/index.ts:224-236`）。

---

## 1. 认证

### 1.1 令牌

- JWT Bearer，HMAC-SHA256，issuer = audience = `Clare_AI`（`be:Wati.Services/Authentication/BearerAuthentication.cs:77`）。
- Claims：`unique_name` / `nameid` / `email` / `auth_time` / `tenant_id` / `db_name` / `session_id`（可选）/ 每个角色一条 `role`（`be:Wati.Services/Authentication/TenantBearerTokenGenerator.cs:80-113`）。
- **有效期**：付费租户 `DateTime.MaxValue`（等于不过期），试用租户到 `TrialExpiredAt`（`be:netcore-mvc/Controllers/PreLoginController.cs:553-555`）。所以「刷新 token」主要是为了**续期 session 与拿最新角色**，不是续命。
- 传输：普通接口只认 `Authorization: Bearer`；只有 `/api/file/showFile`、`/api/file/download`、`/api/v1/webchat/ws`、任意以 `/chat` 结尾的路径额外接受 `?token=` / `?access_token=` / cookie（`be:netcore-mvc/Authentications/Installer.Schemes.cs:150-172, 313-322`）。**这就是为什么 WS 能把 token 放 query。**

### 1.2 端点

| 方法 | 路径 | 用途 | 备注 |
| --- | --- | --- | --- |
| POST | `/api/v1/accounts/auth/token` | 登录换 token | body `{email, password}`；`401` 凭证错、`428` 未验证、`429` 锁定（5 次/10 分钟）、`410` 租户迁移、`402` 试用到期 |
| GET | `/api/v1/accounts/auth/gate` | 判断新旧登录流程 | Statsig gate `NewLoginFlowFeatureGate` |
| POST | `/api/v1/accounts/auth/profile` | 取档案 | 返回 `{tenantId, email, fullName, role, roles, teamIds, availabilityStatus, watiAccountList, is2FAEnabled, …}` |
| POST | `/api/v1/accounts/refreshToken` | 续期 | 返回 `profile.token`，前端拿它覆盖本地 |
| POST | `/api/v1/accounts/logout` | 登出 | 服务端会推 `logout` 事件 |
| GET | `/api/v1/accounts/externalSignIn` … | OIDC/SSO | 浏览器流；桌面端用深链回跳 |
| GET | `/api/v1/accounts/getApiToken` | 旧版租户 API token | **已弃用**，不要用 |

来源：`be:netcore-mvc/Controllers/PreLoginController.cs:379, 590-644`；`be:netcore-mvc/Controllers/AccountController.cs:2855-2901`。

### 1.3 失败语义（客户端要区分）

| HTTP | 含义 | 客户端动作 |
| --- | --- | --- |
| 401 | token 失效 / 会话被踢 | 试一次 `refreshToken`，失败则登出 |
| 403 | 无权访问该资源 | 不登出，展示「无权限」，保留会话 |
| 402 | 试用到期 | 只读模式 + 续费引导 |
| 410 | 租户迁移/登录禁用 | 阻断，展示管理员提示 |
| 429 | 限流/锁定 | 指数退避，不重试登录 |

> 前端 `request.ts` 对 401/403 一律登出（`fe:packages/shared/utils/request.ts:97-142`），桌面端应更细：**403 不该登出**。

---

## 2. 会话列表

### 2.1 首选：v3 条件树

```
POST /{tenantId}/api/v3/conversations/list
{
  "overallCondition": { "type": "and", "subConditions": [ ... ] },
  "subConditions": [ ... ],
  "pageSize": 50,                 // 1..200
  "continuationToken": "…",       // 首页不传
  "olderFirst": false
}
→ { "conversations": [...], "continuationToken": "…", "unavailableConversationCount": 0 }
```

- 条件 `type`（wire 字符串，JSON discriminator）：`conversationId | search | contactAttribute | filterType | assigneeId | teamId | tag | status | channelId | channelType | whatsAppCallFilterType | unread | mentionedPrivateNoteUnread | campaignSource | unreplied | lastMessageDate | assignedToMe | assignedToTeam | privateNoteMentioned | pipelineAttribute`（`be:Wati.Models/ViewModels/ConversationFilterModel.cs:323-342`）。
- `pageSize` 有 `[Range(1,200)]`（同上 `:163-165`）。
- 计数：`POST /api/v3/conversations/count`，同 body。
- 搜索：`POST /api/v3/conversations/search/list`；命中消息返回 `foundMessageId`。

**坑**：过滤类型被 Statsig gate 挡住时，v3 返回 **HTTP 200 + 空列表 / 0**（`be:netcore-mvc/Controllers/v3/ConversationController.cs:83-101`）。客户端不能把「空」当成「没有会话」，要并行读 `count` 或 gate 状态。

### 2.2 兼容：v1

```
POST /{tenantId}/api/v1/conversations/filter
{ "filterType": 3, "pageSize": 50, "lastId": "…", "filterAssignee": ["…"], "filterStatus": [1,3], … }
→ { "ok": true, "result": [ ConversationViewModel ], "showSandBox": false }
```

`ConversationViewModel` 关键字段（`be:Wati.Models/ViewModels/ConversationViewModel.cs:10-66`）：
```
id, name, lastUpdated(epoch 秒字符串), lastMessageDate, lastIncomingDate, text, type,
unreadCount, mentionedPrivateNoteUnreadCount, isStar, isBlocked, whatsappId, contactId,
ticket { status, assignedId, assignedIds, assignedName, topicName },
channelId, channelName, channelType, actualChannelType, avatar, tags, teamIds,
replyDeadline, whatsAppCallInfo, ctwaFreeWindowExpirationAt, detectedLanguage,
enableAiTranslation, translationText, contactCustomLabel, readonly, scheduledDeleteAt
```

### 2.3 过滤类型编号（与 Web 端一致）

`fe:packages/shared/constants/conversationFilterType.ts:2-33`

| 值 | 语义 | 值 | 语义 |
| --- | --- | --- | --- |
| 0 | 全部 | 11 | 已拉黑 |
| 1 | 未分配 | 12 | 广播 |
| 2 | 最近 24h | 13 | 未读 |
| 3 | 指派给我 | 14 | CTWA |
| 4 | 仅收藏 | 15 | KnowBot |
| 5 | 活跃 | 17 | 通话请求已接受 |
| 6 | 新 | 21 | IG Story |
| 7 | 打开 | 22/24 | 提到我的（**前后端不一致，见 §7**） |
| 8 | 待处理 | 23 | 未回复 |
| 9 | 已解决 | 31 | Meta Business Agent |
| 10 | 已过期 | 1000 | 自定义 |

### 2.4 工单状态

`be:Wati.Models/Models/Enums/ConversationTicketStatus.cs:3-12`

| 值 | 名称 | UI 语义 |
| --- | --- | --- |
| 0 | `VACANT` | 新（未分配） |
| 1 | `ASSIGNED` | 打开（进行中） |
| 2 | `CLOSED` | 已解决 |
| 3 | `PENDING` | 待处理 |
| 4 | `EXPIRED` | 已过期 |
| 6 | `BROADCAST` | 仅广播 |
| 7 | `AWAITING_RESPONSE` | 企业发起，等客户回 |

---

## 3. 线程与消息

### 3.1 取会话头

```
GET /{tenantId}/api/v1/conversations/getconversation/{id}?sourcePage=
→ { ok, result: ConversationViewModel, restrictedView: bool }
```
错误：`ACCESS_DENIED`（"Sorry, you don't have access to this chat"）、"this chat has been deleted"（`be:netcore-mvc/Controllers/ConversationController.cs:349-402`）。

### 3.2 取时间线

```
POST /{tenantId}/api/v1/conversations/getbyconversation/{id}
{ "pageSize": 30, "lastId": "…", "foundMessageId": "…", "includePrivateNotes": true, "sourcePage": "Inbox" }
→ { ok, result: Paged<ConversationEvent>, oldestUnReadMessageId, restrictedView, detectedLanguage }
```

- `Paged<T>` = `{ items, pageNumber, pageSize, total, lastId, hasNextPage }`（`be:Wati.Models/ViewModels/PagedCollection.cs:5-17`）。
- 读会话会**顺带把未读清零**（fire-and-forget，`be:Wati.Services/Services/MessageService.cs:1485-1488`）→ 客户端不要在用户只是「预览」时打开详情接口，否则未读凭空消失。
- TikTok 时间线路径硬限制 `pageSize ≤ 1000`（`:1234`）；默认路径没有显式上限，Web 端用 20，客户端用 30 安全。
- `restrictedView: true` = 只能看被 @ 的私密备注（`be:netcore-mvc/Controllers/ConversationController.cs:252-278`）。

### 3.3 事件信封

`ConversationEvent` 基类（`be:Wati.Models/Models/ConversationEvents/ConversationEvent.cs:18-44`）：`id, tenantId, created, conversationId, channelId, channelType, importTaskId`。子类型：`BroadcastMessage | RcsBroadcastMessage | Message | GroupMessage | TicketEvent | ZapierMessageModel | PrivateNote | HandoffSummaryEvent`。

客户端按 `eventType` 分派（Web 端 `fe:domains/inbox/src/TeamInbox/Content/ChatMessage.tsx:1274-1400`）：
`handoffSummary | privateNote | message | new_message | ticket | broadcastMessage | aiSummary`。

### 3.4 消息实体

`be:Wati.Models/Models/ConversationEvents/Message.cs:73-287`，关键字段：

```
id, whatsappMessageId, localMessageId, text, type, time, created,
status(0 FAILED/1 SENT/2 WAITING/3 DELIVERED/4 READ，JSON 里是整数),
isOwner, isUnread, ticketId, avatarUrl, assignedId, operatorName,
replyContextId, failedCode, failedDetail, isDeleted,
media { id, mimeType, caption, fileName },
audioTranscriptionStatus, translationText, reactions[], mentions[],
callDirection, callEvent, callStatus, callDuration, callStartTime, callEndTime,
```

`type` 取值（`be:Wati.Models/Models/ConversationEvents/Message.cs:15-40`）：
`text, image, document, location, voice, audio, video, sticker, contacts, broadcast, rcs_broadcast, button, list, product, product_list, order, order_detail, whatsapp_flow_reply, reaction, call, call_permission_reply, request_contact_info, tiktok_post_share`。

前端枚举多了渠道侧类型：`ig_post_share, ig_reel_share, ig_story_mention, ig_story_reply, ig_ad_share, unsupported, deleted, call_permission_request`（`fe:packages/shared/constants/messageTypes.ts`）。**两套枚举都要认**，未知值降级为 `unsupported`。

失败原因：`failedCode` 是机器码，`failedDetail` 是人话（`Message.cs:146-148`），由 Graph API 错误映射（`be:Wati.Services/Services/Wrappers/GraphAPIWrapper.cs:2244,2294`）。

### 3.5 私密备注

```
POST /{tenantId}/api/v1/conversations/{conversationId}/privateNotes
{ "text": "…", "replyContextId": "…" }
POST /{tenantId}/api/v1/conversations/{conversationId}/privateNotesReaction
{ "noteId": "…", "emoji": "👍" }
DELETE /{tenantId}/api/v1/conversations/{conversationId}/privateNotesReaction/{noteId}
```
（`be:netcore-mvc/Controllers/ConversationController.cs:2411, 2461, 2520`）

---

## 4. 发送与上传

### 4.1 发消息

```
POST /{tenantId}/api/v1/conversations/whatsapp/sendMessage?sourceType=&ChannelId=
Authorization: Bearer …
```

body `WhatsAppSendMessages`（`be:Wati.Models/Models/WhatsAppSendMessages.cs:8-43`）：

```jsonc
{
  "id": "<conversationId>",        // 见 §7 Q2：需抓包确认
  "text": "…",
  "type": "text",                  // MessageType 之一
  "contactId": "…",
  "localMessageId": "uuid-v4",     // ★ 客户端幂等键
  "time": "…",
  "replyContextId": "…",
  "isUploadAttachment": false,
  "media": {
    "data": "base64…",             // 小文件内联；服务端不落库
    "caption": "…",
    "mimeType": "image/png",
    "fileName": "a.png",
    "serverFile": true,            // 走 filePath 时
    "filePath": "…",
    "size": 12345,
    "mediaId": "…"
  },
  "interactive": { /* button / list / flow */ },
  "category": "…",
  "language": "…",
  "ttlSeconds": 0
}
```

角色限制：`TRIAL, OPERATOR, ADMINISTRATOR, EXTERNAL_ADMINISTRATOR, PARTNER_ADMINISTRATOR`（`be:netcore-mvc/Controllers/WhatsAppController.cs:127`）。
服务端还会检查：离线模式、日发送上限/套餐、坐席对联系人的访问控制、号码有效性、媒体类型与大小。

重发：`POST /api/v1/conversations/whatsapp/resendFailedMessage?messageId=`（`:444`）。
反应：`POST /api/v1/conversations/whatsapp/sendReaction`（`:234`）。

### 4.2 上传三条路

| 场景 | 接口 | 说明 |
| --- | --- | --- |
| ≤ 8MB 内联 | `sendMessage.media.data` (base64) | 简单，但 JSON 膨胀 33% |
| 分片（Web 同款） | `POST /api/v1/conversations/whatsapp/uploadChunk?ChannelId=&lastChunk=true` | multipart `{File, FileName, Type}` → `{ok, filePath}` |
| 直传 GCS | `POST /api/file/sign/upload` → `PUT signedUrl` | `{Filename, MimeType}` → `{ok, data:{signedUrl, filePath, fileName}}`；TTL 未在代码中确定 |

另有 `POST /api/v1/conversations/whatsapp/attachment/upload`（`:465`）与 `POST /api/file/uploadMediaToWhatsApp`（换 `mediaId`）。

### 4.3 下载

```
GET /{tenantId}/api/file/download?fileName=…&fileDisplayName=…     // 附件下载
GET /{tenantId}/api/file/showFile?fileName=…                       // 内联展示
```
两者都支持 `?token=`（只限这两个路径），也能用 Bearer。文件缺失时会**懒回源到 WhatsApp 重新拉取**（`be:netcore-mvc/Controllers/FileController.cs:192-205`）。

### 4.4 限制

`be:Wati.Common/Common/SupportedMedia.cs:97-104`

| 类型 | 上限 | 允许 mime |
| --- | --- | --- |
| 图片 | 5MB | jpeg / png / gif |
| 贴纸 | 100KB | webp |
| 音频 | 16MB | aac / mp4 / amr / mpeg / ogg / opus / wav |
| 视频 | 16MB | m4v / mp4 / 3gpp / webm / quicktime / ogg / x-msvideo |
| 文档 | 75MB | txt / pdf / doc(x) / xls(x) / ppt(x) |

**服务端没有缩略图接口** → 客户端自己生成（这是 PRD 里 Rust `image` 模块的职责）。

---

## 5. 实时（SignalR）

### 5.1 连接

```
wss://{apiHost}/{tenantId}/chat?sessionId={uuid}&clientType=web&access_token={jwt}
```

- 服务端配置：`ClientTimeoutInterval=240s`、`KeepAliveInterval=15s`、`HandshakeTimeout=180s`、JSON 协议（`be:netcore-mvc/Extensions/ServiceCollectionExtensions.cs:26-45`）。
- 后端背书：Azure SignalR（app `wati_mt1`）或 Redis（前缀 `wati_be_`）（`:47-79`）——对客户端透明。
- 未认证：先收 `AuthError`，随后连接被 abort（`be:Wati.Services/ChatHub.cs:126-130`）。
- 连上后调 `GetConnectionId` 拿 connectionId（Web 端如此，`:107-111`）。

### 5.2 帧格式（最小实现）

```
记录分隔符 0x1E（每条 JSON 后必须跟一个）
握手   发 {"protocol":"json","version":1}\x1e   收 {}\x1e
调用   收 {"type":1,"target":"<event>","arguments":[…],"invocationId":"…"?}
       发 {"type":1,"invocationId":"n","target":"<method>","arguments":[…]}\x1e
心跳   发 {"type":6}\x1e（每 15s）；收到 {"type":6} 时回同样的包
关闭   收 {"type":7,"error":"…"} → 停止重连并上报
```

### 5.3 客户端必须处理的入站事件

**核心（缺一不可）**

| 事件 | 载荷 | 处理 |
| --- | --- | --- |
| `sendTextMessage` | `(id, name, message, timestamp)` 位置参数 | 新消息 |
| `sendTextMessageBatched` | `([...], )` 数组 | 批量新消息 |
| `messageFromOperator` | 位置参数 | 其他坐席发出的消息（含自己多端） |
| `updatingConversation` | 会话 VM | 单会话摘要更新 |
| `updatingConversationList` | 无参 | **标脏 → 150ms 去抖重取第一页** |
| `updatingOperatorMessageStatus` | 状态变更 | 送达/已读回执 |
| `…ByWatermark` | `(conversationId, timestamp, newStatus)` | 批量状态推进，避免逐条 |
| `sendReaction` | 反应 | 更新气泡 |
| `privateNoteCreated` / `privateNoteReactionUpdated` | 备注 | 插便签 / 更新反应 |
| `sayWhoIsTyping` | `{conversationId, fullName, …}` | 显示 3s 后自清 |
| `NewChatNotification` | `(isBlocked)` | 新会话提醒 |
| `NewChatAssigned` | `(agentId)` | 若是我 → 进「我的」；否则提示被接手 |
| `NewChatAssignedTeam` | `(conversationVM, shouldNotify)` | 团队新会话 |
| `ChatUnassignedFromTeam` / `chatUnassignedFromOperator` | `(conversationId)` / `(conv)` | 移出视图 |
| `addConvToAssignedToMeList` / `removeConvFromAssignedToMeList` | 会话 / id | 局部增删 |
| `TagListUpdated` | `(conversationId)` | 重取标签 |
| `deleteConversation` | `(conversationId)` | 移除 |
| `blockConversation` | `(id, isBlocked)` | 更新状态 |
| `catchSelectedConversation` | `(conversationId)` | 「有人正在看」提示 |
| `changeOperatorOnlineStatus` | `(email, "online"\|"offline")` | 在线点 |
| `changeOperatorAvailabilityStatus` | — | 状态徽标 |
| `AuthError` | `(message)` | 触发 token 刷新 |
| `logout` | 无 | 强制登出 |

**次要（可延后）**：`audioTranscriptionResult`、`messageTranslationStatus`、`callRuntimeChanged`、`sendCallMessage`、`instagramCommentReceived`、`tiktokCommentsUnreadChanged`、`updatingCtwaFields`、`handoffSummaryUpdated`、`draftResponseGenerated`、各类进度事件（导入/广播/同步）。

完整名单（58 个）见 `fe:packages/shared/constants/signalRmessageType.ts:1-58`；处理器实现见 `fe:domains/inbox/src/signalr.ts`。

### 5.4 客户端发出的 hub 方法

| 方法 | 载荷 | 用途 |
| --- | --- | --- |
| `GetConnectionId` | — | 拿连接 id |
| `SayWhoIsTyping` | `{conversationId, …}` | 正在输入 |

其余全部走 REST（Web 端也只走这两条）。

### 5.5 不要照搬 Web 的节流栈

Web 端的四层合并（`fe:packages/store/middlewares/signalRMiddleware/index.ts:41-45`、`fe:domains/inbox/src/signalr.ts:234-382`）是历史包袱。客户端用单入口队列（PRD §8.4）即可，注意：

- **不要**在事件里做「全表重排」；只 patch 受影响行。
- **不要**为每条消息触发一次 SQLite 事务；按 50ms/200 条批量提交。
- `updatingConversationList` 是「脏」信号，不是数据。

### 5.6 打字指示

服务端**没有**面向其他坐席的 typing 广播；`SayWhoIsTyping` 是给 webhook/第三方用的（`be:Wati.Services/ChatHub.cs:81-84`）。真正的「对方正在输入」来自 WhatsApp 侧的消息事件，不要期待 `sayWhoIsTyping` 会给同事之间做 presence。

---

## 6. 其他会被用到的接口

| 能力 | 接口 |
| --- | --- |
| 指派 | `POST /api/v1/ticket/assign?agentId=` body `{id, conversationId, knowBotActionId?}` |
| 新会话/重开 | `POST /api/v1/ticket/startNewChat/{agentId}` |
| 解决 / 待处理 / 拉黑 | `POST /api/v1/ticket/close/{id}`、`/pending/{ticketId}`、`/block/{ticketId}` |
| 主题 | `POST /api/v1/ticket/editTopic/{ticketId}`、`GET /getAvailableTopicNames` |
| 团队 | `POST /api/v1/conversations/updateConversationTeams` `{conversationId, teamIds, shouldNotifyUser}` |
| 标签 | `POST /api/v1/tags/create`、`DELETE /api/v1/tags/delete?id=&conversationId=`、`GET /api/v1/tags/{conversationId}` |
| 快捷回复 | `POST /api/v1/replies`（列表/分页）、`POST /createReply`、`DELETE /delete/{id}`、`POST /incrementReplyTriggeredCounter/{replyId}` |
| 模板 | `GET /api/v1/templates` |
| 联系人 | `GET /api/v1/contacts/{id}?ChannelId=`、`GET /api/v1/contacts/getAllowAttributes`、`POST /api/v1/contacts/updateContactCustomParams/{id}` |
| 坐席 | `GET /api/v1/operators`、`POST /getFilteredAssignableOperators`、`POST /setAvailabilityStatus`、`GET /getAvailabilityStatuses` |
| 在线 | `GET /api/v1/connections/getOnlineUserEmails` |
| 号码 | `GET /api/v1/conversations/whatsapp/getWAChannelsByTenantId` |
| 标为未读 | `POST /api/v1/conversations/markAsUnread` `{conversationId, fromMessageId}` |
| 批量 | `POST /api/v1/conversations-bulk-action` `{action, conversationIds, acceptPartialSuccess, payload, channelIds}` |
| 已保存过滤 | `GET/POST /api/v1/conversations/filters` |

### 6.1 公开/合作方 API 的取舍

`api/ext/v3/conversations*` 存在一套更干净的接口（list / messages / send text / file / interactive / typing / operator / status / tags），但：

- 认证是 **API access token**（`api/v3/api-access-tokens`，scope 如 `conversationsv3:read|write`），语义是**租户机器人**，不是坐席；
- 没有「我的队列」「指派给我」这类个人视图；
- 发消息的 `sender` 是 token 对应的集成身份。

结论：**坐席客户端继续用 JWT + 内部 v1/v3**；`ext/v3` 适合将来的「团队级无头同步器」或第三方集成。

---

## 7. 已知坑与待确认

| # | 问题 | 影响 | 处理 |
| --- | --- | --- | --- |
| Q1 | 内部接口无契约、无版本承诺 | 高 | 契约测试 + 版本门 + 推动 BFF |
| Q2 | `sendMessage` 的 `id` / `contactId` / `time` 精确语义未在 DTO 注释里说明 | 高 | Phase 0 抓 HAR，逐字段回放 |
| Q3 | `MENTIONS` 过滤：FE=22，API=24 | 中 | 以服务端 24 为准，保留常量映射 |
| Q4 | `status` 枚举在 JSON 里是整数（Newtonsoft 默认），`availabilityStatus` 却是小写字符串 | 中 | 序列化层做宽容解析（int/string 都接受） |
| Q5 | v3 过滤被 gate 挡住时返回 200 + 空 | 中 | 读 `count` + `unavailableConversationCount` 交叉判断 |
| Q6 | 读会话详情会自动清未读 | 中 | 「预览」不调用详情；用列表数据渲染 |
| Q7 | 服务端未生成缩略图 | 中 | 客户端生成 64/512 两档 |
| Q8 | 签名上传 URL 的 TTL 与桶策略未知 | 低 | 以「上传即用」为前提，不缓存 URL |
| Q9 | `Team` 实体未在 `Wati.Models/Models` 找到独立模型，只有 `TeamIds` 与 `userTeams` 接口 | 低 | 客户端只依赖接口，不猜 schema |
| Q10 | 限流中间件在 `Startup.cs` 里被注释掉（`:2220`） | 低 | 不假设无限额，仍做客户端退避 |
| Q11 | TikTok / IG / Messenger 的窗口规则与 WhatsApp 不同 | 中 | v1 仅对 WhatsApp 做窗口锁定，其他渠道只提示 |
| Q12 | 通话能力（接听/发起）依赖 WebRTC 与媒体网关 | 高 | v1 只读展示通话事件 |

---

## 8. 一分钟自检清单（接新接口时用）

- [ ] 路径带 `/{tenantId}` 前缀了吗？
- [ ] `Authorization: Bearer` 带了吗（不靠 query token）？
- [ ] 分页用对了游标（列表 `continuationToken`，消息 `lastId`）？
- [ ] 响应是 `{ok, result}` 还是裸对象？
- [ ] 空结果是「真没有」还是「被 gate 挡」？
- [ ] 这个写操作有本地乐观更新 + 回滚吗？
- [ ] 失败时展示的是人话（`failedDetail`）而不是状态码？
- [ ] 有没有把手机号/正文写进日志？
