/**
 * The new-order sound: public/sounds/new-order.mp3, played with the Web Audio API. If the file
 * cannot be loaded, a short two-note chime made in code plays instead.
 * Browsers only allow sound after the user has clicked or tapped the page once: unlockSound()
 * must be called from a click handler; until then playChime() returns false.
 */
let ctx: AudioContext | null = null;

const SOUND_URL = "/sounds/new-order.mp3";
const SOUND_GAIN = 2;           // the file peaks at -9 dB: louder for a noisy kitchen, still no clipping
const LOAD_WAIT_MS = 2_000;     // a slow network must not hold up the click
let sound: AudioBuffer | null = null;
let loading: Promise<void> | null = null;

/** Downloads and decodes the sound once. A failure is retried on the next click. */
function loadSound(audio: AudioContext): Promise<void> {
  loading ??= fetch(SOUND_URL)
    .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error(String(res.status)))))
    .then((data) => audio.decodeAudioData(data))
    .then((buffer) => { sound = buffer; })
    .catch(() => { loading = null; });
  return loading;
}

/** Call from a click/tap. Returns true when sound can play. */
export async function unlockSound(): Promise<boolean> {
  try {
    ctx ??= new AudioContext();
    if (ctx.state !== "running") await ctx.resume();
    await Promise.race([loadSound(ctx), new Promise((done) => setTimeout(done, LOAD_WAIT_MS))]);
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
  if (sound) playFile(ctx, sound); else playNotes(ctx);
  root.dataset.chimes = String(Number(root.dataset.chimes ?? 0) + 1);
  return true;
}

function playFile(ctx: AudioContext, buffer: AudioBuffer) {
  const source = ctx.createBufferSource();
  const gain = ctx.createGain();
  source.buffer = buffer;
  gain.gain.value = SOUND_GAIN;
  source.connect(gain).connect(ctx.destination);
  source.start();
}

function playNotes(ctx: AudioContext) {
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
}
