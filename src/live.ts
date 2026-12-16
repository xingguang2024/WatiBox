// Bridges Wati's REST payloads into the panel's model, and back: hydrate the
// channel list, open a thread, send a message.
//
// Everything here is defensive about field shapes: the API is an internal UI
// contract (docs/api-map.md), so a missing or renamed field degrades to a
// placeholder instead of throwing.

import { t, tf, type Key } from "./i18n";
import { signal } from "nsh";
import * as api from "./api";
import { AbortedError, TimeoutError, UnauthorizedError } from "./api";
import { log } from "./log";
import {
  appendChannels,
  appendLocal,
  filter,
  backToList,
  channels,
  draft,
  listError,
  listLoading,
  live as liveMode,
  markFailed,
  mergeChannels,
  patchChannel,
  replaceChannels,
  selectedId,
  setMessages,
  settle,
} from "./state";
import { isRefreshDue, type Session } from "./session";
import { demoTemplates, normalizeTemplate, type TemplateSummary } from "./templates";
import { onSignalR, signalrConnected, startSignalR, stopSignalR } from "./signalr";
import type { VoiceTake } from "./voice";
import { remember, uriOf } from "./media";
import { mimeFor } from "./files";
import { CHANNEL_LABEL } from "./types";
import type {
  Channel,
  ChannelType,
  ChatStatus,
  ContactShare,
  LocationShare,
  Message,
  MessageState,
  Quoted,
  Reaction,
  TemplateCard,
  TemplateData,
} from "./types";

const HOUR = 60 * 60_000;

/** What a media row is called when the panel has nothing else to show for it. */
const TYPE_LABEL: Record<string, Key> = {
  image: "msg.image",
  sticker: "msg.sticker",
  video: "msg.video",
  audio: "msg.audio",
  voice: "msg.voice",
  document: "msg.document",
  location: "msg.location",
  contacts: "msg.contacts",
  template: "msg.template",
  broadcast: "msg.template",
};

/**
 * A wire time as epoch milliseconds; undefined when there is nothing to read.
 *
 * Numeric values are seconds before 5138-03-04 and milliseconds after
 * 1973-03-31 — the gap between the two readings (1e11) is far from any date a
 * chat can carry, so the choice is never ambiguous. The old 1e12 line read a
 * millisecond timestamp from before 2001 as seconds and landed in 33,000 AD.
 */
export function toMs(value?: string | number | null): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value === "number") return value < 1e11 ? value * 1000 : value;
  const n = Number(value);
  if (!Number.isNaN(n)) return n < 1e11 ? n * 1000 : n;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? undefined : parsed;
}

function hueOf(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) % 360;
  return h;
}

function toStatus(value?: number | string): ChatStatus {
  if (typeof value === "string") {
    const s = value.toUpperCase();
    if (s === "CLOSED" || s === "SOLVED") return "solved";
    if (s === "PENDING") return "pending";
    return "open";
  }
  if (value === 2) return "solved";
  if (value === 3) return "pending";
  return "open";
}

function toMessageState(value?: number | string): MessageState {
  if (typeof value === "string") {
    const s = value.toUpperCase();
    if (s === "FAILED") return "failed";
    if (s === "SENT") return "sent";
    if (s === "DELIVERED") return "delivered";
    if (s === "READ") return "read";
    return "pending";
  }
  switch (value) {
    case 0:
      return "failed";
    case 1:
      return "sent";
    case 3:
      return "delivered";
    case 4:
      return "read";
    default:
      return "pending";
  }
}

/** Wati's ChannelType enum → what the badge shows. */
const CHANNEL_BY_CODE: Record<number, ChannelType> = {
  0: "whatsapp",
  1: "instagram",
  3: "messenger",
  7: "rcs",
  9: "tiktok",
  11: "webchat",
};

function toChannelType(row: api.ConversationRow): ChannelType {
  // `actualChannelType` wins: a WhatsApp + Instagram account names the real one.
  const code = row.actualChannelType ?? row.channelType;
  if (typeof code === "number" && CHANNEL_BY_CODE[code]) return CHANNEL_BY_CODE[code];
  if (typeof code === "string" && code in CHANNEL_LABEL) return code as ChannelType;
  return "whatsapp";
}

/**
 * The contact's picture when the row carries one. `avatar` is a string on
 * the wire: a URL (a WhatsApp profile picture) or a path on the file server
 * (`data/images/….jpg`, seen live on this tenant) — the first shows as it
 * is, the second downloads through the media cache like an attachment.
 */
function avatarOf(row: api.ConversationRow): { avatarUrl?: string; avatarFile?: string } {
  const handle = mediaHandle(row.avatar) ?? mediaHandle(row.avatarUrl);
  if (!handle) return {};
  return handle.uri ? { avatarUrl: handle.uri } : { avatarFile: handle.name };
}

export function toChannel(row: api.ConversationRow): Channel {
  const id = String(row.id ?? "");
  const name = row.name?.trim() || row.whatsappId || t("name.untitled");
  const lastAt =
    toMs(row.lastMessageDate) ?? toMs(row.lastUpdated) ?? Date.now();
  const incoming = toMs(row.lastIncomingDate);

  const preview: Message = {
    id: `preview_${id}`,
    text: (row.text ?? "").trim() || labelFor(row.type) || "…",

    at: lastAt,
    mine: false,
  };

  return {
    id,
    name,
    handle: row.whatsappId ?? row.displayId ?? "",
    ...avatarOf(row),
    hue: hueOf(name),
    type: toChannelType(row),
    status: toStatus(row.ticket?.status),
    unread: row.unreadCount ?? 0,
    // replyDeadline (epoch seconds) is the server's own 24h-window close.
    windowClosesAt: toMs(row.replyDeadline) ?? (incoming ?? Date.now()) + 24 * HOUR,
    contactId: row.contactId,
    ticketId: row.ticket?.id,
    assigneeName: row.ticket?.assignedName,
    waid: row.whatsappId,
    channelId: row.channelId,
    messages: [preview],
  };
}

export function toMessage(row: api.MessageRow): Message {
  // The timeline sends `timestamp` (seconds) and `owner`; older payloads used
  // `time` / `isOwner`, and ext/v3 uses `created` / `final_text`.
  const at = toMs(row.timestamp) ?? toMs(row.time) ?? toMs(row.created) ?? Date.now();
  const id = String(row.id ?? row.localMessageId ?? `m_${at}`);
  // A ticket event or a private note belongs to neither side of the chat.
  const event = toEventRow(row, id, at);
  if (event) return event;

  const template = toTemplate(row.template, row);
  // A template is a `broadcastMessage` event: it carries no `type` or `owner`
  // (the web inbox always draws it on the right) and its rendered copy is
  // `finalText`, not `text`.
  const broadcast = row.eventType === "broadcastMessage";
  const kind = String(row.type ?? "").toLowerCase();
  const media = row.media ?? undefined;
  // The download key is `data` (the web's handle: `/name` on the server, a URL
  // for a channel's picture); `media.fileName` is only the name it shows, and
  // asking `/api/file/download` for that one 404s.
  const handle = mediaHandle(row.data);
  const fileName = handle?.name ?? media?.fileName;
  const shownName = media?.fileName ?? handle?.name;
  const alt = shownName && shownName !== fileName ? shownName : undefined;
  const uri = handle?.uri;
  const label = labelFor(row.type);
  const fallback = fileName
    ? `${label ?? t("template.attachment")} · ${fileName}`
    : label || t("msg.unsupported");
  const notice = toNotice(kind, row);
  const body =
    (row.text ?? "").trim() ||
    (broadcast ? (row.finalText ?? "").trim() : "") ||
    template?.body?.trim() ||
    (notice === "deleted" ? t("msg.deleted") : notice === "unsupported" ? t("msg.unsupported") : fallback);

  const message: Message = {
    id,
    text: body,
    at,
    mine: broadcast || row.owner === true || row.isOwner === true,
    state: toMessageState(row.statusString ?? row.status),
    kind: "text",
    template,
    // The file endpoints take the server's name, so a card fetches the bytes
    // the first time it is opened; a URL (a channel's picture) shows at once.
    voice: isVoiceKind(kind)
      ? { seconds: media?.duration ?? 0, size: media?.size ?? 0, fileName, uri, alt }
      : undefined,
    image: isImageKind(kind) ? { fileName, uri, alt } : undefined,
    file: isFileKind(kind)
      ? {
          name: shownName ?? row.text?.trim() ?? "attachment",
          size: media?.size ?? 0,
          mime: media?.mimeType ?? mimeFor(fileName ?? ""),
          fileName,
          alt,
        }
      : undefined,
  };

  if (notice) message.notice = notice;
  const contacts = toContacts(kind, row.contacts);
  if (contacts) message.contacts = contacts;
  const location = toLocation(kind, row);
  if (location) message.location = location;
  const reactions = toReactions(row.reactions);
  if (reactions) {
    message.reactions = reactions;
    const own = reactions.find((r) => r.mine);
    if (own) message.reaction = own.emoji;
  }
  const quoted = toQuoted(row.replySourceMessage);
  if (quoted) message.quoted = quoted;
  return message;
}

/**
 * Rows of the timeline that are not a message from either side: a ticket event
 * (`eventType: ticket`, the web's centred status line) and a private note
 * (`eventType: privateNote`, team-only). Drawn as messages they would read as
 * something the customer said.
 */
function toEventRow(row: api.MessageRow, id: string, at: number): Message | undefined {
  if (row.eventType === "ticket") {
    const text = (row.eventDescription ?? "").trim();
    return text ? { id, text, at, mine: false, kind: "event" } : undefined;
  }
  if (row.eventType === "privateNote") {
    // `text` keeps `@op:{id}` tags; `displayText` has the names.
    const text = (row.displayText ?? "").trim() || (row.text ?? "").trim();
    return text
      ? { id, text, at, mine: false, kind: "note", author: str(row.authorName).trim() || undefined }
      : undefined;
  }
  return undefined;
}

/**
 * The web's media handle: a URL or a data URL shows as it is, the rest is the
 * server's name for the bytes (the web strips the leading slash too).
 */
function mediaHandle(data: unknown): { name?: string; uri?: string } | undefined {
  if (typeof data !== "string") return undefined;
  const value = data.trim();
  if (!value) return undefined;
  if (asUri(value)) return { uri: value };
  const name = value.replace(/^\//, "");
  return name ? { name } : undefined;
}

/** The value when it carries a URL scheme (`https:`, `asset:`, `file:`, `data:`). */
function asUri(value: unknown): string | undefined {
  const text = str(value).trim();
  return /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : undefined;
}

/**
 * Types the panel shows as a notice instead of content. The web inbox draws
 * each of them with a piece this panel does not have: `call` and its
 * permission request / reply (MessageCall.tsx: direction, duration, a link
 * into the call log), the `ig_*` shares and mentions (StoryMedia and the
 * account's display id), `tiktok_post_share` (an embed of the post). Their
 * `text` is a post URL or nothing, so a text bubble would not help.
 */
const UNSUPPORTED_TYPES = new Set([
  "call",
  "call_permission_request",
  "call_permission_reply",
  "ig_post_share",
  "ig_reel_share",
  "ig_story_mention",
  "ig_story_reply",
  "ig_ad_share",
  "tiktok_post_share",
  "unsupported",
]);

/** The types the panel draws as themselves; any other row needs text or media to show. */
const DRAWN_TYPES = new Set([
  "text",
  "image",
  "sticker",
  "video",
  "audio",
  "voice",
  "document",
  "template",
  "broadcast",
  "contacts",
  "location",
]);

function toNotice(kind: string, row: api.MessageRow): Message["notice"] {
  if (kind === "deleted" || row.isDeleted === true) return "deleted";
  if (UNSUPPORTED_TYPES.has(kind)) return "unsupported";
  if (DRAWN_TYPES.has(kind)) return undefined;
  // Anything else is "unsupported" unless it has something to show: a
  // commerce row (`order`, `product`, …) whose details the web draws from
  // `orderDetailsViewModel` / `messageProducts`, an RCS template's rich card,
  // an event shape we do not know. Text stays readable as a text bubble.
  const shown =
    (row.text ?? "").trim() ||
    (row.finalText ?? "").trim() ||
    row.template ||
    row.media ||
    row.contacts ||
    row.location ||
    mediaHandle(row.data);
  return shown ? undefined : "unsupported";
}

/** What a row is called when the panel has nothing else to show for it; the notices are translated. */
function labelFor(type?: string): string | undefined {
  const kind = String(type ?? "").toLowerCase();
  if (kind === "deleted") return t("msg.deleted");
  if (kind === "unsupported" || UNSUPPORTED_TYPES.has(kind)) return t("msg.unsupported");
  const key = TYPE_LABEL[kind];
  return key ? t(key) : undefined;
}

/** A voice note (`voice`) or an audio file WhatsApp calls `audio`. */
function isVoiceKind(kind: string): boolean {
  return kind === "voice" || kind === "audio";
}

function isImageKind(kind: string): boolean {
  return kind === "image" || kind === "sticker";
}

function isFileKind(kind: string): boolean {
  return kind === "document" || kind === "video";
}

/**
 * A reaction is stored as a `reaction` row of its own as well (one per
 * send, WebhookService.SendReaction); the emoji is shown on the message it
 * answers, so the row itself would repeat it as a bare bubble.
 */
function isThreadRow(row: api.MessageRow): boolean {
  return String(row.type ?? "").toLowerCase() !== "reaction";
}

/**
 * `contacts[]` is WhatsApp's shape (`WhatsappContacts`): `name.formatted_name`
 * (or `formattedName` from the view model) and `phones[].phone`.
 */
function toContacts(kind: string, raw: unknown): ContactShare[] | undefined {
  if (kind !== "contacts" || !Array.isArray(raw)) return undefined;
  const out: ContactShare[] = [];
  for (const item of raw) {
    const contact = asRecord(item);
    if (!contact) continue;
    const name = asRecord(contact.name);
    const phones = Array.isArray(contact.phones)
      ? contact.phones.map((phone) => str(asRecord(phone)?.phone).trim()).filter(Boolean)
      : [];
    const formatted =
      str(name?.formatted_name).trim() ||
      str(name?.formattedName).trim() ||
      [str(name?.first_name).trim(), str(name?.last_name).trim()].filter(Boolean).join(" ");
    if (!formatted && phones.length === 0) continue;
    out.push({ name: formatted || undefined, phones });
  }
  return out.length > 0 ? out : undefined;
}

/**
 * A shared location. The server keeps `location: { latitude, longitude }` and
 * writes a Google Maps URL into `text`; the timeline view model forwards only
 * the text (`MessageService.ConvertDataField`), so the coordinates are read
 * back out of that URL. A `text` that is not a URL is the place's name.
 */
function toLocation(kind: string, row: api.MessageRow): LocationShare | undefined {
  if (kind !== "location" && !row.location) return undefined;
  const text = (row.text ?? "").trim();
  const raw = row.location;
  const latitude = raw?.latitude == null ? NaN : Number(raw.latitude);
  const longitude = raw?.longitude == null ? NaN : Number(raw.longitude);
  const fromFields = inRange(latitude, longitude) ? { latitude, longitude } : parseLocation(text);
  if (!fromFields) return undefined;
  const address = asUri(text) || parseLocation(text) ? undefined : text || undefined;
  return { ...fromFields, address };
}

/** `lat,lng` out of a maps URL or a bare pair; only called for location rows.
 *
 * A URL is read by its query (`q=`, `query=`, `center=`, the `@lat,lng` of a
 * Google Maps path), never by the first two numbers in it: `?q=Paris&zoom=15,2`
 * is Paris, not a point in the sea off Africa. A plain text is a location only
 * when it is nothing but the pair: "see you at 10,20" is prose, not a place. */
export function parseLocation(text: string): { latitude: number; longitude: number } | undefined {
  const value = text.trim();
  const pair = /^(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)/;

  let raw: string | undefined;
  if (asUri(value)) {
    try {
      const url = new URL(value.replace(/%2C/gi, ","));
      raw =
        url.searchParams.get("q") ??
        url.searchParams.get("query") ??
        url.searchParams.get("center") ??
        /@(-?\d[\d.,-]*)/.exec(url.pathname)?.[1] ??
        /-?\d{1,3}\.\d+\s*,\s*-?\d{1,3}\.\d+/.exec(`${url.pathname}${url.search}`)?.[0];
    } catch {
      raw = undefined;
    }
  } else if (/^\s*-?\d{1,3}(?:\.\d+)?\s*,\s*-?\d{1,3}(?:\.\d+)?\s*$/.test(value)) {
    raw = value;
  }
  if (!raw) return undefined;

  const match = pair.exec(raw);
  if (!match) return undefined;
  const latitude = Number(match[1]);
  const longitude = Number(match[2]);
  return inRange(latitude, longitude) ? { latitude, longitude } : undefined;
}

function inRange(latitude: number, longitude: number): boolean {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180
  );
}

/**
 * `reactions[]: { from, isOwner, emoji, time }`, one entry per reactor (the
 * server keys them by `from`). `from` is the operator's email on the business
 * side (ours is the session's) or the contact's number; an empty emoji is a
 * removal.
 */
function toReactions(raw: unknown): Reaction[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const me = api.currentSession()?.email?.toLowerCase();
  const out: Reaction[] = [];
  for (const item of raw) {
    const reaction = asRecord(item);
    const emoji = str(reaction?.emoji).trim();
    if (!emoji) continue;
    const from = str(reaction?.from);
    out.push({
      emoji,
      operator: reaction?.isOwner === true,
      mine: Boolean(me && from) && from.toLowerCase() === me,
    });
  }
  return out.length > 0 ? out : undefined;
}

/**
 * What a reply answers (`replySourceMessage`, the web's `renderContext`). A
 * deleted source has no text, so it says so; a media source without a
 * caption is named by its type.
 */
function toQuoted(raw: unknown): Quoted | undefined {
  const source = asRecord(raw);
  if (!source) return undefined;
  const type = str(source.type);
  const text =
    String(type ?? "").toLowerCase() === "deleted" || source.isDeleted === true
      ? t("msg.deleted")
      : str(source.text).trim() || str(source.finalText).trim() || labelFor(type) || t("msg.unsupported");
  return {
    author: str(source.operatorName).trim() || undefined,
    text,
    mine: source.owner === true || source.isOwner === true,
  };
}

/** The template payload is an internal shape; keep only what the card draws. */
function toTemplate(raw: unknown, row?: api.MessageRow): TemplateData | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const source = raw as Record<string, unknown>;
  const body = typeof source.body === "string" ? source.body : undefined;
  const header = toTemplateHeader(source.header, row?.mediaHeaderLink);
  const buttons = toTemplateButtons(source.buttons);
  const carousel = Array.isArray(source.carouselCards)
    ? source.carouselCards.map(toTemplateCard).filter((card): card is TemplateCard => card !== undefined)
    : undefined;
  const products = Array.isArray(source.products)
    ? (source.products as TemplateData["products"])
    : Array.isArray(source.catalogProducts)
      ? (source.catalogProducts as TemplateData["products"])
      : undefined;
  const order = isObject(source.order)
    ? (source.order as TemplateData["order"])
    : isObject(source.orderDetails)
      ? (source.orderDetails as TemplateData["order"])
      : undefined;
  // The offer sits on the template; its expiry is the template's own, or the
  // event's when the sender chose a custom one.
  const offer = asRecord(source.limitedTimeOffer);
  const offerText = str(offer?.text).trim() || undefined;
  const expiresAt = offerExpiry(offer, row);
  const limitedTimeOffer = offerText || expiresAt ? { text: offerText, expiresAt } : undefined;

  if (!body && !header && !buttons && !carousel && !products && !order) return undefined;

  return {
    name: typeof source.name === "string" ? source.name : str(source.elementName) || undefined,
    header,
    body,
    footer: typeof source.footer === "string" ? source.footer : undefined,
    buttons,
    carouselCards: carousel,
    products,
    order,
    limitedTimeOffer,
    flow: isObject(source.flow) ? (source.flow as TemplateData["flow"]) : undefined,
  };
}

/** The event's own expiry, when it is set (an unset `DateTime` is year 1). */
/**
 * When the offer ends: the template's own `expirationTime`, or the event's
 * `limitedTimeOfferExpirationTime` when the sender set a custom one (the web's
 * `limitedTimeOfferIsCustom`). `hasExpiration: false` is an offer with no end;
 * an unset .NET DateTime (year 1) is not an expiry either.
 */
function offerExpiry(offer: Record<string, unknown> | undefined, row?: api.MessageRow): number | undefined {
  if (offer?.hasExpiration === false) return undefined;
  const own = timeValue(offer?.expiresAt) ?? timeValue(offer?.expirationTime);
  const raw = row?.limitedTimeOfferIsCustom === true ? row.limitedTimeOfferExpirationTime : (own ?? row?.limitedTimeOfferExpirationTime);
  const at = toMs(raw);
  return at !== undefined && at > 0 ? at : undefined;
}

/** `HeaderMessageTemplateComponentType`: none, text, image, video, document. */
const TEMPLATE_HEADER_BY_CODE: Record<number, string> = { 1: "text", 2: "image", 3: "video", 4: "document" };

/** `HeaderMessageTemplateComponent`: `type` is numeric, `typeString` its name. */
function toTemplateHeader(raw: unknown, mediaHeaderLink?: unknown): TemplateData["header"] | undefined {
  const header = asRecord(raw);
  if (!header) return undefined;
  const code = Number(header.type);
  const typeString =
    str(header.typeString).toLowerCase() ||
    str(header.headerTypeString).toLowerCase() ||
    (Number.isFinite(code) ? TEMPLATE_HEADER_BY_CODE[code] || "" : "");
  // The event's resolved link comes first (the web's `mediaHeaderLink`), then
  // the header's own. A value without a URL scheme is the server's name for
  // the bytes, which the file endpoints take.
  const link = asUri(mediaHeaderLink) ?? asUri(header.link) ?? asUri(header.mediaFromPC);
  const text = str(header.text).trim() || undefined;
  const fileName =
    str(header.fileName).trim() ||
    (link ? undefined : str(header.mediaFromPC).trim() || str(header.link).trim()) ||
    undefined;
  if (!typeString && !link && !text && !fileName) return undefined;
  return {
    type: typeof header.type === "number" || typeof header.type === "string" ? header.type : undefined,
    typeString: typeString || undefined,
    text,
    link,
    fileName,
  };
}

/**
 * `ButtonMessageTemplateComponent`: the subtype is `type` (`quick_reply`,
 * `url`, `call`, `copy_code`, `copy_offer_code`, `flow`, …) and what the
 * button shows and where it goes sit in `parameter`. The template API
 * flattens the same button into `subType` / `text` / `url`, so both are read.
 */
function toTemplateButtons(raw: unknown): TemplateData["buttons"] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: TemplateData["buttons"] = [];
  for (const item of raw) {
    const button = asRecord(item);
    if (!button) continue;
    const parameter = asRecord(button.parameter) ?? {};
    const text = str(button.text).trim() || str(parameter.text).trim();
    if (!text) continue;
    out.push({
      type: typeof button.type === "number" || typeof button.type === "string" ? button.type : undefined,
      subType: str(button.subType) || str(button.type) || undefined,
      text,
      url: str(button.url).trim() || str(parameter.url).trim() || undefined,
      phoneNumber: str(button.phoneNumber).trim() || str(parameter.phoneNumber).trim() || undefined,
      code: str(button.code).trim() || str(parameter.copyOfferCode).trim() || undefined,
      flowId: str(button.flowId).trim() || str(parameter.flowId).trim() || undefined,
    });
  }
  return out.length > 0 ? out : undefined;
}

/** A carousel card is a header, a body and buttons of its own. */
function toTemplateCard(raw: unknown): TemplateCard | undefined {
  const card = asRecord(raw);
  if (!card) return undefined;
  const header = toTemplateHeader(card.header);
  const title = str(card.title).trim() || header?.text || undefined;
  const imageUrl = str(card.imageUrl).trim() || header?.link || undefined;
  const body = str(card.body).trim() || undefined;
  const buttons = toTemplateButtons(card.buttons);
  const products = Array.isArray(card.products) ? (card.products as TemplateData["products"]) : undefined;
  if (!title && !imageUrl && !body && !buttons && !products) return undefined;
  return { title, subtitle: str(card.subtitle).trim() || undefined, imageUrl, body, buttons, products };
}


function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return isObject(value) ? value : undefined;
}

/** A wire value `toMs` takes, or undefined. */
function timeValue(value: unknown): string | number | undefined {
  return typeof value === "string" || typeof value === "number" ? value : undefined;
}

function str(value: unknown): string {
  return typeof value === "string" ? value : typeof value === "number" && Number.isFinite(value) ? String(value) : "";
}

async function withAuth<T>(fn: () => Promise<T>): Promise<T> {
  let first: unknown;
  try {
    await api.ensureFresh();
    return await fn();
  } catch (error) {
    first = error;
  }
  if (!(first instanceof UnauthorizedError)) throw first;

  // One refresh for every request that got the same 401 (api single-flights it).
  const outcome = await api.refreshSession();
  if (outcome === "rejected") {
    // The refresh token itself is dead: the panel goes back to demo data and
    // says why. A transient failure (offline, 5xx) is not that: the retry of
    // `fn` below will say so in its own error, and the session stays.
    api.sessionLost.set(t("err.expired"));
    throw new Error(t("err.expired"));
  }
  if (outcome !== "ok") throw first;
  try {
    return await fn();
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      api.sessionLost.set(t("err.expired"));
      throw new Error(t("err.expired"));
    }
    throw error;
  }
}

/** Events that change what the panel shows; anything else is ignored. */
const LIVE_EVENTS = new Set([
  "sendTextMessage",
  "sendTextMessageBatched",
  "messageFromOperator",
  "updatingConversation",
  "updatingConversationList",
  "updatingOperatorMessageStatus",
  "NewChatNotification",
  "NewChatAssigned",
  "NewChatAssignedTeam",
  "chatUnassignedFromOperator",
  "ChatUnassignedFromTeam",
  "addConvToAssignedToMeList",
  "removeConvFromAssignedToMeList",
  "deleteConversation",
  "blockConversation",
  "TagListUpdated",
  "PrivateNoteCreated",
  "privateNoteCreated",
  // A reaction on the open thread (ours or anyone's): the thread re-reads it.
  "sendReaction",
]);

let refreshTimer: number | undefined;
let unsubscribe: (() => void) | null = null;

/** One refresh per burst: the list always, the open thread when it is named. */
function markDirty(args: unknown[]): void {
  if (refreshTimer !== undefined) return;

  const open = selectedId();
  let touchesOpen = false;
  if (open) {
    try {
      touchesOpen = JSON.stringify(args).includes(open);
    } catch {
      touchesOpen = false;
    }
  }

  refreshTimer = setTimeout(() => {
    refreshTimer = undefined;
    refreshList().catch(() => {});
    if (touchesOpen && open) openThread(open).catch(() => {});
  }, 600);
}

/** The hub refused the token: refresh and reconnect, or end the session. */
async function onAuthLost(): Promise<void> {
  const outcome = await api.refreshSession();
  const session = api.currentSession();
  if (outcome === "ok" && session) {
    startSignalR({ host: session.host, tenantId: session.tenantId, token: session.token }, onAuthLost);
    return;
  }
  if (outcome === "transient") {
    // The IdP did not answer: the session is not over, the hub comes back
    // with the next reconnect attempt (which refreshes again first).
    stopSignalR();
    return;
  }
  // No way back: the same path a REST 401 takes, so the panel does not sit
  // on a dead hub pretending to be connected.
  stopSignalR();
  api.sessionLost.set(t("err.expired"));
}

/**
 * Renews the access token ahead of its expiry, when one is due. Called on a
 * minute tick by the panel (the web app's `useBackgroundTokenRefresh`):
 * waiting for a 401 is too late — by then requests have already failed, and
 * a refresh token rotated by another surface is gone for good.
 */
export async function renewIfDue(): Promise<void> {
  const session = api.currentSession();
  if (!liveMode() || !session || !isRefreshDue(session)) return;
  const outcome = await api.refreshSession();
  if (outcome === "ok") {
    // The hub holds the old token in its URL; re-open it on the new one. A
    // transient failure leaves the working connection alone — its token has
    // not expired yet, which is the point of renewing ahead of time.
    const next = api.currentSession();
    if (next) startSignalR({ host: next.host, tenantId: next.tenantId, token: next.token }, onAuthLost);
  } else if (outcome === "rejected") {
    stopSignalR();
    api.sessionLost.set(t("err.expired"));
  }
}

function subscribe(): void {
  if (unsubscribe) return;
  unsubscribe = onSignalR((target, args) => {
    if (LIVE_EVENTS.has(target)) markDirty(args);
  });
}

/** Loads the first page and switches the panel from demo data to live data. */
/** Everything that belongs to one session, dropped when it starts or ends. */
function resetSessionState(): void {
  hasOlder.set(false);
  listToken.set(null);
  searchHits.set(null);
  searching.set(false);
  quote.set(null);
  replies.set([]);
  tags.set([]);
}

export async function connect(session: Session): Promise<number | null> {
  resetSessionState();
  api.setSession(session);

  // `conversations/list` swings between 2s and over a minute on the live
  // deployment, so the session is proved with `auth/profile` (0.3s) and the
  // list arrives behind it; the panel shows that it is loading.
  try {
    await withAuth(() => api.getProfile());
  } catch (error) {
    log.warn("session", "connect failed", error);
    throw error;
  }

  // The demo rows stand in for a list; once the session is real they have to
  // go, or the panel looks connected while showing made-up conversations.
  replaceChannels([]);

  selectedId.set(null);
  backToList();
  liveMode.set(true);
  subscribe();
  startSignalR({ host: session.host, tenantId: session.tenantId, token: session.token }, onAuthLost);
  log.info("session", "connected", session.tenantId);

  void loadFirstPage();
  return null;
}

/** The first page, retried once: a timeout here is the API being slow, not down. */
export async function loadFirstPage(): Promise<void> {
  listLoading.set(true);
  listError.set("");

  // A newer request (another filter, a reconnect) owns the list now; this one
  // stops writing the moment its number passes.
  const mine = ++listSeq;
  const controller = newListAbort();

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await withAuth(() =>
        api.listConversations(60, undefined, filter(), { signal: controller.signal }),
      );
      if (mine !== listSeq) return;
      const rows = res.conversations ?? res.result ?? [];
      replaceChannels(rows.map(toChannel));
      listToken.set(res.continuationToken ?? null);
      listLoading.set(false);
      return;
    } catch (error) {
      if (error instanceof AbortedError || mine !== listSeq) return;
      const timeout = error instanceof TimeoutError;
      if (!timeout || attempt === 1) {
        listError.set(error instanceof Error ? error.message : String(error));
        listLoading.set(false);
        log.warn("list", "first page failed", error);
        return;
      }
    }
  }
}

/** Guards the poll: a 45s read plus a 20s poll timer would otherwise stack. */
let refreshing = false;

/** Every list-shaped request takes a number; a stale answer is dropped, not shown. */
let listSeq = 0;
let listAbort: AbortController | null = null;

/** A fresh controller for the request about to go out; the one before it is cancelled. */
function newListAbort(): AbortController {
  listAbort?.abort();
  listAbort = new AbortController();
  return listAbort;
}

/** Cancels the list request in flight (the session ended, the filter changed). */
export function cancelList(): void {
  listSeq += 1;
  listAbort?.abort();
  listAbort = null;
}

export async function refreshList(): Promise<void> {
  // The first page has its own retry; a poll while it runs would double the load.
  if (!liveMode() || refreshing || listLoading()) return;
  refreshing = true;
  const mine = ++listSeq;
  const controller = newListAbort();
  try {
    const res = await withAuth(() =>
      api.listConversations(60, undefined, filter(), { signal: controller.signal }),
    );
    if (mine !== listSeq) return;
    const rows = res.conversations ?? res.result ?? [];
    // The server names what it is holding back: an empty page with conversations
    // behind a gate is not "nothing matches". Without that flag an empty page
    // is a real empty page, and the list has to show it.
    if (rows.length === 0 && (res.unavailableConversationCount ?? 0) > 0) return;
    listToken.set(res.continuationToken ?? null);
    mergeChannels(rows.map(toChannel));
    if (listError()) listError.set("");
  } catch (error) {
    if (error instanceof AbortedError) return;
    log.debug("list", "refresh failed", error);
  } finally {
    if (mine === listSeq) refreshing = false;
  }
}

/** Fetches the thread; the endpoint also clears the conversation's unread. */
export async function openThread(channelId: string): Promise<void> {
  if (!liveMode()) return;
  const res = await withAuth(() => api.listMessages(channelId, undefined, 40));
  const payload = res.result;
  const rows = Array.isArray(payload) ? payload : (payload?.items ?? []);
  const meta = Array.isArray(payload) ? {} : (payload ?? {});
  const messages = rows.filter(isThreadRow).map(toMessage).sort((a, b) => a.at - b.at);
  setMessages(channelId, messages);
  patchChannel(channelId, (c) => ({ ...c, unread: 0 }));
  // The server says whether there is another page; guessing from the page size
  // failed whenever it capped the page below what we asked for, and the thread
  // then looked like it had no history at all.
  olderCursor.set(meta.lastId ?? null);
  hasOlder.set(moreHistory(meta, messages.length));
}

export async function sendLive(text: string): Promise<void> {
  const channel = channels().find((c) => c.id === selectedId());
  if (!channel) return;

  const localId = appendLocal(channel.id, text);
  const answering = quote();
  draft.set("");
  clearQuote();

  try {
    const res = await withAuth(() => api.sendText(channel.id, text, localId, answering?.id));
    settle(channel.id, localId, { id: res.result?.id ?? localId, state: "sent" });
  } catch {
    markFailed(channel.id, localId);
  }
}

/** One count request per chip; a gated filter comes back as 0. */
export async function loadCounts(filters: number[]): Promise<Record<number, number>> {
  const entries = await Promise.all(
    filters.map(async (id) => {
      try {
        const res = await withAuth(() => api.countConversations(id));
        return [id, res.count ?? 0] as const;
      } catch {
        return [id, 0] as const;
      }
    }),
  );
  return Object.fromEntries(entries);
}

/** The account's templates, or the demo set before a session is connected. */
export async function loadTemplates(): Promise<TemplateSummary[]> {
  if (!liveMode()) return demoTemplates;

  const res = await withAuth(() => api.listTemplates());
  const rows = res.result ?? res.templates ?? [];
  const templates = rows
    .map(normalizeTemplate)
    .filter((template): template is TemplateSummary => template !== null);

  return templates.length > 0 ? templates : demoTemplates;
}

/** Sends a template and shows it at once, like a normal message. */
export async function sendTemplateWith(
  template: TemplateSummary,
  values: Record<string, string>,
): Promise<void> {
  const channel = channels().find((c) => c.id === selectedId());
  if (!channel) return;

  const localId = `local_${Date.now().toString(36)}`;
  const body = fillTemplateBody(template, values);

  patchChannel(channel.id, (c) => ({
    ...c,
    messages: [
      ...c.messages,
      {
        id: localId,
        text: body,
        at: Date.now(),
        mine: true,
        state: "pending" as const,
        kind: "text" as const,
        template: {
          ...template.template,
          body,
          header: template.template.header
            ? { ...template.template.header, text: template.template.header.text }
            : undefined,
        },
      },
    ],
  }));

  const parameters = Object.entries(values).map(([name, value]) => ({ name, value }));

  try {
    await withAuth(() =>
      api.sendTemplate(
        {
          bsuid: "",
          channelId: channel.channelId ?? null,
          waid: channel.waid ?? "",
          phone_number: channel.waid ?? "",
          contact_id: channel.contactId ?? null,
          template_name: template.id,
          broadcast_name: `${template.id}_${Date.now()}`,
          parameters: JSON.stringify(parameters),
          localMessageId: localId,
        },
        channel.channelId,
      ),
    );
    settle(channel.id, localId, { state: "sent" });
  } catch {
    markFailed(channel.id, localId);
  }
}

function fillTemplateBody(template: TemplateSummary, values: Record<string, string>): string {
  return template.body.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (whole, name: string) => {
    const value = values[name];
    return value && value.trim() ? value : whole;
  });
}

function typeFor(mime: string): "image" | "video" | "audio" | "document" {
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  return "document";
}

/** Sends base64 file bytes inline. 8MB is the practical ceiling for that. */
export async function sendFileData(
  name: string,
  mime: string,
  data: string,
  size: number,
): Promise<void> {
  const channel = channels().find((c) => c.id === selectedId());
  if (!channel) return;
  if (size > 8 * 1024 * 1024) {
    throw new Error(tf("err.fileTooBig", { name, n: (size / 1024 / 1024).toFixed(1) }));
  }

  const localId = `local_${Date.now().toString(36)}`;
  // Keep our own bytes: the card opens them without a round trip.
  const fileName = `${Date.now().toString(36)}-${name}`;
  remember(fileName, data);
  const meta = { name, size, mime, fileName };

  patchChannel(channel.id, (c) => ({
    ...c,
    messages: [
      ...c.messages,
      { id: localId, text: name, at: Date.now(), mine: true, state: "pending" as const, kind: "text" as const, file: meta },
    ],
  }));

  try {
    await withAuth(() =>
      api.sendFile(channel.id, { name, mime, data, size, type: typeFor(mime) }, localId),
    );
    settle(channel.id, localId, { state: "sent" });
  } catch {
    markFailed(channel.id, localId);
  }
}

/** A file picked with the system dialog. */
export async function sendFileWith(file: File, name: string, mime: string): Promise<void> {
  if (file.size > 8 * 1024 * 1024) {
    throw new Error(tf("err.fileTooBig", { name, n: (file.size / 1024 / 1024).toFixed(1) }));
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  await sendFileData(name, mime, Buffer.from(bytes).toString("base64"), file.size);
}

/** Sends a recorded voice note. WhatsApp voice notes are ogg/opus; this is
 * AAC (m4a), so it goes as an audio file until we encode it. */
export async function sendVoice(take: VoiceTake): Promise<void> {
  const channel = channels().find((c) => c.id === selectedId());
  if (!channel) return;

  const localId = `local_${Date.now().toString(36)}`;
  // Keep our own bytes so the note plays back here, not only in WhatsApp.
  const fileName = `voice-note-${Date.now().toString(36)}.m4a`;
  remember(fileName, take.data);
  patchChannel(channel.id, (c) => ({
    ...c,
    messages: [
      ...c.messages,
      {
        id: localId,
        text: t("msg.voiceLiteral"),
        at: Date.now(),
        mine: true,
        state: "pending" as const,
        kind: "text" as const,
        voice: { seconds: take.seconds, size: take.size, uri: uriOf(fileName), fileName },
      },
    ],
  }));

  try {
    await withAuth(() =>
      api.sendFile(
        channel.id,
        { name: "voice-note.m4a", mime: "audio/mp4", data: take.data, size: take.size, type: "audio" },
        localId,
      ),
    );
    settle(channel.id, localId, { state: "sent" });
  } catch {
    markFailed(channel.id, localId);
  }
}

export interface ContactCard {
  name: string;
  phone: string;
  attributes: { label: string; value: string }[];
}

/** The open conversation's contact; in demo it is built from the channel. */
export async function loadContact(): Promise<ContactCard> {
  const channel = channels().find((c) => c.id === selectedId());
  if (!channel) return { name: "", phone: "", attributes: [] };

  if (!liveMode() || !channel.contactId) {
    return {
      name: channel.name,
      phone: channel.handle,
      attributes: [
        { label: "plan", value: "Pro · annual" },
        { label: "city", value: channel.type === "whatsapp" ? "Lisbon" : "—" },
        { label: "language", value: "pt-BR" },
        { label: "channel", value: channel.type },
        { label: "status", value: channel.status },
      ],
    };
  }

  const res = await withAuth(() => api.getContact(channel.contactId!, channel.channelId));
  const row = (res.result ?? {}) as Record<string, unknown>;

  const name =
    [row.firstName, row.lastName].filter((part) => typeof part === "string" && part).join(" ") ||
    String(row.name ?? channel.name);
  const phone = String(row.phone ?? row.wAid ?? channel.waid ?? channel.handle ?? "");

  const raw = Array.isArray(row.customParams) ? (row.customParams as Record<string, unknown>[]) : [];
  const attributes = raw
    .filter((item) => typeof item.name === "string" && item.name)
    .map((item) => ({
      label: String(item.name),
      value: String(item.value ?? item.displayValue ?? ""),
    }));

  return { name, phone, attributes };
}

export interface Operator {
  id: string;
  name: string;
}

/** Members a ticket can go to; the payload is mapped defensively. */
export async function loadOperators(): Promise<Operator[]> {
  if (!liveMode()) {
    return [
      { id: "me", name: t("operator.demoMe") },
      { id: "ops", name: t("operator.demoLead") },
    ];
  }

  const res = await withAuth(() => api.listOperators());
  const rows = (res.result ?? []) as Record<string, unknown>[];
  return rows
    .map((row) => {
      const id = String(row.id ?? row.operatorId ?? row.userId ?? "");
      const name =
        [row.firstName, row.lastName].filter(Boolean).join(" ") ||
        String(row.fullName ?? row.name ?? row.email ?? "");
      return { id, name: name || id };
    })
    .filter((operator) => operator.id.length > 0);
}

/** Closes the open conversation's ticket. */
export async function closeCurrent(): Promise<void> {
  const channel = channels().find((c) => c.id === selectedId());
  if (!channel) return;
  if (!liveMode() || !channel.ticketId) {
    patchChannel(channel.id, (c) => ({ ...c, status: "solved" }));
    return;
  }
  await withAuth(() => api.ticketClose(channel.ticketId!));
  patchChannel(channel.id, (c) => ({ ...c, status: "solved" }));
}

/** Moves the open conversation's ticket to pending. */
export async function pendCurrent(): Promise<void> {
  const channel = channels().find((c) => c.id === selectedId());
  if (!channel) return;
  if (!liveMode() || !channel.ticketId) {
    patchChannel(channel.id, (c) => ({ ...c, status: "pending" }));
    return;
  }
  await withAuth(() => api.ticketPending(channel.ticketId!));
  patchChannel(channel.id, (c) => ({ ...c, status: "pending" }));
}

/** Assigns the open conversation's ticket to a member. */
export async function assignCurrent(agentId: string, name: string): Promise<void> {
  const channel = channels().find((c) => c.id === selectedId());
  if (!channel) return;
  if (!liveMode() || !channel.ticketId) {
    patchChannel(channel.id, (c) => ({ ...c, assigneeName: name }));
    return;
  }
  await withAuth(() => api.assignTicket(channel.ticketId!, agentId));
  patchChannel(channel.id, (c) => ({ ...c, assigneeName: name }));
}

export function disconnect(): void {
  stopSignalR();
  cancelList();
  clearSearch();
  resetSessionState();
  api.setSession(null);
  liveMode.set(false);
  selectedId.set(null);
  backToList();
  log.info("session", "disconnected");
}

// ---- pages ---------------------------------------------------------------

/** Whether the open thread has messages older than the ones we hold. */
export const hasOlder = signal(false);

/**
 * Whether another page is behind the one just read. The server's own flag wins;
 * without one, a page that brought anything means there may be more, and only
 * an empty page ends it. Guessing from the page size hid the button entirely
 * whenever the server capped the page below what we asked for.
 */
export function moreHistory(meta: { hasNextPage?: boolean } | undefined, got: number): boolean {
  if (meta?.hasNextPage !== undefined) return meta.hasNextPage;
  return got > 0;
}
/** The server's own cursor for the page above: guessing it from the oldest
 * message breaks when the thread holds rows we filter out (tickets, notes). */
export const olderCursor = signal<string | null>(null);
/** A page of history is on its way: the thread shows it and ignores scroll. */
export const loadingOlder = signal(false);
/** The list's next page, when the server gave us one. */
export const listToken = signal<string | null>(null);
/** How many rows a page of history asks for. */
const OLDER_PAGE = 30;

/** Prepends the next page of the open thread. */
export async function loadOlder(): Promise<void> {
  if (loadingOlder()) return;
  const channel = channels().find((c) => c.id === selectedId());
  if (!channel) return;
  if (!liveMode()) {
    // Demo: a few pages of earlier messages, so the scroll can be tried out.
    const page = Math.floor(channel.messages.filter((m) => m.id.startsWith("older_")).length / 3) + 1;
    if (page > 3) {
      hasOlder.set(false);
      return;
    }
    const first = channel.messages[0];
    const words = [
      "Claro, pode mandar por aqui.",
      "Já resolvi, obrigado!",
      "Qualquer coisa estou por aqui.",
    ][page - 1];
    const older = [0, 1, 2].map((index) => ({
      id: `older_${page}_${index}`,
      text: words,
      at: (first?.at ?? Date.now()) - (index + 1) * HOUR,
      mine: false,
      kind: "text" as const,
    }));
    patchChannel(channel.id, (c) => ({ ...c, messages: [...older, ...c.messages] }));
    hasOlder.set(page < 3);
    return;
  }

  const first = channel.messages.find((m) => !m.id.startsWith("preview_") && !m.id.startsWith("local_"));
  if (!first) {
    hasOlder.set(false);
    return;
  }

  loadingOlder.set(true);
  try {
    const res = await withAuth(() => api.listMessages(channel.id, olderCursor() ?? first.id, OLDER_PAGE));
    const payload = res.result;
    const rows = Array.isArray(payload) ? payload : (payload?.items ?? []);
    const meta = Array.isArray(payload) ? {} : (payload ?? {});
    const older = rows.filter(isThreadRow).map(toMessage).filter((m) => !channel.messages.some((c) => c.id === m.id));
    // The same rule the first page uses: the server's flag when it sends one,
    // "did anything come" when it does not.
    olderCursor.set(meta.lastId ?? null);
    hasOlder.set(moreHistory(meta, older.length));

    if (older.length > 0) {
      patchChannel(channel.id, (c) => ({
        ...c,
        messages: [...older.sort((a, b) => a.at - b.at), ...c.messages],
      }));
    }
  } catch (error) {
    log.debug("thread", "older page failed", error);
    throw error;
  } finally {
    loadingOlder.set(false);
  }
}

/** Appends the list's next page. */
export async function loadMoreList(): Promise<void> {
  const token = listToken();
  if (!liveMode() || !token) return;
  const mine = listSeq;
  try {
    const res = await withAuth(() =>
      api.listConversations(60, token, filter(), { signal: listAbort?.signal ?? null }),
    );
    // The filter changed under the request: page two belongs to a list nobody sees.
    if (mine !== listSeq) return;
    const rows = res.conversations ?? res.result ?? [];
    listToken.set(res.continuationToken ?? null);
    // Not `mergeChannels`: that replaces the list, which would drop page one.
    if (rows.length > 0) appendChannels(rows.map(toChannel));
  } catch (error) {
    if (error instanceof AbortedError) return;
    log.debug("list", "load more failed", error);
    throw error;
  }
}

// ---- search --------------------------------------------------------------

/** Non-null once a search ran: the hits to show instead of the list. */
export const searchHits = signal<Channel[] | null>(null);
export const searching = signal(false);
const needle = (q: string) => q.trim().toLowerCase();

/** The channels the loaded conversations belong to — search filters by them. */
export function knownChannelIds(): string[] {
  const ids = new Set<string>();
  for (const channel of channels()) {
    if (channel.channelId) ids.add(channel.channelId);
  }
  return [...ids];
}

/** Server search, with a local filter as the fallback.
 *
 * Debounced: one round trip per pause in typing, not one per key. */
const SEARCH_DEBOUNCE = 200;
let searchTimer: number | undefined;
let searchSeq = 0;
let searchAbort: AbortController | null = null;

export function runSearch(query: string): void {
  if (searchTimer !== undefined) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    searchTimer = undefined;
    void searchNow(query);
  }, SEARCH_DEBOUNCE);
}

async function searchNow(query: string): Promise<void> {
  const q = needle(query);
  if (!q) {
    searchHits.set(null);
    return;
  }

  const local = () =>
    channels().filter(
      (c) => c.name.toLowerCase().includes(q) || (c.handle ?? "").toLowerCase().includes(q),
    );

  if (!liveMode()) {
    searchHits.set(local());
    return;
  }

  // Without channel ids the server returns nothing at all, so skip the round trip.
  const channelIds = knownChannelIds();
  if (channelIds.length === 0) {
    searchHits.set(local());
    return;
  }

  const mine = ++searchSeq;
  searchAbort?.abort();
  const controller = new AbortController();
  searchAbort = controller;

  searching.set(true);
  try {
    const res = await withAuth(() =>
      api.searchConversations(q, filter(), channelIds, undefined, { signal: controller.signal }),
    );
    if (mine !== searchSeq) return;
    const rows = res.conversations ?? res.result ?? [];
    searchHits.set(rows.length > 0 ? rows.map(toChannel) : local());
  } catch (error) {
    if (error instanceof AbortedError || mine !== searchSeq) return;
    log.debug("search", "server search failed, showing local hits", error);
    searchHits.set(local());
  } finally {
    if (mine === searchSeq) searching.set(false);
  }
}

export function clearSearch(): void {
  if (searchTimer !== undefined) {
    clearTimeout(searchTimer);
    searchTimer = undefined;
  }
  searchSeq += 1;
  searchAbort?.abort();
  searchAbort = null;
  searching.set(false);
  searchHits.set(null);
}

// ---- quote / reaction / resend -------------------------------------------

/** The message the composer is answering, if any. */
export const quote = signal<{ id: string; text: string } | null>(null);

export function quoteMessage(message: Message): void {
  quote.set({ id: message.id, text: message.text });
}

export function clearQuote(): void {
  quote.set(null);
}

/** Sends (or clears, with "") our reaction on a message. */
export async function reactTo(messageId: string, emoji: string): Promise<void> {
  const channel = channels().find((c) => c.id === selectedId());
  if (!channel) return;

  const apply = (value: string): void =>
    patchChannel(channel.id, (c) => ({
      ...c,
      messages: c.messages.map((m) => {
        if (m.id !== messageId) return m;
        // Ours is replaced (the server keys reactions by `from`); the rest stay.
        const others = (m.reactions ?? []).filter((r) => !r.mine);
        const reactions = value ? [...others, { emoji: value, operator: true, mine: true }] : others;
        return { ...m, reaction: value || undefined, reactions: reactions.length > 0 ? reactions : undefined };
      }),
    }));

  if (!liveMode()) {
    apply(emoji);
    return;
  }

  try {
    await withAuth(() =>
      api.sendReaction(
        {
          emoji,
          messageId,
          conversationId: channel.id,
          waId: channel.waid ?? null,
          from: null,
        },
        channel.channelId ?? null,
      ),
    );
    apply(emoji);
  } catch {
    throw new Error(t("err.reactionFailed"));
  }
}

/** Asks the server to send a failed message again. */
export async function resendMessage(message: Message): Promise<void> {
  const channel = channels().find((c) => c.id === selectedId());
  if (!channel) return;

  patchChannel(channel.id, (c) => ({
    ...c,
    messages: c.messages.map((m) => (m.id === message.id ? { ...m, state: "pending" as const } : m)),
  }));

  try {
    if (liveMode()) await withAuth(() => api.resendMessage(message.id));
    settle(channel.id, message.id, { state: "sent" });
  } catch {
    markFailed(channel.id, message.id);
  }
}

// ---- saved replies -------------------------------------------------------

export interface SavedReply {
  id: string;
  name: string;
  text: string;
}

export const replies = signal([] as SavedReply[]);

/** Built per call: the names are chrome, in the language shown now. */
function demoReplies(): SavedReply[] {
  return [
    { id: "r1", name: t("reply.demo.hello"), text: "Hi! Thanks for reaching out — how can I help today?" },
    { id: "r2", name: t("reply.demo.shipping"), text: "Your order ships within 2 business days, tracking lands in your inbox." },
    { id: "r3", name: t("reply.demo.refund"), text: "We refund within 30 days of delivery, as long as the tags are still on." },
  ];
}

function asReply(row: Record<string, unknown>): SavedReply | null {
  const text = String(row.text ?? row.message ?? row.body ?? row.content ?? "").trim();
  if (!text) return null;
  return {
    id: String(row.id ?? row.replyId ?? text.slice(0, 24)),
    name: String(row.name ?? row.title ?? row.shortcut ?? t("reply.defaultName")),
    text,
  };
}

export async function loadReplies(): Promise<void> {
  if (!liveMode()) {
    replies.set(demoReplies());
    return;
  }
  try {
    const res = await withAuth(() => api.listReplies());
    const payload = res.result ?? res.replies ?? [];
    const rows = (Array.isArray(payload) ? payload : ((payload as { items?: unknown[] })?.items ?? [])) as Record<
      string,
      unknown
    >[];
    replies.set(rows.map(asReply).filter((r): r is SavedReply => r !== null));
  } catch {
    replies.set([]);
  }
}

// ---- tags ----------------------------------------------------------------

export interface Tag {
  id: string;
  name: string;
}

export const tags = signal([] as Tag[]);

function asTag(row: Record<string, unknown>): Tag | null {
  const name = String(row.name ?? row.tagName ?? "").trim();
  if (!name) return null;
  return { id: String(row.id ?? row.tagId ?? name), name };
}

export async function loadTags(): Promise<void> {
  const channel = channels().find((c) => c.id === selectedId());
  if (!channel || !liveMode()) {
    tags.set([]);
    return;
  }
  try {
    const res = await withAuth(() => api.conversationTags(channel.id));
    const payload = (res.result ?? res.tags ?? []) as unknown;
    const rows = (Array.isArray(payload) ? payload : ((payload as { items?: unknown[] })?.items ?? [])) as Record<
      string,
      unknown
    >[];
    tags.set(rows.map(asTag).filter((t): t is Tag => t !== null));
  } catch {
    tags.set([]);
  }
}

export async function addTag(name: string): Promise<void> {
  const channel = channels().find((c) => c.id === selectedId());
  const clean = name.trim();
  if (!channel || !clean) return;
  if (liveMode()) await withAuth(() => api.createTag(clean, channel.id));
  if (!tags().some((t: Tag) => t.name.toLowerCase() === clean.toLowerCase())) {
    tags.set([...tags(), { id: clean, name: clean }]);
  }
  if (liveMode()) await loadTags();
}

export async function removeTag(tag: Tag): Promise<void> {
  const channel = channels().find((c) => c.id === selectedId());
  if (!channel) return;
  if (liveMode()) await withAuth(() => api.deleteTag(tag.id, channel.id));
  tags.set(tags().filter((t: Tag) => t.id !== tag.id));
}
