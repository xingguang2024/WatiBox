// Every string the panel shows, in the languages the web app ships. English is
// the base: a key a locale has not translated yet falls back to it rather than
// showing an empty label. Demo fixture content (names, template copy) is data,
// not chrome, and stays as it is.

import { signal } from "nsh";
import { LOCALES } from "./locales";

export type Lang = "en" | "es" | "pt" | "zh" | "zh-Hant" | "de" | "id" | "ar";

/** The picker order, matching the web app's language list. */
export const LANGUAGES: { id: Lang; label: string }[] = [
  { id: "en", label: "English" },
  { id: "es", label: "Español" },
  { id: "pt", label: "Português" },
  { id: "zh", label: "简体中文" },
  { id: "zh-Hant", label: "繁體中文" },
  { id: "de", label: "Deutsch" },
  { id: "id", label: "Bahasa Indonesia" },
  { id: "ar", label: "العربية" },
];

/** English first: it is the default and the fallback for every other locale. */
export const en = {
  // Wati AI
  "ai.ask": "Ask Wati AI…",
  "ai.new": "New chat",
  "ai.working": "Working…",
  "ai.welcome": "How can I help you today?",
  "ai.login": "Sign in through Settings to use Wati AI.",
  "ai.unavailable": "Couldn’t reach Wati AI. Try again.",
  "ai.denied": "Wati AI is unavailable for this account.",
  "ai.interrupted": "Connection lost before the reply finished.",
  "ai.stopped": "Reply stopped.",
  "ai.stopping": "Stopping…",
  "ai.stopFailed": "Couldn’t confirm the stop. Retry to check.",
  "ai.recovering": "Recovering reply…",
  "ai.changed": "Your account changed. Reopen Wati AI.",
  "ai.pending": "Couldn’t confirm the result. Retry to check.",
  "ai.tool": "Working with a tool…",
  "ai.history": "History",
  "ai.noHistory": "No recent chats.",
  "ai.copy": "Copy",
  "ai.unsupported": "Open Wati AI on the web to view this reply.",
  "ai.expired": "Your session expired. Sign in again.",
  "ai.limit": "You’ve reached your Wati AI usage limit.",

  // window chrome
  "app.search": "Search chats",
  "app.noMatch": "No chats match",
  "app.noMatchHint": "Try another name or number",
  "app.loadMore": "Load more",
  "app.channels": "{n} channels",
  "app.unread": "{n} unread",
  "app.demo": "Demo data · not connected",
  "app.openInbox": "Open inbox",
  "app.quit": "Quit WatiBox",
  "app.crashed": "The panel hit an error",
  "app.restartPanel": "Start again",

  // filters
  "filter.all": "All",
  "filter.mine": "Mine",
  "filter.unassigned": "Unassigned",
  "filter.unread": "Unread",
  "filter.pending": "Pending",
  "filter.solved": "Resolved",

  // list
  "list.empty": "No messages yet",
  "list.loading": "Loading conversations… the live API can take a minute",
  "list.retry": "Retry",
  "list.you": "You: ",

  // composer
  "composer.placeholder": "Write a message…",
  "composer.hint": "↵ to send · ⇧↵ newline · esc to go back",
  "composer.attach": "Attach",
  "composer.quick": "Replies",
  "composer.template": "Template",
  "composer.voice": "Voice",
  "composer.recording": "Rec",
  "composer.stopSend": "Stop and send",
  "composer.cancel": "Cancel",

  // chat
  "chat.drop": "Drop to send",
  "chat.older": "Earlier messages",
  "chat.loadingOlder": "Loading earlier messages…",
  "chat.olderFailed": "Could not load earlier messages",
  "chat.windowClosed": "24h window closed · send a template",
  "chat.quote": "Quote",
  "chat.copy": "Copy text",
  "chat.quoted": "Quoted: ",
  "chat.resend": "Resend",
  "chat.removeReaction": "Remove reaction",
  "chat.reactionFailed": "Could not send the reaction",
  "chat.pickFailed": "Could not pick the file",
  "chat.unreadable": "Cannot read that file",
  "chat.dropTooBig": "That file is {n} MB — the limit for a dropped file is 64 MB",
  "chat.tooBig": "is over 8 MB",
  "chat.micUnavailable": "Cannot record: this build has no microphone access",
  "chat.image": "Photo",
  "chat.mediaUnavailable": "Could not load this file",
  "chat.openFile": "Open",
  "chat.revealFile": "Show in Finder",
  "chat.closePreview": "Click to close",
  "chat.linkFailed": "Could not open the link",
  "chat.flowHint": "This flow opens inside WhatsApp",
  "chat.playFailed": "Could not play this voice note",
  "chat.micAsk": "Allow the microphone in the dialog, then recording starts",
  "chat.micDenied": "Microphone is off — turn WatiBox on in System Settings › Privacy & Security › Microphone",
  "chat.recordFailed": "Recording failed (needs microphone access)",
  "chat.retry": "Retry",
  "chat.locationFailed": "Could not open the map",

  // rows the panel cannot draw as themselves, and the cards they get instead
  "msg.deleted": "This message was deleted",
  "msg.unsupported": "This message type isn't supported here yet",
  "msg.contacts": "Contact",
  "msg.location": "Location",
  "msg.openMap": "Open in Maps",
  "msg.agent": "Agent",
  "msg.note": "Internal note",
  // what a media row is called when the panel has nothing else to show for it
  "msg.image": "Photo",
  "msg.sticker": "Sticker",
  "msg.video": "Video",
  "msg.audio": "Audio",
  "msg.voice": "Voice message",
  "msg.document": "File",
  "msg.template": "Template",

  // ticket actions
  "actions.title": "Conversation",
  "actions.close": "Mark resolved",
  "actions.pending": "Mark pending",
  "actions.assign": "Assign to…",
  "actions.assignTitle": "Assign to",
  "actions.unassigned": "Unassigned",
  "actions.assignee": "Assigned to: ",
  "actions.tags": "Tags",
  "actions.noTags": "No tags yet",
  "actions.addTag": "Add a tag, press return",
  "actions.noMembers": "Nobody to assign",
  "actions.failed": "Something went wrong",
  "actions.membersFailed": "Could not load the team",
  "actions.tagFailed": "Could not add the tag",
  "actions.tagDeleteFailed": "Could not remove the tag",

  // contact
  "contact.title": "Contact",
  "contact.failed": "Could not load the contact",

  // saved replies
  "replies.title": "Saved replies",
  "replies.empty": "No saved replies yet",

  // templates
  "template.title": "Send a template",
  "template.search": "Search templates",
  "template.vars": "Fill the variables",
  "template.sending": "Sending…",
  "template.failed": "Could not send",
  "template.loadFailed": "Could not load templates",
  "template.all": "All",
  "template.marketing": "Marketing",
  "template.utility": "Utility",
  "template.auth": "Authentication",
  "template.other": "Other",
  "template.image": "Image",
  "template.video": "Video",
  "template.document": "Document",
  "template.attachment": "Attachment",
  "template.order": "Order",
  "template.subtotal": "Subtotal",
  "template.shipping": "Shipping",
  "template.tax": "Tax",
  "template.total": "Total",
  "template.copied": "Copied",
  "template.offer": "Limited-time offer",
  "template.ends": "Ends {time}",

  // settings
  "settings.title": "Settings",
  "settings.language": "Language",
  "settings.theme": "Theme",
  "settings.themeAuto": "System",
  "settings.themeLight": "Light",
  "settings.themeDark": "Dark",
  "settings.wati": "Wati connection",
  "settings.hintLive": "Connected. Edit the token or tenant and reconnect to switch.",
  "settings.hintDemo": "Sign in on the web, then paste the whole /api/v1/accounts/auth/profile response (token included).",
  "settings.hostLabel": "API host (the domain only, without /100110)",
  "settings.disconnect": "Disconnect",
  "settings.connect": "Connect",
  "settings.reconnect": "Reconnect",
  "settings.connecting": "Connecting…",
  "settings.connectFailed": "Could not connect",
  "settings.noConversations": "Connected, but this account has no conversations",
  "settings.paste": "Paste",
  "settings.noProfile": "Paste the profile JSON first, or connect with the saved session",
  "settings.savedSession": "Saved session",
  "settings.expired": "expired",
  "settings.validUntil": "valid until",
  "settings.lastRefresh": "Last successful refresh",
  "settings.nextRefresh": "Next refresh (est.)",
  "settings.refreshNetwork": "network error",
  "settings.refreshTransient": "Temporary refresh failure",
  "settings.refreshRejected": "Refresh rejected. Paste a new profile.",
  "settings.refreshStorage": "Could not save the refreshed session",
  "settings.httpFailed": "Request failed (HTTP ",

  // session / transport
  "err.noHost": "Cannot infer the API host — fill it in",
  "err.noToken": "That JSON has no token field",
  "err.noTenant": "That JSON has no tenantId",
  "err.badJson": "That is not valid JSON",
  "err.expired": "The session expired — paste a fresh token",
  "err.timeout": "The server took too long to answer",

  // time
  "time.today": "Today",
  "time.yesterday": "Yesterday",
  "time.windowClosed": "Window closed",
  "time.left": "{n} left",

  // names and errors that used to be literals
  "name.untitled": "Unnamed",
  "msg.voiceLiteral": "Voice note",
  "msg.voiceShort": "Voice",
  "err.fileTooBig": "{name} is {n} MB, over the 8 MB limit",
  "err.reactionFailed": "Could not send the reaction",
  "reply.defaultName": "Reply",
  "reply.demo.hello": "Say hello",
  "reply.demo.shipping": "Shipping time",
  "reply.demo.refund": "Refund policy",
  "operator.demoMe": "Me (demo)",
  "operator.demoLead": "Ravi · lead (demo)",
  "common.loading": "Loading…",
  "contact.noAttributes": "This contact has no custom attributes",
  "template.noVariables": "This template has no variables — send it as is",
  "template.noMatch": "No matching templates",
  "template.notApproved": "Not approved",
  "template.variableCount": "{n} variables",
} as const;

export type Key = keyof typeof en;

/** English by default, like the web app. */
export const lang = signal<Lang>("en");

const WEEKDAYS: Record<Lang, string[]> = {
  en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  es: ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"],
  pt: ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"],
  zh: ["周日", "周一", "周二", "周三", "周四", "周五", "周六"],
  "zh-Hant": ["週日", "週一", "週二", "週三", "週四", "週五", "週六"],
  de: ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"],
  id: ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"],
  ar: ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"],
};

/** Arabic reads right to left; the panel mirrors for it. */
export function isRtl(): boolean {
  return lang() === "ar";
}

/** The string for a key in the current language, falling back to English. */
export function t(key: Key): string {
  const chosen = lang();
  if (chosen === "en") return en[key];
  const local = (LOCALES[chosen] as Partial<Record<Key, string>>)[key];
  return local ?? en[key];
}

/** `t` with `{name}` placeholders filled in. */
export function tf(key: Key, vars: Record<string, string | number>): string {
  let out = t(key);
  for (const [name, value] of Object.entries(vars)) {
    out = out.replace(`{${name}}`, String(value));
  }
  return out;
}

export function weekday(index: number): string {
  const list = WEEKDAYS[lang()] ?? WEEKDAYS.en;
  return list[index] ?? WEEKDAYS.en[index];
}

/** Month names for the `Jan 5` form, per language where it matters. */
export function dateLabel(d: Date): string {
  const chosen = lang();
  if (chosen === "zh") return `${d.getMonth() + 1}月${d.getDate()}日`;
  if (chosen === "zh-Hant") return `${d.getMonth() + 1}月${d.getDate()}日`;
  if (chosen === "de") return `${d.getDate()}.${d.getMonth() + 1}.`;
  if (chosen === "es" || chosen === "pt") return `${d.getDate()}/${d.getMonth() + 1}`;
  return `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()]} ${d.getDate()}`;
}
