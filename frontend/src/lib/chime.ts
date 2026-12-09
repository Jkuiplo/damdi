/**
 * A short two-note chime, made with the Web Audio API (no sound file, no library).
 * Browsers only allow sound after the user has clicked or tapped the page once: unlockSound()
 * must be called from a click handler; until then playChime() returns false.
 */
let ctx: AudioContext | null = null;

/** Call from a click/tap. Returns true when sound can play. */
export async function unlockSound(): Promise<boolean> {
  try {
    ctx ??= new AudioContext();
    if (ctx.state !== "running") await ctx.resume();
    return ctx.state === "running";
  } catch {
    return false;   // no Web Audio (very old browser): the visual alert still works
  }
}

export function soundUnlocked(): boolean {
  return ctx?.state === "running";
}

/** Plays the chime if sound is unlocked. Returns whether it played. */
export function playChime(): boolean {
  // Counted on <html data-chimes="n"> so automated tests (and curious people) can see it fired.
  const root = document.documentElement;
  if (!ctx || ctx.state !== "running") return false;
  const start = ctx.currentTime;
  for (const [i, freq] of [880, 1320].entries()) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t = start + i * 0.18;
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.4, t + 0.02);     // quick attack, soft decay: no click
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.55);
  }
  root.dataset.chimes = String(Number(root.dataset.chimes ?? 0) + 1);
  return true;
}
