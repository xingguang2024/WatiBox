// Every string the panel shows, in two languages. Demo fixture content (names,
// template copy) is data, not chrome, and stays as it is.

import { signal } from "nsh";

export type Lang = "zh" | "en";

export const lang = signal<Lang>("zh");

type Entry = readonly [zh: string, en: string];

const DICT = {
  // window chrome
  "app.search": ["搜索会话", "Search chats"],
  "app.noMatch": ["没有匹配的会话", "No chats match"],
  "app.noMatchHint": ["换个名字或号码试试", "Try another name or number"],
  "app.loadMore": ["加载更多", "Load more"],
  "app.demo": ["演示数据 · 未连接 Wati", "Demo data · not connected"],
  "app.settings": ["设置", "Settings"],
  "app.openInbox": ["打开收件箱", "Open inbox"],
  "app.quit": ["退出 WatiBox", "Quit WatiBox"],

  // filters
  "filter.all": ["全部", "All"],
  "filter.mine": ["我的", "Mine"],
  "filter.unassigned": ["未分配", "Unassigned"],
  "filter.unread": ["未读", "Unread"],
  "filter.pending": ["待处理", "Pending"],
  "filter.solved": ["已解决", "Resolved"],

  // list
  "list.empty": ["还没有消息", "No messages yet"],
  "list.you": ["你： ", "You: "],

  // composer
  "composer.placeholder": ["写点什么…", "Write a message…"],
  "composer.hint": ["↵ 发送 · ⇧↵ 换行 · esc 返回", "↵ to send · ⇧↵ newline · esc to go back"],
  "composer.attach": ["附件", "Attach"],
  "composer.quick": ["快捷", "Replies"],
  "composer.template": ["模板", "Template"],
  "composer.voice": ["语音", "Voice"],
  "composer.recording": ["录音", "Rec"],
  "composer.stopSend": ["停止并发送", "Stop and send"],

  // chat
  "chat.drop": ["松手发送", "Drop to send"],
  "chat.older": ["更早的消息", "Earlier messages"],
  "chat.olderFailed": ["更早的消息加载失败", "Could not load earlier messages"],
  "chat.windowClosed": ["24 小时窗口已关闭 · 需发模板消息", "24h window closed · send a template"],
  "chat.quote": ["引用", "Quote"],
  "chat.quoted": ["引用：", "Quoted: "],
  "chat.resend": ["重发", "Resend"],
  "chat.removeReaction": ["移除回应", "Remove reaction"],
  "chat.reactionFailed": ["回应发送失败", "Could not send the reaction"],
  "chat.pickFailed": ["选择文件失败", "Could not pick the file"],
  "chat.unreadable": ["读不到这个文件", "Cannot read that file"],
  "chat.tooBig": ["超过 8MB", "is over 8 MB"],
  "chat.micUnavailable": [
    "无法录音：需要麦克风权限（打包后的 app 才有）",
    "Cannot record: the packaged app needs microphone access",
  ],
  "chat.recordFailed": ["录音失败（需要麦克风权限）", "Recording failed (needs microphone access)"],
  "chat.retry": ["重试", "Retry"],

  // ticket actions
  "actions.title": ["处理会话", "Conversation"],
  "actions.close": ["标记为已解决", "Mark resolved"],
  "actions.pending": ["标记为待处理", "Mark pending"],
  "actions.assign": ["指派给…", "Assign to…"],
  "actions.assignTitle": ["指派给", "Assign to"],
  "actions.unassigned": ["当前未指派", "Unassigned"],
  "actions.assignee": ["当前指派：", "Assigned to: "],
  "actions.tags": ["标签", "Tags"],
  "actions.noTags": ["还没有标签", "No tags yet"],
  "actions.addTag": ["加标签，回车确认", "Add a tag, press return"],
  "actions.noMembers": ["没有可指派的成员", "Nobody to assign"],
  "actions.failed": ["操作失败", "Something went wrong"],
  "actions.membersFailed": ["成员列表加载失败", "Could not load the team"],
  "actions.tagFailed": ["加标签失败", "Could not add the tag"],
  "actions.tagDeleteFailed": ["删除标签失败", "Could not remove the tag"],

  // contact
  "contact.title": ["客户", "Contact"],
  "contact.failed": ["联系人加载失败", "Could not load the contact"],

  // saved replies
  "replies.title": ["快捷回复", "Saved replies"],
  "replies.empty": ["还没有快捷回复", "No saved replies yet"],

  // templates
  "template.title": ["发送模板", "Send a template"],
  "template.search": ["搜索模板名或内容", "Search templates"],
  "template.vars": ["填写变量", "Fill the variables"],
  "template.send": ["发送", "Send"],
  "template.sending": ["发送中…", "Sending…"],
  "template.failed": ["发送失败", "Could not send"],
  "template.loadFailed": ["模板加载失败", "Could not load templates"],
  "template.all": ["全部", "All"],
  "template.marketing": ["营销", "Marketing"],
  "template.utility": ["通知", "Utility"],
  "template.auth": ["验证", "Authentication"],
  "template.other": ["其他", "Other"],
  "template.image": ["图片", "Image"],
  "template.video": ["视频", "Video"],
  "template.document": ["文件", "Document"],
  "template.attachment": ["附件", "Attachment"],

  // settings
  "settings.title": ["设置", "Settings"],
  "settings.language": ["语言", "Language"],
  "settings.theme": ["主题", "Theme"],
  "settings.themeAuto": ["跟随系统", "System"],
  "settings.themeLight": ["明亮", "Light"],
  "settings.themeDark": ["暗黑", "Dark"],
  "settings.wati": ["Wati 连接", "Wati connection"],
  "settings.hintLive": [
    "已连接。改完 token / tenant 后点「重新连接」即可切换。",
    "Connected. Edit the token or tenant and reconnect to switch.",
  ],
  "settings.hintDemo": [
    "在浏览器登录后，把 /api/v1/accounts/auth/profile 的响应整段粘进来（含 token）。",
    "Sign in on the web, then paste the whole /api/v1/accounts/auth/profile response (token included).",
  ],
  "settings.hostLabel": ["API host（只填域名，不要带 /100110）", "API host (the domain only, without /100110)"],
  "settings.disconnect": ["断开", "Disconnect"],
  "settings.cancel": ["取消", "Cancel"],
  "settings.connect": ["连接", "Connect"],
  "settings.reconnect": ["重新连接", "Reconnect"],
  "settings.connecting": ["连接中…", "Connecting…"],
  "settings.connectFailed": ["连接失败", "Could not connect"],
  "settings.noConversations": ["连接成功，但这个账号当前没有会话", "Connected, but this account has no conversations"],
  "settings.httpFailed": ["请求失败（HTTP ", "Request failed (HTTP "],

  // session / transport
  "err.noHost": ["无法推断 API host，请手动填写", "Cannot infer the API host — fill it in"],
  "err.noToken": ["JSON 里没有 token 字段", "That JSON has no token field"],
  "err.noTenant": ["JSON 里没有 tenantId", "That JSON has no tenantId"],
  "err.badJson": ["不是合法的 JSON", "That is not valid JSON"],
  "err.expired": ["会话已过期，请重新导入 token", "The session expired — paste a fresh token"],

  // time
  "time.today": ["今天", "Today"],
  "time.yesterday": ["昨天", "Yesterday"],
  "time.windowClosed": ["窗口已关闭", "Window closed"],
  "time.left": ["剩 ", ""],
  "time.monthDay": ["月", "/"],
  "time.day": ["日", ""],
} as const satisfies Record<string, Entry>;

export type Key = keyof typeof DICT;

/** The string for a key in the current language. */
export function t(key: Key): string {
  const entry: Entry = DICT[key];
  return lang() === "en" ? entry[1] : entry[0];
}

/** `t` with `{name}` placeholders filled in. */
export function tf(key: Key, vars: Record<string, string | number>): string {
  let out = t(key);
  for (const [name, value] of Object.entries(vars)) {
    out = out.replace(`{${name}}`, String(value));
  }
  return out;
}

const WEEKDAYS: Entry[] = [
  ["周日", "Sun"],
  ["周一", "Mon"],
  ["周二", "Tue"],
  ["周三", "Wed"],
  ["周四", "Thu"],
  ["周五", "Fri"],
  ["周六", "Sat"],
];

export function weekday(index: number): string {
  const entry = WEEKDAYS[index] ?? WEEKDAYS[0];
  return lang() === "en" ? entry[1] : entry[0];
}
