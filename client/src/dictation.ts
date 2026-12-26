import { useEffect, useRef, useState } from "react";
import { messageFor } from "./api.js";

type Phase = "idle" | "starting" | "recording" | "transcribing";
interface Recognition {
  lang: string;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onend: () => void;
  onerror: (event: { error: string }) => void;
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
}
const speechWindow = window as Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};
export const spokenLocale = (text: string) => /\p{Script=Devanagari}/u.test(text) ? "hi-IN" : "en-IN";

type Session = {
  stop?: () => void;
  cancel?: () => void;
  controller: AbortController;
};
export function useDictation(scope: string, multilingual: boolean, hint: string, accept: (phrase: string) => void, report: (error: string) => void) {
  const [phase, setPhase] = useState<Phase>("idle");
  const current = useRef<Session | null>(null);
  const recordingType = typeof MediaRecorder !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function"
    ? ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"].find(type => MediaRecorder.isTypeSupported(type))
    : undefined;
  const automatic = multilingual && Boolean(recordingType);

  useEffect(() => {
    setPhase("idle");
    return () => {
      const session = current.current;
      current.current = null;
      session?.controller.abort();
      session?.cancel?.();
    };
  }, [scope]);

  async function dictate() {
    if (current.current) {
      if (phase === "recording") current.current.stop?.();
      return;
    }
    const session: Session = { controller: new AbortController() };
    const live = () => current.current === session;
    function finish(error?: string) {
      if (!live()) return;
      current.current = null;
      setPhase("idle");
      if (error) report(error);
    }
    function transcript(phrase: string) {
      if (!live()) return;
      if (phrase.trim()) accept(phrase.trim());
      else report("No speech was detected. Try again or type your request.");
    }

    current.current = session;
    report("");
    setPhase("starting");
    if (!automatic) {
      const Recognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
      if (!Recognition) {
        finish("Microphone dictation is unavailable in this browser. You can type your request.");
        return;
      }
      try {
        const speech = new Recognition();
        speech.lang = hint ? spokenLocale(hint) : navigator.language.startsWith("hi") ? "hi-IN" : "en-IN";
        speech.interimResults = false;
        speech.onresult = event => transcript(Array.from(event.results).map(item => item[0]?.transcript ?? "").join(" "));
        speech.onerror = event => finish(event.error === "not-allowed" ? "Microphone permission was denied. You can type your request." :
          "Speech recognition stopped. Try again or type your request.");
        speech.onend = () => finish();
        session.stop = () => speech.stop();
        session.cancel = () => speech.abort();
        speech.start();
        setPhase("recording");
      } catch (error) { finish(messageFor(error)); }
      return;
    }

    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const tracks = stream.getTracks();
      const release = () => tracks.forEach(track => track.stop());
      if (!live()) { release(); return; }
      const recorder = new MediaRecorder(stream, { mimeType: recordingType, audioBitsPerSecond: 32_000 });
      const chunks: Blob[] = [];
      let timer: number | undefined;
      session.stop = () => { if (recorder.state === "recording") recorder.stop(); };
      session.cancel = () => {
        window.clearTimeout(timer);
        session.stop?.();
        release();
      };
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => {
        window.clearTimeout(timer); release();
        finish("The microphone could not complete the recording. Try again or type your request.");
      };
      recorder.onstop = async () => {
        window.clearTimeout(timer); release();
        if (!live()) return;
        const audio = new Blob(chunks, { type: (recorder.mimeType || recordingType || "").split(";")[0] });
        if (!audio.size) { finish("No speech was detected. Try again or type your request."); return; }
        setPhase("transcribing");
        try {
          const response = await fetch("/api/dictation", { method: "POST", body: audio, signal: session.controller.signal });
          const result = await response.json();
          if (!response.ok) throw new Error(result.message ?? "Voice transcription failed. You can type your request.");
          transcript(String(result.transcript ?? ""));
          finish();
        } catch (error) { finish(messageFor(error)); }
      };
      recorder.start();
      timer = window.setTimeout(session.stop, 20_000);
      setPhase("recording");
    } catch (error) {
      stream?.getTracks().forEach(track => track.stop());
      finish(error instanceof DOMException && error.name === "NotAllowedError"
        ? "Microphone permission was denied. You can type your request."
        : "The microphone could not start. Check your microphone or type your request.");
    }
  }
  return { phase, automatic, dictate };
}
