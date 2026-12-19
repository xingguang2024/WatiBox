import { Clipboard, effect, signal, Text, View } from "nsh";
import { Input } from "nsh/base";
import { HttpError, sessionStatus } from "../api";
import { dateLabel, t } from "../i18n";
import { connect, disconnect } from "../live";
import { loadSession, nextRefreshAt, parseProfile, saveSession, type Session } from "../session";
import { live } from "../state";
import { palette } from "../theme";

const error = signal("");
const busy = signal(false);
const json = signal("");
const host = signal("https://mt-dev-inbox-server.watiapp.io");
const saved = signal<Session | null>(null);

function timestamp(ms?: number): string {
  if (!ms || !Number.isFinite(ms)) return "—";
  const at = new Date(ms);
  return `${dateLabel(at)} ${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;
}

function sessionLine(session: Session): string {
  const expiry = session.expiresAt && Date.now() >= session.expiresAt
    ? t("settings.expired")
    : t("settings.validUntil");
  return [session.tenantId, session.host.replace(/^https:\/\//, ""), `${expiry} ${timestamp(session.expiresAt)}`].join(" · ");
}

function savedDetails(stored: Session): string {
  const status = sessionStatus();
  const matches = status?.session.tenantId === stored.tenantId && status.session.host === stored.host;
  const session = matches ? status.session : stored;
  const failure = matches ? status.failure : undefined;
  const next = failure === "rejected" ? undefined
    : matches && status.retryAt ? status.retryAt : nextRefreshAt(session);
  const lines = [
    `${t("settings.savedSession")}: ${sessionLine(session)}`,
    `${t("settings.lastRefresh")}: ${timestamp(session.lastRefreshAt)}`,
    `${t("settings.nextRefresh")}: ${timestamp(next)}`,
  ];
  if (failure === "transient") {
    const reason = status?.httpStatus ? `HTTP ${status.httpStatus}` : t("settings.refreshNetwork");
    lines.push(`${t("settings.refreshTransient")} (${reason})`);
  }
  if (failure === "rejected") lines.push(t("settings.refreshRejected"));
  if (failure === "storage") lines.push(t("settings.refreshStorage"));
  return lines.join("\n");
}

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
      const stored = await loadSession();
      if (cancelled) return;
      saved.set(stored);
      // The field stays empty on purpose: prefilling it made a silent paste look
      // like a reconnect, and the old token was then sent without anyone noticing.
      if (stored) host.set(stored.host);
    })();
    return () => {
      cancelled = true;
    };
  });

  async function submit(): Promise<void> {
    if (busy()) return;
    busy.set(true);
    error.set("");

    let session: Session | null = null;
    try {
      const text = json().trim();
      session = text ? parseProfile(text, host()) : await loadSession();
      if (!session) throw new Error(t("settings.noProfile"));

      const count = await connect(session);
      json.set("");
      saved.set(session);
      if (count === 0) error.set(t("settings.noConversations"));
      else props.onDone();
    } catch (e) {
      const message =
        e instanceof HttpError
          ? `${t("settings.httpFailed")}${e.status})`
          : e instanceof Error
            ? e.message
            : t("settings.connectFailed");
      // Show what was actually sent: a stale profile is invisible otherwise.
      error.set(session ? `${message}\n${sessionLine(session)}` : message);
    } finally {
      busy.set(false);
    }
  }

  /** Pulls the profile straight from the clipboard: a long paste can be lost. */
  async function paste(): Promise<void> {
    const text = (await Clipboard.readText()).trim();
    if (!text) {
      error.set(t("settings.noProfile"));
      return;
    }
    error.set("");
    json.set(text);
    saved.set(null);
  }

  async function drop(): Promise<void> {
    disconnect();
    await saveSession(null);
    saved.set(null);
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
          borderWidth: 1,
          borderColor: p.hair,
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

      {saved() ? (
        <Text style={{ fontSize: 9.5, lineHeight: 14, color: p.sub }}>{savedDetails(saved()!)}</Text>
      ) : null}

      <View
        onPress={() => void paste()}
        style={{ alignSelf: "flex-start", paddingVertical: 3, cursor: "pointer" }}
        hoverStyle={{ opacity: 0.7 }}
      >
        <Text style={{ fontSize: 10, color: p.accent }}>{t("settings.paste")}</Text>
      </View>

      <Text style={{ fontSize: 9.5, color: p.faint }}>{t("settings.hostLabel")}</Text>
      <View
        style={{
          backgroundColor: p.chip,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: p.hair,
          paddingHorizontal: 9,
          paddingVertical: 5,
        }}
      >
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
