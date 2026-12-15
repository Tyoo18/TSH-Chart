let sharedAudioCtx: AudioContext | null = null;
let unlockListenersAttached = false;

function ensureAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

export function unlockAlertAudio(): void {
  const ctx = ensureAudioContext();
  if (!ctx) return;

  if (ctx.state === "suspended") {
    void ctx.resume().catch(() => {});
  }

  if (
    ctx.state === "running" &&
    unlockListenersAttached &&
    typeof window !== "undefined"
  ) {
    window.removeEventListener("pointerdown", unlockAlertAudio, true);
    window.removeEventListener("keydown", unlockAlertAudio, true);
    window.removeEventListener("touchstart", unlockAlertAudio, true);
    unlockListenersAttached = false;
  }
}

if (typeof window !== "undefined" && !unlockListenersAttached) {
  unlockListenersAttached = true;
  window.addEventListener("pointerdown", unlockAlertAudio, true);
  window.addEventListener("keydown", unlockAlertAudio, true);
  window.addEventListener("touchstart", unlockAlertAudio, true);
}

export function playPriceAlertBeep(): void {
  const ctx = ensureAudioContext();
  if (!ctx) return;

  if (ctx.state === "suspended") {
    void ctx
      .resume()
      .then(() => triggerBeepNotes(ctx))
      .catch(() => {});
    return;
  }

  triggerBeepNotes(ctx);
}

function triggerBeepNotes(ctx: AudioContext): void {
  const now = ctx.currentTime;
  const notes = [880, 1174.66]; // A5 -> D6 soft terminal chime

  notes.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const start = now + idx * 0.11;
    const duration = 0.14;

    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.08, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(start);
    osc.stop(start + duration + 0.01);
  });
}
