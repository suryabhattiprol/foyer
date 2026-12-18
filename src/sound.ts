/** Short synthesized cues, placed around the listener. No audio files. */
let ctx: AudioContext | null = null;

const context = () => {
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
};

interface Cue { x?: number; z?: number; delay?: number; type?: OscillatorType; to?: number; volume?: number }

function tone(freq: number, seconds: number, { x = 0, z = -1, delay = 0, type = 'sine', to, volume = 0.16 }: Cue = {}) {
  const c = context(), t = c.currentTime + delay;
  const osc = c.createOscillator(), gain = c.createGain(), muffle = c.createBiquadFilter();
  const length = Math.hypot(x, z) || 1;
  const panner = new PannerNode(c, { panningModel: 'HRTF', positionX: (x / length) * 1.5, positionZ: (z / length) * 1.5, rolloffFactor: 0 });
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t + seconds);
  // Headphones make front and back hard to tell apart, so sounds from behind are also muffled.
  muffle.type = 'lowpass';
  muffle.frequency.value = z > 0.3 ? 700 : 8000;
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(volume, t + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
  osc.connect(muffle).connect(gain).connect(panner).connect(c.destination);
  osc.start(t);
  osc.stop(t + seconds + 0.05);
}

export const footstep = () => tone(150, 0.09, { type: 'triangle', to: 70, volume: 0.2 });
export const bump = () => tone(90, 0.22, { type: 'square', to: 45, volume: 0.12 });
export const doorway = () => { tone(520, 0.12); tone(390, 0.18, { delay: 0.1 }); };
export const doorAt = (x: number, z: number, delay: number) => tone(660, 0.28, { x, z, delay, to: 640 });
export const beacon = (x: number, z: number) => tone(880, 0.14, { x, z, delay: 0.14, volume: 0.1 });
export const arrived = () => [523, 659, 784].forEach((f, i) => tone(f, 0.3, { delay: i * 0.13 }));
export const earCheck = () => { tone(660, 0.4, { x: -1, z: 0 }); tone(660, 0.4, { x: 1, z: 0, delay: 0.6 }); };
export const stairs = (up: boolean) =>
  (up ? [330, 392, 466, 554, 659] : [659, 554, 466, 392, 330]).forEach((f, i) => tone(f, 0.14, { delay: i * 0.11, type: 'triangle' }));
export const lift = (up: boolean) => {
  tone(up ? 180 : 360, 0.9, { to: up ? 360 : 180, volume: 0.07 });
  tone(1047, 0.5, { delay: 0.95 });
};
