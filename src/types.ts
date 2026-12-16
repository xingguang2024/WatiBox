// The shapes the panel renders. A subset of Wati's ConversationViewModel and
// Message, named the way the client talks about them (a Wati conversation is a
// Hoy-style "channel" here).

export type ChannelType = "whatsapp" | "instagram" | "messenger" | "tiktok" | "webchat" | "rcs";
export type ChatStatus = "open" | "pending" | "solved";
export type MessageState = "pending" | "sent" | "delivered" | "read" | "failed";

export interface Message {
  id: string;
  text: string;
  at: number;
  /** Sent by us (an agent), so it renders on the right. */
  mine: boolean;
  state?: MessageState;
  kind?: "text" | "note" | "event";
  /** A WhatsApp template (Wati's flattened shape), rendered as a card. */
  template?: TemplateData;
  /** An attachment, rendered as a file card. */
  file?: FileMeta;
  /** An incoming or sent picture, rendered as a thumbnail. */
  image?: ImageMeta;
  /** A voice note: seconds and size, rendered as a player bar. */
  voice?: VoiceMeta;
  /** Our own reaction on this message (one emoji): optimistic, or ours out of `reactions`. */
  reaction?: string;
  /** Everyone's reactions as the server lists them (ours included). */
  reactions?: Reaction[];
  /** What this message quotes, when it answers another one. */
  quoted?: Quoted;
  /** Shared contacts (`type: contacts`), one block each. */
  contacts?: ContactShare[];
  /** A shared location (`type: location`). */
  location?: LocationShare;
  /** A row the panel shows in place of content it cannot draw. */
  notice?: "deleted" | "unsupported";
  /** Who wrote an internal note (`kind: note`), when the server names them. */
  author?: string;
}

export interface Reaction {
  emoji: string;
  /** From the business side (an agent), not the customer. */
  operator: boolean;
  /** Ours: the server's `from` is the signed-in email. */
  mine: boolean;
}

export interface Quoted {
  /** Who wrote it, when the server names them; the panel fills in the side otherwise. */
  author?: string;
  text: string;
  /** The quoted message came from the business side. */
  mine?: boolean;
}

export interface ContactShare {
  name?: string;
  phones: string[];
}

export interface LocationShare {
  latitude: number;
  longitude: number;
  /** The place's name, when the server sent one rather than a maps URL. */
  address?: string;
}

export interface FileMeta {
  name: string;
  size: number;
  /** `image/png`, `application/pdf`, … */
  mime: string;
  /** The server's handle for the bytes (`media.fileName`), when it differs. */
  fileName?: string;
  /** The other name the same bytes answer to, as `LocalMedia.alt`. */
  alt?: string;
}

/** Bytes that live somewhere: a bundled sample, a cached path, or a name to fetch. */
export interface LocalMedia {
  /** A bundled asset's URL or a `file:` one, when the bytes are already here. */
  uri?: string;
  /** The server's name for them (`media.fileName`), for the file endpoints. */
  fileName?: string;
  /** The other name the same bytes answer to (`data` or `media.fileName`):
   * rows disagree about which one the download endpoint takes. */
  alt?: string;
}

export type ImageMeta = LocalMedia;

export interface VoiceMeta extends LocalMedia {
  seconds: number;
  size: number;
}

/** Where a template's header media lives. */
export interface TemplateHeader {
  /** `HeaderMessageTemplateComponentType`: 1 text, 2 image, 3 video, 4 document. */
  type?: number | string;
  /** "image" | "video" | "document" | "text" */
  typeString?: string;
  text?: string;
  /** Resolved media URL, when the server sent one. */
  link?: string;
  fileName?: string;
}

export interface TemplateButton {
  type?: number | string;
  /** Wati's sub types: QUICK_REPLY, URL, CALL, COPY_CODE, FLOW, … */
  subType?: string;
  text: string;
  url?: string;
  phoneNumber?: string;
  /** A `COPY_CODE` button's payload: what the clipboard takes. */
  /** A `COPY_CODE` / `COPY_OFFER_CODE` button's payload: what the clipboard takes. */
  code?: string;
  /** A `FLOW` button's flow, when the server names it. */
  flowId?: string;
}

export interface TemplateCard {
  title?: string;
  subtitle?: string;
  imageUrl?: string;
  buttons?: TemplateButton[];
  /** The card's own body text (`CarouselMessageTemplateComponent.body`). */
  body?: string;
  /** A catalog card: the products it lists. */
  products?: TemplateProduct[];
}

/** One item of a catalog or a multi-product template. */
export interface TemplateProduct {
  name: string;
  /** Already formatted by the server (`$18.00`), or a number we format. */
  price?: string;
  currency?: string;
  imageUrl?: string;
  description?: string;
  url?: string;
  /** Meta's catalog id, when the server sends one. */
  retailerId?: string;
}

/** One line of an order-details template. */
export interface TemplateOrderLine {
  name: string;
  quantity?: number;
  price?: string;
  imageUrl?: string;
}

/** Wati's order / order-details payload. */
export interface TemplateOrder {
  orderNumber?: string;
  status?: string;
  items?: TemplateOrderLine[];
  subtotal?: string;
  shipping?: string;
  tax?: string;
  total?: string;
  currency?: string;
  trackingUrl?: string;
  /** `PAYMENT_REQUEST`, `ORDER_DETAILS`, `ORDER_STATUS`, … */
  kind?: string;
}

/** A checkout / flow button that opens a WhatsApp Flow for payment. */
export interface TemplateFlow {
  name?: string;
  cta?: string;
  url?: string;
}

/** Wati flattens Meta's `components[]` into this (`packages/shared/types/template.ts`). */
export interface TemplateData {
  name?: string;
  header?: TemplateHeader;
  body?: string;
  footer?: string;
  buttons?: TemplateButton[];
  carouselCards?: TemplateCard[];
  limitedTimeOffer?: { text?: string; expiresAt?: number };
  /** A catalog / multi-product template's items. */
  products?: TemplateProduct[];
  /** An order, order-details or payment-request template. */
  order?: TemplateOrder;
  /** The flow behind a checkout button, when the server names it. */
  flow?: TemplateFlow;
}

export interface Channel {
  id: string;
  name: string;
  /** The phone number or handle under the name. */
  handle: string;
  /** The contact's picture, when the server sends one (`avatar`). A URL
   * shows as it is; a server file name (`data/images/….jpg`) downloads
   * through the media cache like any other attachment. Otherwise the
   * panel falls back to the initialled tint. */
  avatarUrl?: string;
  avatarFile?: string;
  /** Hue (0-360) for the avatar and the face colour. */
  hue: number;
  type: ChannelType;
  status: ChatStatus;
  unread: number;
  /** When WhatsApp's 24h customer-service window closes. */
  windowClosesAt: number;
  /** What a template send needs (`createNewMessageByIdentifier`). */
  contactId?: string;
  waid?: string;
  channelId?: string;
  /** The ticket behind the conversation: assign / close / pending all take it. */
  ticketId?: string;
  assigneeName?: string;
  messages: Message[];
}

export const CHANNEL_LABEL: Record<ChannelType, string> = {
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  messenger: "Messenger",
  tiktok: "TikTok",
  webchat: "Web chat",
  rcs: "RCS",
};
