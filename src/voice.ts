// Voice notes: the nshm records, this module packs the take and sends it.

import { Voice } from "watiinbox-native";

export interface VoiceTake {
  /** AAC/m4a, base64. */
  data: string;
  size: number;
  seconds: number;
}

/** False where the microphone is refused (a dev host has no usage description). */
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
