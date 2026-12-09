"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { EventDraft } from "@/lib/schemas";
import { noSubscribe } from "./client-only";
import { CUTOFF, CUTOFF_WORD, MAX_CHARS, MIN_CHARS, REQUIRED, join, missingFields } from "@/lib/dictation";

// The slice of the browser's Web Speech API used here. Chrome and Safari expose it with a webkit prefix.
interface SpeechResult {
  isFinal: boolean;
  0: { transcript: string };
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<SpeechResult> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}
type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | undefined {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

// false during prerender, the real answer after hydration.
const useCanDictate = () =>
  useSyncExternalStore(
    noSubscribe,
    () => Boolean(recognitionCtor()),
    () => false,
  );

const SPEECH_ERRORS: Record<string, string> = {
  "not-allowed": "Microphone access is blocked. Allow it in the browser, or type instead.",
  "service-not-allowed": "Microphone access is blocked. Allow it in the browser, or type instead.",
  "audio-capture": "No microphone was found. You can type instead.",
  // "network" means the browser could not reach its own speech service (Brave, Arc, in-app browsers, VPNs),
  // not that the user is offline: this page loaded fine.
  network:
    "This browser can't reach its speech service, so dictation won't work here. Type your event instead, or open this page in Chrome, Edge or Safari.",
};

interface DescribeProps {
  disabled: boolean;
  /** Applies what was heard and returns the details as they now stand in the fields.
   *  With autoPlan, the parent also starts planning when nothing is missing. */
  onDraft: (draft: EventDraft, autoPlan: boolean) => EventDraft;
}

/** Say or type the event in plain words; the Intake agent turns it into the details below. */
export function Describe({ disabled, onDraft }: DescribeProps) {
  const speechSupported = useCanDictate();
  const [speechUnreachable, setSpeechUnreachable] = useState(false); // hide the mic once the service is known to fail
  const canDictate = speechSupported && !speechUnreachable;
  const [text, setText] = useState("");
  const [interim, setInterim] = useState("");
  const [listening, setListening] = useState(false);
  const [cutoffOn, setCutoffOn] = useState(false); // the cutoff word is English, so only offer it for English dictation
  const [filling, setFilling] = useState(false);
  const [note, setNote] = useState<{ kind: "error" | "info"; text: string } | null>(null);
  const recognition = useRef<Recognition | null>(null);
  const spokenOnto = useRef(""); // the text that was in the box when dictation started
  const cutoffHit = useRef(false); // the cutoff word was heard; ignore anything after it

  useEffect(() => () => recognition.current?.stop(), []); // mic off when the page goes away

  function toggleDictation() {
    if (listening) return recognition.current?.stop();
    const Ctor = recognitionCtor();
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = navigator.language || "en-US";
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      // Rebuild from the whole session each time, so a re-reported result can never be added twice.
      if (cutoffHit.current) return;
      const results = Array.from(e.results);
      const said = results
        .filter((r) => r.isFinal)
        .map((r) => r[0].transcript)
        .join(" ");
      if (rec.lang.startsWith("en") && CUTOFF.test(said)) {
        cutoffHit.current = true;
        const heard = join(spokenOnto.current, said.replace(CUTOFF, ""));
        setText(heard);
        setInterim("");
        rec.stop();
        if (heard.length >= MIN_CHARS) void fill(heard, true);
        return;
      }
      setText(join(spokenOnto.current, said));
      setInterim(
        results
          .filter((r) => !r.isFinal)
          .map((r) => r[0].transcript)
          .join(" "),
      );
    };
    rec.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      if (e.error === "network") setSpeechUnreachable(true);
      setNote({
        kind: "error",
        text: SPEECH_ERRORS[e.error] ?? "Dictation stopped. You can try again or type instead.",
      });
    };
    rec.onend = () => {
      setListening(false);
      setInterim("");
    };
    recognition.current = rec;
    spokenOnto.current = text;
    cutoffHit.current = false;
    setNote(null);
    try {
      rec.start();
      setListening(true);
      setCutoffOn(rec.lang.startsWith("en"));
    } catch {
      setNote({ kind: "error", text: "Dictation could not start. You can type instead." });
    }
  }

  async function fill(source: string, autoPlan: boolean) {
    setNote(null);
    setFilling(true);
    try {
      const res = await fetch("/api/intake", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: source }),
      });
      const j = (await res.json().catch(() => null)) as { data?: EventDraft | null; error?: string | null } | null;
      if (!res.ok || !j?.data) {
        setNote({ kind: "error", text: j?.error || `Request failed (${res.status}).` });
        return;
      }
      const draft = onDraft(j.data, autoPlan);
      const missingKeys = missingFields(draft);
      const missing = missingKeys.map((k) => REQUIRED[k]);
      // The form remounts with the new draft; once it has, take the user to the first gap. Field ids match the keys.
      if (missingKeys.length) setTimeout(() => document.getElementById(missingKeys[0])?.focus(), 0);
      setNote({
        kind: "info",
        text: missing.length
          ? `Filled what I heard. Still needed: ${missing.join(", ")}.`
          : autoPlan
            ? "Got everything. Planning your event now."
            : "Details filled in. Check them below, then plan.",
      });
    } catch {
      setNote({ kind: "error", text: "Connection lost. Please try again." });
    } finally {
      setFilling(false);
    }
  }

  return (
    <div className="grid gap-3">
      <label htmlFor="describe" className="label">
        Say or type it in your own words
      </label>
      <textarea
        id="describe"
        value={text}
        onChange={(e) => setText(e.target.value)}
        readOnly={listening}
        maxLength={MAX_CHARS}
        rows={5}
        placeholder="A college fest next Saturday for 200 people, budget five thousand ringgit, outdoors, starting at 10 am"
        aria-describedby="describe-hint"
        className="field"
      />
      {/* Live region is always mounted (empty at load) so screen readers announce the change. The interim
          transcript is shown next to it, but not inside it, so every word is not read out as it is heard. */}
      <p aria-live="polite" className={`flex flex-wrap items-center gap-2 text-sm ${listening ? "" : "sr-only"}`}>
        {listening && (
          <>
            <span className="chip bg-alarm motion-safe:animate-pulse">Listening</span>{" "}
            {cutoffOn && <>say &quot;{CUTOFF_WORD}&quot; when you finish and I will plan it.</>}
          </>
        )}
      </p>
      {listening && interim && (
        <p aria-hidden="true" className="text-sm text-ink/80">
          {interim}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {canDictate && (
          <button
            type="button"
            onClick={toggleDictation}
            disabled={!listening && (disabled || filling)} // Stop always works, so the mic is never stuck on
            aria-pressed={listening}
            className={`btn ${listening ? "bg-alarm" : ""}`}
          >
            {/* Stable label: the pressed state says whether it is on, so no "Stop dictating, pressed". */}
            Dictate
          </button>
        )}
        <button
          type="button"
          onClick={() => fill(text, false)}
          aria-busy={filling}
          disabled={disabled || filling || listening || text.trim().length < MIN_CHARS} // stop first, so the last phrase is in
          className="btn btn-primary"
        >
          {filling ? "Reading…" : "Fill in the details"}
        </button>
        {!speechSupported && (
          <span className="text-sm">Dictation works in Chrome, Edge and Safari. You can type here instead.</span>
        )}
      </div>
      <p id="describe-hint" className="sr-only">
        At least {MIN_CHARS} characters. Then choose Fill in the details to copy what you said into the form below.
      </p>
      {/* Both regions are always mounted, so each announcement lands in a region that already exists.
          The empty one is display:none (hidden) and is never announced. */}
      <p role="status" hidden={!(note && note.kind !== "error")} className="border-2 border-ink bg-mint/40 p-3 text-sm">
        {note && note.kind !== "error" ? note.text : ""}
      </p>
      <p
        role="alert"
        hidden={!(note && note.kind === "error")}
        className="whitespace-pre-line border-2 border-ink bg-alarm/25 p-3 text-sm"
      >
        {note && note.kind === "error" ? note.text : ""}
      </p>
    </div>
  );
}
