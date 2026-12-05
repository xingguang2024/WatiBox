import { Scroll, Text, View } from "nsh";
import { lang, t } from "../i18n";
import { appears, enter } from "../motion";
import { saveSettings } from "../settings";
import { palette, themeMode, type ThemeMode } from "../theme";
import { WatiConfig } from "./WatiConfig";

/** Language, theme and the Wati session — the gear in the footer opens this. */
export function SettingsSheet(props: { onClose: () => void }) {
  const p = palette();
  const shown = appears();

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
        padding: 12,
        gap: 10,
        ...enter(shown(), 14),
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Text style={{ flex: 1, fontSize: 13, fontWeight: "600", color: p.text }}>{t("settings.title")}</Text>
        <View onPress={props.onClose} style={{ cursor: "pointer", padding: 4 }} hoverStyle={{ opacity: 0.6 }}>
          <Text style={{ fontSize: 12, color: p.faint }}>✕</Text>
        </View>
      </View>

      <Scroll style={{ flex: 1 }} scrollbar={false} contentStyle={{ gap: 12, paddingBottom: 8 }}>
        <View style={{ gap: 6 }}>
          <SectionLabel text={t("settings.language")} />
          <View style={{ flexDirection: "row", gap: 6 }}>
            <Seg on={lang() === "zh"} label="中文" onPress={() => void saveSettings({ lang: "zh" })} />
            <Seg on={lang() === "en"} label="English" onPress={() => void saveSettings({ lang: "en" })} />
          </View>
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
