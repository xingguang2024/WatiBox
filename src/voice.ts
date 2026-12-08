// Voice notes: the nshm records, this module packs the take and sends it.
//
// Recording needs the microphone grant. `micStatus()` reads it,
// `requestMic()` raises the system prompt, and only then does `startRecording()`
// have a chance: `Voice.start()` refuses anything but `authorized`.

import { Voice } from "watibox-native";

export interface VoiceTake {
  /** AAC/m4a, base64. */
  data: string;
  size: number;
  seconds: number;
}

/** What the system says about the microphone. */
export type MicStatus = "authorized" | "undetermined" | "denied" | "restricted" | "unsupported";

const STATUSES: MicStatus[] = ["authorized", "undetermined", "denied", "restricted", "unsupported"];

function parse(raw: string): MicStatus {
  return STATUSES.find((s) => s === raw) ?? "unsupported";
}

/** The current grant; `undetermined` is the one a prompt can still change. */
export function micStatus(): MicStatus {
  try {
    return parse(Voice.status());
  } catch {
    return "unsupported";
  }
}

/** Shows the system prompt; the answer lands in `micStatus()` afterwards. */
export function requestMic(): boolean {
  try {
    return Voice.request();
  } catch {
    return false;
  }
}

/** False unless the microphone is already allowed. */
export function startRecording(): boolean {
  return Voice.start();
}

export function stopRecording(): VoiceTake | null {
  const raw = Voice.stop();
  if (!raw) return null;
  try {
    const take = JSON.parse(raw) as VoiceTake;
    return take.data ? take : null;
  } catch {
    return null;
  }
}

export function cancelRecording(): void {
  Voice.cancel();
}
