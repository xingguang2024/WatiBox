import { t } from "../i18n";
import { Image, Scroll, Text, View } from "nsh";
import { palette } from "../theme";
import type { TemplateButton, TemplateCard, TemplateData } from "../types";

/** A function, not a map: the labels must follow the language signal. */
function mediaLabel(kind: string): string {
  if (kind === "image") return t("template.image");
  if (kind === "video") return t("template.video");
  if (kind === "document") return t("template.document");
  return t("template.attachment");
}

function isLink(button: TemplateButton): boolean {
  return button.subType === "URL" || button.type === 7 || Boolean(button.url);
}

function headerLabel(header: NonNullable<TemplateData["header"]>): string {
  const kind = typeof header.typeString === "string" ? header.typeString.toLowerCase() : "";
  return mediaLabel(kind);
}

/** A WhatsApp template: header, body, footer, buttons, carousel. */
export function TemplateMessage(props: {
  template: TemplateData;
  mine: boolean;
  onReply?: (text: string) => void;
}) {
  const p = palette();
  const t = props.template;

  const fg = props.mine ? p.onBubbleOut : p.text;
  const sub = props.mine ? "rgba(255,255,255,0.66)" : p.sub;
  const hair = props.mine ? "rgba(255,255,255,0.18)" : p.hair;
  const fill = props.mine ? "rgba(255,255,255,0.12)" : p.chip;

  const header = t.header;
  const kind = typeof header?.typeString === "string" ? header.typeString.toLowerCase() : "";
  const isDocument = kind === "document" || (!header?.link && Boolean(header?.fileName) && kind !== "image" && kind !== "video");
  const isMedia = !isDocument && (Boolean(header?.link) || kind === "image" || kind === "video");
  const hasMedia = isDocument || isMedia;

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
        header.link ? (
          <Image src={header.link} style={{ width: 300, height: 130, objectFit: "cover" }} />
        ) : isDocument ? (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              paddingHorizontal: 11,
              paddingVertical: 8,
              backgroundColor: fill,
            }}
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
            <Text style={{ flex: 1, fontSize: 11.5, color: fg }}>{header.fileName ?? headerLabel(header)}</Text>
          </View>
        ) : (
          <View
            style={{ height: 96, backgroundColor: fill, alignItems: "center", justifyContent: "center", gap: 3 }}
          >
            <Text style={{ fontSize: 11, color: sub }}>{headerLabel(header)}</Text>
          </View>
        )
      ) : null}

      <View style={{ paddingHorizontal: 11, paddingTop: hasMedia ? 9 : 9, paddingBottom: 8, gap: 4 }}>
        {header?.typeString === "text" && header.text ? (
          <Text style={{ fontSize: 13.5, fontWeight: "600", lineHeight: 18, color: fg }}>{header.text}</Text>
        ) : null}

        {t.body ? (
          <Text style={{ fontSize: 13, lineHeight: 18.5, letterSpacing: -0.1, color: fg }}>{t.body}</Text>
        ) : null}

        {t.footer ? <Text style={{ fontSize: 10.5, color: sub, marginTop: 1 }}>{t.footer}</Text> : null}

        {t.limitedTimeOffer?.text ? (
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
            <Text style={{ fontSize: 9.5, color: props.mine ? fg : p.warn }}>{t.limitedTimeOffer.text}</Text>
          </View>
        ) : null}
      </View>

      {t.carouselCards && t.carouselCards.length > 0 ? (
        <Scroll horizontal scrollbar={false} contentStyle={{ paddingHorizontal: 9, paddingBottom: 9, gap: 7 }}>
          <View style={{ flexDirection: "row", gap: 7 }}>
            <Each of={t.carouselCards} key={(card, index) => `${index}`}>
              {(card) => <CarouselCard card={card()} mine={props.mine} />}
            </Each>
          </View>
        </Scroll>
      ) : null}

      {t.buttons && t.buttons.length > 0 ? (
        <View style={{ borderTopWidth: 1, borderColor: hair }}>
          <Each of={t.buttons} key={(button, index) => `${index}`}>
            {(button) => {
              const b = button();
              const link = isLink(b);
              return (
                <View
                  onPress={() => {
                    if (!link) props.onReply?.(b.text);
                  }}
                  style={{
                    height: 34,
                    alignItems: "center",
                    justifyContent: "center",
                    borderTopWidth: 1,
                    borderColor: hair,
                    cursor: link ? "default" : "pointer",
                  }}
                  hoverStyle={link ? undefined : { backgroundColor: fill }}
                >
                  <Text
                    style={{
                      fontSize: 12.5,
                      fontWeight: "500",
                      color: link ? (props.mine ? "#FFFFFF" : p.accent) : fg,
                    }}
                  >
                    {link ? `${b.text} ↗` : b.text}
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

function CarouselCard(props: { card: TemplateCard; mine: boolean }) {
  const p = palette();
  const c = props.card;
  const fg = props.mine ? p.onBubbleOut : p.text;
  const sub = props.mine ? "rgba(255,255,255,0.66)" : p.sub;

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
        <Image src={c.imageUrl} style={{ width: 132, height: 64, objectFit: "cover" }} />
      ) : (
        <View style={{ height: 64, backgroundColor: props.mine ? "rgba(255,255,255,0.10)" : p.hair }} />
      )}

      <View style={{ paddingHorizontal: 8, paddingTop: 6, paddingBottom: 8, gap: 2 }}>
        {c.title ? (
          <Text style={{ fontSize: 12, fontWeight: "600", color: fg }}>{c.title}</Text>
        ) : null}
        {c.subtitle ? (
          <Text style={{ fontSize: 10.5, lineHeight: 14, color: sub }}>{c.subtitle}</Text>
        ) : null}
      </View>
    </View>
  );
}
