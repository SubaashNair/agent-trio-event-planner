// Reads the /api/plan NDJSON stream. No React or DOM APIs beyond fetch's Response, so node --test can run it.
import type { TrioEvent } from "./trio";

/** Reads NDJSON events. Returns true only if the run ended with a "done" or "error" event. */
export async function readStream(res: Response, onEvent: (e: TrioEvent) => void): Promise<boolean> {
  if (!res.body) throw new Error("Empty response stream.");
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  let finished = false;
  const handle = (line: string) => {
    const ev = JSON.parse(line) as TrioEvent;
    if (ev.type === "done" || ev.type === "error") finished = true;
    onEvent(ev);
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    lines.filter(Boolean).forEach(handle);
  }
  if (buffer.trim()) handle(buffer.trim()); // last line without a trailing newline
  return finished;
}
