import { t, tf } from "../i18n";
import { Clipboard, effect, Image, Scroll, signal, Text, View, type ScrollRef } from "nsh";
import { ensure, openExternal, uriOf } from "../media";
import { clock, dayLabel, trailingSpaces, whatsappLinks, type RichSegment } from "../format";
import { palette } from "../theme";
import type { TemplateButton, TemplateCard, TemplateData, TemplateHeader, TemplateProduct } from "../types";

/** `HeaderMessageTemplateComponentType`: none, text, image, video, document. */
const HEADER_BY_CODE: Record<number, string> = { 1: "text", 2: "image", 3: "video", 4: "document" };

/** `image` | `video` | `document` | `text` | `""`, from `typeString` or the numeric `type`. */
export function headerKind(header: TemplateHeader | undefined): string {
  if (!header) return "";
  const named = typeof header.typeString === "string" ? header.typeString.toLowerCase() : "";
  if (named) return named;
  const code = Number(header.type);
  return Number.isFinite(code) ? HEADER_BY_CODE[code] ?? "" : "";
}

/** A function, not a map: the labels must follow the language signal. */
function mediaLabel(kind: string): string {
  if (kind === "image") return t("template.image");
  if (kind === "video") return t("template.video");
  if (kind === "document") return t("template.document");
  return t("template.attachment");
}

function headerLabel(header: NonNullable<TemplateData["header"]>): string {
  return mediaLabel(headerKind(header));
}

/** Where a button goes: `link` and `call` open outside, `copy` writes the clipboard, the rest answer here. */
type ButtonKind = "link" | "call" | "copy" | "flow" | "reply";

/**
 * `subType` arrives lower-cased from the timeline (`ButtonMessageTemplateComponentSubtype`:
 * `quick_reply`, `url`, `call`, `copy_code`, `copy_offer_code`, `flow`, `order_details`,
 * `launch_catalog`, `voice_call`, `zero_tap`, `request_contact_info`) and upper-cased from
 * the template API, so both are read. `order_details` and the one-tap OTP buttons are
 * links; `launch_catalog` and `request_contact_info` answer here like a quick reply.
 */
function kindOf(button: TemplateButton): ButtonKind {
  const sub = (button.subType ?? "").toUpperCase();
  if (button.url || ["URL", "WEBSITE", "ORDER_DETAILS", "ONE_TAP", "ZERO_TAP", "OTP"].includes(sub) || button.type === 7) {
    return "link";
  }
  if (button.phoneNumber || ["CALL", "PHONE_NUMBER", "VOICE_CALL"].includes(sub)) return "call";
  if (sub === "COPY_CODE" || sub === "COPY_OFFER_CODE") return "copy";
  if (sub === "FLOW") return "flow";
  return "reply";
}

function hrefOf(button: TemplateButton): string {
  const kind = kindOf(button);
  if (kind === "call") {
    // A call button names its number; some templates put it in the label.
    const number =
      button.phoneNumber?.trim() || (/^[+(]?\d[\d\s().-]{5,}$/.test(button.text.trim()) ? button.text.trim() : "");
    return number ? `tel:${number.replace(/[^\d+]/g, "")}` : "";
  }
  return button.url ?? "";
}

/** `$18.00`: the server usually sends the string, a bare number gets one unit. */
function money(value: string | number | undefined, currency?: string): string {
  if (value === undefined || value === null || value === "") return "";
  if (typeof value === "number") return `${currency ?? ""}${value.toFixed(2)}`;
  return String(value);
}

/** What a template's buttons report; the panel decides what to do with it. */
export interface TemplateActions {
  onReply?: (text: string) => void;
  onOpenLink?: (url: string) => void;
  /** A picture the lightbox shows. */
  onOpenImage?: (uri: string) => void;
  /** A flow (checkout, booking) the app cannot host. */
  onFlow?: (name: string) => void;
}

const copyNotice = signal("");

/** A `copy` button writes its code and says so for a moment. */
function copyCode(button: TemplateButton): void {
  const code = button.code ?? button.text;
  void Promise.resolve(Clipboard.writeText(code)).catch(() => undefined);
  copyNotice.set(code);
  setTimeout(() => {
    if (copyNotice() === code) copyNotice.set("");
  }, 1600);
}

/** A WhatsApp template: header, body, footer, buttons, carousel, catalog, order. */
export function TemplateMessage(
  props: { template: TemplateData; mine: boolean } & TemplateActions,
) {
  const p = palette();
  const tpl = props.template;

  const fg = props.mine ? p.onBubbleOut : p.text;
  const sub = props.mine ? "rgba(255,255,255,0.66)" : p.sub;
  const hair = props.mine ? "rgba(255,255,255,0.18)" : p.hair;
  const fill = props.mine ? "rgba(255,255,255,0.12)" : p.chip;
  const link = props.mine ? "#FFFFFF" : p.accent;

  const header = tpl.header;
  const kind = headerKind(header);
  // A document is named by its file; a header with a file name and no type is one too.
  const isDocument =
    kind === "document" || (!header?.link && Boolean(header?.fileName) && kind !== "image" && kind !== "video");
  // A picture header's bytes are at `link`; a video header's link is a video, which the
  // panel cannot play, so it is a labelled row that opens outside.
  const isMedia = !isDocument && (Boolean(header?.link) || kind === "image" || kind === "video");
  const hasMedia = isDocument || isMedia;
  const isPicture = isMedia && kind !== "video" && Boolean(header?.link);

  const offer = tpl.limitedTimeOffer;
  const offerEnds = offer?.expiresAt && offer.expiresAt > 0 ? `${dayLabel(offer.expiresAt)} ${clock(offer.expiresAt)}` : "";
  const products = tpl.products ?? [];
  const order = tpl.order;

  return (
    <View
      style={{
        maxWidth: 300,
        borderRadius: 16,
        overflow: "hidden",
        backgroundColor: props.mine ? p.bubbleOut : p.bubbleIn,
        borderWidth: props.mine ? 0 : 1,
        borderColor: p.hair,
      }}
    >
      {hasMedia && header ? (
        isPicture && header.link ? (
          <TemplatePicture
            name={header.link}
            mine={props.mine}
            onOpen={(uri) => props.onOpenImage?.(uri)}
          />
        ) : isDocument ? (
          <View
            onPress={header.link ? () => props.onOpenLink?.(header.link ?? "") : undefined}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              paddingHorizontal: 11,
              paddingVertical: 8,
              backgroundColor: fill,
              cursor: header.link ? "pointer" : "default",
            }}
            hoverStyle={header.link ? { opacity: 0.94 } : undefined}
          >
            <View
              style={{
                width: 26,
                height: 30,
                borderRadius: 5,
                backgroundColor: props.mine ? "rgba(255,255,255,0.22)" : p.surface,
                borderWidth: 1,
                borderColor: hair,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ fontSize: 8, fontWeight: "700", color: fg }}>PDF</Text>
            </View>
            <Text style={{ flex: 1, fontSize: 11.5, color: fg }}>{header.fileName ?? header.text ?? headerLabel(header)}</Text>
          </View>
        ) : (
          <View
            onPress={header.link ? () => props.onOpenLink?.(header.link ?? "") : undefined}
            style={{
              minHeight: 72,
              paddingHorizontal: 11,
              paddingVertical: 10,
              backgroundColor: fill,
              alignItems: "center",
              justifyContent: "center",
              gap: 3,
              cursor: header.link ? "pointer" : "default",
            }}
            hoverStyle={header.link ? { opacity: 0.94 } : undefined}
          >
            {kind === "video" ? <Text style={{ fontSize: 14 }}>▶</Text> : null}
            <Text style={{ fontSize: 11, color: sub }}>
              {`${headerLabel(header)}${header.text ? ` · ${header.text}` : ""}${header.link ? " ↗" : ""}`}
            </Text>
          </View>
        )
      ) : null}

      <View style={{ paddingHorizontal: 11, paddingTop: 9, paddingBottom: 8, gap: 4 }}>
        {kind === "text" && header?.text ? (
          <TemplateText
            text={header.text}
            color={fg}
            linkColor={link}
            size={13.5}
            lineHeight={18}
            weight="600"
            onOpenLink={props.onOpenLink}
          />
        ) : null}

        {tpl.body ? (
          <TemplateText
            text={tpl.body}
            color={fg}
            linkColor={link}
            size={13}
            lineHeight={18.5}
            onOpenLink={props.onOpenLink}
          />
        ) : null}

        {tpl.footer ? (
          <TemplateText
            text={tpl.footer}
            color={sub}
            linkColor={link}
            size={10.5}
            lineHeight={14}
            marginTop={1}
            onOpenLink={props.onOpenLink}
          />
        ) : null}

        {offer?.text || offerEnds ? (
          <View
            style={{
              alignSelf: "flex-start",
              marginTop: 3,
              paddingHorizontal: 6,
              paddingVertical: 2,
              borderRadius: 6,
              backgroundColor: props.mine ? "rgba(255,255,255,0.16)" : "rgba(180,83,9,0.10)",
            }}
          >
            <Text style={{ fontSize: 9.5, color: props.mine ? fg : p.warn }}>
              {`${offer?.text ?? t("template.offer")}${offerEnds ? ` · ${tf("template.ends", { time: offerEnds })}` : ""}`}
            </Text>
          </View>
        ) : null}
      </View>

      {order ? <OrderBlock order={order} mine={props.mine} /> : null}

      {products.length > 0 ? (
        <View style={{ borderTopWidth: 1, borderColor: hair }}>
          {products.length > 4 ? (
            // A catalog can hold many items; scroll it as the web inbox does
            // (280pt) instead of growing the bubble past the screen.
            <Scroll testID="template-products" style={{ maxHeight: 280 }} scrollbar={false}>
              <ProductRows products={products} mine={props.mine} onOpenLink={props.onOpenLink} />
            </Scroll>
          ) : (
            <ProductRows products={products} mine={props.mine} onOpenLink={props.onOpenLink} />
          )}
        </View>
      ) : null}

      {tpl.carouselCards && tpl.carouselCards.length > 0 ? (
        <Carousel
          cards={tpl.carouselCards}
          mine={props.mine}
          onReply={props.onReply}
          onOpenLink={props.onOpenLink}
          onOpenImage={props.onOpenImage}
          onFlow={props.onFlow}
        />
      ) : null}

      {tpl.buttons && tpl.buttons.length > 0 ? (
        <View style={{ borderTopWidth: 1, borderColor: hair }}>
          <Each of={tpl.buttons} key={(button, index) => `${index}`}>
            {(button) => (
              <TemplateButtonRow
                button={button()}
                mine={props.mine}
                onReply={props.onReply}
                onOpenLink={props.onOpenLink}
                onOpenImage={props.onOpenImage}
                onFlow={props.onFlow}
              />
            )}
          </Each>
        </View>
      ) : null}
    </View>
  );
}

/** One stacked button; `copy` writes the code and says so for a moment. */
/**
 * A picture header. `mediaHeaderLink` is the server's name for the bytes, not a
 * URL, so it goes through the same cache as the thread's pictures — asking
 * `Image` for the name itself drew nothing.
 */
function TemplatePicture(props: { name: string; mine: boolean; onOpen: (uri: string) => void }) {
  const p = palette();

  effect(() => {
    void ensure(props.name).catch(() => {});
  });

  const uri = () => uriOf(props.name);

  return (
    <View
      onPress={() => {
        const ready = uri();
        if (ready) props.onOpen(ready);
      }}
      style={{ cursor: "pointer", backgroundColor: props.mine ? "rgba(255,255,255,0.12)" : p.chip }}
      hoverStyle={{ opacity: 0.94 }}
    >
      {uri() ? (
        <Image src={uri()} style={{ width: 300, height: 130, objectFit: "cover" }} />
      ) : (
        <View style={{ width: 300, height: 130, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontSize: 11, color: p.faint }}>{t("chat.image")}</Text>
        </View>
      )}
    </View>
  );
}

/**
 * Template copy with WhatsApp's markup (*bold*, _italic_, ~strike~) and the
 * links, e-mail addresses and phone numbers in it tappable. Plain text stays
 * a single Text so it wraps inside the bubble, as the chat body does.
 */
function TemplateText(props: {
  text: string;
  color: string;
  linkColor: string;
  size: number;
  lineHeight: number;
  weight?: "400" | "500" | "600" | "700";
  marginTop?: number;
  onOpenLink?: (url: string) => void;
}) {
  const segments = whatsappLinks(props.text);
  const base = {
    fontSize: props.size,
    lineHeight: props.lineHeight,
    letterSpacing: -0.1,
    color: props.color,
    fontWeight: props.weight ?? "400",
  } as const;

  if (!segments.some((segment) => segment.url || segment.bold || segment.italic || segment.strike)) {
    return <Text style={props.marginTop ? { ...base, marginTop: props.marginTop } : base}>{props.text}</Text>;
  }

  const open = (url: string): void => {
    if (props.onOpenLink) props.onOpenLink(url);
    else openExternal(url);
  };

  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", marginTop: props.marginTop }}>
      {segments.map((segment: RichSegment, index) => {
        const url = segment.url;
        const gap = index > 0 ? trailingSpaces(segments[index - 1].text) : 0;
        return (
          <Text
            onPress={url ? () => open(url) : undefined}
            style={{
              ...base,
              marginLeft: gap > 0 ? gap * props.size * 0.26 : undefined,
              color: url ? props.linkColor : props.color,
              fontWeight: segment.bold ? "700" : props.weight ?? "400",
              fontStyle: segment.italic ? "italic" : "normal",
              textDecorationLine: url ? "underline" : segment.strike ? "line-through" : "none",
              flexShrink: 1,
              maxWidth: "100%",
            }}
          >
            {segment.text}
          </Text>
        );
      })}
    </View>
  );
}

/** The rows of a catalog / multi-product template. */
function ProductRows(props: { products: TemplateProduct[]; mine: boolean; onOpenLink?: (url: string) => void }) {
  const p = palette();
  const fg = props.mine ? p.onBubbleOut : p.text;
  const sub = props.mine ? "rgba(255,255,255,0.66)" : p.sub;
  const hair = props.mine ? "rgba(255,255,255,0.18)" : p.hair;
  const fill = props.mine ? "rgba(255,255,255,0.12)" : p.chip;
  const link = props.mine ? "#FFFFFF" : p.accent;

  return (
    <Each of={props.products} key={(product) => product.name}>
      {(product, index) => (
        <View
          onPress={product().url ? () => props.onOpenLink?.(product().url ?? "") : undefined}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 9,
            paddingHorizontal: 11,
            paddingVertical: 8,
            borderTopWidth: index() === 0 ? 0 : 1,
            borderColor: hair,
            cursor: product().url ? "pointer" : "default",
          }}
          hoverStyle={product().url ? { backgroundColor: fill } : undefined}
        >
          {product().imageUrl ? (
            <Image src={product().imageUrl} style={{ width: 40, height: 40, borderRadius: 7, objectFit: "cover" }} />
          ) : (
            <View style={{ width: 40, height: 40, borderRadius: 7, backgroundColor: fill }} />
          )}
          <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
            <TemplateText
              text={product().name}
              color={fg}
              linkColor={link}
              size={12.5}
              lineHeight={17}
              weight="500"
              onOpenLink={props.onOpenLink}
            />
            {product().description ? (
              <TemplateText
                text={product().description ?? ""}
                color={sub}
                linkColor={link}
                size={10.5}
                lineHeight={13.5}
                onOpenLink={props.onOpenLink}
              />
            ) : null}
          </View>
          <Text style={{ fontSize: 11.5, fontWeight: "600", color: fg }}>
            {money(product().price, product().currency)}
          </Text>
        </View>
      )}
    </Each>
  );
}

/** A carousel of cards: swipe or scroll sideways, or step with the arrows. */
const CARD_WIDTH = 132;
const CARD_GAP = 7;
const CARD_STEP = CARD_WIDTH + CARD_GAP;
const CAROUSEL_PADDING = 9;

function Carousel(props: { cards: TemplateCard[]; mine: boolean } & TemplateActions) {
  const offset = signal(0);
  const maxOffset = signal(0);
  let scroller: ScrollRef | null = null;

  function move(delta: number): void {
    const next = Math.max(0, Math.min(offset() + delta, maxOffset()));
    if (next === offset()) return;
    scroller?.scrollTo({ x: next, animated: true });
    offset.set(next);
  }

  const count = props.cards.length;
  const contentWidth = count * CARD_WIDTH + (count - 1) * CARD_GAP + CAROUSEL_PADDING * 2;

  return (
    <View style={{ position: "relative" }}>
      <Scroll
        ref={(node) => {
          scroller = node;
        }}
        testID="template-carousel"
        horizontal
        scrollbar={false}
        snapToInterval={CARD_STEP}
        onLayout={(e) => maxOffset.set(Math.max(0, contentWidth - e.bounds.size.width))}
        onScroll={(e) => {
          offset.set(e.offset.x);
          maxOffset.set(Math.max(0, e.contentSize.width - e.size.width));
        }}
        contentStyle={{ paddingHorizontal: CAROUSEL_PADDING, paddingBottom: 9, gap: CARD_GAP }}
      >
        <View style={{ flexDirection: "row", gap: CARD_GAP }}>
          <Each of={props.cards} key={(card, index) => `${index}`}>
            {(card) => (
              <CarouselCard
                card={card()}
                mine={props.mine}
                onReply={props.onReply}
                onOpenLink={props.onOpenLink}
                onOpenImage={props.onOpenImage}
                onFlow={props.onFlow}
              />
            )}
          </Each>
        </View>
      </Scroll>

      {count > 1 && offset() > 1 ? <CarouselArrow side="left" onPress={() => move(-CARD_STEP)} /> : null}
      {count > 1 && maxOffset() > 1 && offset() < maxOffset() - 1 ? (
        <CarouselArrow side="right" onPress={() => move(CARD_STEP)} />
      ) : null}
    </View>
  );
}

function CarouselArrow(props: { side: "left" | "right"; onPress: () => void }) {
  return (
    <View
      testID={`template-carousel-${props.side}`}
      onPress={props.onPress}
      style={{
        position: "absolute",
        top: 20,
        left: props.side === "left" ? 2 : undefined,
        right: props.side === "right" ? 2 : undefined,
        width: 24,
        height: 24,
        borderRadius: 12,
        backgroundColor: "rgba(0,0,0,0.55)",
        alignItems: "center",
        justifyContent: "center",
        cursor: "pointer",
        zIndex: 2,
      }}
      hoverStyle={{ backgroundColor: "rgba(0,0,0,0.72)" }}
    >
      <Text style={{ fontSize: 14, lineHeight: 16, color: "#FFFFFF", fontWeight: "600" }}>
        {props.side === "left" ? "‹" : "›"}
      </Text>
    </View>
  );
}

function TemplateButtonRow(
  props: { button: TemplateButton; mine: boolean } & TemplateActions,
) {
  const p = palette();
  const b = props.button;
  const kind = kindOf(b);
  const isLink = kind === "link" || kind === "call" || kind === "flow";

  const fg = props.mine ? p.onBubbleOut : p.text;
  const fill = props.mine ? "rgba(255,255,255,0.12)" : p.chip;
  const hair = props.mine ? "rgba(255,255,255,0.18)" : p.hair;
  const accent = props.mine ? "#FFFFFF" : p.accent;

  function press(): void {
    if (kind === "link" || kind === "call") {
      props.onOpenLink?.(hrefOf(b));
      return;
    }
    if (kind === "flow") {
      if (b.url) props.onOpenLink?.(b.url);
      else props.onFlow?.(b.text);
      return;
    }
    if (kind === "copy") {
      copyCode(b);
      return;
    }
    props.onReply?.(b.text);
  }

  return (
    <View
      onPress={press}
      style={{
        height: 34,
        alignItems: "center",
        justifyContent: "center",
        borderTopWidth: 1,
        borderColor: hair,
        cursor: "pointer",
      }}
      hoverStyle={{ backgroundColor: fill }}
    >
      <Text style={{ fontSize: 12.5, fontWeight: "500", color: isLink ? accent : fg }}>
        {kind === "copy" && copyNotice() === (b.code ?? b.text)
          ? `${t("template.copied")} ✓`
          : isLink
            ? `${b.text} ↗`
            : b.text}
      </Text>
    </View>
  );
}

/** An order, an order's details or a payment request: the lines and the total. */
function OrderBlock(props: { order: NonNullable<TemplateData["order"]>; mine: boolean }) {
  const p = palette();
  const o = props.order;
  const fg = props.mine ? p.onBubbleOut : p.text;
  const sub = props.mine ? "rgba(255,255,255,0.66)" : p.sub;
  const hair = props.mine ? "rgba(255,255,255,0.18)" : p.hair;
  const items = o.items ?? [];

  return (
    <View style={{ borderTopWidth: 1, borderColor: hair, paddingHorizontal: 11, paddingVertical: 9, gap: 5 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Text style={{ fontSize: 11, fontWeight: "600", color: fg }}>{t("template.order")}</Text>
        {o.orderNumber ? (
          <Text style={{ fontSize: 10.5, color: sub }}>{`#${o.orderNumber}`}</Text>
        ) : null}
        {o.status ? (
          <View
            style={{
              marginLeft: "auto",
              paddingHorizontal: 6,
              paddingVertical: 1.5,
              borderRadius: 6,
              backgroundColor: props.mine ? "rgba(255,255,255,0.16)" : p.accentSoft,
            }}
          >
            <Text style={{ fontSize: 9, color: props.mine ? fg : p.accent }}>{o.status}</Text>
          </View>
        ) : null}
      </View>

      <Each of={items} key="index">
        {(line) => (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
            <Text style={{ flex: 1, fontSize: 11.5, color: fg }}>
              {line().quantity && line().quantity! > 1
                ? `${line().name} ×${line().quantity}`
                : line().name}
            </Text>
            <Text style={{ fontSize: 11.5, color: sub }}>{money(line().price, o.currency)}</Text>
          </View>
        )}
      </Each>

      <Each
        of={[
          [t("template.subtotal"), o.subtotal],
          [t("template.shipping"), o.shipping],
          [t("template.tax"), o.tax],
        ].filter(([, value]) => Boolean(value))}
        key="index"
      >
        {(pair) => (
          <View style={{ flexDirection: "row", gap: 7 }}>
            <Text style={{ flex: 1, fontSize: 10.5, color: sub }}>{pair()[0]}</Text>
            <Text style={{ fontSize: 10.5, color: sub }}>{money(pair()[1], o.currency)}</Text>
          </View>
        )}
      </Each>

      {o.total ? (
        <View style={{ flexDirection: "row", gap: 7, marginTop: 1 }}>
          <Text style={{ flex: 1, fontSize: 12, fontWeight: "600", color: fg }}>{t("template.total")}</Text>
          <Text style={{ fontSize: 12, fontWeight: "600", color: fg }}>{money(o.total, o.currency)}</Text>
        </View>
      ) : null}
    </View>
  );
}

function CarouselCard(
  props: { card: TemplateCard; mine: boolean } & TemplateActions,
) {
  const p = palette();
  const c = props.card;
  const fg = props.mine ? p.onBubbleOut : p.text;
  const sub = props.mine ? "rgba(255,255,255,0.66)" : p.sub;
  const hair = props.mine ? "rgba(255,255,255,0.18)" : p.hair;
  const fill = props.mine ? "rgba(255,255,255,0.12)" : p.chip;
  const link = props.mine ? "#FFFFFF" : p.accent;

  return (
    <View
      style={{
        width: CARD_WIDTH,
        borderRadius: 12,
        overflow: "hidden",
        backgroundColor: props.mine ? "rgba(255,255,255,0.12)" : p.chip,
      }}
    >
      {c.imageUrl ? (
        <View
          onPress={() => props.onOpenImage?.(c.imageUrl ?? "")}
          style={{ cursor: "pointer" }}
          hoverStyle={{ opacity: 0.94 }}
        >
          <Image src={c.imageUrl} style={{ width: CARD_WIDTH, height: 64, objectFit: "cover" }} />
        </View>
      ) : (
        <View style={{ height: 64, backgroundColor: props.mine ? "rgba(255,255,255,0.10)" : p.hair }} />
      )}

      <View style={{ paddingHorizontal: 8, paddingTop: 6, paddingBottom: 8, gap: 2 }}>
        {c.title ? (
          <TemplateText
            text={c.title}
            color={fg}
            linkColor={link}
            size={12}
            lineHeight={16}
            weight="600"
            onOpenLink={props.onOpenLink}
          />
        ) : null}
        {c.subtitle ? (
          <TemplateText
            text={c.subtitle}
            color={sub}
            linkColor={link}
            size={10.5}
            lineHeight={14}
            onOpenLink={props.onOpenLink}
          />
        ) : null}
        {c.body ? (
          <TemplateText
            text={c.body}
            color={fg}
            linkColor={link}
            size={10.5}
            lineHeight={14}
            onOpenLink={props.onOpenLink}
          />
        ) : null}

      {c.products && c.products.length > 0 ? (
        <View style={{ marginTop: 3, gap: 2 }}>
          <Each of={c.products.slice(0, 3)} key="index">
            {(product) => (
              <View
                onPress={product().url ? () => props.onOpenLink?.(product().url ?? "") : undefined}
                style={{ flexDirection: "row", gap: 5, cursor: product().url ? "pointer" : "default" }}
              >
                <View style={{ flex: 1 }}>
                  <TemplateText
                    text={product().name}
                    color={fg}
                    linkColor={link}
                    size={10}
                    lineHeight={13}
                    onOpenLink={props.onOpenLink}
                  />
                </View>
                <Text style={{ fontSize: 10, color: sub }}>{money(product().price, product().currency)}</Text>
              </View>
            )}
          </Each>
        </View>
      ) : null}
      </View>

      {c.buttons && c.buttons.length > 0 ? (
        <View style={{ borderTopWidth: 1, borderColor: hair }}>
          <Each of={c.buttons.slice(0, 2)} key="index">
            {(button, index) => {
              const kind = kindOf(button());
              return (
                <View
                  onPress={() => {
                    if (kind === "link" || kind === "call") props.onOpenLink?.(hrefOf(button()));
                    else if (kind === "flow") {
                      if (button().url) props.onOpenLink?.(button().url ?? "");
                      else props.onFlow?.(button().text);
                    } else if (kind === "copy") copyCode(button());
                    else props.onReply?.(button().text);
                  }}
                  style={{
                    height: 26,
                    alignItems: "center",
                    justifyContent: "center",
                    borderTopWidth: index() === 0 ? 0 : 1,
                    borderColor: hair,
                    cursor: "pointer",
                  }}
                  hoverStyle={{ backgroundColor: fill }}
                >
                  <Text style={{ fontSize: 10.5, fontWeight: "500", color: kind === "link" || kind === "call" ? link : fg }}>
                    {kind === "link" || kind === "call" ? `${button().text} ↗` : button().text}
                  </Text>
                </View>
              );
            }}
          </Each>
        </View>
      ) : null}
    </View>
  );
}
