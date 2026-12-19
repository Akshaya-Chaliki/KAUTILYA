import React, { useEffect, useRef, useState } from "react";
import { CircleHelp, Volume2, VolumeX, RotateCcw } from "lucide-react";

const introduction = [
  ["Cases & intake", "Choose a sample case or import a bank statement. Check the records before tracing funds."],
  ["Money-flow graph", "Review alerts and follow transfers on the graph. A risk score alone does not prove fraud."],
  ["Review & freeze", "Submit a request for supervisor review. Wait for the bank to confirm any hold."],
  ["Evidence & audit", "Check the evidence hashes and export the case report. Keep drafts separate from signed copies."],
];

function saved(key: string) {
  try { return localStorage.getItem(key) === "1"; } catch { return false; }
}
function save(key: string, value: boolean) {
  try { localStorage.setItem(key, value ? "1" : "0"); } catch { /* session only */ }
}

let audio: AudioContext | undefined;
function chime() {
  if (!window.AudioContext) return;
  try {
    audio ??= new AudioContext();
    const ctx = audio;
    void ctx.resume().catch(() => {});
    const tone = ctx.createOscillator();
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    tone.frequency.value = 660;
    tone.frequency.setValueAtTime(880, now + .13);
    gain.gain.value = .06;
    gain.gain.exponentialRampToValueAtTime(.001, now + .42);
    tone.connect(gain).connect(ctx.destination);
    tone.start();
    tone.stop(now + .43);
  } catch { /* Visual alert stays visible if audio is unavailable. */ }
}

export function speakLocal(text: string) {
  const speech = window.speechSynthesis;
  const voice = speech?.getVoices?.().find(v => v.localService && v.lang.split(/[-_]/)[0] === "en");
  if (!voice || !window.SpeechSynthesisUtterance) return chime();
  speech.cancel();
  const message = new SpeechSynthesisUtterance(text);
  message.voice = voice;
  message.lang = voice.lang;
  message.onerror = event => {
    if (!["canceled", "interrupted"].includes(event.error)) chime();
  };
  speech.speak(message);
}

export function WorkspaceHelp({ username, count, caseId }: {
  username: string; count: number; caseId?: string;
}) {
  const key = "kautilya.guide.v1." + username;
  const muteKey = "kautilya.mute." + username;
  const [step, setStep] = useState(() => saved(key) ? -1 : 0);
  const [muted, setMuted] = useState(() => saved(muteKey));
  const last = useRef("");
  const help = useRef<HTMLButtonElement>(null);
  const alert = count ? `High-risk accounts ${count}. Review flagged accounts before taking action.` : "Replay alert";
  useEffect(() => {
    if (!caseId || !count) { last.current = ""; return; }
    const id = caseId + "/" + count;
    if (last.current === id) return;
    last.current = id;
    if (!muted) speakLocal(alert);
  }, [caseId, count, muted, alert]);
  const finish = () => {
    save(key, true);
    setStep(-1);
    help.current?.focus();
  };
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (step < 0) return;
    const outside = (event: PointerEvent) => {
      if (!panel.current?.contains(event.target as Node)) setStep(-1);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setStep(-1); help.current?.focus(); }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [step]);
  return <section ref={panel} className="workspace-help" aria-label="Help">
    <div className="help-row">
      <button ref={help} aria-label="Help" title="Investigation guide" aria-expanded={step >= 0}
        onClick={() => step >= 0 ? finish() : setStep(0)}>
        <CircleHelp size={16}/><span className="hidden xl:inline">Help</span>
      </button>
      <button aria-label={muted ? "Enable alert sound" : "Mute alerts"}
        title={muted ? "Enable alert sound" : "Mute alerts"}
        onClick={() => {
          save(muteKey, !muted);
          setMuted(!muted);
          if (muted) speakLocal(alert);
          else window.speechSynthesis?.cancel();
        }}>
        {muted ? <VolumeX size={17}/> : <Volume2 size={17}/>}
      </button>
      {count > 0 && <>
        <button disabled={muted} aria-label="Replay alert" title="Replay alert"
          onClick={() => speakLocal(alert)}><RotateCcw size={16}/></button>
      </>}
    </div>
    {step >= 0 && <div data-testid="first-guide" className="guide-card">
      <div aria-live="polite">
        <strong>{step + 1} / 4 · {introduction[step][0]}</strong>
        <p>{introduction[step][1]}</p>
      </div>
      <div className="help-row">
        <button onClick={finish}>Skip</button>
        {step > 0 && <button onClick={() => setStep(step - 1)}>Back</button>}
        <button className="guide-next" onClick={() => step === 3 ? finish() : setStep(step + 1)}>
          {step === 3 ? "Finish" : "Next"}
        </button>
      </div>
    </div>}
  </section>;
}
