// Sound, synthesized live with WebAudio: no audio files, nothing to load.
// Every effect is a few oscillators or a burst of filtered noise, so the game
// stays a handful of static files and still sounds like a game.
let ctx = null;
let master = null;
let muted = false;

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.35;
  master.connect(ctx.destination);
  return ctx;
}

export function unlockAudio() {
  const c = ensure();
  if (c && c.state === 'suspended') c.resume();
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.35;
  return muted;
}

export function isMuted() {
  return muted;
}

function tone(freq, dur, type = 'sine', vol = 0.5, slideTo = null, delay = 0) {
  const c = ensure();
  if (!c || muted) return;
  const t0 = c.currentTime + delay;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(g);
  g.connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noise(dur, vol = 0.4, freq = 800, delay = 0) {
  const c = ensure();
  if (!c || muted) return;
  const t0 = c.currentTime + delay;
  const len = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const filter = c.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = freq;
  const g = c.createGain();
  g.gain.value = vol;
  src.connect(filter);
  filter.connect(g);
  g.connect(master);
  src.start(t0);
}

export const sfx = {
  chop() {
    noise(0.09, 0.5, 500);
    tone(140, 0.09, 'triangle', 0.4, 70);
  },
  pickup() {
    tone(660, 0.09, 'sine', 0.35);
    tone(990, 0.12, 'sine', 0.3, null, 0.07);
  },
  eat() {
    tone(300, 0.08, 'triangle', 0.4, 180);
    tone(240, 0.1, 'triangle', 0.35, 140, 0.09);
  },
  craft() {
    tone(520, 0.1, 'square', 0.18);
    tone(780, 0.14, 'square', 0.15, null, 0.08);
    noise(0.12, 0.25, 2400, 0.02);
  },
  swing() {
    noise(0.14, 0.3, 1600);
  },
  hit() {
    tone(180, 0.16, 'sawtooth', 0.4, 60);
    noise(0.12, 0.45, 700);
  },
  hurt() {
    tone(220, 0.25, 'sawtooth', 0.45, 90);
  },
  growl() {
    tone(70, 0.7, 'sawtooth', 0.35, 55);
    tone(93, 0.7, 'sawtooth', 0.22, 62, 0.05);
  },
  dusk() {
    tone(392, 0.5, 'sine', 0.3);
    tone(311, 0.7, 'sine', 0.28, null, 0.25);
  },
  dawn() {
    tone(523, 0.3, 'sine', 0.3);
    tone(659, 0.3, 'sine', 0.3, null, 0.15);
    tone(784, 0.55, 'sine', 0.3, null, 0.3);
  },
  cook() {
    noise(0.4, 0.2, 3000);
    tone(440, 0.2, 'sine', 0.25, 660);
  },
  gameover() {
    tone(330, 0.4, 'triangle', 0.35, 220);
    tone(220, 0.9, 'triangle', 0.35, 110, 0.35);
  },
};
