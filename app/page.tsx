"use client";

import { useEffect, useRef, useState } from "react";
import type { AnalysisResult, ChatMessage, DisplayMessage } from "@/types";

type Phase = "capture" | "loading" | "result";

// TypeScript doesn't ship DOM types for the (non-standard, webkit-prefixed)
// SpeechRecognition API, so we declare a minimal shape for it here.
interface SpeechRecognitionResultLike {
  results: { [index: number]: { [index: number]: { transcript: string } } };
}
interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  start: () => void;
  stop: () => void;
  onresult: ((e: SpeechRecognitionResultLike) => void) | null;
  onstart: (() => void) | null;
  onend: (() => void) | null;
}

export default function BasiraPage() {
  const [scale, setScale] = useState(1);
  const [contrastHigh, setContrastHigh] = useState(false);
  const [phase, setPhase] = useState<Phase>("capture");
  const [thumbUrl, setThumbUrl] = useState<string>("");
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [history, setHistory] = useState<ChatMessage[]>([]);
  const [chatMessages, setChatMessages] = useState<DisplayMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [rate, setRate] = useState(0.95);
  const [listening, setListening] = useState(false);
  const [micSupported, setMicSupported] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const chatLogRef = useRef<HTMLDivElement>(null);

  const language = result?.language === "ar" ? "ar" : "en";

  useEffect(() => {
    document.documentElement.style.setProperty("--scale", String(scale));
  }, [scale]);

  useEffect(() => {
    document.documentElement.setAttribute(
      "data-contrast",
      contrastHigh ? "high" : "normal"
    );
  }, [contrastHigh]);

  useEffect(() => {
    document.documentElement.setAttribute(
      "dir",
      language === "ar" ? "rtl" : "ltr"
    );
  }, [language]);

  useEffect(() => {
    const w = window as unknown as {
      SpeechRecognition?: unknown;
      webkitSpeechRecognition?: unknown;
    };
    setMicSupported(Boolean(w.SpeechRecognition || w.webkitSpeechRecognition));
  }, []);

  useEffect(() => {
    if (chatLogRef.current) {
      chatLogRef.current.scrollTop = chatLogRef.current.scrollHeight;
    }
  }, [chatMessages]);

  function changeScale(delta: number) {
    setScale((s) => Math.min(1.6, Math.max(0.85, s + delta)));
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

    setThumbUrl(dataUrl);
    const imageBase64 = dataUrl.split(",")[1];
    const mediaType = file.type || "image/jpeg";
    await analyzeImage(imageBase64, mediaType);
  }

  async function analyzeImage(imageBase64: string, mediaType: string) {
    setPhase("loading");
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64, mediaType }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Analysis failed");

      setResult(data.result as AnalysisResult);
      setHistory(data.history as ChatMessage[]);
      setChatMessages([]);
      setPhase("result");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Something went wrong reading the photo."
      );
      setPhase("capture");
    }
  }

  function resetAll() {
    stopSpeak();
    setThumbUrl("");
    setResult(null);
    setHistory([]);
    setChatMessages([]);
    setErrorMsg(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    setPhase("capture");
  }

  // ── Text to speech ──
  function toggleSpeak() {
    if (!result) return;
    const synth = window.speechSynthesis;

    if (synth.speaking && !synth.paused) {
      synth.pause();
      return;
    }
    if (synth.paused) {
      synth.resume();
      return;
    }

    const text =
      result.summary + ". " + result.details.join(". ");
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = language === "ar" ? "ar-SA" : "en-US";
    utter.rate = rate;
    utteranceRef.current = utter;
    synth.speak(utter);
  }

  function stopSpeak() {
    window.speechSynthesis?.cancel();
  }

  function updateRate(newRate: number) {
    setRate(newRate);
    if (utteranceRef.current) utteranceRef.current.rate = newRate;
  }

  // ── Voice input for follow-ups ──
  function toggleMic() {
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) return;

    if (listening) {
      recognitionRef.current?.stop();
      return;
    }

    const recognition = new SR();
    recognition.lang = language === "ar" ? "ar-SA" : "en-US";
    recognition.onresult = (e) => {
      setChatInput(e.results[0][0].transcript);
    };
    recognition.onstart = () => setListening(true);
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    recognition.start();
  }

  // ── Follow-up chat (stateless: resends full history, including the image,
  // on every call — see /api/ask) ──
  async function sendFollowUp() {
    const text = chatInput.trim();
    if (!text) return;
    setChatInput("");
    setChatMessages((m) => [...m, { role: "user", text }]);

    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ history, question: text }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Request failed");

      setHistory(data.history as ChatMessage[]);
      setChatMessages((m) => [
        ...m,
        { role: "assistant", text: data.reply as string },
      ]);
    } catch {
      setChatMessages((m) => [
        ...m,
        {
          role: "assistant",
          text:
            language === "ar"
              ? "حدث خطأ ما. حاول مرة أخرى."
              : "Something went wrong. Please try again.",
        },
      ]);
    }
  }

  return (
    <>
      <header>
        <div className="brand">
          <div className="brand-text">
            <div className="brand-title">
              Basira <span className="rtl-text brand-title-ar">بصيرة</span>
            </div>
            <div className="brand-sub">
              Take a photo. Hear what it says. Ask anything.
            </div>
          </div>
          <div className="controls">
            <button
              className="ctrl-btn"
              onClick={() => changeScale(-0.1)}
              aria-label="Decrease text size"
            >
              A−
            </button>
            <button
              className="ctrl-btn"
              onClick={() => changeScale(0.1)}
              aria-label="Increase text size"
            >
              A+
            </button>
            <button
              className="ctrl-btn"
              onClick={() => setContrastHigh((c) => !c)}
              aria-label="Toggle high contrast mode"
            >
              ◐ Contrast
            </button>
          </div>
        </div>
      </header>

      <main>
        {phase === "capture" && (
          <div className="card capture-zone">
            <p>
              Photograph a medication label, discharge paper, sign, letter, or
              any document — Basira will read it and explain it in plain
              English or Arabic.
            </p>
            {errorMsg && (
              <p style={{ color: "var(--danger)", marginBottom: "1rem" }}>
                {errorMsg}
              </p>
            )}
            <label className="big-btn">
              <svg viewBox="0 0 24 24" fill="none">
                <path
                  d="M4 8h3l1.5-2.5h7L17 8h3a1 1 0 011 1v9a1 1 0 01-1 1H4a1 1 0 01-1-1V9a1 1 0 011-1z"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinejoin="round"
                />
                <circle cx="12" cy="13" r="3.3" stroke="currentColor" strokeWidth="1.7" />
              </svg>
              Take or Upload a Photo
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleFile}
                style={{ display: "none" }}
              />
            </label>
          </div>
        )}

        {phase === "loading" && (
          <div className="card" aria-live="polite">
            <div className="loading">
              <div className="spinner" />
              <span>Reading your photo…</span>
            </div>
          </div>
        )}

        {phase === "result" && result && (
          <>
            <div className="card" aria-live="polite">
              <div className="thumb-row">
                {thumbUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={thumbUrl} alt="Photo you captured" />
                )}
                <div className="thumb-meta">
                  {language === "ar"
                    ? "تم اكتشاف اللغة: العربية"
                    : "Detected language: English"}
                </div>
              </div>

              <div className="badges">
                <span className="badge">{result.docType || "Document"}</span>
              </div>

              {result.medicalCaution && (
                <div className="caution">
                  <span aria-hidden="true">⚠️</span>
                  <span>
                    This may be medical or safety-related. Please confirm
                    important details with a pharmacist, doctor, or qualified
                    professional — Basira can misread text and is not a
                    substitute for medical advice.
                  </span>
                </div>
              )}

              <div
                className={"summary-text" + (language === "ar" ? " rtl-text" : "")}
                dir="auto"
              >
                {result.summary}
              </div>

              <ul className="details-list">
                {result.details.map((d, i) => (
                  <li key={i} dir="auto">
                    {d}
                  </li>
                ))}
              </ul>

              <div className="read-controls">
                <button className="icon-btn" onClick={toggleSpeak}>
                  ▶ {language === "ar" ? "اقرأ بصوت عالٍ" : "Read Aloud"}
                </button>
                <button className="icon-btn secondary" onClick={stopSpeak}>
                  ■ Stop
                </button>
                <label className="rate-label">
                  Speed
                  <input
                    type="range"
                    min={0.6}
                    max={1.4}
                    step={0.1}
                    value={rate}
                    onChange={(e) => updateRate(parseFloat(e.target.value))}
                  />
                </label>
              </div>

              <button className="reset-link" onClick={resetAll}>
                ↻ Start over with a new photo
              </button>
            </div>

            <div className="card">
              <h2 style={{ fontSize: "1.15rem", marginBottom: "0.9rem" }}>
                Ask a follow-up question
              </h2>
              <div className="chat-log" ref={chatLogRef} aria-live="polite">
                {chatMessages.map((m, i) => (
                  <div
                    key={i}
                    className={"msg " + (m.role === "user" ? "msg-user" : "msg-bot")}
                    dir="auto"
                  >
                    {m.text}
                  </div>
                ))}
              </div>
              <div className="chat-input-row">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && sendFollowUp()}
                  placeholder={
                    language === "ar" ? "اسأل عن هذه الصورة…" : "Ask about this photo…"
                  }
                  dir="auto"
                />
                {micSupported && (
                  <button
                    className={"mic-btn" + (listening ? " listening" : "")}
                    onClick={toggleMic}
                    aria-label="Ask by voice"
                  >
                    🎙️
                  </button>
                )}
                <button
                  className="send-btn"
                  onClick={sendFollowUp}
                  aria-label="Send question"
                >
                  ➤
                </button>
              </div>
            </div>
          </>
        )}

        <p className="disclaimer">
          Basira reads and summarizes documents using AI and may occasionally
          misread text, especially handwriting or damaged labels. It does not
          replace a doctor, pharmacist, or other qualified professional —
          always confirm anything important, especially medication
          instructions, with them directly.
        </p>
      </main>
    </>
  );
}
