// Emberfall Vale — tiny synthesized sounds. No audio files ship with the game:
// every blip is an oscillator or a burst of filtered noise made at play time, so
// the game still loads nothing over the network.
let ctx = null;
let master = null;
let muted = false;

export function ensureAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.16;
    master.connect(ctx.destination);
  } catch { ctx = null; }
}

export function toggleMute() { muted = !muted; return muted; }
export function isMuted() { return muted; }

function tone(freq, dur, type, vol, slideTo) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(gain); gain.connect(master);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}

function noise(dur, vol, filterFreq) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass'; filter.frequency.value = filterFreq;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  src.connect(filter); filter.connect(gain); gain.connect(master);
  src.start(t0);
}

export const sfx = {
  chop() { noise(0.09, 0.5, 900); tone(140, 0.08, 'triangle', 0.35, 70); },
  pickup() { tone(660, 0.09, 'sine', 0.4, 990); },
  eat() { tone(320, 0.12, 'sine', 0.35, 240); tone(480, 0.1, 'sine', 0.25, 360); },
  craft() { tone(523, 0.12, 'triangle', 0.4); setTimeout(() => tone(784, 0.16, 'triangle', 0.4), 90); },
  cook() { noise(0.25, 0.25, 2400); tone(392, 0.2, 'sine', 0.3, 523); },
  swing() { noise(0.08, 0.3, 1800); },
  hit() { noise(0.12, 0.55, 500); tone(90, 0.12, 'square', 0.3, 50); },
  hurt() { tone(220, 0.18, 'sawtooth', 0.35, 110); },
  houndDie() { tone(180, 0.3, 'sawtooth', 0.3, 40); },
  growl() { tone(70, 0.5, 'sawtooth', 0.28, 55); },
  dawn() { tone(392, 0.25, 'sine', 0.3); setTimeout(() => tone(523, 0.3, 'sine', 0.3), 140); },
  night() { tone(196, 0.4, 'sine', 0.3, 147); },
  click() { tone(880, 0.05, 'sine', 0.25); },
  denied() { tone(160, 0.15, 'square', 0.25, 120); },
};
