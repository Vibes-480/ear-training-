// Spoken answers through the browser's speech recognition (Web Speech API).
// Chrome (desktop and Android), Edge and Safari support it; Firefox does not.
// Note: Chrome sends the audio to Google's speech service to transcribe it.

import { useEffect, useRef, useState } from "react";

export type SpeechState = "off" | "listening" | "denied" | "unsupported" | "error";

interface RecognitionAlternative {
  transcript: string;
}
interface RecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: RecognitionAlternative;
}
interface RecognitionEvent {
  resultIndex: number;
  results: { length: number; [index: number]: RecognitionResult };
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
  start(): void;
  abort(): void;
}
type RecognitionCtor = new () => Recognition;

function ctor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function speechSupported(): boolean {
  return !!ctor();
}

/**
 * Listen for speech while `active`. Calls `onPhrase` with the recogniser's
 * guesses (best first) each time a phrase is finished. Keeps listening across
 * pauses by restarting the recogniser when the browser stops it.
 */
export function useSpeech(active: boolean, onPhrase: (alternatives: string[]) => void) {
  const [state, setState] = useState<SpeechState>("off");
  const [interim, setInterim] = useState("");
  const cb = useRef(onPhrase);
  cb.current = onPhrase;

  useEffect(() => {
    if (!active) {
      setState("off");
      return;
    }
    const Ctor = ctor();
    if (!Ctor) {
      setState("unsupported");
      return;
    }
    let stopped = false;
    let fatal = false;
    let restartTimer: number | undefined;
    const rec = new Ctor();
    rec.lang = "en-US";
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 5;
    rec.onstart = () => setState("listening");
    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        const alts: string[] = [];
        for (let k = 0; k < r.length; k++) alts.push(r[k].transcript.trim());
        if (r.isFinal) {
          setInterim("");
          cb.current(alts.filter(Boolean));
        } else setInterim(alts[0] ?? "");
      }
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        fatal = true;
        setState("denied");
      } else if (e.error === "network" || e.error === "audio-capture") {
        fatal = true;
        setState("error");
      }
      // "no-speech" and "aborted" just end the session; onend restarts it.
    };
    rec.onend = () => {
      if (stopped || fatal) return;
      restartTimer = window.setTimeout(() => {
        try {
          rec.start();
        } catch {
          // Already started.
        }
      }, 250);
    };
    try {
      rec.start();
    } catch {
      setState("error");
    }
    return () => {
      stopped = true;
      window.clearTimeout(restartTimer);
      rec.onend = null;
      try {
        rec.abort();
      } catch {
        // ignore
      }
      setInterim("");
    };
  }, [active]);

  return { state, interim };
}
