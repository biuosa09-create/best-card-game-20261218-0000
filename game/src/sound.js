// WebAudio synth: every sound is generated, nothing is loaded. A soft
// music-box waltz loops under the duel; card plays, hits and fanfares are
// short oscillator envelopes. Audio only starts after a user gesture.

let ctx = null;
let master = null;
let muted = false;
let ambientTimer = null;
let step = 0;

// A slow music-box figure in D major (frequencies, Hz).
const WALTZ = [293.66, 369.99, 440.0, 587.33, 440.0, 369.99,
               246.94, 293.66, 369.99, 493.88, 369.99, 293.66,
               220.0, 277.18, 329.63, 440.0, 329.63, 277.18,
               293.66, 369.99, 440.0, 369.99, 293.66, 220.0];

function ensure() {
  if (ctx) return true;
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
  } catch {
    return false;
  }
  return true;
}

function tone(freq, dur, type = 'sine', vol = 0.2, slideTo = null, delay = 0) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noise(dur, vol = 0.15, delay = 0, freq = 900) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  const gain = ctx.createGain();
  gain.gain.value = vol;
  src.connect(filter).connect(gain).connect(master);
  src.start(t0);
}

export const Sound = {
  get muted() { return muted; },
  unlock() {
    if (!ensure()) return;
    if (ctx.state === 'suspended') ctx.resume();
    if (!ambientTimer) {
      ambientTimer = setInterval(() => {
        if (muted || !ctx) return;
        const note = WALTZ[step % WALTZ.length];
        tone(note, 1.1, 'triangle', 0.045);
        if (step % 6 === 0) tone(note / 2, 2.2, 'sine', 0.05);
        step++;
      }, 460);
    }
  },
  toggleMute() {
    muted = !muted;
    return muted;
  },
  click() { tone(660, 0.07, 'triangle', 0.12); },
  deal() { noise(0.12, 0.1, 0, 2400); tone(520, 0.08, 'triangle', 0.06, 760); },
  play() { tone(392, 0.16, 'triangle', 0.16); tone(587.33, 0.22, 'triangle', 0.14, null, 0.07); noise(0.1, 0.06, 0, 1800); },
  trick() { tone(880, 0.2, 'sine', 0.14, 1318); tone(1174, 0.28, 'sine', 0.1, null, 0.08); },
  hit() { noise(0.16, 0.22, 0, 500); tone(150, 0.18, 'square', 0.1, 70); },
  hurt() { tone(220, 0.25, 'sawtooth', 0.1, 110); noise(0.14, 0.12, 0, 700); },
  shield() { tone(1046, 0.18, 'sine', 0.14); tone(1568, 0.24, 'sine', 0.1, null, 0.05); },
  heal() { tone(523, 0.3, 'sine', 0.12); tone(659, 0.3, 'sine', 0.12, null, 0.1); tone(784, 0.4, 'sine', 0.12, null, 0.2); },
  draw() { noise(0.09, 0.08, 0, 3000); },
  combo(n) { const base = 523 * Math.pow(1.122, Math.min(n, 8)); tone(base, 0.2, 'triangle', 0.16); tone(base * 1.5, 0.26, 'triangle', 0.12, null, 0.06); },
  death() { tone(330, 0.35, 'triangle', 0.14, 98); noise(0.25, 0.1, 0, 400); },
  turn() { tone(440, 0.14, 'triangle', 0.1); tone(587, 0.18, 'triangle', 0.1, null, 0.09); },
  error() { tone(196, 0.16, 'square', 0.07); },
  draft() { tone(659, 0.2, 'triangle', 0.14); tone(880, 0.3, 'triangle', 0.14, null, 0.1); },
  win() { [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => tone(f, 0.42, 'triangle', 0.16, null, i * 0.13)); },
  lose() { [392, 370, 330, 262].forEach((f, i) => tone(f, 0.5, 'triangle', 0.14, null, i * 0.18)); },
};
