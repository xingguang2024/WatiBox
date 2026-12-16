import { Text, mount, signal } from "nsh";
import { refreshSession, setSession } from "../src/api";
import type { Session } from "../src/session";

const result = signal("pending");

function App() {
  const session: Session = {
    host: "https://mt-dev-analytics-server.watiapp.io",
    tenantId: "100374",
    token: "old-access",
    refreshToken: "rt-1",
    tokenIssuedAt: Math.floor(Date.now() / 1000) - 3600,
    expiresAt: Date.now() + 60_000,
    savedAt: Date.now(),
  };
  setSession(session);
  void refreshSession().then((outcome) => {
    result.set(JSON.stringify({
      outcome,
      token: session.token,
      refreshToken: session.refreshToken,
      hasExpiry: session.expiresAt !== undefined,
    }));
  });
  return <Text testID="result">{result()}</Text>;
}

mount(() => <App />);
