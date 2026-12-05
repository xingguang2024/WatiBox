import { live, sendDemo } from "./state";
import { sendLive } from "./live";

/** One send path for both modes: demo echoes on a timer, live posts to Wati. */
export async function submit(text: string): Promise<void> {
  const body = text.trim();
  if (!body) return;
  if (live()) await sendLive(body);
  else sendDemo(body);
}
