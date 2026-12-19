import { t } from "./i18n";

export interface AIMessage {
  id: string;
  text: string;
  mine: boolean;
}

type Fields = Record<string, unknown>;
function fields(value: unknown): Fields {
  return value && typeof value === "object" ? value as Fields : {};
}
function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function messageText(message: Fields): string {
  const plain = text(message.text);
  if (plain) return plain;
  const parts: string[] = [];
  let rich = Array.isArray(message.attachments) && message.attachments.length > 0;
  for (const block of Array.isArray(message.blocks) ? message.blocks : []) {
    const { type, data } = fields(block);
    if (type === "text" || type === "markdown") {
      const part = text(fields(data).text) || text(fields(data).markdown);
      if (part) parts.push(part);
    } else if (type && type !== "reasoning" && type !== "tool") rich = true;
  }
  return parts.join("\n\n") || (rich ? t("ai.unsupported") : "");
}

export function historyMessages(data: unknown): AIMessage[] {
  const { messages } = fields(data);
  if (!Array.isArray(messages)) return [];
  const result: AIMessage[] = [];
  for (const row of messages) {
    const message = fields(row);
    const { role, origin } = message;
    if (origin === "system" || (role !== "user" && role !== "assistant")) continue;
    const id = text(message.id);
    const body = messageText(message);
    if (id && body) result.push({ id, text: body, mine: role === "user" });
  }
  return result;
}

function failure(status: number, code: unknown): Error {
  if (status === 429 || code === "trial_limit_reached" || code === "hourly_agent_cap") return new Error(t("ai.limit"));
  if (status === 401 || status === 403) return new Error(t("ai.denied"));
  return new Error(t("ai.unavailable"));
}

export function finalAnswer(value: unknown): string {
  const message = fields(value);
  const answer = messageText(message);
  if (!answer || (message.role && message.role !== "assistant")) throw new Error(t("ai.interrupted"));
  return answer;
}

export async function readTurn(
  response: Response,
  onStart: (id: string) => void,
  onText: (cumulative: string) => void,
): Promise<string> {
  const interrupted = () => new Error(t("ai.interrupted"));
  function started(data: Fields) {
    const id = text(data.turn_id);
    if (id) onStart(id);
  }
  if (!response.ok || !response.headers.get("content-type")?.includes("text/event-stream")) {
    const data = fields(await response.json().catch(() => null));
    if (!response.ok || data.error || data.errorCode) throw failure(response.status, data.errorCode);
    started(data);
    return finalAnswer(data.message);
  }
  if (!response.body) throw interrupted();
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const invalid = new Set<string>();
  let current = "", draft = "", buffer = "";
  function dispatch(frame: string) {
    let event = "";
    const lines: string[] = [];
    for (const line of frame.split(/\r?\n/)) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      if (line.startsWith("data:")) lines.push(line.slice(5));
    }
    if (!lines.length) return;
    let data: Fields;
    try { data = fields(JSON.parse(lines.join("\n"))); } catch { throw interrupted(); }
    const id = text(data.candidate_id);
    if (event === "turn_started") started(data);
    if (event === "candidate_started" && id !== current && !invalid.has(id)) {
      current = id;
      if (draft) onText(draft = "");
    }
    if (event === "candidate_invalidated" && id) {
      invalid.add(id);
      if ((!current || current === id) && draft) onText(draft = "");
    }
    if (event === "llm_stream" && typeof data.content === "string" && data.content) {
      if (id && (invalid.has(id) || (current && current !== id))) return;
      onText(draft += data.content);
    }
    if (event === "error") throw failure(response.status, data.errorCode);
    if (event === "done") return finalAnswer(data.message);
  }
  try {
    while (true) {
      const { value, done } = await reader.read().catch(() => { throw interrupted(); });
      buffer += decoder.decode(value, { stream: !done });
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = done ? "" : frames.pop()!;
      for (const frame of frames) {
        const answer = dispatch(frame);
        if (answer) return answer;
      }
      if (done) throw interrupted();
    }
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
