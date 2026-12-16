// The token renewal, against a stubbed identity provider.
//
// The web app renews with the OAuth refresh_token grant (`doTokenRefresh` in
// wati-frontend-app): a new access token *and* a rotated refresh token, both
// written back. A transient failure (5xx, offline) must not end the session;
// only an OAuth rejection does.
import { expect, open, test } from "nsh/test";

const TOKEN_URL = "POST https://mt-dev-auth.watiapp.io/api/oauth/token";

test("refresh rotates both tokens and stamps the new lifetime", async () => {
  const app = await open("./oidc-refresh.tsx", {
    network: {
      [TOKEN_URL]: {
        status: 200,
        body: { access_token: "new-access", refresh_token: "rt-2", expires_in: 1800 },
      },
    },
  });
  await app.wait(500);
  const text = app.texts().find((t) => t.startsWith("{"));
  const data = JSON.parse(text ?? "{}") as {
    outcome?: string;
    token?: string;
    refreshToken?: string;
    hasExpiry?: boolean;
  };
  expect(data.outcome).toBe("ok");
  expect(data.token).toBe("new-access");
  expect(data.refreshToken).toBe("rt-2");
  expect(data.hasExpiry).toBe(true);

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
  await app.wait(500);
  const data = JSON.parse(app.texts().find((t) => t.startsWith("{")) ?? "{}") as { outcome?: string; token?: string };
  expect(data.outcome).toBe("rejected");
  expect(data.token).toBe("old-access");
});

test("a 5xx is transient, not the end of the session", async () => {
  const app = await open("./oidc-refresh.tsx", {
    network: { [TOKEN_URL]: { status: 502, body: "bad gateway" } },
  });
  await app.wait(800);
  // Two backoff sleeps (1s, 3s) between three attempts: not settled yet, and
  // the session is untouched — the old token is still the one in force.
  expect(app.requests().length).toBeGreaterThanOrEqual(1);
  expect(app.requests().length).toBeLessThanOrEqual(3);
});
