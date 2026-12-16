> 应用在 2026-12-05 改名为 **WatiBox**（原 Wati Inbox）。下面按时间记的历史条目保留原名，不改写。


# MVP 范围：托盘 + Channel 入口 + Chat 对话框

> 基于 [`PRD.md`](./PRD.md) 收敛。**只做 Hoy 的那一层壳**，不做主窗口、搜索、队列、Drop Folder。

## 1. 做什么

| # | 能力 | 说明 |
| --- | --- | --- |
| 1 | 托盘常驻 | 一个 menu bar 图标 + 未读数字；左键开/关面板；右键原生菜单（打开 / 退出） |
| 2 | 全局唤起 | `⌥Space` 从任意 App 打开面板（被占用则提示） |
| 3 | 面板（Popup） | 392×560，锚定托盘图标下方，失焦自动收起 |
| 4 | Channel 入口 | 顶部头像条（≤6）+ 频道列表（头像/名字/最后一条/时间/未读） |
| 5 | Chat 对话框 | 进入频道后：消息流（按时间、日分割）+ 发送状态 + 24h 窗口提示 |
| 6 | 发消息 | 乐观插入 → PENDING → SENT → DELIVERED；失败可重试（demo 模拟） |
| 7 | 键盘 | `Esc` 返回列表 / 关闭，`1–6` 直选频道，`↵` 发送，`⇧↵` 换行 |

## 2. 不做什么

主窗口、三栏布局、搜索、队列模式、指派/状态/标签、私密备注、附件与媒体、语音、Drop Folder、多账号、通知、自动更新。

## 3. 界面

```
┌──────────────────────────────────┐
│ ●●●  Wati Inbox            3 未读 │  ← 可拖动区（自绘，无交通灯）
├──────────────────────────────────┤
│ (A)(J)(R)(M)(D)                  │  ← Channel Rail（头像条）
├──────────────────────────────────┤
│ Ana Duarte            12:04  ●2  │
│ 好的，我把发票再发一遍          │
├──────────────────────────────────┤
│ Josh Kim              11:58      │
│ [图片] 新版本原型              │
└──────────────────────────────────┘
```

进入频道后：

```
┌──────────────────────────────────┐
│ ‹  Ana Duarte · WhatsApp  剩 11h │
├──────────────────────────────────┤
│              好的，发票已重发 ✓✓ │
│ 收到，我看下                     │
├──────────────────────────────────┤
│ [ 给 Ana 回一句…            ] ➤  │
└──────────────────────────────────┘
```

## 4. 代码结构

```
App.tsx                 托盘 + 面板窗口 + 视图切换
src/state.ts            全局 signal（渠道 / 消息 / 选中 / 草稿）
src/demo.ts             演示数据与「发送」模拟（后续换真接口）
src/api.ts              Wati REST 客户端骨架（登录后启用）
src/format.ts           时间、剩余时长
src/ui/Avatar.tsx       首字母头像（按名字取色，替代真头像）
src/ui/ChannelRail.tsx  顶部头像条
src/ui/ChannelList.tsx  频道列表
src/ui/Chat.tsx         对话框（头 / 消息 / 输入）
```

## 5. 验收

- [ ] 点托盘 → 面板出现在图标下方，`Esc`/点别处收起
- [ ] `⌥Space` 从 Finder 前台唤起，焦点在输入框（列表态）
- [ ] 点频道进对话，`Esc` 回到列表，再 `Esc` 收起
- [ ] 发送后 0ms 出现气泡（PENDING），~0.6s 变 SENT，~1.4s 变 DELIVERED
- [ ] 未读数在托盘、列表、头像条三处一致
- [ ] 关掉面板再打开，当前频道与草稿还在（signal 在模块级）

## 6. 下一步（不在本次）

1. 接真接口：`src/api.ts` 填 `sendMessage` / `getbyconversation` / `conversations/list`，用一次性 token 导入。
2. 手写 SignalR 客户端（PRD §8.3），把 demo 的定时器换成真事件。
3. SQLite 缓存（Rust nshm），解决冷启动与离线。


## 7. 实现状态（2026-12-04）

已落地：托盘 + 未读数字、`⌥Space` 唤起、锚定托盘的 392×560 面板、失焦收起、`Esc` 返回/收起、
频道头像条 + 频道列表（未读/状态/时间）、对话页（日期分割、气泡、发送状态 ✓/✓✓、24h 窗口胶囊）、
composer（`↵` 发送 / `⇧↵` 换行）、乐观发送 + 定时器模拟回执。

```sh
nsh run            # 起 macOS 面板（首次编译约 2 分钟）
nsh check          # TS + cargo check
nsh test           # 无头：列表 → 进入 Ana 会话
```

未接：真实接口（`src/api.ts` 只是 seam，UI 仍走 `src/demo.ts`）、SignalR、SQLite、通知、附件。

两个已知取舍：

1. **窗口常驻不关闭**，只 `hide()/show()`。`closeOnBlur` 会真的关窗，进而可能让 app 退出；改用 `focusChange` 手动收起。
2. **托盘单图标**（NSH `Tray` 只有一个），Hoy 的「一排头像」挪到面板顶部；要做多状态项得写 `NSStatusBar` nshm。


## 9. UI 打磨（2026-12-05）

截图：`docs/shots/{list,chat}-{light,dark}.png`，由 `tools/shots.test.tsx` 在 web 宿主上渲染（不打扰桌面）：

```sh
PATH="/opt/homebrew/opt/llvm/bin:$PATH" \
  nsh test tools/shots.test.tsx --target web
```

改动与原因：

1. **表面改成不透明**（`#F6F7F9` / `#1E1E20`）。原来用半透明白，压在窗口的 popover 材质上会变灰，浅色模式像深色。
2. **主题只有一个真源**（`theme.scheme`）。窗口内容里读 `colorScheme()` 得到的是宿主的值（web 上恒为 dark），必须在 `App` 里读、再往下传；用 `<Each of={[scheme()]}>` 重挂面板，让换主题时整棵子树重算。
3. **气泡贴底**：`Scroll` 的 `contentStyle` 用 `flexGrow + justifyContent: flex-end`，并在频道或消息数变化时 `scrollToEnd`。之前最后一条被输入框盖住。
4. **列表行**：未读左侧 3px 竖条 + 未读胶囊；去掉没有图例的状态点；已解决整行降到 0.78 透明度；时间补零（`00:46`）。
5. **头像条**：未读数改成小圆点（Hoy 的无数字原则），选中用描边。
6. **头部/底部**：品牌标 + 未读胶囊；底部状态条（`演示数据 · 未连接 Wati` / `⌥Space`）填掉列表的空白。

仍未做：hover 动效细节、`prefers-reduced-motion`、空态（没有频道时）、错误态。

## 10. 对齐 Hoy 的视觉语言（2026-12-05）

取自 gethoy.app 的 `assets/hoy.css`（不是猜的）：

| Token | Hoy | 我们用 |
| --- | --- | --- |
| 底色 | `--ph-bg: #f3f3f2`（暖灰） | `#F2F1EF` 画布 / `#FBFBFA` 面板 |
| 墨色 | `--hi/.88`、`--hi2/.55`、`--hi3/.35` | 同一套三档 alpha |
| 洗色 | `--ph-chip: rgb(0 0 0 / .055)` | chip / 输入框 / 日期胶囊 |
| 点缀 | `--fw-acc: #0a82ff`（系统蓝） | `#0A84FF`：未读点、发送键、自己的气泡 |
| 圆角 | 大（卡片 40+，胶囊全圆） | 面板 16 / 气泡 16（朝向角 6） |
| 头像 | 真人照片 | 近中性色 initials（`hsl(h 18% 90%)`），等真头像接上 |

规则：**没有品牌绿、没有彩色徽章**。未读只用一个蓝点；强调靠字重和留白；分隔线是 7% 黑的 hairline，从头像右侧起画。

具体改动：

- 列表：删掉绿色未读竖条与数字胶囊，改右侧 6px 蓝点 + 名字加粗；行不再整体压暗（之前 .86 让已读行发灰），只有已解决降到 .66。
- 对话：自己的气泡从墨黑改为系统蓝（白字），别人是白底 + hairline；气泡朝向角 6px，像原生消息。
- 头部：去掉品牌标和标题，改成「头像条 + 未读数」；对话头只留返回、24px 头像、名字、渠道、灰色倒计时。
- 输入框：`5.5%` 洗色圆角 16，聚焦时变白底 + 蓝描边；发送键是 30px 圆形，空态用洗色。

### 10.1 第二轮：Face Colors / 成组 / 过渡

- **Face Colors**：`theme.surfaceFor(hue)`，打开某个频道时面板底色取该频道色相的 3% 洗色（浅色 `hsl(h 32% 97.5%)`，深色 `hsl(h 14% 12%)`）；列表态保持中性。换成真头像后改成从图片取主色。
- **消息成组**：同一方 5 分钟内、同一天的消息算一组。组内间距 1.5px、组间 5px；每隔组只保留最后一条的时间和回执；圆角按组算 —— 组首保留外侧上圆角 16，其余收成 6，整组贴着一边。
- **过渡**：列表行 hover（120ms background-color）、输入框聚焦（140ms）、发送键 hover；NSH 只有 `transition*` 与内建 keyframes，没有弹簧 API，更重的动效先不做。

仍缺：真实头像、Hoy 的弹簧手感、空态/加载态。

## 11. 接真实数据（2026-12-05）

**API 主机怎么来的**：`frontEndUrl` 是浏览器应用（nginx，返回 index.html），真正的主机藏在它下发的 `/env-config.js` 里 —— `REACT_APP_API_HOST: https://mt-dev-inbox-server.watiapp.io`。路径是 `/{tenantId}/api/...`，token 走 `Authorization: Bearer`。

**怎么连**：`nsh run` 后在面板底部点「连接 Wati」（或 `⌘⇧I`），把浏览器里 `/api/v1/accounts/auth/profile` 的响应整段粘进去。tenantId 与 token 从 JSON 里取，API host 由 `frontEndUrl` 推出（`-inbox.` → `-inbox-server.`），可在同一张面板里改。

**实现**：

- `src/session.ts`：解析 profile、推导 host、用 `Storage` 存取（**还不是 Keychain**，PRD §12 的欠账）。
- `src/api.ts`：`/{tenant}/api` + Bearer；401 抛 `UnauthorizedError`，`live.ts` 里刷新一次再重试；20s 超时。
- `src/live.ts`：`toChannel` / `toMessage` 做防御性映射（字段缺失降级成占位、状态数字与字符串都认、时间支持秒/毫秒/ISO）。
- `src/actions.ts`：demo 与 live 共用一个发送入口；live 先乐观插入，再用 `localMessageId` 发，成功替换 id，失败标红可重试。

**已验证**：`mt-dev-inbox-server.watiapp.io` 可达；`/100024/api/v1/accounts/auth/gate` 匿名 200；`v3/conversations/list` 与 `whatsapp/sendMessage` 未授权返回 401（路由存在）；映射与时间解析有单测。

**未验证**：带 token 的真实返回结构（聊天里的 token 被安全策略屏蔽，需要你在应用里粘一次）。

**临时替代**：没有 SignalR，列表每 20s 拉一次；打开频道时取一次线程。消息不会自己跳进来，这是下一步。

## 12. 真圆角窗口（2026-12-05）

**症状**：面板是矩形。窗口 `frame:"none"` 仍然是方的，而 `Window` 上的 `backdrop: "popover"` 会把材质铺满整个矩形，卡片自己的 `borderRadius` 只裁切了内部内容，四角被材质填成直角。

**做法**（三层）：

1. 窗口透明：`transparent` + `frame="none"` + `backdrop="none"`。窗口不再自己画背景，四角露出桌面。
2. 材质下放到卡片：`<View macos={{ backdrop: { material: "popover", blending: "behindWindow", state: "active" } }}>`。`blending` 必须是 `behindWindow`，否则 NSVisualEffectView 采样窗口内部（空的），看起来像一坨纯色。
3. 卡片 `borderRadius: 16` + `overflow: "hidden"`，内部再叠一层绝对定位的 Face Colors 色层，`opacity: 0.76`（web 目标没有材质，保持 1）。

阴影不用自己画：窗口透明后，AppKit 按内容的 alpha 遮罩算，圆角卡片自然得到圆角阴影。

**怎么验**：`nsh test tools/macshot.test.tsx --target macos`，产出 `docs/shots/mac-list.png` / `mac-chat.png`（2x）。这是唯一能看见真实材质与圆角的办法 —— web 宿主的 `backdrop` 是空实现。

## 13. 多头像菜单栏（nshm，2026-12-05）

NSH 的 `Tray` 是单实例，Hoy 的「一排头像」只能自己开 `NSStatusItem`。新模块 `ext/watiinbox-native/src/menu_faces.rs`：

```ts
MenuFaces.set("c_ana|152|AD|Ana Duarte\nc_josh|212|JK|Josh Kim")  // 每行一个头像
MenuFaces.poll()   // "" 或 {"id":"c_ana","x":..,"y":..,"w":..,"h":..}
MenuFaces.count()  // 菜单栏实际收下的数量
MenuFaces.clear()
```

踩过的坑，按重要性：

1. **JS 不在主线程**。第一次 `set` 返回 false（`MainThreadMarker::new()` 为 None），一个状态项都没建。改成用 `dispatch2` 把 AppKit 调用丢到 `DispatchQueue::main()`，再靠 `count()` 回读实际数量。`set` 只能表示「已入队」。
2. **NSStatusBar 把新项插在最左边**。按列表顺序创建，菜单栏就是反的。改成 `faces.iter().enumerate().rev()` 创建，并把原始索引写进 `button.tag`，点击才回得到正确的频道。
3. **坐标系**。`NSWindow.frame` 是左下原点，NSH 的 `setBounds` 是主屏左上、y 向下：`y = screenHeight - (frame.y + frame.height)`。
4. **点击回调不走 JS**：`define_class!` 定义一个 ObjC target，`clicked:` 把 id 与 frame 压进 `Mutex<Vec<String>>`，TS 每 80ms `poll()` 一次。不用 Callback 桥，省掉一类生命周期问题。

视觉：16pt 彩色圆 + 11pt 首字母 + tooltip 显示全名。真的是「圆点 + 标签」，不是 Hoy 那种「字母在圆里」——字母进圆需要 CoreText 把文字画进 NSImage，留给真头像那一步一起做（拿到 `avatar` URL 后直接 `NSImage(data:)`）。

验证：`nsh test tools/mb.test.tsx --target macos` 让应用停留 3 秒，期间 `screencapture -R0,0,1512,40` 抓到菜单栏里 5 个头像（AD/JK/RS/MN/DF）与托盘未读数。点击→面板定位这条链路没有自动化手段，需要人手点一次。
## 14. 连排 / tooltip / 抖动：做到哪一步（2026-12-05）

三个诉求的实现状态：

| 诉求 | 状态 | 做法 |
| --- | --- | --- |
| hover 显示名字 | ✅ 代码完成 | 每个状态项 `button.setToolTip(name)`；与面板里的名字同源 |
| 新消息抖动 | ✅ 代码完成，未肉眼验证 | `MenuFaces.shake(id, dx)` 重绘该头像并水平偏移；TS 侧 6 帧（0/45/90/135/180/240ms，振幅 ±3 → 0） |
| 多个头像连成一排 | ⚠️ 回退 | 见下 |

### 连排为什么回退了

第一版把整条 strip 画进**一个** NSStatusItem（20pt 圆、17pt 间距、互相压 3pt，看起来就是一个头像簇）。`count()` 返回 5、窗口正常，但菜单栏里**整条 item 不渲染**——换成 5 个独立 item 就正常。两次复现，原因没定论。

第二版回到 5 个独立 item：`count()` 是 5，apply 里的标题能打出 `5DF`（证明一次 apply 确实拿到了 5 个 face），但截图里只稳定看到最后一个（Diego）。已排除：main 线程（dispatch 生效）、顺序（反向创建）、可变长度、按钮延迟创建（改成两段式仍一样）。

**下一个怀疑对象**：菜单栏空间。这台机器的右上角已有十几个第三方图标，macOS 会把放不下的状态项藏起来。如果是这个原因，`nsh run` 时关掉几个图标就能看到 5 个全都出来。这条我没法自己验——截图只有菜单栏一条，而且应用只活几秒。

如果确实是空间问题，连排方案（单 item 90pt）反而更省地方，值得再试一次。

## 15. 消息模板渲染（2026-12-05）

Wati 把 Meta 的 `components[]` 压平成了 `TemplateData`（前端 `packages/shared/types/template.ts`），客户端按这个形状渲染：

| 区块 | 支持 | 说明 |
| --- | --- | --- |
| header.text | ✅ | 加粗标题 |
| header 图片/视频 | ✅ | 有 `link` 时贴图（`objectFit: cover`），没有时是带类型标签的占位块 |
| header 文档 | ✅ | 紧凑一行：PDF 角标 + 文件名（第一版做成 96pt 大块，太空，已改） |
| body | ✅ | `{{1}}` 已由服务端替换，客户端只渲染 |
| footer | ✅ | 10.5pt 次级墨色 |
| limitedTimeOffer | ✅ | 琥珀色小胶囊 |
| buttons | ✅ | 堆叠、分隔线；URL 带 ↗ 且不着色为可点；快捷回复点击后**直接把按钮文案当消息发出**（近似行为，真正的 button payload 回执还没做） |
| carouselCards | ✅ | 横向滚动，132pt 卡片，第三张露出一点作为可滚动提示 |

数据入口：`Message.template`。`live.ts` 的 `toTemplate()` 防御性提取（`body`/`header`/`buttons`/`carouselCards` 任一存在才认），列表预览用 `body` 兜底。演示数据在 `src/demo.ts` 的 `tpl()`：Ana 一条文档+按钮模板，Josh 一条轮播。

未做：**发送模板**（选模板 → 填变量 → 发）。需要 `GET /api/v1/templates`、变量表单和 24h 窗口的强制切换，PRD FR-8 里有描述。

## 16. 发送模板（2026-12-05）

模板不是走 `sendMessage`，而是 `createNewMessageByIdentifier`——这一条是从前端 saga 里挖出来的（`sendMessageTemplate` → `createNewConversationV2`）。

```
GET  /api/v1/templates
POST /api/v1/conversations/createNewMessageByIdentifier?ChannelId=<channelId>
{
  "bsuid": "", "channelId": "…", "waid": "+55…", "phone_number": "+55…",
  "contact_id": "…",
  "template_name": "<elementName>",
  "broadcast_name": "<name>_<epoch>",
  "parameters": "[{\"name\":\"1\",\"value\":\"Ana\"}]",   // 注意是 JSON 字符串
  "localMessageId": "…"
}
```

流程：输入框左下「模板」→ 搜索列表 → 选中后看预览并填变量 → 发送。变量从 body/header 里的 `{{…}}` 提取，未填的保留原样。

未连会话时用 `templates.ts` 里的两条演示模板，发送走 `sendTemplateDemo()`（乐观插入 + 定时回执）。

### 又踩到同一个坑

NSH 是细粒度响应：**组件体里算出来的值不会因为 signal 变化而重算**，只有 JSX 表达式会。模板选择器的 `const current = …` 一开始就是这样，点了没反应；Chat 里的 `const channel = currentChannel()` 更严重——新消息根本不出现。

修法：派生成函数，在 JSX 里调用（`current()`、`rows()`、`channel()!.name`）。这条要写进项目的开发约定，凡是派生状态都用函数而不是常量。

## 17. 模板列表：状态与分类（2026-12-05）

- **分类 chip**：全部 / 营销 / 通知 / 验证 / 其他，取自模板的 `category`（`MARKETING` / `UTILITY` / `AUTHENTICATION`），未知值归到其他。点一下过滤，`全部` 复位。
- **排序**：已审核靠前，然后按分类顺序（营销 → 通知 → 验证 → 其他），同分类按名称。
- **状态标记**：非 `APPROVED` 的模板在行尾标「未审核」，仍然可选（WhatsApp 会拒），但不排在前面。
- 演示数据加了一条营销模板，用来验收过滤。

截图：`docs/shots/template-picker.png`（全部）、`template-filter.png`（只看营销）。

## 18. 列表头：堆叠头像 + hover 名字（2026-12-05）

- 头像改为**堆叠**：每个 28pt，左侧压 6pt（`marginLeft: -6`），外面套 2pt 的面板色描边，`zIndex` 从左往右递减，所以左边的压在右边上——和菜单栏那条一致。
- **hover 名字**用 NSH 的 `tooltip` 插槽，不是原生 `toolTip`：
  ```tsx
  <View tooltip={<Tooltip style={{ backgroundColor: p.text, ... }}><Text>{name}</Text></Tooltip>}>
  ```
  原生 tooltip 只是系统灰框，样式不可控，而且截图里拍不到；JSX 气泡能跟主题走（深色药丸 + 反色文字），也能被 `app.hover()` 拍进截图。

验证：`docs/shots/rail-hover.png` —— 悬停 JK 时出现「Josh Kim」气泡。

## 19. 连接失败排查：404 与 400（2026-12-05）

用真实坐席 token 复现后，是两个独立的问题：

**404 —— host 里带了租户。**
面板把粘贴的 `https://mt-dev-inbox-server.watiapp.io/100110` 当成了 host，请求拼成 `/100110/100110/api/...`，nginx 直接 404（实测：双租户路径 404，单租户 200）。
修复：`normalizeHost()` 只保留 origin；`loadSession()` 也过一遍，旧会话自动自愈。

**400 —— v3 列表缺必填字段。**
`ConversationFilterModelV3` 里 `OverallCondition`、`SubConditions` 都是 `[Required]`，只传 `pageSize` 会 400（报错原文：`The SubConditions field is required`）。
修复的 body：

```json
{
  "overallCondition": { "conditions": [{ "type": "filterType", "filterType": 0 }] },
  "subConditions": [],
  "pageSize": 50,
  "olderFirst": false
}
```

**顺带对齐的真实字段**（线程接口 `getbyconversation`）：

| 我们原来读 | 真实字段 |
| --- | --- |
| `time` / `created` | `timestamp`（秒字符串，如 `1796381958`） |
| `isOwner` | `owner` |
| `status`（数字） | `statusString`（`SENT` / `READ` …） |
| — | `media.fileName`（没正文时用它当摘要） |
| 自算 24h 窗口 | `replyDeadline`（epoch 秒，服务端权威） |

真实数据验证（tenant 100110）：profile 200、v3 list 200（5 条会话）、thread 200、templates 200。

## 20. 发送附件（2026-12-05）

- 入口：输入框左下「附件」→ `Picker.pickFiles({ maxSize: 8MB })`。
- 发送：`File.arrayBuffer()` → base64 → `sendMessage` 的 `media: { data, mimeType, fileName, size }`，`type` 由 mime 推（image/video/audio/document）。
- 超过 8MB 直接拒绝并提示（内联 base64 的实际上限；更大的要走 `uploadChunk` 分片，还没做）。
- 消息渲染：`Message.file` → `FileCard`（扩展名角标 + 文件名 + 大小），自己和对方两种配色。
- 演示数据里 Ana 有一条收到的 `price-list-2026.pdf`。

无头测试打不开系统文件框，所以 UI 只验到「文件卡片」这一层；`Picker` 本身要 `nsh run` 才点得到。

## 21. 菜单栏重写：单状态项 + 自定义 NSView（2026-12-05）

**为什么换实现**：`NSStatusBar` 的项间距不可调，5 个独立 item 永远排不出重叠。要堆叠只能一个 item 画整条。

**结构**

```
NSStatusItem (length = 宽)
└── button.image = nil
    └── WatiFaceStrip (NSView, 自定义类)
        ├── drawRect:     画 5 个圆（hue）+ 白色描边环
        ├── NSTextField × N  首字母（label，白色粗体 9pt，居中盖在圆上）
        ├── hitTest:      点击永远归视图自己，标签不吞事件
        ├── mouseDown:    算落点 → 压入 {id,x,y,w,h}
        ├── addToolTipRect:owner:userData:  ✅ 每个头像一个 tooltip（owner 是视图自己，
        │                                   实现 view:stringForToolTip:point:userData:）
        └── setNeedsDisplay + 偏移        ← 抖动
```

**关键决定**

- **字母不用 CoreText**：`NSTextField::labelWithString` 当子视图盖在圆上，省掉整套 CFAttributedString/CFDictionary 的 unsafe 管线，而且字体、颜色都是 AppKit 自己渲染的。
- **`hitTest:` 返回 self**：否则点击落在 label 上，`mouseDown:` 不触发。之前按不到的坑就是这类。
- **tooltip 放在自定义视图上**（不是 button 上）：每个头像一个 rect，`userData` 传 `index+1`（0 表示无数据）。

**几何**：圆 20pt，间距 18pt（压 2pt），白环 1.5pt；5 个头像总宽 `2*2 + 20 + 18*4 = 96pt`。

**验证**：`screencapture` 在应用运行时抓到菜单栏 —— AD/JK/RS/MN/DF 五个圆叠成一排，首字母清晰。截图 `docs/shots/menu-bar-faces.png`。

**遗留**：NSH 的 `Tray` 在这个版本里没再出现（可能是被挤到屏幕外，或与自定义 item 的插入顺序有关）。托盘上的「退出」菜单因此没有了，下一步给 strip 加右键菜单补上。

## 22. 菜单栏头像的居中与配色（2026-12-05）

- **字母垂直不居中**：`NSTextField` 直接给 20×20 的 frame，字形在框里偏上。改成 `sizeToFit()` 量出文字实际尺寸，再把这块居中放进圆：`y = (22 - textHeight) / 2`。
- **配色对齐面板**：圆的填充改成 `hsl(h 18% 90%)`、字母 `hsl(h 14% 36%)` —— 就是 `avatarColors()` 里浅色模式那两个值，不再用之前的高饱和 `hsl(h 34% 55%)`。

**顺带发现的真问题**：菜单栏开始溢出（出现 `«` 折叠箭头），我们 96pt 的 strip 会被系统藏起来——这也解释了上一轮「Tray 不见了」。系统不给我们留位置时，状态项不是缩小，而是整个隐藏。要么少放几个头像（3 个约 60pt），要么先清掉几个其它图标。

## 23. 已连接后仍可修改（2026-12-05）

- 底部状态条的右侧不再是只读的「⌥Space」：未连接显示「连接 Wati」，已连接显示「已连接 · 修改」，两者都打开连接面板（`⌘⇧I` 保留）。
- 面板打开时从 `loadSession()` 回填：host、tenantId、email、token、refreshToken、过期时间。可以直接改其中一项（换 tenant、换 token、改 host）再点「重新连接」。
- 已连接时按钮文案变成「重新连接」，提示语也跟着变。
- 重连会走 `connect()`：清空选中、列表、faces 按新会话重建，不会把两个租户的数据混在一起。

截图：`docs/shots/connect-sheet.png`。

## 24. 面板可以拖着走（2026-12-05）

无边框窗口没有标题栏，所以默认拖不动。用 NSH 的拖拽区解决：

```tsx
<View desktop={{ windowDrag: true }}>   // 列表头 / 对话头
```

- 按住顶栏（51pt / 50pt 那条）就能移动窗口。
- 里面的可点元素（头像、返回键）不受影响——框架会保留带 `onPress` 的元素的点击。
- `maximizable={false}`：双击顶栏不会把浮层「最大化」成怪样子。
- 位置不持久：每次打开仍回到被点头像下方居中。要「记住拖到的位置」的话，加一个 `manualOrigin` 即可。

## 25. 语音消息（2026-12-05）

NSH 没有录音 API，`objc2-av-foundation` 里 `AVAudioRecorder` 也只有一个空壳（文件 2 行），所以直接用 `msg_send!` 打系统类：

```rust
let class = AnyClass::get(c"AVAudioRecorder")?;
let settings: Retained<NSMutableDictionary<NSString, NSNumber>> = NSMutableDictionary::new();
put("AVFormatIDKey", NSNumber::numberWithInt(1_633_772_320));  // kAudioFormatMPEG4AAC
put("AVSampleRateKey", NSNumber::numberWithDouble(44_100.0));
put("AVNumberOfChannelsKey", NSNumber::numberWithInt(1));
put("AVEncoderAudioQualityKey", NSNumber::numberWithInt(96));
```

两个坑：

1. **键是字面量**。`AVFormatIDKey` 这些常量在绑定里不存在，得手写字符串——框架比的就是字符串值。
2. **字典的键是 `&ProtocolObject<dyn NSCopying>`**，不是 `&NSString`：`settings.setObject_forKey(&value, ProtocolObject::from_ref(&*key))`。

`stop()` 直接读文件、手写 base64（没加 crate），返回 `{"data","size","seconds"}`，TS 侧不碰二进制。

**权限**：录音需要 `NSMicrophoneUsageDescription`。打包后的 app 才会有；裸的 dev host 会被系统拒，`start()` 返回 false，输入框显示「无法录音：需要麦克风权限」。

**发送**：`type: "audio"`、`mime: "audio/mp4"`。注意 WhatsApp 的「语音条」要求 ogg/opus，我们录的是 m4a/aac，所以对方收到的是音频文件而不是语音条。要变成真正的语音条，得加一步转码（ffmpeg 或 `AVAssetWriter` 编 opus）。

UI：输入框「语音」→ 红点 + `录音 0:03` + 「停止并发送」→ 气泡是播放键 + 波形条 + 时长。

## 26. 审查后补的功能：列表过滤（2026-12-05）

对照 TeamInbox 的日常操作，最能拉开差距的是**过滤**——没有它，列表只是一个按时间排的流水账。

- 新增 6 个分段：全部(0) / 我的(3) / 未分配(1) / 未读(13) / 待处理(8) / 已解决(9)，数字就是 `ConversationFilterType`。
- **live**：切换分段 → `filter.set(id)` → effect 触发 `refreshList()`，请求体里的 `filterType` 跟着换。
- **demo**：`visibleChannels()` 在本地按 `status/unread` 过滤，分段有真实反馈。
- 头像条保持**全量**（它是快速切人的地方），只有列表跟着过滤。

截图：`docs/shots/list-light.png`（全部）、`list-filter-solved.png`（已解决只剩 Diego）。

### 仍然缺的（按优先级）

| 优先 | 功能 | 接口 |
| --- | --- | --- |
| 1 | 指派 / 状态 / 标签 | `ticket/assign`、`ticket/close|pending`、`tags/*` |
| 2 | 实时 | `/chat`（SignalR），替换 20s 轮询 |
| 3 | 每个过滤器的未读数 | `v3/conversations/count` |
| 4 | 联系人侧栏（属性/标签） | `contacts/{id}`、`updateContactCustomParams` |
| 5 | 搜索 | `v3/conversations/search/list` |
| 6 | 快捷回复 | `replies/*` |
| 7 | 消息级操作（引用、回应、重发） | `replyContextId`、`sendReaction`、`resendFailedMessage` |
| 8 | 分页加载更多 | `continuationToken` / `lastId` |

## 27. 偶现「很大的全黑窗口」（2026-12-05）

没能在本机复现，但从代码里能列出四种会产生这个现象的原因，逐一堵掉：

| 可能原因 | 处理 |
| --- | --- |
| `setBounds` 收到 NaN（anchor 字段缺失/异常） | `place()` 用 `Number.isFinite` 兜底 |
| `displays()` 为空（屏幕休眠/唤醒中）时仍然写 frame | 没有可用屏幕就**不动窗口**，保留原位置 |
| 某种路径让窗口 frame 变大 | `minSize` / `maxSize` 都锁成 392×560，物理上不可能变大 |
| 卡片本身没有底色，全靠 0.76 不透明度的色层 + 窗口材质 | 卡片直接 `backgroundColor: surfaceFor(...)`，不透明；删掉那层绝对定位色层 |

最后一条是关键：窗口是 `transparent` 的，之前**唯一的可见像素来自那层半透明色**。只要它没画出来（材质未就绪、布局异常），窗口就是纯黑一大片。现在卡片自带不透明底色，即使材质缺失也只是「少了毛玻璃」，不会变黑。

代价：窗口材质被不透明卡片盖住了，毛玻璃效果实际上没了（圆角还在）。如果更在意外观、愿意承担这个风险，可以改回半透明——但我建议先稳。

## 28. 指派 / 状态（2026-12-05）

清单第 1 项。三个写操作，id 的用法都是从代码里确认过的：

| 动作 | 请求 | id 是什么 |
| --- | --- | --- |
| 解决 | `POST /api/v1/ticket/close/{ticketId}` | **ticket id**（后端 `_ticketService.GetById`） |
| 待处理 | `POST /api/v1/ticket/pending/{ticketId}` | ticket id |
| 指派 | `POST /api/v1/ticket/assign?agentId={id}` body `{id: ticketId}` | ticket id + 成员 id |

`ticketId` 来自列表接口的 `ticket.id`（之前只映射了 `ticket.status`，已补）。

UI：对话页头部加了一个 `···`，点开是「标记为已解决 / 标记为待处理 / 指派给…」，指派第二步是成员列表（`GET /api/v1/operators`，字段做防御性映射：`id | operatorId | userId`，名字取 `firstName+lastName | fullName | name | email`）。

demo 模式下三个动作都改本地状态，列表过滤能立刻看到效果。

未做：标签、重新打开（`startNewChat` 的 body 还没确认）、未读数、实时。

## 29. 每个过滤分段的未读数（2026-12-05）

- 计数来自 `POST /api/v3/conversations/count`，body 跟列表同构（`overallCondition` + `subConditions`），返回 `{count}`。
- 六个分段各一次请求；**跟着 20s 轮询走，不跟 channels 变化走**——否则每发一条消息都会打 6 个请求。
- demo 模式在本地算（`demoCounts()`）：状态/未读直接映射到分段。
- 数字是独立的 Text 节点（不是拼进 label 的），这样测试还能用 `press("已解决")` 点中，也顺便让数字能用更浅的颜色。

截图：`docs/shots/list-light.png` —— 全部 6 / 我的 5 / 未分配 2 / 未读 2 / 待处理 2 / 已解决 1。

## 30. 联系人侧栏（2026-12-05）

点对话头部的头像/名字打开「客户」面板：头像、名字、号码、自定义属性列表。

- 接口：`GET /api/v1/contacts/{contactId}?ChannelId={channelId}`。
- 字段防御性映射：名字取 `firstName + lastName`，退回 `name`；号码取 `phone` / `wAid` / 频道里存的 waid；属性取 `customParams[{name,value,displayValue}]`。
- 号码掩码由服务端处理，客户端只显示收到的内容——不做任何脱敏猜测。
- demo 模式给一组固定属性（plan / city / language / channel / status），用来验证布局。

截图：`docs/shots/contact-sheet.png`。

## 31. SignalR（2026-12-05）

没有用 `@microsoft/signalr`（也不该在 TSX 里引 npm），而是手写一个最小客户端——Web 端本来就是 `skipNegotiation: true` 直连 WebSocket，省掉 `/negotiate`。

```
wss://<host>/<tenant>/chat?sessionId=<uuid>&clientType=web&access_token=<jwt>
握手  → {"protocol":"json","version":1}\u001e      ← {}\u001e
事件  ← {"type":1,"target":"sendTextMessage","arguments":[…]}
心跳  → {"type":6}\u001e 每 15s（服务端 KeepAliveInterval 就是 15s）
关闭  ← {"type":7}（按服务端意思重连，不当作正常退出）
```

**事件处理策略：不做逐条 patch，做合并刷新。**
服务端的 `sendTextMessage` 是位置参数（`id, name, message, timestamp`），字段含义没有契约；与其猜，不如在一批事件到达后重新取数据：

- 600ms 内的同类事件合并成一次
- 总是刷新列表
- 只有当事件参数里出现**当前打开的会话 id** 时，才顺带刷新线程

这样即使服务端改了 payload，也只是多一次刷新，不会显示错数据。

**降级**：列表轮询保留。连上 hub 时降到 60s（仅作兜底），断开时回到 20s。`AuthError` / `logout` 会先试 `refreshToken`，拿到新 token 就用它重连，否则停掉。

**可测的部分**：把 hub URL 和 0x1E 分包抽成纯函数（`chatUrl` / `splitFrames`），加了 3 个单测——分包包括「不完整尾巴留到下一帧」和「空记录丢弃」。

未验证：真实握手。需要有效 token（上一个已过期）。

## 32. 文件拖进对话（2026-12-05）

拖放事件给的**不是 `File`，是 `file:` URL**（实测：`files: []`、`uris: ["file:///tmp/x.pdf"]`）。TS 没有文件读取能力，所以加了一个 nshm：

```rust
#[module] impl Files { pub fn read(uri: String) -> String }  // {"data","size","name"}，base64
```

- `file://` 前缀 + `%20` 转义在 Rust 里还原（`util::file_path`）。
- base64 抽到 `util.rs`，语音和文件共用。
- TS 侧 `files.ts` 按扩展名猜 mime（图片/PDF/Office/音视频常见项，其余 `application/octet-stream`）。

**交互**：拖进对话区 → 虚线高亮层「松手发送 · 对方名字」→ 松手逐个发送。优先用事件里的 `File` 对象（应用内拖拽），没有就走 `Files.read`（Finder 拖拽）。

**验收**：`tools/drop.test.tsx` 真的把一个 69 字节的 PDF 拖进 Josh 的对话，断言出现文件名和 `69 B`：

```sh
printf '%%PDF-1.4…' > /tmp/wati-drop-test.pdf
nsh test tools/drop.test.tsx   # 1 passed
```

（这个测试依赖 `/tmp/wati-drop-test.pdf` 存在，属于本地验收脚本，不是 CI 用例。）

## 33. 标签 / 搜索 / 快捷回复 / 引用·回应·重发 / 分页（2026-12-05）

### 标签
| 动作 | 接口 |
| --- | --- |
| 读 | `GET /api/v1/tags/{conversationId}` |
| 加 | `POST /api/v1/tags/create` `{tagName, conversationId}` |
| 删 | `DELETE /api/v1/tags/delete?id=&conversationId=` |

`request()` 加了 `DELETE`。UI 在「处理会话」面板里：已有标签是胶囊 + ✕，下面一个输入框回车即加。

### 搜索
`POST /api/v3/conversations/search/list`，body 是列表那套过滤器加 `searchString` 和 `filterChannelIds`。后者是 `[Required]`，我们手里没有频道 id，所以传 `[]`；**如果服务端拒绝空数组，会退到本地按名字/号码过滤**——两条路都在 `runSearch()` 里。列表顶部加了搜索框，点结果会自动清空搜索并打开会话。

### 快捷回复
`POST /api/v1/replies`（body `{pageSize, olderFirst}`）。字段名不确定，`asReply()` 依次试 `text/message/body/content`、`name/title/shortcut`，读不到就丢弃这条。输入框「快捷」打开列表，点一条填进草稿。

### 引用 / 回应 / 重发
右键消息 → 原生菜单（`Menu.popup`）：

```
引用        → 草稿上方出现引用条，发送时带 replyContextId
👍 ❤️ 😄   → sendReaction?ChannelId=  {emoji, messageId, conversationId, waId, from, isOwner}
重发        → 只在发送失败的条上出现，resendFailedMessage?messageId=
移除回应    → emoji 传空串
```

`from` 暂时传 `null`——Web 端传的是整个 `currentUser` 对象，我们还没有等价物。**这一项没验过，可能被服务端拒绝。**

### 分页
- 线程：`getbyconversation` 的 `lastId` = 当前最早一条的 id，往上翻 30 条，「更早的消息」按钮出现在顶部。
- 列表：记住 `continuationToken`，底部出现「加载更多」。

### 顺带修掉的真 bug
`Composer` 里 `const canSend = draft().trim().length > 0;` 是组件体常量——只算一次，发送按钮永远停在禁用色。改成函数 `canSend()`。这正是 §27 记过的那条坑，自己又踩了一次。

### 测到的
```
✓ search narrows the list
✓ a saved reply lands in the composer（面板打开 → 选一条 → 面板关闭）
✓ quoting a message shows it above the composer（走 menu()，断言 ["引用","👍","❤️","😄"]）
✓ a tag can be added from the actions sheet
```
截图：`docs/shots/search.png`、`replies.png`、`tags.png`。

**没测到的**：服务端的标签增删、搜索、分页、回应——都缺有效 token。另外测试引擎无法往多行 `Input` 里输入（`type`/`paste` 都是静默无效果），所以「快捷回复填进草稿」这半段没有自动化断言。

## 34. 动效（2026-12-05）

NSH 的过渡是真 CSS：`transitionProperty` / `transitionDuration` / `transitionTimingFunction`（支持 `spring(stiffness, damping)`）。没有 `@keyframes`，所以循环动画（脉冲、闪光）做不了——只能做「状态之间」的过渡。

`src/motion.ts` 是唯一词表：

```ts
MOTION = { fast: 110, base: 170, slow: 240, ease: "cubic-bezier(0.2, 0.8, 0.2, 1)" }

appears(delay = 16)  // 首帧 false、下一帧 true
enter(shown, dy)     // opacity + translateY + 过渡三件套
tint                 // 背景/透明度的指针过渡
```

`appears()` 存在的理由：**过渡需要两个帧**。组件一挂载就是终态，就没有起点可动。所以先渲染成 `opacity 0 / translateY 14`，下一帧再翻成终态。

### 用在哪

| 位置 | 动效 |
| --- | --- |
| 打开会话 | 整块 `opacity` + `translateY(10px)` 上浮（`slow`） |
| 四个浮层（快捷回复 / 处理会话 / 联系人 / 模板） | 同样的上浮 14px |
| 引用条 | 选「引用」后从 6px 处滑入 |
| 菜单栏边的头像轨 | hover 放大 1.12 + 负 margin 收紧堆叠，按下缩到 0.95 |
| 列表行 | hover 变色、按下 `accentSoft` |
| 过滤胶囊 | hover 1.04 / 按下 0.96 |
| 发送键 | 可用时 hover 1.07、按下 0.93，颜色同时过渡 |
| 处理面板的行、头部 ‹ 与 ··· | 背景过渡 + ‹/··· 统一成 24pt 圆 |

### 一条回归测试

```ts
expect(app.viewStyle("id:chat-drop")?.effectiveOpacity).toBe(1);
expect(app.viewStyle("id:reply-sheet")?.effectiveOpacity).toBe(1);
```

`appears()` 要是没翻成 true，浮层会永远停在 `opacity: 0`——**看不见但挡住整个面板**。这个 bug 很难靠肉眼发现，所以拿测试钉住。

### 踩到的坑

`transitionProperty: "transform, opacity, margin"` 被驱动直接判无效（`invalid value for style`）——`margin` 不是可过渡属性。逗号列表只认真正能过渡的那些。

### 还没做的

- **单条消息的入场**：`Each` 的渲染回调里不能安全地建 signal（每次重渲染都会新建），要有 per-item 的挂载钩子才行。现在新消息是直接出现的。
- **列表错峰入场**、脉冲红点、骨架微光：都需要 keyframes，这套渲染层给不了。

## 35. 面板开合动效（2026-12-05）

`Window.show()` / `hide()` 没有动画参数，所以「窗口淡入」只能自己做：

```ts
const panelShown = signal(true);   // 初始 true：窗口启动就是开着的

showPanel: w.show(); w.focus();
           setTimeout(() => panelShown.set(true), 16);   // 一帧后再翻，否则没有起点

hidePanel: panelShown.set(false);
           setTimeout(() => w.hide(), MOTION.fast + 40);  // 让淡出跑完再收窗
```

卡片：`opacity 0 → 1`、`scale(0.975) → 1`、`translateY(-5px) → 0`，`transformOrigin: top center`——从菜单栏底下"落"下来。

### 两个必须处理的边角

1. **隐藏的窗口不渲染**。`w.show()` 之后视图还是关闭态，必须先显示、再翻状态；`showPanel` 里的 16ms 就是干这个的。
2. **`w.hide()` 会打断过渡**。所以隐藏要延后到淡出结束（`fast + 40`），并且用 `hideTimer` + `panelOpen` 双重判断，防止 150ms 内又被点开。

### 回归测试

```ts
expect(app.viewStyle("id:panel-card")?.effectiveOpacity).toBe(1);
```

`panelShown` 初始值要是写成 `false`，整个 app 在第一次点菜单栏之前是**全透明但可点**的。截图会是一片空白，测试也会全挂——这条把它钉死。

未验证：真实点菜单栏的开合观感。这条路径是原生的（`onTrayClick`），测试里够不到。

## 36. 审查（2026-12-05 晚）

扫全部 41 个源文件、跑 clippy、逐条核对计时器与 promise。没有 TODO / `console.log` / `any`；Rust `src/` 零 clippy 警告。修掉三个真问题：

### 分页吞掉第一页

`loadMoreList()` 走的是 `mergeChannels()`，而它是**替换**语义（`replaceChannels(list.map(...))`）。加载第二页 = 第一页消失。线上表现是「点加载更多，列表变短」。

```ts
// state.ts
export function appendChannels(list: Channel[]): void {
  const existing = channels();
  const known = new Set(existing.map((c) => c.id));
  const added = list.filter((row) => !known.has(row.id));
  if (added.length > 0) replaceChannels([...existing, ...added]);
}
```

两种语义现在有各自的函数，`src/state.test.ts` 各一条用例。

### 四个 `void promise` 没有 catch

`void loadOlder()` / `void reactTo(...)` / `void loadMoreList()` / `void removeTag(...)`：`void` 丢掉的是返回值，不是异常。全部补 `.catch()`，并接到已有的错误行上。

### 断线不清会话状态

`disconnect()` 漏了 `tags` / `replies` / `quote` / `hasOlder` / `listToken` / `searchHits`，换账号会看到上一个人的数据。抽出 `resetSessionState()`，`connect()` 与 `disconnect()` 共用。

### 顺带确认

菜单栏右键菜单（打开收件箱 / 退出）已经在 `Tray.set({ menu })` 里，之前记的「没有退出入口」已解决。

## 37. 真实环境冒烟（2026-12-05 23:00）

用一个有效坐席 token（tenant 100110）跑了一轮。**只做读取和可回滚的写入**——发送类会真的发到客户手机上，没碰。

| 接口 | 结果 |
| --- | --- |
| `POST /api/v1/accounts/auth/profile` | 200 |
| `POST /api/v3/conversations/list` | 200，行里带 `channelId`/`avatar`/`tags`/`ticket`/`whatsappId` |
| `POST /api/v3/conversations/count` | 200，`{"count":94}` |
| `POST /api/v1/conversations/getbyconversation/{id}` | 200，`result.items` |
| `POST /api/v1/replies` | 200，`{items:[{id,name,text,media}]}` |
| `GET /api/v1/operators` | 200，74 条 |
| `GET /api/v1/contacts/{id}?ChannelId=` | 200，`firstName`/`fullName`/`phone` |
| `GET /api/v1/tags/{id}` | 200，`result` 是数组 |
| `POST /api/v1/tags/create` | 200，返回**整条会话的新标签列表** |
| `DELETE /api/v1/tags/delete?id=&conversationId=` | 200，紧接着 GET 确认已移除 |
| `POST /api/v3/conversations/search/list` | **`filterChannelIds: []` 返回空数组**；传真实 channelId 才有结果 |
| SignalR `wss://…/100110/chat?clientType=web` | **握手成功**，`{}` 回执后立即收到 `changeOperatorOnlineStatus` |

### 两个由此修掉的问题

1. **搜索形同虚设**：`filterChannelIds` 是过滤器，传空数组匹配不到任何东西——它不是「全部频道」。改成从已加载会话里收集去重的 `channelId`（`knownChannelIds()`），没有 id 时直接走本地过滤，不发这次注定为空的请求。
2. **`avatar` 字段名之前的判断是错的**：它一直在列表行里，只是这批数据全为 `null`。真头像的路是通的，缺的是有值的数据。

### 仍未验证

发文本 / 发文件 / 发语音 / 发模板 / 回应 / 重发 / 工单三件套 / 往上翻历史——都需要一个不会打扰真人的测试会话。

## 38. 设置面板（2026-12-05 晚）

右下角原来的「已连接 · 修改 / 连接 Wati」文字链接换成齿轮按钮，点开是设置面板，三块：语言、主题、Wati 连接。`src/ui/Connect.tsx` 拆成 `WatiConfig.tsx`（只管 token/host/连接），由 `SettingsSheet.tsx` 包一层 chrome。

### 语言

`src/i18n.ts`：一个 `lang` signal + 字典表（`[中文, English]` 元组），`t(key)` 取当前语言，`tf(key, vars)` 填空。硬编码的中文全部换成 key，**demo 数据（模板文案、示例人名）不翻**——那是 fixture，不是界面。

两个地方需要特别处理：

- `Template.tsx` 的 `MEDIA_LABEL` 原本是模块级常量，`t()` 在 import 时就固定了语言。改成 `mediaLabel(kind)` 函数。
- `format.ts` 的 `今天/昨天/周X/M月D日` 全部走 i18n；英文用 `Jan 5` / `Mon` / `2h 14m left`。

### 主题

`themeMode`（`auto` / `light` / `dark`）叠在原来的 `scheme` 上：`applySystemScheme()` 只在 `auto` 时改写 `scheme`，并记住系统值；`setThemeMode()` 立刻切换。面板、列表、气泡、浮层全部读 `palette()`，所以只改一处。

### 配置

`Storage` 存 `watibox.settings`：`{ lang, theme }`。启动时 `loadSettings()` 在读会话之前跑，避免先闪一下默认语言。

### 验收

```
✓ the gear opens settings with language, theme and the Wati config
✓ switching the language redraws the panel
✓ switching the theme repaints the card   ← 断言 panel-card 背景色变成 #191918ff
```

截图：`docs/shots/settings-sheet.png`、`settings-en.png`、`settings-dark.png`。

## 39. 多语言（2026-12-05 深夜）

对齐 Web 端的语言清单：`en`、`es`、`pt`、`zh`（简体）、`zh-Hant`（繁體）、`de`、`id`、`ar`。**默认英文**。

- `src/i18n.ts`：`en` 是基底字典（同时是类型来源），`t(key)` 在所选语言缺 key 时**回退到英文**——部分翻译退化成英文标签，而不是空白。
- `src/locales.ts`：另外 7 种，全部 100+ key 都填了。
- 语言选择器从两个胶囊变成 8 个，自动换行。
- 阿拉伯语：面板根视图 `direction: rtl`，标题在右、关闭按钮在左，其余布局整体镜像。

日期也按语言走：`Heute` / `Hoy` / `今天` / `اليوم`，德语的 `5.12.`、西葡的 `5/12`。

截图：`settings-sheet.png`（英）、`settings-zh.png`（简中）、`settings-ar.png`（阿拉伯，RTL）。

## 40. 菜单栏：一个状态项（2026-12-05 深夜）

两个真问题，一个根因：**状态项不是一个**。

### 图标和头像分家

`Tray`（nsh 的）和头像 strip 是**两个独立的 `NSStatusItem`**，系统按创建顺序排布，中间一旦有别的应用图标进来就被隔开。用户看到的就是「图标和头像不在一起」。

修法：删掉 `Tray`，把图标画进 strip 自己的 `NSView`。`assets/tray.svg` 里的气泡用 `NSBezierPath` 重画（圆角矩形 + 尾巴三角形 + 三个点），用 `labelColor` 跟随菜单栏明暗。

现在一个 item 里从左到右是：**图标 · 5 个头像 · 未读数**。

- 点图标 → 开合面板，不切频道
- 点头像 → 切到那个频道
- 右键任意位置 → TS 侧 `Menu.popup` 弹出「打开收件箱 / 退出」

### 背景色不一致

菜单栏的圆是 Rust 里写死的 `hsl(h 18% 90%)`（浅色值），而面板走 `avatarColors()`——**暗色模式下两边就对不上了**。

修法：颜色不再由 Rust 推导。TS 用 `avatarColorsHex()`（和 `avatarColors()` 共用同一组 HSL 数字，只是转成十六进制），随 spec 一起传过去：

```
unread=3
68e…|154|JK|Josh Kim|#e8eef7|#4f5f6f
```

Rust 只负责解析 `#rrggbb` 并填色。两处颜色**永远同源**，换主题时一起变。

### 没验证到的

原生的菜单栏截图。这台机器区域截图一直报 `could not create image from rect`（屏幕休眠），全屏截图里菜单栏那一条是空的。Rust 编译通过、测试全过、状态项创建不崩，但**像素级效果需要你自己看一眼**。

### 布局调整（图标 → 数字 → 头像）

用户要求顺序是「Tray + 数字 + 头像列表，组之间留小间隔」，之前是「图标 · 头像 · 数字」。

```
PAD(2) ─ 图标(20) ─ GAP(5) ─ 数字(14) ─ GAP(5) ─ 头像… ─ PAD(2)
```

没有未读时数字那一段宽度归零、只留一个 GAP，不会空出一块。

`face_x()` 改成读 `UNREAD_COUNT` 原子量来决定起点，所以宽度、tooltip 矩形、点击命中、抖动都跟着同一个数走。点图标或点数字都开合面板（数字不是频道）。

**一个观察**：这台机器的菜单栏已经出现 `«` 溢出标记（图标太多），我们这条 ~130pt 的 strip 很可能被系统折叠进去了。如果经常看不到，要么把 `MAX_FACES` 降到 3，要么按可用空间自适应——还没做。

### 语言选择器改用 `Select`

第一版是自己拼的「展开列表」——点开后把下面的内容往下推，占布局高度。用户指出这不对。

`nsh/base` **自带 `Select`**：桌面端是弹出层（`placement`/`cover`/`popupStyle`），不占布局；键盘可选（↑↓/Home/End/输入首字母跳转）、点外面关闭、`searchable` 可按需开启。

```tsx
<Select
  value={lang()}
  items={LANGUAGES.map((i) => ({ value: i.id, title: i.label }))}
  onChange={(e) => e.value && void saveSettings({ lang: e.value as Lang })}
  trigger={<View>…当前语言 ▾…</View>}
  popupStyle={{ boxShadow: `0 8px 24px ${p.shadow}` }}
/>
```

`Select` 本身「看起来什么都不是」——触发器和弹出层的样式全由 app 给，所以视觉上和面板其余部分一致。加了 `shadow` 色（浅/深各一档）让弹出层读起来是**浮在上面的**。

主题那三个仍然是胶囊：只有三项，横排本来就够，没有占用高度的问题。

## 41. 连接面板：粘贴没生效时看起来像「会话过期」

现象：从 Web 端复制了新的 `userProfile`，粘进面板，连上去还是 `The session expired — paste a fresh token`。

服务端侧完全正常（实测同一枚 token）：

```
POST https://mt-dev-inbox-server.watiapp.io/100011/api/v3/conversations/list → 200
POST https://mt-dev-inbox.watiapp.io/100011/api/v3/conversations/list        → 405（前端域名没有 API）
POST …/100011/api/v1/accounts/refreshToken（有效 token）                       → 200 + 新 token
POST …/100110/api/v1/accounts/refreshToken（过期 token）                       → 401
```

最后一行是关键：**刷新也需要未过期的 access token**。所以一旦会话真的过期，就永远救不回来，只能重新粘一份新的——Web 端也只在 403（权限）时刷新，不是因为过期。

那么「过期」是怎么出现的？面板的 JSON 输入框会**预填上次保存的会话**。粘贴一旦没落到输入框（长文本、受控 Input），点 Connect 解析的还是旧 profile：旧 tenant + 旧 token → 401 → 刷新 → 401 → `err.expired`。看起来像过期，其实是**送出去的还是老数据**。

### 改了什么

| 改动 | 原因 |
|---|---|
| 输入框**不再预填**，改为一行 `Saved session: 100011 · … · valid until 16:56` | 预填让「粘贴失败」和「重新连接」长得一模一样 |
| 新增 **Paste** 按钮，直接读系统剪贴板（nshm `Clipboard.text()`，`NSPasteboard`） | 绕开输入框，长 JSON 一定进得来 |
| 输入框留空时，Connect 用**已保存的会话**重连 | 想换 token 才粘，不粘就是重连 |
| 失败时错误信息附一行 `100011 · mt-dev-inbox-server.watiapp.io · valid until 16:56` | 一眼看出送出去的是哪个 tenant、哪枚 token |

`Clipboard` 是新的 nshm 模块；非 macOS 平台是空实现（返回空串），仍然可以手动粘贴。

## 42. 频道徽标 · Wati 浅色主题（2026-12-07）

### 顺带修的一个真 bug

`toChannel()` 原来这么写：

```ts
type: row.channelType === "instagram" ? "instagram" : row.channelType === "webchat" ? "webchat" : "whatsapp"
```

但服务端的 `channelType` 是**数字枚举**（见 Web 端 `packages/shared/constants/channelType.ts`）：

| 值 | 平台 | 值 | 平台 |
|---|---|---|---|
| 0 | WhatsApp | 9 | TikTok |
| 1 | Instagram | 11 | Web chat |
| 3 | Messenger | 7 | RCS |

所以真实数据里**每条都是 whatsapp**，字符串比较永远落空。现在按枚举映射，并且优先用 `actualChannelType`——多频道账号（WhatsApp + Instagram）靠它区分真实来源，Web 端 `getActualChannelType()` 就是这么判的。

### 徽标

`ChannelBadge` 画在头像右下角：品牌色圆 + 白色字形 + `surface` 色描边（把徽标从头像里"切"出来）。6 个 SVG 在 `assets/channels/`。

| 平台 | 颜色 |
|---|---|
| WhatsApp | `#25D366` |
| Instagram | `#E1306C` |
| Messenger | `#0084FF` |
| TikTok | `#141416` |
| Web chat | `#23A455` |
| RCS | `#7A5CFA` |

尺寸跟头像走：`max(11, size × 0.38)`，所以 34pt 的列表头像是 13pt、28pt 的堆叠头像是 11pt、聊天头的 24pt 是 11pt。跟未读圆点不冲突——圆点在右上，徽标在右下。

### Wati 风格浅色主题

颜色不再自己调，直接用 Wati 的 tailwind token：

| 语义 | 值 | 来源 |
|---|---|---|
| 画布 | `#EDEFEE` | gray-400 `#F6F7F6` 加深一档，让白色面板浮起来 |
| 面板 | `#FFFFFF` | — |
| 正文 / 次 / 弱 | `#1B1D1C` / `#505451` / `#848A86` | black-100 / gray-100 / gray-600 |
| 分隔线 | `#E7E9E8` | gray-300 |
| 输入底 | `#F6F7F6` | gray-400 |
| 强调 | `#23A455` | green-200（`#2BC666` 白字对比度只有 2.2，按不动） |
| 强调浅底 | `#EBF7F0` | green-500 |
| 发出的气泡 | `#E4F7EC` 配 `#12503A` 字 | 近似 green-500 系 |
| 收到的气泡 | `#F6F7F6` | gray-400 |

深色不动布局，只把强调色换成同一支绿（`#2BC666`），气泡压到 `#1B4B36`——原来的亮绿在暗底上太跳。

输入框补了 `hair` 细边框：`#F6F7F6` 在白底上太淡，没有边框分不出边界。

## 43. 应用图标

`assets/app-icon.png`，1024×1024，由 `tools/icon.py` 画（Pillow，4× 超采样再降采样，圆角和小点才干净）。

设计上刻意跟菜单栏图标同源：**白气泡 + 三个绿点**，底色是 Wati 的绿渐变（`#34D06F` → `#129E4C`），圆角 22.5%（macOS squircle 比例）。

`nsh.json` 里加 `"icon": "assets/app-icon.png"`，`nsh package` 会从这一张生成 `.icns` 以及 Windows/Android 的各档尺寸，不用另外准备多套。

一个小坑：气泡的尾巴如果从圆角处起笔，会和圆角留下一个台阶。现在尾巴起点在 `x=0.435`，并且跟气泡底部重叠 12px，两块形状才连成一体。

## 44. 按频道筛选（2026-12-07）

标签栏上方加了一行**频道圆标**：列表里实际出现的平台才给圆标，顺序固定（WA / IG / MSG / TK / WC / RCS）。

- 点一下 → 只看这个平台；圆标描一圈 `accent` 绿边、其余圆标淡到 55%
- 再点一下，或按左边的 **All** → 取消筛选（All 只在有筛选时出现，平时不占地方）
- 筛选是**本地**的：`visibleChannels()` 在状态过滤之后再按 `type` 过一遍，所以和 All/Mine/Unread/Pending 是交集，切换状态标签不用重新请求
- 圆标行独立成行，不放进状态胶囊那条横向 Scroll：状态胶囊已经占满 392pt，塞一起就得滑才能看到频道

顺带的好处：一眼看出这个收件箱到底接了哪几个平台——只有接了 TikTok 才会有 TikTok 圆标。

测试：`a channel chip narrows the list to that platform`（按 Instagram → 只剩 Meera Nair，再按一次恢复）。截图 `docs/shots/list-channel-filter.png`。

## 45. live 环境连不上：20 秒超时太短（2026-12-07）

现象：`https://live-mt-server.wati.io` + tenant `308155` + 有效 token，报 `signal is aborted without reason`。

先用 curl 直连，同一个请求体：

```
POST https://live-mt-server.wati.io/308155/api/v3/conversations/list  → 200，19.1s
再连续三次：3.5s / 17.6s / 2.0s
```

**答案是 200，只是要 19 秒。** 客户端 `request()` 里写死 `setTimeout(abort, 20_000)`，正好卡在边界上——所以有时候能连、有时候报错，看起来像随机失败。`signal is aborted without reason` 是 `AbortController` 的原始文案，我们还把它直接抛给了用户。

### 改了三处

1. **超时 20s → 45s**（`REQUEST_TIMEOUT`），并且不再裸抛 abort：
   ```ts
   throw new TimeoutError(`${t("err.timeout")} (${Math.round(timeoutMs / 1000)}s)`);
   ```
   八种语言都补了 `err.timeout`（"服务器响应超时"）。

2. **API 域名推导改成通用规则**。之前只认 `-inbox.` 和 `app.`：
   ```
   live-mt.wati.io        → live-mt-server.wati.io      ← 之前推导不出来
   mt-dev-inbox.watiapp.io → mt-dev-inbox-server.watiapp.io
   app.example.com        → api.example.com
   ```
   现在是把第一个 label 加上 `-server`（`app.` 和 `api.` 单独处理）。`src/session.test.ts` 钉住这三个例子。

3. **轮询防重入**。45s 读 + 20s 轮询计时器会叠加，`refreshList()` 加了一个 in-flight 标记，上一轮没回来就跳过这一轮。

### 实测确认

live 行数据里 `channelType: 0` / `actualChannelType: 0`（WhatsApp），和 dev 环境结构一致，所以频道徽标、ticket、`lastMessageDate` 这些映射不用改。

## 46. 语音录不了：打包版的 Info.plist 里没有麦克风用途说明（2026-12-08）

现象：点麦克风，输入框报 `Cannot record: the packaged app needs microphone access`，系统连权限弹窗都不弹。

装上的是 `/Applications/WatiBox.app`，查它的 plist：

```sh
plutil -p /Applications/WatiBox.app/Contents/Info.plist | grep -i mic   # 空
```

TCC 的规矩是**没有 `NSMicrophoneUsageDescription` 就不给问**：`AVAudioRecorder` 的 `record` 直接返回 false，用户在「系统设置 › 隐私与安全性 › 麦克风」里也看不到这个 app。`nsh.json` 之前只写了 `activationPolicy`，所以 `nsh package` 生成的 plist 里只有 14 个基本键。

### 改了三处

1. **用途说明写进 `nsh.json`**，跟着 app 一起打包：

   ```json
   "macos": {
     "activationPolicy": "accessory",
     "infoPlist": { "NSMicrophoneUsageDescription": "WatiBox records voice notes to send in your Wati conversations." },
     "infoPlistStrings": { "zh-Hans": { "NSMicrophoneUsageDescription": "WatiBox 需要录音，以便在 Wati 会话里发送语音消息。" }, … }
   }
   ```

   八种语言各一条（`infoPlistStrings`），弹窗文案跟着系统语言走。

2. **`Voice` 多了 `status()` / `request()`**。之前只有一个 `start(): boolean`，被拒了也不知道是「没问过」「拒了」还是「这个构建根本没有权限」。现在：

   - `status()` → `authorized | undetermined | denied | restricted | unsupported`
   - `request()` → 拉起系统弹窗（`AVCaptureDevice.requestAccessForMediaType:` + `block2` 的 completion handler，答案写回 `status()`）
   - `start()` → 只认 `authorized`，不再对着没权限的状态硬 record

   `unsupported` 是「这个构建没有 `NSMicrophoneUsageDescription`」——`declares_usage()` 读 `NSBundle.mainBundle().infoDictionary` 判断，**dev host 就落在这里**，所以裸 `nsh run` 里点麦克风只会说「这个构建没有麦克风权限」，不会因为无用途说明去调 TCC 把 dev host 打死。

3. **面板的三种提示**（八种语言都补了）：

   | 状态 | 提示 |
   | --- | --- |
   | `undetermined` | 拉起弹窗 →「在系统弹窗里允许麦克风，录音会自动开始」 |
   | `denied` / `restricted` | 「麦克风未开启：去「系统设置 › 隐私与安全性 › 麦克风」打开 WatiBox」 |
   | `unsupported` | 「无法录音：这个构建没有麦克风权限」 |

   轮询：点下去之后 `watchMic()` 每 400ms 读一次 `status()`，用户点「允许」的**下一秒就开始录音**，不用再点第二下；30 秒没结果或者转成 `denied` 就停并换提示。

### 顺带修掉的坑

`AVFAudio` / `AVFoundation` 之前是**靠 WebKit 顺手加载**的——`AnyClass::get("AVAudioRecorder")` 只有在 WebKit 把 AVFAudio 拉进进程时才找得到。现在 `voice.rs` 自己 `dlopen` 这两个 framework（`Once`，只做一次），跟别的模块是否用到 WebKit 无关。

### 本机 `nsh package` 目前构建不出包（与本次改动无关）

想在本地打一个装了新 plist 的包做验收，`nsh package --target macos` 在「build the release runner」这一步失败：

```
error: could not compile `quickjs-jit` (lib)   # can't find crate for `rquickjs_macro`
```

真正的原因不是缺 crate，而是 **produced 的 proc-macro dylib 本身坏了**：

```sh
python3 -c "import ctypes; ctypes.CDLL('target/runner/deps/librustversion-*.dylib')"
# dlopen(...): mis-aligned LINKEDIT string pool, fileOffset=0x0007FB14
```

即 nsh 给 runner 用的链接器在这台机器上产出的 dylib dyld 认不了，于是所有依赖 proc-macro 的 build script 连锁报 `can't find crate for …`。

已确认是环境问题，不是本仓库的改动：

- `git stash` 到 HEAD 再打包，**同样的错**；
- 清空 `target/runner` 重来，**同样的错**；
- 同一个 toolchain 直接 `cargo build --release`（带 `strip=debuginfo` + `lto=fat`）编一个用 `rustversion` 的小 crate，dylib 能正常 `dlopen` —— 所以不是 Rust 也不是 strip/LTO，是 nsh runner 那一步的链接；
- `rustup component add rust-src --toolchain stable` 之前是坏的（残留 `lib/rustlib/src/rust/library/.cargo/config.toml` 和 `manifest-rust-src`），已清掉并装好——这解决的是 nsh 想 build-std 时的组件冲突，但 dylib 损坏仍在。

结论：本地验收走 CI（`.github/workflows/package.yml`，PR 或 tag 上跑），或者把这条链接器的毛病单独修。装到 `/Applications` 的那个包是 10:41 构建的（改前），所以 plist 里还没有用途说明——**重打包装上之后麦克风才会真的弹框**。

## 47. 会话细节：语音播放、图片/文件预览、模板交互（2026-12-08）

会话里的东西以前只是「画出来」，点了没反应。这一轮把「点下去有结果」补齐。

### 字节从哪来

时间线里只给 `media { fileName, mimeType, size }`，没有 URL 也没有 base64；所以新增了一条统一的媒体通道：

| 步骤 | 在哪 |
| --- | --- |
| 下载 | `api.downloadMedia(fileName)` → `GET /api/file/download?fileName=`（带 Bearer），返回 base64 |
| 落盘 | nshm `Files.save(name, base64)` → `~/Library/Caches/com.watibox.app/media/<name>`；`Files.cached(name)` 查、`Files.open(path)`、`Files.reveal(path)`、`Files.external(url)` 交给系统 |
| 缓存 | `src/media.ts`：`ensure(name)` 单飞下载 + 信号发布路径，`uriOf(name)` 给 `Image`/`AudioPlayer` 用 `file:` 形式 |

自己发的文件/语音在发的那一刻就 `remember()` 落盘，所以离线也能点开自己的东西。

### 语音：点一下就能听

`VoiceCard` 从静态图标变成播放器：点 ▶ 播放、再点停，波形按播放进度点亮，时间从 `0:09` 变成 `0:03 / 0:09`。

- 播放器是 `AudioPlayer`（流式），单例：`src/playback.ts` 里同一时刻只留一个，切到另一条自动停掉上一条
- 收到的语音先 `ensure()` 下载再播；自己刚录的直接播缓存
- 长度：服务端给了 `media.duration` 就用，没给等播放器 `load` 后补上
- 放不出来（无音频设备 / 无 `audio` 能力 / 文件坏了）在输入框上方说一句「无法播放这条语音」，不是静默失败

### 图片与文件

- `image`/`sticker` → `ImageBubble` 缩略图（236×168），点开 `Lightbox`：整屏压暗 + `objectFit: contain`，点任意位置关闭
- `document`/`video` → `FileCard`：左键用默认应用打开（PDF 进预览），右键菜单「打开 / 在 Finder 中显示」
- 模板里的头图、轮播卡图同样走 lightbox

### 模板

| 能力 | 行为 |
| --- | --- |
| `URL` 按钮 | 系统浏览器打开（`Files.external`，`javascript:`/`data:` 直接拒） |
| `CALL` 按钮 | `tel:` 交给系统 |
| `COPY_CODE` | 写剪贴板（`b.code` 优先），按钮原地变「已复制 ✓」1.6 秒 |
| `FLOW` / 结账 | 没有 URL 时提示「这个流程只能在 WhatsApp 里完成」；有 URL 就打开 |
| `QUICK_REPLY` | 沿用旧行为：把按钮文案发出去 |
| 轮播卡片 | 每张卡自己的按钮（≤2）现在能点，图可点开 lightbox |
| `products`（目录/多商品） | 行式列表：缩略图 + 名称 + 描述 + 价格，整行可点跳商品页 |
| `order`（订单明细/付款请求） | 单号 + 状态胶囊 + 行项（`×数量`）+ 小计/运费/税/合计 |
| `limitedTimeOffer` | 琥珀色胶囊（时效倒计时留给下一轮，服务端 `expiresAt` 已在模型里） |

数据入口仍是 `live.ts` 的 `toTemplate()`，新增 `products` / `catalogProducts`、`order` / `orderDetails`、`flow`、`limitedTimeOffer` 的防御性提取——字段没有就整块不画，不会报错。

### 演示数据

- 新增 `assets/demo/*.jpg`（Pillow 画的渐变占位图）和 `assets/voice/note.m4a`（`say` 生成的 4.6s 样音）
- Josh 的轮播有了图和卡片按钮；Meera 收到一条目录模板；Rodrigo 收到订单明细（含 FLOW 付款 + COPY_CODE）；Ana 收到限时优惠；Diego 发了张「纸箱」照片，用来验 lightbox

### 测试

`tools/features.test.tsx` 新增 4 条：

- 订单模板渲染单号/行项/合计/状态，`COPY_CODE` 点完出现「Copied ✓」
- 目录模板列出商品与价格
- 点图片打开 lightbox、再点关闭（用 `viewStyle("id:lightbox")` 断言）
- 语音条：无声卡的环境里必须提示「无法播放」，不能假装在播

截图新增 4 张：`template-order.png`、`template-catalog.png`、`template-offer.png`、`lightbox.png`（外加 `chat-photo.png`）。

## 46. 连接不再等那个慢列表（2026-12-08）

用户换了 live token 还是连不上。实测同一个 token：

```
POST /308155/api/v1/accounts/auth/profile   → 200，0.3s      ← token 有效
POST /308155/api/v3/conversations/list      → 18.5s / 16.1s  ← 大多数时候要十几秒
                                             → 60s+ 无响应   ← 偶尔直接挂住
```

`connect()` 原来**第一件事就是拉列表**，列表一旦超过 45 秒，整个连接就失败——但 token 明明是好的。把慢接口放在连接的必经路径上，是设计问题。

### 改法

```ts
// 用 profile 证明会话（0.3 秒），列表放到后台
await withAuth(() => api.getProfile());
liveMode.set(true);
subscribe();
startSignalR(...);
void loadFirstPage();   // 不阻塞连接
```

- `loadFirstPage()` 失败会**重试一次**（超时才重试，401/403 不重试）
- 列表区有加载态：`Loading conversations… the live API can take a minute`
- 真的失败时显示原因 + **Retry** 按钮（`id:list-retry`）
- 轮询会避让首屏：`refreshList()` 在 `listLoading()` 时直接返回，避免首屏 + 轮询同时打两个慢查询

`connect()` 现在返回 `number | null`（`null` = 连上了、列表还在路上），设置面板据此判断是否已完成。

## 47. 加载中状态 · 文本可选中（2026-12-09）

### 加载时不再显示测试数据

`connect()` 之前只把 `liveMode` 置真，**demo 频道还留在列表里**——于是在 live 的十几秒加载期间，面板看起来"已连接"，显示的却是 Ana Duarte 这些编造的会话。上一版加的加载提示又要求 `channels().length === 0`，所以永远不出现。

改法：`auth/profile` 通过之后（会话确实有效）立刻 `replaceChannels([])`，demo 行消失，加载提示才轮得到。清空放在 profile 之后而不是之前：万一 token 不对，至少还留着原来的画面，而不是一片空白。

### 文本选取与复制

`View` 有 `selectable`：一个视图里的文字共享一个选区（`crate::selection`），可以拖选、⌘C。消息气泡加上它：

```tsx
<View
  selectable
  onContextMenu={(e) => openMenu(m, e.pagePosition)}
```

同时右键菜单第一项加了 **Copy text**（整条消息，不用拖选）。两种方式都在：

| 操作 | 结果 |
|---|---|
| 拖选文字 + ⌘C | 只复制选中的片段 |
| 右键 → Copy text | 复制整条消息 |

顺带发现 nsh **自带 `Clipboard`**（`writeText` / `readText` / `hasText` / `writeImage`…），上周自己写的 nshm 剪贴板模块是重复的，已删掉——设置面板的 Paste 按钮也改用 `Clipboard.readText()`，少一层 AppKit 代码。

回归：`quoting a message shows it above the composer` 现在断言 `["Copy text", "Quote", "👍", "❤️", "😄"]`。

## 48. 菜单栏：数字自适应宽度，且不再整条重建（2026-12-09）

两个问题，一个根因：布局把未读数当成**定宽**，又把未读数算进**重建签名**。

### 数字被头像遮住

`UNREAD` 写死 14pt，够放两位数，三位数（120）就压到第一个头像下面。

改成**量出来的**：`set_count()` 创建/改写 label 后 `sizeToFit()`，把宽度存进 `UNREAD_W`，`faces_start()` 和 `width_for()` 都读它。

存的时候踩了个坑：`AtomicU32` 存 `f64::to_bits()` 只保留低 32 位，而 14.0 的低 32 位全是 0 —— 宽度直接变 0。现在按 **0.01pt** 存整数（`(w * 100.0) as u32`），读回来除以 100。

### 数字一变整条动画

`apply()` 的签名是 `format!("u{unread}\n{faces}")`，所以每来一条消息，签名就变，`NSStatusBar::removeStatusItem` + 重新创建 —— 整条 strip 连头像一起闪一下。

现在签名**只含头像**。头像没变时：

```rust
if let Some(strip) = slot.as_mut().filter(|strip| strip.signature == signature) {
    strip.view.set_count(mtm, unread);          // 只改 label 文本
    strip.item.setLength(strip.view.frame().size.width);  // 宽度就地调
    return;
}
```

`set_count()` 内部只做三件事：改 `stringValue`、`sizeToFit`、`relayout()` 重排标签位置。状态项不销毁、不重建，所以没有动画。

### 顺带修的 tooltip

原来每个头像注册一个 tooltip 矩形（`face_x(index)` 起、PITCH 宽）。`face_x` 现在随数字宽度变，这些矩形会失效。改成**整条一个矩形**，在 `stringForToolTip:point:userData:` 里用 `point.x` 反算index：

```rust
let index = ((point.x - faces_start()) / PITCH).floor();
```

### 测试

`menu_faces.rs` 里加了 `#[cfg(test)]`（`nsh test` 会跑 crate 的 `cargo test`）：

- `a_wider_count_pushes_the_faces_right_and_widens_the_item`：8pt → 20pt，断言头像右移、item 变宽 12pt
- `the_count_sits_between_the_glyph_and_the_faces`：钉住 `unread_x` / `faces_start` / `width_for` 的公式

菜单栏的像素效果仍然没有截图验证（这台机器的区域截图受屏幕休眠影响），但布局公式有测试锁住了。

## 49. 往上滚加载历史（2026-12-10）

对齐 Web 端：它按 `filter.lastId`（最早一条的 id）翻页，我们本来就是 `listMessages(channelId, firstId, 30)`，线上是一样的，只是触发方式不同——原来只有顶上一个「更早的消息」按钮。

### 滚动触发

```tsx
<Scroll
  onScroll={(e) => {
    lastOffset = e.offset.y;
    contentHeight = e.contentSize.height;
    if (e.offset.y <= OLDER_THRESHOLD && hasOlder() && !loadingOlder()) { … }
  }}
```

阈值 `OLDER_THRESHOLD = 90`。`loadingOlder` 是新的信号，防止一次滚动连着发好几个请求。

### 位置不跳

往上翻页最容易翻车的地方：新内容插在**上面**，如果不管，正在看的那几行会被推下去。

`Scroll` 没有 `maintainVisibleContentPosition`（那是 `List` 的），所以手动锚定：

```tsx
<View
  onLayout={(e) => {
    const height = e.bounds.size.height;
    if (anchorOffset !== null && height !== anchorHeight) {
      const next = anchorOffset + (height - anchorHeight);
      body?.scrollTo({ y: next, animated: false });   // 补上长出来的高度
      anchorOffset = null;
    }
    contentHeight = height;
  }}
>
```

请求前记下 `anchorOffset`（当前 offset）和 `anchorHeight`（当前内容高度）；内容变高后把 offset 加上差值，视口里的字就留在原地。

### 按钮留着

内容比视口短时滚不动，滚动永远触发不了——所以「更早的消息」按钮保留，只是加载中会换成一行 `Loading earlier messages…`。

### demo 也能翻

`loadOlder()` 的非 live 分支现在会造 3 页假历史（每页 3 条，文案各不相同），`App.open()` 在 demo 下把 `hasOlder` 置真。这样不用连账号也能试滚动。

### 测试

`tools/older.test.tsx`：连开线程 → 连续上滑 → 断言屏幕上文字变多、且出现某一页的文案。滑到顶时 `app.scroll` 会抛「at 0 of 802」，循环里 catch 掉当终止条件。

`texts()` 只返回**屏幕上**的字，所以断言不能写"原来的消息还在"——它们已经滚出视口了。

### 环境备注

本机 nsh 已是 **0.9.0**，crate 还钉在 0.8.1。`nsh test` 会先报 "described by nsh 0.8.1 and this nsh is 0.9.0"，删掉 `.nsh/rust/` + `target/debug/*-describe*` 后正常。web 截图那套（wasm 的 `nsh-testing`）在 0.9.0 下编译不过（E0599），截图这轮没重出。

## 50. 升级 nsh 0.9.0（2026-12-11）

`nsh-core` / `nsh-base` 0.8.1 → 0.9.0，CI 的 `NSH_VERSION` 跟着改成 v0.9.0。

**代码零改动**：`cargo check` 和 `nsh check` 都直接过——0.9.0 的重命名（clipboard / List / NavStack / when / each）在 Rust 侧和 TSX 侧都没碰到我们用的那部分。

验证：

```
✓ 66 tests: 66 passed, 0 failed
✓ tools/mb.test.tsx › menu bar faces stay up（macOS 原生宿主，3m11s）
```

macOS 那条专门跑了一遍：`define_class!`、`NSStatusItem`、`NSPasteboard` 这些 AppKit 调用在 0.9.0 下没变。

### 打包的一个已知坑

0.9.0 会 strip runner 的符号，rustc 因此编出 LINKEDIT 字符串池没对齐的 proc-macro dylib，macOS 27 的 dyld 拒绝加载（表现为 `can't find crate for rustversion`）。CI 的打包步骤加了：

```yaml
- name: Package
  run: CARGO_PROFILE_RUNNER_STRIP=false nsh package --target macos
```

不 strip 的 runner 反而比 0.8.1 strip 过的还小（23.6 MB vs 30.8 MB）。

### 还没好的

`nsh test --target web` 在 0.9.0 下编不过 `nsh-testing`（`&screen::Screen is not an iterator`，E0599）——那是 nsh 自己的测试 crate 在 wasm 目标上的问题。所以 `docs/shots/*.png` 这批网页截图停在 0.8.1 时代，等上游修。

## 51. 历史消息 / 图片 / 链接 / 模板正文（2026-12-11）

三个真 bug，一个模板细节：

| 现象 | 根因 | 修法 |
|---|---|---|
| 会话只显示今天的消息，不往上加载 | 用「消息数 ≥ 40」猜还有没有历史；服务端实际返回的页可能更小（如 12 条），`hasNextPage` 明明给了却被忽略 | 直接用 `hasNextPage` + `lastId` 游标；`moreHistory()` 只在服务端没给标记时才回退到计数 |
| 图片不显示 | 下载键用错了：`media.fileName` 只是显示名，Web 端下载用的是 `media.data`（去前导 `/`） | `fileName = handle?.name ?? media?.fileName`（下载键），`shownName = media?.fileName ?? …`（显示名） |
| 正文里的链接是死文字 | 没做链接识别 | `linkify()` 把 http(s)、`www.`、裸域名切成独立段，渲染成下划线可点链接 |
| 模板头图 / 正文 | 头图把 `mediaHeaderLink` 当 URL 直接喂给 `Image`；正文不解析 WhatsApp 标记 | 头图改走 `ensure`/`uriOf` 媒体缓存（`TemplatePicture`）；`whatsappText()` 解析 `*bold*` / `_italic_` / `~strike~` |

顺带修了一个测试竞态：菜单栏的两个布局测试共享 `UNREAD_W` 静态量，cargo 并行跑会互相踩。合并成一条顺序执行的测试。

## 52. 图片仍不出 / 没有加载更多（2026-12-11 下午）

上一轮改完，实测仍然不对。两个都往「宽容」方向再走一步：

### 加载更多的按钮

原来 `hasOlder` 只在服务端说 `hasNextPage: true` 或「一页拿满」时才为真。服务端一旦不给这个字段、且返回的条数少于我们请求的 40，按钮就永远不出现。

```ts
export function moreHistory(meta, got) {
  if (meta?.hasNextPage !== undefined) return meta.hasNextPage;
  return got > 0;   // 这一页有东西，就当后面还有
}
```

现在：**只要有消息就显示按钮**，直到某一页什么都没带回来才收起来。代价是短会话多点一次空请求，换「永远看得到入口」。

### 图片

下载键现在有两个候选：`media.data`（去前导 `/`）优先，失败再试 `media.fileName`——行数据在两者之间并不一致，Web 端两种都出现过。

`ensure(name, also)` 会依次尝试，并把**失败原因**记下来：

```ts
ensure(fileName, alt)          // 两个键都试
missingReason(fileName)        // "http_404" / "服务器响应超时 (45s)" / …
```

气泡占位现在显示 `媒体不可用 (http_404)` 这样一行，而不是笼统的「不可用」。下次再出问题，一眼能看出是路径不对（404）还是网络（超时）。

模型里加了 `alt`：`LocalMedia.alt` / `FileMeta.alt`，`toMessage` 在两个键不同时把它填上。

## 53. 拿到真实数据后：三个字段级事实（2026-12-11 16:00）

用 live 账号实拉了一条线程（`getbyconversation`，42 条消息，`pageSize: 30`）：

### 1. `type` 有时是数字

```
types: {text: 8, audio: 15, image: 3, 0: 1, 1: 2, 4: 1}
```

`0/1/4` 是 **ticket 事件**的 `type`。而代码里是 `(row.type ?? "").toLowerCase()` —— 数字没有 `toLowerCase`，一条这样的行会让**整页映射抛异常**。现在统一 `String(row.type ?? "")`。

### 2. 媒体路径在 `data/images/…`，下载接口认它

```
GET /api/file/download?fileName=data%2Fimages%2F3d223ca9….jpg → 200 image/jpeg 122KB
GET /api/file/download?fileName=data%2Faudios%2F90538632….opus → 200 audio/ogg 7.4KB
```

这行**没有 `media` 字段**，`data` 就是唯一句柄。上一轮把下载键改成「`data` 优先」是对的。

### 3. `hasNextPage` / `lastId` 在这个环境是 null

```
result: { hasNextPage: null, lastId: null, total: 42, pageSize: 30 }
```

服务端不给分页标记，但 `total: 42 > 30` 说明还有。所以「有消息就显示按钮、空页才收」的乐观策略是必须的，不是可选的。

### 一个会 500 的坑

```
POST getbyconversation  {"lastId": ""}  → 500（空响应）
POST getbyconversation  {"pageSize":30} → 200
POST getbyconversation  {"lastId":"<真实 id>"} → 200（第二页 30 条）
```

`olderCursor() || first.id`（不是 `??`）：服务端若回 `lastId: ""`，`??` 不会回退，就会把空串发出去换成 500。

测试用真实形状钉住：数字 `type` 的 ticket 行不抛错、`data/images/…` 成为图片句柄、前导 `/` 被去掉。

## 54. 消息文本不换行（2026-12-11）

上一轮为了把链接做成可点，我把正文换成了「一行里放多个 `Text`」：

```tsx
<View style={{ flexDirection: "row", flexWrap: "wrap" }}>   {/* 只在段与段之间换行 */}
```

flex 的 `wrap` 是在**子元素之间**换行，单个长段落自己撑开——所以长消息直接越过气泡。而原来的单个 `<Text>` 是会按宽度折行的。

### 修法

没有链接时走单 `Text`（原生折行）：

```tsx
if (segments.every((segment) => !segment.url)) {
  return <Text style={base}>{props.text}</Text>;
}
```

有链接时保留分段行，但每段都加 `flexShrink: 1` + `maxWidth: "100%"`，让长段落收缩到气泡内容宽度再折行。模板正文（WhatsApp 标记）同理：没有 `*_~` 就退化成单 `Text`。

### 为什么测试看高度不看宽度

这个引擎给 `Text` 报的 `layout().width` 是**未折行的固有宽度**（278），即使它其实已经折成 3 行（`height: 55`）。所以断言写成「高度 > 20 行数、右边界不超过面板宽度」，用它来抓「一行到底」的回归。

## 55. 模板消息：卡片滚动、链接与号码可点（2026-12-16）

对照 wati-frontend-app 的模板消息（`RichBroadcastMessageEvent`、`RichBroadcastMessageCarousels`、`TemplateContentPreview`）：

| 前端 | 客户端此前 | 现在 |
| --- | --- | --- |
| 正文/头/尾/卡片文案用 `renderMessageLinks` 把 URL、`www.`、裸域名、邮箱变 `<a target="_blank">` | 只有按钮可点；正文只有 WhatsApp 标记解析，链接/邮箱/电话是死文字 | `linkify()` 增加邮箱和电话（`tel:`），新增 `whatsappLinks()` 同时保留 `*bold*`/`_italic_`/`~strike~`；`TemplateText` 统一渲染头/正文/尾/轮播卡文字/商品名 |
| 轮播卡片左右箭头翻页（`SamplePrevArrow`/`SampleNextArrow`）+ 一次一张 | 只有横向 `Scroll`，触控板可滑，鼠标滚轮/没有箭头不好翻 | 加左右箭头（24pt 圆形，按 132+7 步进、`snapToInterval` 对齐），首尾自动隐藏；滚动偏移同步箭头状态 |
| 目录 / 多商品 `max-height: 280px; overflow-y: auto` | 商品列表无限拉长气泡 | 超过 4 条时 `Scroll maxHeight: 280` |
| CALL 按钮用 `phoneNumber` 拨号 | `tel:` 已有，但缺 `phoneNumber` 且标签本身是号码时点不动 | `hrefOf()` 兜底：标签像号码时也转 `tel:`；轮播卡里的 FLOW 按钮有 url 时跟随 url |
| 段间空格 | 分段渲染后 `Text` 的尾部空格被平台裁掉（`Vejahttps://…`） | `trailingSpaces()` + 下一段 `marginLeft` 保留可见空格（普通气泡同步修） |

测试：`src/live.test.ts` 钉住邮箱/电话/日期价格不误判、`whatsappLinks` 顺序；`tools/template-links.test.tsx` 用真实点击断言 `https://`、`mailto:`、`tel:`、CALL 按钮的跳转地址；`tools/messages.test.tsx` 断言 Josh 轮播箭头首尾显隐和来回翻页（106/106）。

## 56. 录音失败：nsh 的 JS 线程不是主线程（2026-12-16）

症状：点 Voice 显示 “Recording failed (needs microphone access)”，但权限状态是 `authorized`。

原因：`ext/watibox-native/src/voice.rs` 的 `start()` 开头检查了 `MainThreadMarker::new()`；nsh 的 JS 跑在自己的线程上，nshm 方法也在那里调用，于是这个检查必然失败、`start()` 直接返回 false。`AVAudioRecorder` 并不要求主线程。

修法：去掉主线程检查（`status()`/`request()` 本来就能从 JS 线程调用）。用探针 app 在 dev host 实测：`Voice.status()` = `authorized`，`Voice.start()` = `true`，`Voice.stop()` 返回约 90KB 的 m4a（base64）。权限为 `undetermined` 时仍先 `Voice.request()` 弹系统授权框，`watchMic` 轮询到 `authorized` 自动开始录音；拒绝或超时显示去系统设置的提示。

另外：录音中原来只有 “Stop and send”，现在多了一个 “Cancel”（`composer.cancel`，7 种语言）：停止计时、`Voice.cancel()` 丢弃当前录音、不发送；返回上一页也会取消录音并停止权限轮询。
