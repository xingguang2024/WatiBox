import { effect, signal, Text, View } from "nsh";
import { Input } from "nsh/base";
import { HttpError } from "../api";
import { t } from "../i18n";
import { connect, disconnect } from "../live";
import { loadSession, parseProfile, saveSession, type Session } from "../session";
import { live } from "../state";
import { palette } from "../theme";

const error = signal("");
const busy = signal(false);
const json = signal("");
const host = signal("https://mt-dev-inbox-server.watiapp.io");

/** The Wati half of the settings sheet: paste the profile JSON, pick a host. */
export function WatiConfig(props: { onDone: () => void }) {
  const p = palette();

  effect(() => {
    error.set("");
  });

  // Re-opening after a connection: show what is saved, so it can be edited.
  effect(() => {
    let cancelled = false;
    (async () => {
      const saved = await loadSession();
      if (cancelled || !saved) return;
      host.set(saved.host);
      if (!json()) {
        json.set(
          JSON.stringify(
            {
              tenantId: saved.tenantId,
              email: saved.email,
              token: saved.token,
              refreshToken: saved.refreshToken,
              tokenExpiresAt: saved.expiresAt ? Math.floor(saved.expiresAt / 1000) : undefined,
            },
            null,
            2,
          ),
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  });

  async function submit(): Promise<void> {
    if (busy()) return;
    busy.set(true);
    error.set("");

    try {
      const session: Session = parseProfile(json(), host());
      await saveSession(session);
      const count = await connect(session);
      if (count === 0) error.set(t("settings.noConversations"));
      else props.onDone();
    } catch (e) {
      error.set(
        e instanceof HttpError
          ? `${t("settings.httpFailed")}${e.status})`
          : e instanceof Error
            ? e.message
            : t("settings.connectFailed"),
      );
    } finally {
      busy.set(false);
    }
  }

  async function drop(): Promise<void> {
    disconnect();
    await saveSession(null);
    json.set("");
    props.onDone();
  }

  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontSize: 10, lineHeight: 15, color: p.sub }}>
        {live() ? t("settings.hintLive") : t("settings.hintDemo")}
      </Text>

      <View
        style={{
          minHeight: 104,
          backgroundColor: p.chip,
          borderRadius: 10,
          paddingHorizontal: 9,
          paddingVertical: 6,
        }}
      >
        <Input
          value={json()}
          onChange={(e) => json.set(e.value)}
          multiline
          placeholder='{"tenantId":"100024","token":"…"}'
          style={{ flex: 1, fontSize: 10.5, lineHeight: 15, color: p.text }}
        />
      </View>

      <Text style={{ fontSize: 9.5, color: p.faint }}>{t("settings.hostLabel")}</Text>
      <View style={{ backgroundColor: p.chip, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 5 }}>
        <Input
          value={host()}
          onChange={(e) => host.set(e.value)}
          placeholder="https://mt-dev-inbox-server.watiapp.io"
          style={{ fontSize: 11, color: p.text }}
        />
      </View>

      {error() ? <Text style={{ fontSize: 10, color: p.danger }}>{error()}</Text> : null}

      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {live() ? (
          <View onPress={() => drop()} style={{ cursor: "pointer", paddingVertical: 6 }}>
            <Text style={{ fontSize: 11, color: p.danger }}>{t("settings.disconnect")}</Text>
          </View>
        ) : null}

        <View style={{ flex: 1 }} />

        <View
          onPress={() => submit()}
          style={{
            paddingHorizontal: 12,
            paddingVertical: 6,
            borderRadius: 9,
            backgroundColor: busy() ? p.chip : p.accent,
            cursor: busy() ? "default" : "pointer",
          }}
          hoverStyle={busy() ? undefined : { opacity: 0.9 }}
        >
          <Text style={{ fontSize: 11.5, fontWeight: "600", color: busy() ? p.faint : "#FFFFFF" }}>
            {busy() ? t("settings.connecting") : live() ? t("settings.reconnect") : t("settings.connect")}
          </Text>
        </View>
      </View>
    </View>
  );
}
