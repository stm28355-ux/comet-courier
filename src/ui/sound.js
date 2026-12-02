// 音：WebAudio でその場で作る。最初に押した時に始める。音量 0〜1、0 なら鳴らさない。
let ctx = null, master = null, vol = 0.5;

export function setVolume(v) {
  vol = Math.max(0, Math.min(1, v));
  if (master) master.gain.value = vol * 0.5;
}
export function getVolume() { return vol; }
export function unlock() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = vol * 0.5;
  master.connect(ctx.destination);
}

function tone(freq, { t = 0, dur = 0.15, type = 'sine', gain = 0.25, slide = 0 } = {}) {
  if (!ctx || vol <= 0) return;
  const now = ctx.currentTime + t;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, now);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), now + dur);
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(gain, now + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  o.connect(g).connect(master);
  o.start(now);
  o.stop(now + dur + 0.02);
}

function noise({ t = 0, dur = 0.2, gain = 0.2, freq = 800 } = {}) {
  if (!ctx || vol <= 0) return;
  const now = ctx.currentTime + t;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(master);
  src.start(now);
}

const note = (n) => 440 * Math.pow(2, (n - 9) / 12) * 1; // n=0 → C5 付近

let lastCoin = 0;
export const SFX = {
  click() { tone(720, { dur: 0.04, gain: 0.05 }); },
  place() { tone(330, { dur: 0.1, type: 'triangle', gain: 0.15 }); tone(494, { t: 0.07, dur: 0.15, type: 'triangle', gain: 0.15 }); },
  road() { noise({ dur: 0.18, gain: 0.12, freq: 2200 }); tone(523, { t: 0.04, dur: 0.18, type: 'triangle', gain: 0.12 }); tone(784, { t: 0.12, dur: 0.22, type: 'sine', gain: 0.1 }); },
  stop(i) { tone(note(2 + (i % 8)), { dur: 0.1, type: 'triangle', gain: 0.12 }); },
  remove() { tone(392, { dur: 0.08, type: 'triangle', gain: 0.1, slide: 0.7 }); },
  blocked() { tone(150, { dur: 0.09, type: 'square', gain: 0.05 }); },
  depart() { [0, 4, 7, 12].forEach((n, i) => tone(note(n), { t: i * 0.07, dur: 0.25, type: 'triangle', gain: 0.12 })); },
  coin() {
    const now = performance.now();
    if (now - lastCoin < 60) return;
    lastCoin = now;
    tone(1318, { dur: 0.08, type: 'square', gain: 0.05 }); tone(1760, { t: 0.06, dur: 0.16, type: 'square', gain: 0.05 });
  },
  pickup() { tone(660, { dur: 0.05, type: 'triangle', gain: 0.06 }); },
  show(big) { [0, 4, 7, 11, 14].slice(0, big ? 5 : 3).forEach((n, i) => tone(note(n + 5), { t: i * 0.06, dur: 0.45, type: 'sine', gain: 0.1 })); noise({ t: 0.05, dur: 0.3, gain: 0.05, freq: 5000 }); },
  hl(pts) { noise({ dur: 0.22, gain: 0.08, freq: 1400 }); tone(880 + Math.min(pts, 20) * 20, { dur: 0.18, type: 'triangle', gain: 0.07, slide: 1.4 }); },
  cheer() { noise({ dur: 0.6, gain: 0.1, freq: 900 }); noise({ t: 0.1, dur: 0.5, gain: 0.06, freq: 2600 }); },
  night() { [0, 4, 7].forEach((n, i) => tone(note(n - 5), { t: i * 0.12, dur: 0.9, type: 'sine', gain: 0.08 })); },
  research() { [0, 4, 7, 9, 14].forEach((n, i) => tone(note(n + 3), { t: i * 0.07, dur: 0.45, type: 'triangle', gain: 0.1 })); },
  level() { [0, 7, 12].forEach((n, i) => tone(note(n + 2), { t: i * 0.09, dur: 0.4, type: 'triangle', gain: 0.1 })); },
  final() { [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => tone(note(n), { t: i * 0.1, dur: 0.7, type: 'triangle', gain: 0.12 })); noise({ t: 0.6, dur: 1.2, gain: 0.12, freq: 700 }); },
};
