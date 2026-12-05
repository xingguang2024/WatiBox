// A minimal SignalR client over a raw WebSocket: Wati's web client connects
// with `skipNegotiation`, so there is no `/negotiate` step — just the JSON
// protocol with records terminated by 0x1E.
//
//   handshake → {"protocol":"json","version":1}\u001e      ← {}\u001e
//   server    → {"type":1,"target":"sendTextMessage","arguments":[…]}
//   ping      → {"type":6}\u001e (every 15s, the server's KeepAliveInterval)

import { signal } from "nsh";

export const signalrConnected = signal(false);

export interface SignalRSession {
  host: string;
  tenantId: string;
  token: string;
}

type Listener = (target: string, args: unknown[]) => void;

const listeners = new Set<Listener>();
let socket: WebSocket | null = null;
let pingTimer: number | undefined;
let retryTimer: number | undefined;
let retry = 0;
let stopping = true;
let session: SignalRSession | null = null;
let buffer = "";

export function onSignalR(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The hub URL the web client uses (no `/negotiate`, token in the query). */
export function chatUrl(current: SignalRSession, sessionId = "s"): string {
  const scheme = current.host.startsWith("https") ? "wss" : "ws";
  const host = current.host.replace(/^https?:\/\//, "").replace(/\/+$/, "");
  return `${scheme}://${host}/${encodeURIComponent(current.tenantId)}/chat?sessionId=${sessionId}&clientType=web&access_token=${encodeURIComponent(current.token)}`;
}

function send(payload: unknown): void {
  const ws = socket;
  if (!ws) return;
  try {
    ws.send(`${JSON.stringify(payload)}\u001e`);
  } catch {
    // the socket is going away; onclose will take over
  }
}

function open(): void {
  if (stopping || !session) return;

  let ws: WebSocket;
  try {
    ws = new WebSocket(chatUrl(session, `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`));
  } catch {
    scheduleRetry();
    return;
  }
  socket = ws;
  buffer = "";

  ws.onopen = () => {
    send({ protocol: "json", version: 1 });
    retry = 0;
    signalrConnected.set(true);
    if (pingTimer !== undefined) clearInterval(pingTimer);
    pingTimer = setInterval(() => send({ type: 6 }), 15_000);
  };

  ws.onmessage = (event: { data: unknown }) => {
    if (typeof event.data !== "string") return;
    const split = splitFrames(event.data, buffer);
    buffer = split.rest;
    for (const frame of split.frames) handleFrame(frame);
  };

  ws.onclose = () => {
    signalrConnected.set(false);
    socket = null;
    if (pingTimer !== undefined) {
      clearInterval(pingTimer);
      pingTimer = undefined;
    }
    scheduleRetry();
  };

  ws.onerror = () => {
    // onclose follows; nothing to do here
  };
}

/** Splits a chunk on the 0x1E record separator, keeping an incomplete tail. */
export function splitFrames(chunk: string, pending: string): { frames: string[]; rest: string } {
  const buffer = pending + chunk;
  const frames = buffer.split("\u001e");
  const rest = frames.pop() ?? "";
  return { frames: frames.filter((frame) => frame.length > 0), rest };
}

function handleFrame(frame: string): void {
  let message: { type?: number; target?: string; arguments?: unknown[] };
  try {
    message = JSON.parse(frame) as typeof message;
  } catch {
    return;
  }

  if (message.type === 6) {
    send({ type: 6 });
    return;
  }

  if (message.type === 7) {
    // The server closed the connection deliberately; reconnect after a beat.
    signalrConnected.set(false);
    return;
  }

  if (message.type === 1 && typeof message.target === "string") {
    const args = Array.isArray(message.arguments) ? message.arguments : [];
    for (const listener of listeners) {
      try {
        listener(message.target, args);
      } catch {
        // one bad listener must not stop the others
      }
    }
  }
}

function scheduleRetry(): void {
  if (stopping) return;
  if (retryTimer !== undefined) return;
  retry += 1;
  const delay = Math.min(30_000, 1000 * 2 ** Math.min(5, retry));
  retryTimer = setTimeout(() => {
    retryTimer = undefined;
    open();
  }, delay);
}

export function startSignalR(next: SignalRSession): void {
  stopSignalR();
  stopping = false;
  session = next;
  retry = 0;
  open();
}

export function stopSignalR(): void {
  stopping = true;
  if (retryTimer !== undefined) {
    clearTimeout(retryTimer);
    retryTimer = undefined;
  }
  if (pingTimer !== undefined) {
    clearInterval(pingTimer);
    pingTimer = undefined;
  }
  const ws = socket;
  socket = null;
  signalrConnected.set(false);
  if (ws) {
    try {
      ws.close();
    } catch {
      // already gone
    }
  }
}
