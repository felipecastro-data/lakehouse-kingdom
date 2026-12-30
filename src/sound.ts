// Every sound is made here with the browser's own synthesizer, so there are no audio files to load or credit.
import type { Happening } from './BoardScene';

type Sound = Happening | 'placed' | 'removed' | 'success' | 'problem';

interface Note {
  /** Hertz. With `to`, the pitch slides. */
  from: number;
  to?: number;
  /** Seconds. */
  at?: number;
  length: number;
  volume: number;
  shape?: OscillatorType;
}

/** A soft burst of noise: thuds, dust and breaking glass. */
interface Noise {
  noise: number;
  at?: number;
  length: number;
  volume: number;
}

/** Notes that sound good in any combination, for crystals that arrive one after another. */
const SCALE = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760];

const SOUNDS: Record<Sound, (order: number) => (Note | Noise)[]> = {
  placed: () => [{ from: 170, to: 85, length: 0.14, volume: 0.5 }, { noise: 700, length: 0.09, volume: 0.35 }],
  removed: () => [{ from: 300, to: 480, length: 0.1, volume: 0.18 }],
  worked: () => [{ from: 1320, length: 0.12, volume: 0.07, shape: 'triangle' }, { from: 2640, length: 0.08, volume: 0.03 }],
  broke: () => [{ noise: 4200, length: 0.16, volume: 0.3 }, { from: 620, to: 240, length: 0.22, volume: 0.16, shape: 'triangle' }],
  dropped: () => [{ from: 210, to: 110, length: 0.14, volume: 0.22 }],
  lost: () => [{ from: 392, to: 196, length: 0.35, volume: 0.22, shape: 'triangle' }],
  refused: () => [{ from: 150, to: 95, length: 0.22, volume: 0.28, shape: 'triangle' }],
  failed: () => [{ noise: 500, length: 0.5, volume: 0.4 }, { from: 130, to: 45, length: 0.6, volume: 0.25, shape: 'sawtooth' }],
  accepted: (order) => [{ from: SCALE[order % SCALE.length], length: 0.45, volume: 0.13 }, { from: SCALE[order % SCALE.length] * 2, length: 0.25, volume: 0.05 }],
  // These wait for the crystals to land.
  success: () => [523, 659, 784, 1047].map((from, i) => ({ from, at: 0.85 + i * 0.11, length: i === 3 ? 0.9 : 0.3, volume: 0.16, shape: 'triangle' as const })),
  problem: () => [311, 233].map((from, i) => ({ from, at: 0.35 + i * 0.2, length: 0.4, volume: 0.16, shape: 'triangle' as const })),
};

/** At high speed many crystals change at once. Closer together than this, the same sound only gets louder. */
const REPEAT_MS = 45;

let context: AudioContext | undefined;
let muted = false;
const lastPlayed = new Map<Sound, number>();

export function isMuted(): boolean {
  return muted;
}

export function setMuted(value: boolean): void {
  muted = value;
}

export function play(sound: Sound, order = 0): void {
  const now = performance.now();
  if (muted || (sound !== 'accepted' && now - (lastPlayed.get(sound) ?? -REPEAT_MS) < REPEAT_MS)) return;
  lastPlayed.set(sound, now);
  // Browsers only allow sound after a click or key press, and every sound here follows one.
  context ??= new AudioContext();
  void context.resume();
  for (const part of SOUNDS[sound](order)) sing(context, part);
}

function sing(audio: AudioContext, part: Note | Noise): void {
  const start = audio.currentTime + (part.at ?? 0);
  const end = start + part.length;
  const volume = audio.createGain();
  // A quick rise and a slow fall, because a sudden start or stop clicks.
  volume.gain.setValueAtTime(0.0001, start);
  volume.gain.exponentialRampToValueAtTime(part.volume, start + 0.008);
  volume.gain.exponentialRampToValueAtTime(0.0001, end);
  volume.connect(audio.destination);

  let source: AudioScheduledSourceNode;
  if ('noise' in part) {
    const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * part.length), audio.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    const filter = new BiquadFilterNode(audio, { type: 'lowpass', frequency: part.noise });
    source = new AudioBufferSourceNode(audio, { buffer });
    source.connect(filter).connect(volume);
  } else {
    const tone = new OscillatorNode(audio, { type: part.shape ?? 'sine', frequency: part.from });
    if (part.to) tone.frequency.exponentialRampToValueAtTime(part.to, end);
    tone.connect(volume);
    source = tone;
  }
  source.start(start);
  source.stop(end);
}
