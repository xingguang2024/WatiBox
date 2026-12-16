import { t } from "../i18n";
import { effect, Scroll, signal, Text, View } from "nsh";
import { loadContact, type ContactCard } from "../live";
import { currentChannel } from "../state";
import { palette } from "../theme";
import { appears, enter } from "../motion";
import { Avatar } from "./Avatar";

const card = signal<ContactCard | null>(null);
const loading = signal(true);
const error = signal("");

/** Who is on the other end: name, number, and the account's own attributes. */
export function ContactSheet(props: { onClose: () => void }) {
  const p = palette();
  const shown = appears();
  const channel = currentChannel();

  effect(() => {
    let cancelled = false;
    (async () => {
      loading.set(true);
      error.set("");
      try {
        const contact = await loadContact();
        if (!cancelled) card.set(contact);
      } catch (e) {
        if (!cancelled) error.set(e instanceof Error ? e.message : t("contact.failed"));
      } finally {
        if (!cancelled) loading.set(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  });

  return (
    <View
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        ...enter(shown(), 14),
        backgroundColor: p.surface,
        padding: 12,
        gap: 10,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Text style={{ flex: 1, fontSize: 13, fontWeight: "600", color: p.text }}>{t("contact.title")}</Text>
        <View onPress={props.onClose} style={{ cursor: "pointer", padding: 4 }}>
          <Text style={{ fontSize: 12, color: p.faint }}>✕</Text>
        </View>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Avatar name={card()?.name ?? channel?.name ?? "?"} hue={channel?.hue ?? 200} size={44} channel={channel?.type} uri={channel?.avatarUrl} file={channel?.avatarFile} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontSize: 14, fontWeight: "600", color: p.text }}>
            {card()?.name ?? channel?.name ?? ""}
          </Text>
          <Text style={{ marginTop: 2, fontSize: 11, color: p.sub }}>{card()?.phone ?? ""}</Text>
        </View>
      </View>

      <View style={{ height: 1, backgroundColor: p.hair }} />

      <Scroll style={{ flex: 1 }} scrollbar={false}>
        {loading() ? (
          <Text style={{ fontSize: 11, color: p.faint, paddingVertical: 6 }}>{t("common.loading")}</Text>
        ) : (card()?.attributes.length ?? 0) === 0 ? (
          <Text style={{ fontSize: 11, color: p.faint, paddingVertical: 6 }}>{t("contact.noAttributes")}</Text>
        ) : (
          card()!.attributes.map((attribute) => (
            <View
              style={{
                flexDirection: "row",
                alignItems: "flex-start",
                gap: 10,
                paddingVertical: 7,
                borderBottomWidth: 1,
                borderColor: p.hair,
              }}
            >
              <Text style={{ width: 108, fontSize: 11, color: p.faint }}>{attribute.label}</Text>
              <Text style={{ flex: 1, fontSize: 12, color: p.text }}>{attribute.value}</Text>
            </View>
          ))
        )}
      </Scroll>

      {error() ? <Text style={{ fontSize: 10.5, color: p.danger }}>{error()}</Text> : null}
    </View>
  );
}
