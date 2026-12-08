# NSH 0.8.1 能力矩阵（macOS 桌面客户端）

> 配套 [`PRD.md`](./PRD.md) §10。目的：**在写代码前把「能承诺什么」钉死**，避免排期建立在框架做不到的事情上。
> 依据：本机 `nsh 0.8.1` 生成的类型声明（`WatiInbox/.nsh/types/nsh/*.d.ts`，从 Rust 生成，权威）+ `nsh.dev/docs`。

---

## 0. 三条结论

1. **菜单栏应用是官方支持的模式**：`Tray` + `Menu` + `GlobalShortcut` + `activationPolicy: "accessory"` 都在。
2. **协议层够用**：内置 `fetch`、`WebSocket`、`FormData`、`AbortController`、`ReadableStream`。
3. **三块硬缺口**：**本地数据库**（`Storage` 只有 5MB）、**Keychain**、**音视频采集**。三者都必须用 Rust nshm 补，属于「排期项」而不是「实现细节」。

---

## 1. 应用模型

| 能力 | 状态 | 证据 | 对产品的影响 |
| --- | --- | --- | --- |
| 多窗口 | ✅ | `windows()`、`Window.open()`（`desktop.d.ts:620-632, 44`） | Popup + 主窗口 |
| 隐藏标题栏 / 自绘 | ✅ | `titleBar:{style:"hidden"}` + `TitleBar`（`desktop.d.ts:415-469`；`base.d.ts:5509`） | 自绘顶栏 |
| 无边框 / 透明 / 毛玻璃 | ✅ | `frame:"none"`、`transparent`、`backdrop:"popover"`、`macos={{backdrop:…}}` | Hoy 那种毛玻璃质感 |
| 置顶 | ✅ | `level:"floating"` | 悬浮速览窗口（P2） |
| 关闭即隐藏 | ✅ | `closeOnPress:false` + `Application.setQuitMode("explicit")`（`desktop.d.ts:556`） | 托盘常驻 |
| 菜单栏/托盘 | ✅ **单实例** | `Tray.set(TrayOptions)`（`desktop.d.ts:284-315, 661`） | 一排头像做不到；改为单图标 + 弹层 Rail |
| 托盘弹层定位 | ✅ | `TrayClickEvent.bounds`（`desktop.d.ts:265-271`） | Popup 锚定图标下方 |
| 原生菜单 | ✅ | `Menu.setApplicationMenu` / `Menu.popup`（`:241-261`） | 右键菜单、应用菜单 |
| 全局热键 | ✅ | `GlobalShortcut.register()`（`:319-328`） | `⌥Space` 唤起 |
| 开机启动 | ✅ | `setLaunchAtLogin`（`:565-567`） | 默认开 |
| 本地通知 | ⚠️ **仅签名包** | `Notifications.show`（`index.d.ts:408-423`）；未签名/终端里 `permission()` 返回 `unavailable` | 通知 QA 必须用 `nsh package` 产物 |
| Dock 徽标 | ⚠️ 仅常规 App | accessory 模式下无 Dock | 用托盘数字 |
| 深链 / URL scheme | ✅ | `UrlScheme.on("open")`（`index.d.ts:459-471`）+ `nsh.json` `schemes` | 通知点击、OIDC 回跳 |
| 窗口恢复 | ✅ | `restoreBounds`、`on("boundsChange")` | 记住尺寸位置 |

---

## 2. UI 元素

`nsh` 核心：`View / Text / Scroll / Overlay / Image / List / Canvas / WebView / Video / Shader`。
`nsh/base`：约 60 个组件，产品要用的全在：

| 需要 | 组件 | 状态 |
| --- | --- | --- |
| 虚拟列表（会话/消息） | `List`（回收 + 列 + sticky header + 反向） | ✅ |
| 输入框（多行、选区、提交行为） | `Input`（`submitBehavior:"submit"\|"blurAndSubmit"\|"newline"`） | ✅ |
| 弹出层 | `Popover` / `HoverCard` / `Overlay(anchor)` / `Sheet` | ✅ |
| 右键菜单 | `ContextMenu` + `onContextMenu` + `Menu.popup` | ✅ |
| 命令面板 | `Command` | ✅ |
| 分栏 | `SplitView` / `ResizablePanel` / `DockArea` | ✅ |
| 表格/标签/手风琴 | `Table` / `Tabs` / `Accordion` | ✅ |
| 富文本/编辑器 | `RichEditor` / `Editor` / `TextView` / `DiffView` | ⚠️ 够用，但不是 Draft.js 级别 |
| 表情 | `EmojiPicker` | ✅ |
| 媒体 | `Image` / `Video` / `AudioPlayer`（播放） | ✅ |
| 内嵌网页 | `WebView` + `injectJavaScript` / `postMessage` | ✅（可作为语音兜底） |
| 键盘绑定 | `keymap.bind(keystroke, handler, {when:"notEditing"})` | ✅ |
| 文本选择 | `selectable` + `onSelectionChange` | ✅ |
| 拖入文件 | `onFileDrop` / `onFileDragEnter` | ✅ |
| **拖出文件** | 无 draggable / 无 drag source | ❌ |
| 动画 | `createAnimatedValue` / `motion` / `transitionProperty`（UI 线程） | ✅ |

样式：Tailwind class（原生解析，`style` 覆盖 class）、shadcn 令牌、`dark:`、`backdropFilter`、`macos backdrops`、`glassEffect`（仅 macOS 26+）。**设计要按 macOS 14 的 `backdropFilter` 兜底来画，别依赖 Liquid Glass。**

---

## 3. 标准模块

| 能力 | 状态 | 说明 |
| --- | --- | --- |
| HTTP 客户端 | ✅ | 全局 `fetch` + `Request/Response/Headers/FormData/Blob/AbortController/ReadableStream`（`globals.d.ts:566`） |
| WebSocket 客户端 | ✅ | 全局 `WebSocket` + `websocket.d.ts`（可带 `Authorization` 头） |
| 原始 TCP | ✅ | `net.connect`，需 `network.sockets` 白名单，≤32 连接，单次 1MiB |
| HTTP/WS 服务端 | ❌ | 无法监听端口 → 没有本地回调服务 |
| 文件读写 | ✅ | `fs/promises`（读 ≤64MiB、写 ≤8MiB、1024 并发） |
| 文件监听 | ❌ | 无 `watch`/FSEvents → Drop Folder 靠 nshm |
| 键值存储 | ⚠️ | `Storage` ≤ **5MB**，只适合偏好设置 |
| SQLite | ❌ | 无内置 → `rusqlite` nshm |
| Keychain | ❌ | 无内置 → `security-framework` nshm |
| 剪贴板 | ✅ | 文本/HTML（HTML 只写不读）/图片/文件（`readFiles()`） |
| 进程 | ✅ | `spawn`/`run`（桌面端），需 `process.execute` |
| 压缩 / 加密 | ✅ | gzip + `crypto`（hash/hmac/random/uuid/subtle） |
| i18n | ✅ | `nsh/i18n` + `Intl` |
| 自动更新 | ✅ | `nsh/updater`：签名校验、断点续传、安装/退出时安装 |
| 屏幕采集 | ❌ | 无 API（`app.screenshot()` 仅测试） |
| 音频录制 / 麦克风 | ❌ | 只有播放（`AudioPlayer`/`Sound`） |
| 摄像头 | ❌ macOS | `nsh-extra` 的 `Camera` 只在 iOS/Android |
| 语音识别 | ⚠️ 额外 crate | `nsh add nsh-extra --features speech`，macOS 可用 |
| 分享面板 | ⚠️ 额外 crate | `nsh-extra` `Share`，macOS 可用 |
| 定位 | ⚠️ | `nsh-extra` `Location`，macOS 可用（不需要） |
| 推送 | ❌ macOS | 仅 iOS/Android；桌面用本地通知 + WS |

---

## 4. Rust nshm（补缺口的地方）

| 项 | 结论 |
| --- | --- |
| 导出形态 | 组件 `#[component]`、模块 `#[module]`、类 `#[class]`；`registry.register/module/class` |
| 调用语义 | 同步 fn 直接在 TS 调用内返回；`async fn` 返回 Promise；`blocking(…)` 把重活挪出 UI 线程 |
| 数据边界 | 数字/字符串/Option/Vec/`#[derive(JsObject)]` 结构体/`PropEnum`/类实例/TSX 回调；**没有零拷贝字节通道** |
| 三方 crate | 任意 crate；Apple SDK 走 `objc2` 系列「无需额外配置」；`rusqlite` 有官方示例背书 |
| 异步 | NSH 有自己的执行器；重 CPU/IO 用 `blocking`，不要自建 tokio runtime |
| 权限 | 声明在 `nsh.json` 的 `capabilities`；**一旦声明该块，未列出的能力全部被拒** |
| 供应链 | nshm 的 `build.rs` 在构建期运行，且可注入 entitlement / 权限 → `nsh.lock` 必须 review |
| 类型声明 | 构建时生成 `.nsh/types/<crate>.d.ts`，`nsh check` 会拿它检查 TSX |

### 4.1 本项目需要写的 5 个模块（建议一个 crate）

```
ext/watibox-native/src/
├── lib.rs        registry 注册
├── store.rs      rusqlite(WAL) + FTS5 + 迁移 + 批量写
├── secure.rs     Keychain 读写删
├── media.rs      缩略图（64/512）+ 主色提取 + EXIF 清理
├── watch.rs      notify 监听 ~/WatiBox/outbox
└── audio.rs      AVAudioRecorder 录音 + 峰值
```

优先级：`secure`（安全不可妥协）> `store`（体验命脉）> `media`（性能）> `watch`（Drop Folder）> `audio`（可 v1 后置）。

---

## 5. 打包与分发

| 项 | 结论 |
| --- | --- |
| 产物 | `.nsh/out/<Name>.app`（Info.plist + 二进制 + `bundle.nshc` + assets + `app.json`） |
| 架构 | `--arch arm64 \| x86_64 \| universal` |
| 签名 | `--sign "Developer ID Application: …"` → `codesign --options runtime --timestamp` |
| **公证** | **nsh 不做**。CI 自己跑 `ditto` → `notarytool submit --wait` → `stapler staple` → `spctl --assess` |
| MAS | `--format pkg` + `--profile` + `--installer-sign` |
| 最低系统 | macOS 14（`LSMinimumSystemVersion` 可调高） |
| 更新 | `nsh/updater` + 签名 appcast；支持 `installOnQuit` 与灰度通道 |

```jsonc
// nsh.json（示意，字段以 nsh.dev/docs 与 nsh check 为准）
{
  "name": "WatiBox",
  "id": "app.wati.inbox",
  "version": "1.0.0",
  "macos": { "activationPolicy": "accessory" },   // 菜单栏应用，无 Dock
  "schemes": ["wati-inbox"],
  "capabilities": {
    "application": true,                          // 托盘 / 菜单 / 全局热键 / 退出
    "notifications": true,
    "clipboard": true,
    "homeDir": true,
    "openUrl": { "schemes": ["https"] },
    "fs": { "read": ["${dataDir}", "${homeDir}/WatiInbox"], "write": ["${dataDir}", "${homeDir}/WatiInbox"] },
    "network": { "hosts": ["*.wati.io"] },        // 具体 host 按环境补
    "windows": { "kinds": ["normal", "dialog", "panel", "popup"], "max": 4 }
  }
}
```

> ⚠️ `capabilities` 是「白名单」，写漏 = 运行时 `ERR_ACCESS_DENIED`。启动时做一次能力自检并把缺失项写日志。

---

## 6. 开发与测试

| 项 | 结论 |
| --- | --- |
| `nsh check` | TS 类型检查（TS7）+ 对 `ext/` 跑 `cargo check` |
| `nsh test` | 每个测试起独立引擎；`open(entry, {network:{…}})` **默认拒绝未声明的请求**（正好用来锁 API 契约） |
| 交互断言 | `press/type/scroll/drag/dropFiles/screenshot/viewStyle/accessibility` |
| 时间 | `clock` 可手动推进（测 SLA 倒计时、去抖） |
| 网络模拟 | `setNetworkState`（测离线/降级） |
| 热更新 | TSX 改动 HMR 且保留顶层 signal；Rust 改动重启（状态丢失）→ 持久状态放 SQLite/Storage |
| 目标平台 | `nsh run --target macos\|ios\|android\|web\|linux\|windows\|gpui\|tui` |

建议的第一批测试（Phase 0）：

1. 登录 → 列表 → 线程 的冒烟（fixture 响应）
2. `sendMessage` payload 快照（锁字段）
3. 离线 → 发件箱 → 恢复 → 顺序与去重
4. 1000 条消息滚动内存
5. 断线重连（fake 心跳超时）

---

## 7. 一页纸的「能做 / 不能做」

**能承诺**
> 托盘常驻、全局热键、毛玻璃弹层、原生菜单与右键、键盘优先的列表/线程、虚拟滚动、本地 SQLite 缓存与全文搜索、离线发件箱、文件拖入、媒体另存/复制、本地通知（签名包）、语音播放、深链、自动更新、通用二进制。

**不能承诺（或必须换方案）**
> 菜单栏一排头像（只能单图标）、把附件拖出到 Finder、屏幕录制/画中画、摄像头、应用内直接录音（需 nshm）、真正的 Finder 挂载（File Provider）、本地 HTTP 回调服务、安全凭证存储（需 nshm）、大体量本地缓存（需 nshm）。

---

## 8. 待验证（Phase 0 spike 清单）

- [ ] SignalR 握手 + 15s 心跳 + 断线重连在 NSH `WebSocket` 上的真实表现（含 `access_token` query 编码）
- [ ] `Tray` 在 accessory 模式下的点击/右键行为（是否同时触发 `onClick` 与 `menu`）
- [ ] `TrayClickEvent.bounds` 在多显示器/刘海屏下的坐标是否正确
- [ ] `GlobalShortcut` 与系统快捷键冲突的返回值
- [ ] 签名包中 `Notifications.permission()` 是否 `granted`
- [ ] `rusqlite` 在 nshm 里的链接与迁移路径（`${dataDir}` 可写）
- [ ] `security-framework` 读写 Keychain（ad-hoc 签名下的 ACL 行为）
- [ ] `notify` 在 `~/WatiBox` 上的事件去抖与重命名语义
- [x] `AVAudioRecorder` 的 `NSMicrophoneUsageDescription` 注入（`nsh.json` `macos.infoPlist` / `infoPlistStrings`）—— 2026-12-08 接上（见 `docs/MVP.md` 46）
- [x] `AudioPlayer` 在打包版里的 `audio` 能力与 `file:` 源 —— 语音播放（见 `docs/MVP.md` 47），能力由导入自动推导，待打包后实测
- [ ] 2000 行虚拟列表 + 图片混排的帧率
