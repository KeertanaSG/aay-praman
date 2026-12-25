import { useEffect, useRef, useState } from "react";

/** Two-tap button for decisions that cannot be undone. */
export function ConfirmButton({
  children,
  confirmText,
  className,
  disabled,
  onConfirm,
}: {
  children: React.ReactNode;
  confirmText: string;
  className: string;
  disabled?: boolean;
  onConfirm: () => void;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 5000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button
      type="button"
      className={`${className} ${armed ? "armed" : ""}`}
      disabled={disabled}
      onClick={() => (armed ? (setArmed(false), onConfirm()) : setArmed(true))}
    >
      {armed ? confirmText : children}
    </button>
  );
}

// Minimal typing for the browser speech API (Chrome on Android supports hi-IN).
type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  stop(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> ; resultIndex: number }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
};

function getRecognition(): Recognition | null {
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  const C = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return C ? new C() : null;
}

/** Speak instead of type. Field workers often find dictation in Hindi faster than a phone keyboard. */
export function MicButton({ onText }: { onText: (text: string) => void }) {
  const [on, setOn] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const [supported] = useState(() => typeof window !== "undefined" && getRecognition() !== null);
  if (!supported) return null;

  const toggle = () => {
    if (on) {
      rec.current?.stop();
      return;
    }
    const r = getRecognition()!;
    r.lang = "hi-IN";
    r.interimResults = false;
    r.continuous = true;
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) onText(e.results[i][0].transcript);
    };
    r.onend = () => setOn(false);
    r.onerror = () => setOn(false);
    rec.current = r;
    r.start();
    setOn(true);
  };
  return (
    <button type="button" className={`btn ghost small mic ${on ? "live" : ""}`} onClick={toggle} aria-pressed={on}>
      {on ? "● सुन रहा है… रोकें" : "🎤 बोलकर लिखें"}
    </button>
  );
}
