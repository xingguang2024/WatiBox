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

export class TurnInterrupted extends Error {
  constructor() {
    super(t("ai.interrupted"));
    this.name = "TurnInterrupted";
  }
}

export function suggestionsOf(message: unknown): string[] {
  const { follow_up_actions, follow_ups } = fields(message);
  const labels = Array.isArray(follow_up_actions)
    ? follow_up_actions.map(action => text(fields(action).message)).filter(Boolean) : [];
  if (labels.length) return labels;
  return Array.isArray(follow_ups) ? follow_ups.map(text).filter(Boolean) : [];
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
  if (!answer || (message.role && message.role !== "assistant")) throw new TurnInterrupted();
  return answer;
}

export async function readTurn(
  response: Response,
  onStart: (id: string) => void,
  onText: (cumulative: string) => void,
  hooks: {
    activity?: () => void;
    tool?: (label: string) => void;
    suggestions?: (items: string[]) => void;
  } = {},
): Promise<string> {
  function suggest(data: Fields) {
    const nested = suggestionsOf(data.message);
    const items = nested.length ? nested : suggestionsOf(data);
    if (items.length) hooks.suggestions?.(items);
    return items.length > 0;
  }
  function started(data: Fields) {
    const id = text(data.turn_id);
    if (id) onStart(id);
  }
  if (!response.ok || !response.headers.get("content-type")?.includes("text/event-stream")) {
    const data = fields(await response.json().catch(() => null));
    if (!response.ok || data.error || data.errorCode) throw failure(response.status, data.errorCode);
    started(data);
    const answer = finalAnswer(data.message);
    suggest(data);
    return answer;
  }
  if (!response.body) throw new TurnInterrupted();
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const invalid = new Set<string>();
  let current = "", draft = "", buffer = "";
  let answer = "";
  let timeout: ReturnType<typeof setTimeout> | undefined;
  function dispatch(frame: string) {
    let event = "";
    const lines: string[] = [];
    for (const line of frame.split(/\r?\n/)) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      if (line.startsWith("data:")) lines.push(line.slice(5));
    }
    if (!lines.length || (answer && event !== "follow_ups")) return;
    let data: Fields;
    try { data = fields(JSON.parse(lines.join("\n"))); } catch { throw new TurnInterrupted(); }
    if (event === "follow_ups") {
      suggest(data);
      return answer;
    }
    const id = text(data.candidate_id);
    if (event === "tool_executed" && text(data.label)) hooks.tool?.(text(data.label));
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
    if (event === "error") {
      if (text(data.turn_id)) {
        started(data);
        throw new TurnInterrupted();
      }
      throw failure(response.status, data.errorCode);
    }
    if (event === "done") {
      answer = finalAnswer(data.message);
      if (!hooks.suggestions || suggest(data)) return answer;
      // A separate follow_ups frame may arrive after the committed answer.
      timeout = setTimeout(() => { void reader.cancel().catch(() => {}); }, 450);
    }
  }
  try {
    while (true) {
      const { value, done } = await reader.read().catch(() => { throw new TurnInterrupted(); });
      if (value) hooks.activity?.();
      buffer += decoder.decode(value, { stream: !done });
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = done ? "" : frames.pop()!;
      for (const frame of frames) {
        const result = dispatch(frame);
        if (result) return result;
      }
      if (done && answer) return answer;
      if (done) throw new TurnInterrupted();
    }
  } catch (error) {
    // Optional trailing frames cannot invalidate a successful done event.
    if (answer) return answer;
    throw error;
  } finally {
    clearTimeout(timeout);
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
