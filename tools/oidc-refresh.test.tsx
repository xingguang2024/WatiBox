// The token renewal, against a stubbed identity provider.
//
// The web app renews with the OAuth refresh_token grant (`doTokenRefresh` in
// wati-frontend-app): a new access token *and* a rotated refresh token, both
// written back. A transient failure (5xx, offline) must not end the session;
// only an OAuth rejection does.
import { expect, open, test } from "nsh/test";

const TOKEN_URL = "POST https://mt-dev-auth.watiapp.io/api/oauth/token";

const TENANT_URL = "POST https://mt-dev-analytics-server.watiapp.io/100374/api/v1/accounts/refreshToken";
const rotation = {
  status: 200,
  body: { access_token: "new-access", refresh_token: "rt-2", expires_in: 1800 },
};

async function refresh(app: Awaited<ReturnType<typeof open>>, action = "refresh") {
  await app.press("id:" + action);
  // The transient path sleeps for 1s and 3s before settling.
  for (let i = 0; i < 60; i++) {
    await app.wait(100);
    const text = app.texts().find((t) => t.startsWith("{"));
    if (text) return JSON.parse(text) as {
      outcome: string;
      concurrentOutcome: string;
      token: string;
      refreshToken: string;
      renewed: boolean;
      savedToken: string;
      savedRefreshToken: string;
    };
  }
  throw new Error("Refresh did not settle within 6 seconds");
}

test("concurrent refreshes share one grant and persist both rotated tokens", async () => {
  const app = await open("./oidc-refresh.tsx", { network: { [TOKEN_URL]: rotation } });
  const data = await refresh(app);
  expect(data.concurrentOutcome).toBe("ok");
  expect(data.savedToken).toBe("new-access");
  expect(data.savedRefreshToken).toBe("rt-2");
  expect(data.outcome).toBe("ok");
  expect(data.token).toBe("new-access");
  expect(data.refreshToken).toBe("rt-2");
  expect(data.renewed).toBe(true);

  // The grant the web app sends: form-encoded, the refresh token, the public client.
  expect(app.requests()).toHaveLength(1);
  const body = app.requests()[0]?.body ?? "";
  expect(body).toContain("grant_type=refresh_token");
  expect(body).toContain("refresh_token=rt-1");
  expect(body).toContain("client_id=web_client");
});

test("an OAuth error ends the session (rejected)", async () => {
  const app = await open("./oidc-refresh.tsx", {
    network: { [TOKEN_URL]: { status: 400, body: { error: "invalid_grant" } } },
  });
  const data = await refresh(app);
  expect(data.outcome).toBe("rejected");
  expect(data.token).toBe("old-access");
});

test("a 5xx stays transient after three attempts without tenant fallback", async () => {
  const app = await open("./oidc-refresh.tsx", {
    network: {
      [TOKEN_URL]: { status: 502, body: "bad gateway" },
      [TENANT_URL]: { status: 401, body: "unauthorized" },
    },
  });
  const data = await refresh(app);
  expect(data.outcome).toBe("transient");
  expect(data.concurrentOutcome).toBe("transient");
  expect(data.token).toBe("old-access");
  expect(data.savedRefreshToken).toBe("rt-1");
  expect(app.requests()).toHaveLength(3);
  for (const request of app.requests()) expect("POST " + request.url).toBe(TOKEN_URL);
});

test("a late rotation cannot overwrite a switched session", async () => {
  const app = await open("./oidc-refresh.tsx", { network: { [TOKEN_URL]: rotation } });
  const data = await refresh(app, "switch");
  expect(app.requests()).toHaveLength(1);
  expect(data.token).toBe("other-access");
  expect(data.refreshToken).toBe("other-rt");
  expect(data.savedToken).toBe("other-access");
  expect(data.savedRefreshToken).toBe("other-rt");
});

test("waking renews an opaque legacy token without waiting for a timer", async () => {
  const time = 1700000000000;
  const key = "wati.session.v1";
  const app = await open("../App.tsx", {
    clock: { time }, platform: "web",
    storage: { [key]: JSON.stringify({ host: "https://mt-dev-analytics-server.watiapp.io", tenantId: "100374", token: "opaque", savedAt: time }) },
    network: {
      [TENANT_URL]: { status: 200, body: { token: "renewed" } },
      "POST *": { status: 200, body: { ok: true, conversations: [] } },
    },
  });
  await app.wait(200);
  expect(app.requests().some(r => r.url.endsWith("/refreshToken"))).toBe(false);
  if (!app.clock) throw new Error("Expected a manual clock");
  app.clock.setSystemTime(time + 16 * 60_000);
  await app.wake();
  await app.wait(100);
  expect(JSON.parse(app.storage()[key]).token).toBe("renewed");
  expect(app.requests().filter(r => r.url.endsWith("/refreshToken"))).toHaveLength(1);
});

test("a profile 401 retries once with the newly issued bearer", async () => {
  const key = "wati.session.v1";
  const host = "https://mt-dev-analytics-server.watiapp.io";
  const profile = `${host}/100374/api/v1/accounts/auth/profile`;
  const app = await open("../App.tsx", {
    platform: "web",
    storage: { [key]: JSON.stringify({ host, tenantId: "100374", token: "old-access", refreshToken: "rt-1", savedAt: Date.now() }) },
    network: {
      [TOKEN_URL]: rotation,
      [`POST ${profile}`]: request => Object.values(request.headers).includes("Bearer new-access")
        ? { status: 200, body: { ok: true } } : { status: 401, body: {} },
      "POST *": { status: 200, body: { conversations: [] } },
    },
  });
  await app.waitUntil(() => app.requests().some(r => r.url.endsWith("/conversations/list")));
  const attempts = app.requests().filter(r => r.url === profile);
  expect(attempts).toHaveLength(2);
  expect(Object.values(attempts[0].headers)).toContain("Bearer old-access");
  expect(Object.values(attempts[1].headers)).toContain("Bearer new-access");
  expect(JSON.parse(app.storage()[key]).refreshToken).toBe("rt-2");
});
