// A minimal SignalR client over a raw WebSocket: Wati's web client connects
// with `skipNegotiation`, so there is no `/negotiate` step — just the JSON
// protocol with records terminated by 0x1E.
//
//   handshake → {"protocol":"json","version":1}\u001e      ← {}\u001e
//   server    → {"type":1,"target":"sendTextMessage","arguments":[…]}
//   ping      → {"type":6}\u001e (every 15s, the server's KeepAliveInterval)
//   close     → {"type":7,"error":"…","allowReconnect":true}\u001e

import { signal } from "nsh";
import { log } from "./log";

export const signalrConnected = signal(false);

export interface SignalRSession {
  host: string;
  tenantId: string;
  token: string;
}

type Listener = (target: string, args: unknown[]) => void;

/** What the hub said about the connection itself, as opposed to a message. */
export type Frame =
  | { kind: "message"; target: string; args: unknown[] }
  | { kind: "ping" }
  | { kind: "handshake" }
  | { kind: "close"; error?: string; allowReconnect: boolean }
  | { kind: "other" };

const listeners = new Set<Listener>();
let socket: WebSocket | null = null;
let pingTimer: number | undefined;
let retryTimer: number | undefined;
let retry = 0;
let stopping = true;
let session: SignalRSession | null = null;
let buffer = "";
/** Set while the handshake is out; `{}` (type 3 without an error) clears it. */
let handshaking = false;
/** Called when the hub refuses the token: the caller refreshes or ends the session. */
let onAuthError: (() => void) | null = null;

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

/**
 * What one record means. A handshake answer is type 3: with an `error` it is a
 * refusal (an unknown token says so here), without one it is the `{}` that
 * means "connected". A close is type 7; `allowReconnect: false` means the
 * server does not want us back with these credentials.
 */
export function classifyFrame(frame: string): Frame {
  let message: { type?: number; target?: string; arguments?: unknown[]; error?: string; allowReconnect?: boolean };
  try {
    message = JSON.parse(frame) as typeof message;
  } catch {
    return { kind: "other" };
  }

  switch (message.type) {
    case 1:
      return typeof message.target === "string"
        ? { kind: "message", target: message.target, args: Array.isArray(message.arguments) ? message.arguments : [] }
        : { kind: "other" };
    case 6:
      return { kind: "ping" };
    case 7:
      return { kind: "close", error: message.error, allowReconnect: message.allowReconnect !== false };
    case 3:
    case undefined:
      // `{}` is the handshake answer; a type 3 with an error is a refusal of it.
      return message.error ? { kind: "close", error: message.error, allowReconnect: false } : { kind: "handshake" };
    default:
      return { kind: "other" };
  }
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
  } catch (error) {
    log.warn("signalr", "socket could not be opened", error);
    scheduleRetry();
    return;
  }
  socket = ws;
  buffer = "";
  handshaking = false;

  // An old socket can finish closing after a token rotation has opened its replacement.
  ws.onopen = () => {
    if (ws !== socket) return;
    send({ protocol: "json", version: 1 });
    handshaking = true;
    retry = 0;
    if (pingTimer !== undefined) clearInterval(pingTimer);
    pingTimer = setInterval(() => send({ type: 6 }), 15_000);
  };

  ws.onmessage = (event: { data: unknown }) => {
    if (ws !== socket || typeof event.data !== "string") return;
    const split = splitFrames(event.data, buffer);
    buffer = split.rest;
    for (const frame of split.frames) {
      if (ws !== socket) break;
      handleFrame(frame);
    }
  };

  ws.onclose = (event: { code?: number; reason?: string }) => {
    if (ws !== socket) return;
    const wasHandshaking = handshaking;
    handshaking = false;
    signalrConnected.set(false);
    socket = null;
    if (pingTimer !== undefined) {
      clearInterval(pingTimer);
      pingTimer = undefined;
    }
    // A socket closed before the hub answered the handshake, with a 1008
    // (policy) code, is the hub refusing the token: reconnecting with the same
    // one would loop until the end of time.
    if (wasHandshaking && event.code === 1008) {
      log.warn("signalr", "hub refused the handshake", event.reason);
      authFailed();
      return;
    }
    log.info("signalr", "socket closed", `code ${event.code ?? "?"}${event.reason ? ` ${event.reason}` : ""}`);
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
  const classified = classifyFrame(frame);

  switch (classified.kind) {
    case "ping":
      send({ type: 6 });
      return;
    case "handshake":
      handshaking = false;
      // Only now is the hub taking messages: the list poll backs off on this.
      signalrConnected.set(true);
      log.info("signalr", "connected");
      return;
    case "close": {
      signalrConnected.set(false);
      // A refused handshake (type 3 with an error) or a close that says not to
      // come back: the token is the problem, not the network.
      const refused = !classified.allowReconnect;
      if (refused) {
        log.warn("signalr", "hub closed the connection", classified.error);
        authFailed();
        return;
      }
      // The server closed it deliberately and allows a return: reconnect
      // after a beat, through the normal retry path.
      log.info("signalr", "hub closed the connection, reconnecting", classified.error);
      socket?.close();
      return;
    }
    case "message":
      if (classified.target === "AuthError" || classified.target === "logout") {
        authFailed();
        return;
      }
      for (const listener of listeners) {
        try {
          listener(classified.target, classified.args);
        } catch (error) {
          // one bad listener must not stop the others
          log.error("signalr", "listener threw", error);
        }
      }
      return;
    case "other":
      return;
  }
}

/** Hands the auth problem to the session layer, once per socket. */
function authFailed(): void {
  stopSocket();
  if (!onAuthError) return;
  const call = onAuthError;
  onAuthError = null;
  try {
    call();
  } catch (error) {
    log.error("signalr", "auth handler threw", error);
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

/** Stops the socket without scheduling a retry; the session layer decides what is next. */
function stopSocket(): void {
  if (pingTimer !== undefined) {
    clearInterval(pingTimer);
    pingTimer = undefined;
  }
  const ws = socket;
  socket = null;
  handshaking = false;
  signalrConnected.set(false);
  if (ws) {
    try {
      ws.close();
    } catch {
      // already gone
    }
  }
}

export function startSignalR(next: SignalRSession, onAuth?: () => void): void {
  stopSignalR();
  stopping = false;
  session = next;
  retry = 0;
  onAuthError = onAuth ?? null;
  open();
}

export function stopSignalR(): void {
  stopping = true;
  onAuthError = null;
  if (retryTimer !== undefined) {
    clearTimeout(retryTimer);
    retryTimer = undefined;
  }
  stopSocket();
}
