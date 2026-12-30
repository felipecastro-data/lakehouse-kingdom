// Every sound of the game is made here with the browser's own synthesizer. Only the tutorial video has recorded sound.
import type { Happening } from './BoardScene';
import { playTunes } from './music';

type Sound = Happening | 'placed' | 'removed' | 'read' | 'right' | 'wrong' | 'success' | 'problem';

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
  placed: () => [{ from: 200, to: 95, length: 0.14, volume: 0.28 }, { noise: 900, length: 0.09, volume: 0.22 }],
  removed: () => [{ from: 300, to: 480, length: 0.1, volume: 0.18 }],
  // A page that turns.
  read: () => [{ noise: 2600, length: 0.09, volume: 0.12 }, { noise: 3800, at: 0.07, length: 0.14, volume: 0.1 }],
  // How an event of the day ended, while the day goes on.
  right: () => [{ from: 659, length: 0.3, volume: 0.09, shape: 'triangle' }, { from: 988, at: 0.09, length: 0.45, volume: 0.08, shape: 'triangle' }],
  wrong: () => [{ from: 220, to: 208, length: 0.4, volume: 0.17, shape: 'triangle' }, { from: 165, to: 156, at: 0.12, length: 0.5, volume: 0.17, shape: 'triangle' }],
  worked: () => [{ from: 1319, length: 0.14, volume: 0.12, shape: 'triangle' }, { from: 2637, length: 0.09, volume: 0.04 }],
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

/** Where sounds go: straight to the speakers, and a little of them into a stone hall. */
interface Studio {
  audio: AudioContext;
  effects: GainNode;
  music: GainNode;
}

const MUSIC_VOLUME = 0.2;

let studio: Studio | undefined;
let muted = false;
let musicOn = true;
let musicHeld = false;
let tunesStarted = false;
const lastPlayed = new Map<Sound, number>();

export function isMuted(): boolean {
  return muted;
}

export function setMuted(value: boolean): void {
  muted = value;
  // Also silences what is already planned, such as the end of the success tune.
  studio?.effects.gain.setTargetAtTime(value ? 0 : 1, studio.audio.currentTime, 0.03);
}

export function isMusicOn(): boolean {
  return musicOn;
}

export function setMusicOn(value: boolean): void {
  musicOn = value;
  studio?.music.gain.setTargetAtTime(musicVolume(), studio.audio.currentTime, 0.15);
}

/** Silences the music while the tutorial plays, whatever the player's own choice is. */
export function holdMusic(value: boolean): void {
  musicHeld = value;
  setMusicOn(musicOn);
}

function musicVolume(): number {
  return musicOn && !musicHeld ? MUSIC_VOLUME : 0;
}

/** Starts the music, if it is on. Browsers only allow sound after a click or key press, so call this from one. */
export function startMusic(): void {
  if (!musicOn) return;
  const { audio, music } = openStudio();
  if (tunesStarted) return;
  tunesStarted = true;
  playTunes(audio, music);
}

export function play(sound: Sound, order = 0): void {
  const now = performance.now();
  if (muted || (sound !== 'accepted' && now - (lastPlayed.get(sound) ?? -REPEAT_MS) < REPEAT_MS)) return;
  lastPlayed.set(sound, now);
  const { audio, effects } = openStudio();
  for (const part of SOUNDS[sound](order)) sing(audio, effects, part);
}

function openStudio(): Studio {
  if (!studio) {
    const audio = new AudioContext();
    // Many crystals at once must not get too loud.
    const limiter = new DynamicsCompressorNode(audio, { threshold: -12, ratio: 8, attack: 0.003, release: 0.2 });
    limiter.connect(audio.destination);
    const hall = new ConvolverNode(audio, { buffer: echo(audio) });
    hall.connect(limiter);
    const channel = (gain: number, inHall: number) => {
      const node = new GainNode(audio, { gain });
      node.connect(limiter);
      node.connect(new GainNode(audio, { gain: inHall })).connect(hall);
      return node;
    };
    studio = { audio, effects: channel(1, 0.25), music: channel(musicVolume(), 0.5) };
    // No music from a tab that nobody looks at.
    document.addEventListener('visibilitychange', () => void (document.hidden ? audio.suspend() : audio.resume()));
  }
  if (!document.hidden) void studio.audio.resume();
  return studio;
}

/** What a hall gives back of a short clap: noise that fades. */
function echo(audio: AudioContext): AudioBuffer {
  const length = Math.ceil(audio.sampleRate * 1.6);
  const buffer = audio.createBuffer(2, length, audio.sampleRate);
  for (const side of [0, 1]) {
    const samples = buffer.getChannelData(side);
    let last = 0;
    for (let i = 0; i < length; i++) {
      last += 0.35 * (Math.random() * 2 - 1 - last); // duller than plain noise, like stone and wood
      samples[i] = last * (1 - i / length) ** 3;
    }
  }
  return buffer;
}

function sing(audio: AudioContext, output: AudioNode, part: Note | Noise): void {
  const start = audio.currentTime + (part.at ?? 0);
  const end = start + part.length;
  const volume = audio.createGain();
  // A quick rise and a slow fall, because a sudden start or stop clicks.
  volume.gain.setValueAtTime(0.0001, start);
  volume.gain.exponentialRampToValueAtTime(part.volume, start + 0.008);
  volume.gain.exponentialRampToValueAtTime(0.0001, end);
  volume.connect(output);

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
