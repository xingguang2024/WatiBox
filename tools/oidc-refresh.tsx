import { Text, View, mount, signal } from "nsh";
import { currentSession, refreshSession, setSession } from "../src/api";
import { loadSession, saveSession, type Session } from "../src/session";

const result = signal("pending");

async function run(switchSession: boolean) {
  const session: Session = {
    host: "https://mt-dev-analytics-server.watiapp.io",
    tenantId: "100374",
    token: "old-access",
    refreshToken: "rt-1",
    tokenIssuedAt: Math.floor(Date.now() / 1000) - 3600,
    expiresAt: Date.now() + 60_000,
    savedAt: Date.now(),
  };
  const replacement = { ...session, tenantId: "200000", token: "other-access", refreshToken: "other-rt" };
  // Seed storage before starting so a late write from the old account is observable.
  await saveSession(switchSession ? replacement : session);
  setSession(session);
  const pending = Promise.all([refreshSession(), refreshSession()]);
  if (switchSession) setSession(replacement);
  const [outcome, concurrentOutcome] = await pending;
  const saved = await loadSession();
  result.set(JSON.stringify({
    outcome,
    concurrentOutcome,
    token: currentSession()?.token,
    refreshToken: currentSession()?.refreshToken,
    renewed: (session.expiresAt ?? 0) > Date.now() + 1_700_000,
    savedToken: saved?.token,
    savedRefreshToken: saved?.refreshToken,
  }));
}

function App() {
  return (
    <View>
      <View testID="refresh" onPress={() => void run(false)}><Text>Refresh</Text></View>
      <View testID="switch" onPress={() => void run(true)}><Text>Switch</Text></View>
      <Text testID="result">{result()}</Text>
    </View>
  );
}

mount(() => <App />);
