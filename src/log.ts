// The app's log. A ring buffer in memory, so a support request can ask for
// "the last 200 lines" without the app having written anything to disk; the
// console mirror is what `nsh run` and the packaged app's stderr show.
//
// There is no `process.on("uncaughtException")` here: nsh runs the JS on the
// platform's own thread. Errors are caught where they happen (the ErrorBoundary
// in App.tsx, the `report` call in every `catch` that would otherwise be
// silent) and routed through `error()`.

export type Level = "debug" | "info" | "warn" | "error";

export interface Entry {
  at: number;
  level: Level;
  /** The area the line came from (`api`, `signalr`, `session`). */
  tag: string;
  message: string;
  detail?: string;
}

/** How many lines are kept. A longer history is a file, not a buffer. */
const CAPACITY = 200;

const entries: Entry[] = [];
/** Set by the tests, so a line can be asserted on without the console. */
let sink: ((entry: Entry) => void) | null = null;

function push(level: Level, tag: string, message: string, detail?: unknown): void {
  const text = describe(detail);
  const entry: Entry = { at: Date.now(), level, tag, message, detail: text || undefined };
  entries.push(entry);
  if (entries.length > CAPACITY) entries.splice(0, entries.length - CAPACITY);

  if (sink) {
    try {
      sink(entry);
    } catch {
      // a sink must not take the app down
    }
  }

  const line = `[${tag}] ${message}${text ? ` — ${text}` : ""}`;
  // The console is the only channel a packaged app has; errors go to stderr
  // so Console.app shows them.
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

function describe(value: unknown): string {
  if (value === undefined || value === null) return "";
  // The stack of a bundled app names frames only; the message goes first so a
  // line reads the same whatever the platform put in `stack`.
  if (value instanceof Error) return value.stack ? `${value.message}\n${value.stack}` : value.message;
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export const log = {
  debug: (tag: string, message: string, detail?: unknown) => push("debug", tag, message, detail),
  info: (tag: string, message: string, detail?: unknown) => push("info", tag, message, detail),
  warn: (tag: string, message: string, detail?: unknown) => push("warn", tag, message, detail),
  error: (tag: string, message: string, detail?: unknown) => push("error", tag, message, detail),

  /** The kept lines, oldest first. */
  tail(count = CAPACITY): Entry[] {
    return entries.slice(-count);
  },

  /** The kept lines as text, for a "copy diagnostics" action. */
  dump(): string {
    return entries
      .map((entry) => {
        const time = new Date(entry.at).toISOString();
        return `${time} ${entry.level.padEnd(5)} ${entry.tag}: ${entry.message}${entry.detail ? ` — ${entry.detail}` : ""}`;
      })
      .join("\n");
  },

  /** For tests; pass null to detach. */
  listen(next: ((entry: Entry) => void) | null): void {
    sink = next;
  },

  clear(): void {
    entries.length = 0;
  },
};

/** What an unknown thrown value says, as one line. */
export function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return describe(error) || "unknown error";
}
