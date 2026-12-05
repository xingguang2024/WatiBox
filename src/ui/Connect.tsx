import { effect, signal, Text, View } from "nsh";
import { Input } from "nsh/base";
import { HttpError } from "../api";
import { connect, disconnect } from "../live";
import { loadSession, parseProfile, saveSession, type Session } from "../session";
import { live } from "../state";
import { palette } from "../theme";

const error = signal("");
const busy = signal(false);
const json = signal("");
const host = signal("https://mt-dev-inbox-server.watiapp.io");

/** The connect sheet: paste the profile JSON the web app's login returns. */
export function Connect(props: { onClose: () => void }) {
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
      if (count === 0) error.set("连接成功，但这个账号当前没有会话");
      else props.onClose();
    } catch (e) {
      error.set(
        e instanceof HttpError
          ? `请求失败（HTTP ${e.status}），检查 host / tenant`
          : e instanceof Error
            ? e.message
            : "连接失败",
      );
    } finally {
      busy.set(false);
    }
  }

  async function drop(): Promise<void> {
    disconnect();
    await saveSession(null);
    json.set("");
    props.onClose();
  }

  return (
    <View
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        backgroundColor: p.surface,
        padding: 14,
        gap: 8,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Text style={{ flex: 1, fontSize: 13, fontWeight: "600", color: p.text }}>连接 Wati</Text>
        <View onPress={props.onClose} style={{ cursor: "pointer", padding: 4 }}>
          <Text style={{ fontSize: 12, color: p.faint }}>✕</Text>
        </View>
      </View>

      <Text style={{ fontSize: 10, lineHeight: 15, color: p.sub }}>
        {live()
          ? "已连接。改完 token / tenant 后点「重新连接」即可切换。"
          : "在浏览器登录后，把 /api/v1/accounts/auth/profile 的响应整段粘进来（含 token）。"}
      </Text>

      <View
        style={{
          flex: 1,
          minHeight: 120,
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

      <Text style={{ fontSize: 9.5, color: p.faint }}>API host（只填域名，不要带 /100110）</Text>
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
            <Text style={{ fontSize: 11, color: p.danger }}>断开</Text>
          </View>
        ) : null}

        <View style={{ flex: 1 }} />

        <View onPress={props.onClose} style={{ paddingHorizontal: 10, paddingVertical: 6, cursor: "pointer" }}>
          <Text style={{ fontSize: 11.5, color: p.sub }}>取消</Text>
        </View>

        <View
          onPress={() => submit()}
          style={{
            paddingHorizontal: 12,
            paddingVertical: 6,
            borderRadius: 9,
            backgroundColor: busy() ? p.chip : p.accent,
            cursor: busy() ? "default" : "pointer",
          }}
        >
          <Text style={{ fontSize: 11.5, fontWeight: "600", color: busy() ? p.faint : "#FFFFFF" }}>
            {busy() ? "连接中…" : live() ? "重新连接" : "连接"}
          </Text>
        </View>
      </View>
    </View>
  );
}
