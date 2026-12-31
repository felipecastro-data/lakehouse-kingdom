// The music: three slow tunes for lute and flute, written for this game. Like the other sounds, the browser plays them from notes.
// They go round without a pause: every tune ends with a part C, a few bars that lead into the next one.
// They use only the white keys, as the crystals do, so a crystal that arrives always fits the tune.

interface Tune {
  /** Eighth notes in a bar. */
  bar: number;
  /** The lute under the melody: at which eighth of the bar it plays which note of the chord. */
  strum: [at: number, tone: number][];
  /** Every part is a list of bars: the chord, then the melody as notes with their length in eighths. "-" is silence. */
  parts: Record<string, [chord: string, melody: string][]>;
  /** The order of the parts. In capitals the lute has the melody, and in small letters the flute. */
  form: string;
}

/** Seconds per eighth note. The same in every tune, so the beat goes on from one to the next. */
const PACE = 0.36;

/** From low to high. */
const CHORDS: Record<string, string[]> = {
  Dm: ['D3', 'A3', 'F4'],
  Em: ['E3', 'B3', 'G4'],
  F: ['F3', 'C4', 'A4'],
  G: ['G2', 'D4', 'B3'],
  Am: ['A2', 'E4', 'C4'],
  C: ['C3', 'G3', 'E4'],
};

export const TUNES: Tune[] = [
  {
    bar: 6,
    strum: [[0, 0], [2, 1], [4, 2]],
    form: 'AaBAc',
    parts: {
      A: [
        ['Dm', 'D4:2 F4:1 G4:1 A4:2'],
        ['Am', 'C5:2 A4:1 G4:1 A4:2'],
        ['C', 'G4:2 E4:1 F4:1 G4:2'],
        ['Am', 'A4:4 -:2'],
        ['G', 'D5:2 C5:1 B4:1 A4:2'],
        ['F', 'G4:2 F4:1 E4:1 F4:2'],
        ['C', 'E4:2 C4:1 D4:1 E4:2'],
        ['Dm', 'D4:6'],
      ],
      B: [
        ['Dm', 'A4:2 D5:2 E5:2'],
        ['F', 'F5:3 E5:1 D5:2'],
        ['C', 'E5:2 C5:2 G4:2'],
        ['Am', 'A4:4 -:2'],
        ['G', 'B4:2 G4:1 A4:1 B4:2'],
        ['F', 'C5:2 A4:1 F4:1 A4:2'],
        ['C', 'G4:2 E4:2 C4:2'],
        ['Dm', 'D4:6'],
      ],
      C: [
        ['Am', 'C5:3 B4:2 A4:1'],
        ['F', 'A4:3 F4:2 A4:1'],
      ],
    },
  },
  {
    bar: 8,
    strum: [[0, 0], [2, 2], [4, 1], [6, 2]],
    form: 'AbAc',
    parts: {
      A: [
        ['G', 'B4:3 A4:1 G4:2 D4:2'],
        ['C', 'E4:2 G4:2 A4:2 G4:2'],
        ['G', 'B4:2 C5:1 B4:1 A4:2 G4:2'],
        ['F', 'F4:3 G4:1 A4:4'],
        ['G', 'B4:3 A4:1 G4:2 D4:2'],
        ['C', 'E4:2 F4:2 G4:2 E4:2'],
        ['F', 'F4:2 A4:2 G4:2 F4:2'],
        ['G', 'G4:6 -:2'],
      ],
      B: [
        ['G', 'D5:3 E5:1 D5:2 B4:2'],
        ['F', 'C5:2 A4:2 F4:4'],
        ['Am', 'C5:3 D5:1 C5:2 A4:2'],
        ['G', 'B4:2 G4:2 D4:4'],
        ['C', 'E4:2 G4:2 C5:4'],
        ['G', 'B4:2 A4:2 G4:2 D4:2'],
        ['F', 'A4:3 G4:1 F4:2 A4:2'],
        ['G', 'G4:6 -:2'],
      ],
      C: [
        ['C', 'E4:2 G4:2 C5:4'],
        ['Em', 'B4:3 A4:1 G4:4'],
      ],
    },
  },
  {
    bar: 6,
    strum: [[0, 0], [1, 1], [2, 2], [3, 1], [4, 2]],
    form: 'AbAaC',
    parts: {
      A: [
        ['Am', 'A4:3 E4:3'],
        ['G', 'G4:2 A4:1 B4:3'],
        ['F', 'C5:3 B4:2 A4:1'],
        ['C', 'G4:3 E4:3'],
        ['F', 'F4:3 A4:3'],
        ['C', 'G4:2 F4:1 E4:3'],
        ['G', 'D4:2 E4:1 G4:3'],
        ['Am', 'A4:5 -:1'],
      ],
      B: [
        ['Am', 'E5:3 C5:3'],
        ['G', 'D5:2 C5:1 B4:3'],
        ['F', 'C5:3 A4:3'],
        ['C', 'G4:5 -:1'],
        ['Am', 'A4:2 B4:1 C5:3'],
        ['G', 'D5:3 B4:3'],
        ['Em', 'B4:2 A4:1 G4:3'],
        ['Am', 'A4:5 -:1'],
      ],
      C: [
        ['F', 'A4:3 C5:2 A4:1'],
        ['C', 'G4:3 E4:3'],
      ],
    },
  },
];

/** How many seconds before the end of a tune the next one is planned, so a busy page never makes it late. */
const AHEAD = 4;

/** Reads "D4:2 -:1". Silence has no frequency. */
export function readBar(melody: string): { frequency?: number; length: number }[] {
  return melody.split(' ').map((text) => {
    const [name, length] = text.split(':');
    return { frequency: name === '-' ? undefined : frequencyOf(name), length: Number(length) };
  });
}

function frequencyOf(name: string): number {
  const steps = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 }[name[0]]!;
  return 440 * 2 ** (steps / 12 + Number(name[1]) - 4);
}

/** Plays the tunes round and round, for as long as the page is open. */
export function playTunes(audio: AudioContext, output: AudioNode, index = 0, start = audio.currentTime + 0.3): void {
  const end = start + scheduleTune(audio, output, TUNES[index % TUNES.length], start);
  // This makes no sound. It only tells when to plan the next tune, also after the page has been paused.
  const timer = new ConstantSourceNode(audio, { offset: 0 });
  timer.onended = () => playTunes(audio, output, index + 1, Math.max(end, audio.currentTime));
  timer.connect(output);
  timer.start(start);
  timer.stop(end - AHEAD);
}

/** Plans every note of a tune, and gives back its length in seconds. */
export function scheduleTune(audio: BaseAudioContext, output: AudioNode, { bar, strum, parts, form }: Tune, start: number): number {
  const lute = new StereoPannerNode(audio, { pan: -0.25 });
  const flute = new StereoPannerNode(audio, { pan: 0.3 });
  lute.connect(output);
  flute.connect(output);

  let at = start;
  for (const letter of form) {
    const isFlute = letter !== letter.toUpperCase();
    for (const [chord, melody] of parts[letter.toUpperCase()]) {
      for (const [eighth, tone] of strum) pluck(audio, lute, frequencyOf(CHORDS[chord][tone]), at + eighth * PACE, eighth ? 0.16 : 0.26);
      let eighth = 0;
      for (const { frequency, length } of readBar(melody)) {
        if (frequency && isFlute) blow(audio, flute, frequency, at + eighth * PACE, length * PACE);
        else if (frequency) pluck(audio, lute, frequency, at + eighth * PACE, eighth % 2 ? 0.34 : 0.42);
        eighth += length;
      }
      at += bar * PACE;
    }
  }
  return at - start;
}

/** The sound of one string for every pitch. Making one takes about a millisecond, and a tune needs some twenty. */
const strings = new Map<number, AudioBuffer>();

/** A plucked string: a wave that runs around in a circle, and gets softer and duller every time. */
function stringFor(audio: BaseAudioContext, period: number): AudioBuffer {
  const known = strings.get(period);
  if (known) return known;
  const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * 2.4), audio.sampleRate);
  const samples = buffer.getChannelData(0);
  // The shape of a string that a finger pulls near one end, with some scratch. Noise alone makes every pitch sound different.
  const finger = period * 0.22;
  let scratch = 0;
  for (let i = 0; i < period; i++) {
    scratch += 0.5 * (Math.random() * 2 - 1 - scratch);
    samples[i] = (i < finger ? i / finger : (period - i) / (period - finger)) - 0.5 + 0.2 * scratch;
  }
  for (let i = period; i < samples.length; i++) samples[i] = 0.498 * (samples[i - period] + samples[Math.max(0, i - period - 1)]);
  const loudest = samples.reduce((most, value) => Math.max(most, Math.abs(value)), 0);
  for (let i = 0; i < samples.length; i++) samples[i] *= Math.min(1, (samples.length - i) / 4000) / loudest;
  strings.set(period, buffer);
  return buffer;
}

function pluck(audio: BaseAudioContext, output: AudioNode, frequency: number, at: number, volume: number): void {
  const period = Math.round(audio.sampleRate / frequency - 0.5);
  const string = new AudioBufferSourceNode(audio, {
    buffer: stringFor(audio, period),
    playbackRate: (frequency * (period + 0.5)) / audio.sampleRate, // a circle is a whole number of samples, so this tunes it
  });
  string.connect(new GainNode(audio, { gain: volume })).connect(output);
  // Nobody plays exactly on time.
  string.start(at + Math.random() * 0.012);
}

function blow(audio: BaseAudioContext, output: AudioNode, frequency: number, at: number, length: number): void {
  const end = at + length;
  const volume = new GainNode(audio, { gain: 0 });
  volume.gain.setValueAtTime(0, at);
  volume.gain.linearRampToValueAtTime(0.11, at + 0.07);
  volume.gain.setValueAtTime(0.11, Math.max(at + 0.07, end - 0.09));
  volume.gain.linearRampToValueAtTime(0, end + 0.04);
  volume.connect(output);
  // Long notes start to tremble a little.
  const tremble = new OscillatorNode(audio, { frequency: 4.8 });
  const depth = new GainNode(audio, { gain: 0 });
  depth.gain.setValueAtTime(0, at + 0.25);
  depth.gain.linearRampToValueAtTime(7, at + 0.8);
  tremble.connect(depth);
  for (const [multiple, part] of [[1, 1], [2, 0.18], [3, 0.07]]) {
    const tone = new OscillatorNode(audio, { frequency: frequency * multiple });
    depth.connect(tone.detune);
    tone.connect(new GainNode(audio, { gain: part })).connect(volume);
    tone.start(at);
    tone.stop(end + 0.05);
  }
  tremble.start(at);
  tremble.stop(end + 0.05);
}
