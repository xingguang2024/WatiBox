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
  /** Our own reaction on this message (one emoji). */
  reaction?: string;
  /** What this message quotes, when it answers another one. */
  quoted?: { author: string; text: string };
}

export interface FileMeta {
  name: string;
  size: number;
  /** `image/png`, `application/pdf`, … */
  mime: string;
  /** The server's handle for the bytes (`media.fileName`), when it differs. */
  fileName?: string;
}

/** Bytes that live somewhere: a bundled sample, a cached path, or a name to fetch. */
export interface LocalMedia {
  /** A bundled asset's URL or a `file:` one, when the bytes are already here. */
  uri?: string;
  /** The server's name for them (`media.fileName`), for the file endpoints. */
  fileName?: string;
}

export type ImageMeta = LocalMedia;

export interface VoiceMeta extends LocalMedia {
  seconds: number;
  size: number;
}

/** Where a template's header media lives. */
export interface TemplateHeader {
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
  code?: string;
}

export interface TemplateCard {
  title?: string;
  subtitle?: string;
  imageUrl?: string;
  buttons?: TemplateButton[];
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
