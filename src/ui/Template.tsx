import { t, tf } from "../i18n";
import { Clipboard, effect, Image, Scroll, signal, Text, View } from "nsh";
import { ensure, uriOf } from "../media";
import { clock, dayLabel, whatsappText, type RichSegment } from "../format";
import { palette } from "../theme";
import type { TemplateButton, TemplateCard, TemplateData, TemplateHeader } from "../types";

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
  if (kind === "call") return button.phoneNumber ? `tel:${button.phoneNumber.replace(/\s+/g, "")}` : "";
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
          <Text style={{ fontSize: 13.5, fontWeight: "600", lineHeight: 18, color: fg }}>{header.text}</Text>
        ) : null}

        {tpl.body ? <TemplateBody text={tpl.body} color={fg} /> : null}

        {tpl.footer ? <Text style={{ fontSize: 10.5, color: sub, marginTop: 1 }}>{tpl.footer}</Text> : null}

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
          <Each of={products} key={(product) => product.name}>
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
                  <Image
                    src={product().imageUrl}
                    style={{ width: 40, height: 40, borderRadius: 7, objectFit: "cover" }}
                  />
                ) : (
                  <View style={{ width: 40, height: 40, borderRadius: 7, backgroundColor: fill }} />
                )}
                <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                  <Text style={{ fontSize: 12.5, fontWeight: "500", color: fg }}>{product().name}</Text>
                  {product().description ? (
                    <Text style={{ fontSize: 10.5, lineHeight: 13.5, color: sub }}>
                      {product().description}
                    </Text>
                  ) : null}
                </View>
                <Text style={{ fontSize: 11.5, fontWeight: "600", color: fg }}>
                  {money(product().price, product().currency)}
                </Text>
              </View>
            )}
          </Each>
        </View>
      ) : null}

      {tpl.carouselCards && tpl.carouselCards.length > 0 ? (
        <Scroll horizontal scrollbar={false} contentStyle={{ paddingHorizontal: 9, paddingBottom: 9, gap: 7 }}>
          <View style={{ flexDirection: "row", gap: 7 }}>
            <Each of={tpl.carouselCards} key={(card, index) => `${index}`}>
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

/** The body in WhatsApp's own markup: bold, italic and strike, line breaks kept. */
function TemplateBody(props: { text: string; color: string }) {
  // Plain text stays one Text: a row of segments only wraps between them, so a
  // long line would overflow the card instead of wrapping inside it.
  if (!/[*_~]/.test(props.text)) {
    return <Text style={{ fontSize: 13, lineHeight: 18.5, letterSpacing: -0.1, color: props.color }}>{props.text}</Text>;
  }

  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center" }}>
      {whatsappText(props.text).map((segment: RichSegment) => (
        <Text
          style={{
            fontSize: 13,
            lineHeight: 18.5,
            letterSpacing: -0.1,
            color: props.color,
            flexShrink: 1,
            maxWidth: "100%",
            fontWeight: segment.bold ? "700" : "400",
            fontStyle: segment.italic ? "italic" : "normal",
            textDecorationLine: segment.strike ? "line-through" : "none",
          }}
        >
          {segment.text}
        </Text>
      ))}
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

  return (
    <View
      style={{
        width: 132,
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
          <Image src={c.imageUrl} style={{ width: 132, height: 64, objectFit: "cover" }} />
        </View>
      ) : (
        <View style={{ height: 64, backgroundColor: props.mine ? "rgba(255,255,255,0.10)" : p.hair }} />
      )}

      <View style={{ paddingHorizontal: 8, paddingTop: 6, paddingBottom: 8, gap: 2 }}>
        {c.title ? <Text style={{ fontSize: 12, fontWeight: "600", color: fg }}>{c.title}</Text> : null}
        {c.subtitle ? (
          <Text style={{ fontSize: 10.5, lineHeight: 14, color: sub }}>{c.subtitle}</Text>
        ) : null}
        {c.body ? <Text style={{ fontSize: 10.5, lineHeight: 14, color: fg }}>{c.body}</Text> : null}

      {c.products && c.products.length > 0 ? (
        <View style={{ marginTop: 3, gap: 2 }}>
          <Each of={c.products.slice(0, 3)} key="index">
            {(product) => (
              <View style={{ flexDirection: "row", gap: 5 }}>
                <Text style={{ flex: 1, fontSize: 10, color: fg }}>{product().name}</Text>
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
                    else if (kind === "flow") props.onFlow?.(button().text);
                    else if (kind === "copy") copyCode(button());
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
                  <Text style={{ fontSize: 10.5, fontWeight: "500", color: kind === "link" || kind === "call" ? p.accent : fg }}>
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
