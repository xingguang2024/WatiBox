import { Scroll, Text, View } from "nsh";
import { Select } from "nsh/base";
import { LANGUAGES, lang, t, type Lang } from "../i18n";
import { appears, enter } from "../motion";
import { saveSettings } from "../settings";
import { palette, themeMode, type ThemeMode } from "../theme";
import { WatiConfig } from "./WatiConfig";

/** Language, theme and the Wati session — the gear in the footer opens this.
 * `reason` is set when the sheet opened on its own (the session ended). */
export function SettingsSheet(props: { onClose: () => void; reason?: string }) {
  const p = palette();
  const shown = appears();
  const currentLabel = () => LANGUAGES.find((item) => item.id === lang())?.label ?? "English";

  return (
    <View
      testID="settings-sheet"
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        backgroundColor: p.surface,
        paddingBottom: 12,
        gap: 10,
        ...enter(shown(), 14),
      }}
    >
      {/* Same drag handle as the list and chat headers (51pt, the list's
          height): this sheet covers both of them, so without its own
          `windowDrag` the panel cannot be moved while settings is open. The
          whole band drags, the empty space above the title included. */}
      <View
        testID="settings-header"
        desktop={{ windowDrag: true }}
        style={{ flexDirection: "row", alignItems: "center", height: 51, paddingHorizontal: 12 }}
      >
        <Text style={{ flex: 1, fontSize: 13, fontWeight: "600", color: p.text }}>{t("settings.title")}</Text>
        <View onPress={props.onClose} style={{ cursor: "pointer", padding: 4 }} hoverStyle={{ opacity: 0.6 }}>
          <Text style={{ fontSize: 12, color: p.faint }}>✕</Text>
        </View>
      </View>

      <Scroll style={{ flex: 1 }} scrollbar={false} contentStyle={{ gap: 12, paddingBottom: 8, paddingHorizontal: 12 }}>
        <View style={{ gap: 6 }}>
          <SectionLabel text={t("settings.language")} />
          <Select
            testID="language-select"
            value={lang()}
            items={LANGUAGES.map((item) => ({ value: item.id, title: item.label }))}
            onChange={(event) => {
              if (event.value) void saveSettings({ lang: event.value as Lang });
            }}
            accessibilityLabel={t("settings.language")}
            trigger={
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: p.hair,
                  backgroundColor: p.chip,
                  cursor: "pointer",
                }}
                hoverStyle={{ backgroundColor: p.hair }}
              >
                <Text style={{ flex: 1, fontSize: 11.5, color: p.text }}>{currentLabel()}</Text>
                <Text style={{ fontSize: 9, color: p.faint }}>▾</Text>
              </View>
            }
            popupStyle={{
              backgroundColor: p.surface,
              borderWidth: 1,
              borderColor: p.hair,
              borderRadius: 10,
              paddingVertical: 4,
              // A popup floats: it needs to read as a layer over the sheet.
              boxShadow: `0 8px 24px ${p.shadow}`,
            }}
            listStyle={{ paddingHorizontal: 3 }}
            itemStyle={{ fontSize: 11.5, color: p.text, paddingVertical: 4 }}
          />
        </View>

        <View style={{ gap: 6 }}>
          <SectionLabel text={t("settings.theme")} />
          <View style={{ flexDirection: "row", gap: 6 }}>
            {(
              [
                ["auto", t("settings.themeAuto")],
                ["light", t("settings.themeLight")],
                ["dark", t("settings.themeDark")],
              ] as [ThemeMode, string][]
            ).map(([mode, label]) => (
              <Seg on={themeMode() === mode} label={label} onPress={() => void saveSettings({ theme: mode })} />
            ))}
          </View>
        </View>

        <View style={{ gap: 6 }}>
          <SectionLabel text={t("settings.wati")} />
          {props.reason ? (
            <Text testID="settings-session-lost" style={{ fontSize: 10.5, lineHeight: 15, color: p.danger }}>
              {props.reason}
            </Text>
          ) : null}
          <WatiConfig onDone={props.onClose} />
        </View>
      </Scroll>
    </View>
  );
}

function SectionLabel(props: { text: string }) {
  const p = palette();
  return <Text style={{ fontSize: 9.5, letterSpacing: 0.3, color: p.faint }}>{props.text}</Text>;
}

function Seg(props: { on: boolean; label: string; onPress: () => void }) {
  const p = palette();
  return (
    <View
      onPress={props.onPress}
      style={{
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 8,
        cursor: "pointer",
        backgroundColor: props.on ? p.accentSoft : p.chip,
        transform: "scale(1)",
        transitionProperty: "background-color, transform",
        transitionDuration: 110,
        transitionTimingFunction: "ease-out",
      }}
      hoverStyle={{ transform: "scale(1.03)" }}
      activeStyle={{ transform: "scale(0.96)" }}
    >
      <Text style={{ fontSize: 11, color: props.on ? p.accent : p.sub, fontWeight: props.on ? "600" : "400" }}>
        {props.label}
      </Text>
    </View>
  );
}
