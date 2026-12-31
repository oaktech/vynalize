/**
 * The film's clock. Scene starts match the soundtrack (scripts/wrapped/soundtrack.py), so every
 * cut lands on a downbeat. All times are in seconds of the audio file.
 */
export const BPM = 112;
export const BEAT = 60 / BPM;
export const BAR = BEAT * 4;

export type SceneId = 'one' | 'count' | 'year' | 'clock' | 'world' | 'genres' | 'artists' | 'songs' | 'top' | 'once' | 'face';

export const INK = '#1a0c0a', CREAM = '#f8ead2';
export const PAPER = { tomato: '#f0431f', marigold: '#ffb21a', teal: '#06474b', rose: '#ff4d8d', night: '#0b1533', cobalt: '#2c46e0', globe: '#1a2aa8', ink: INK, cream: CREAM };

export interface Scene { id: SceneId; bar: number; bars: number; bg: string; fg: string; accent: string }
const scenes: Omit<Scene, 'bar'>[] = [
  { id: 'one', bars: 4, bg: PAPER.ink, fg: CREAM, accent: PAPER.marigold },
  { id: 'count', bars: 4, bg: PAPER.tomato, fg: CREAM, accent: INK },
  { id: 'year', bars: 6, bg: PAPER.marigold, fg: INK, accent: PAPER.tomato },
  { id: 'clock', bars: 4, bg: PAPER.teal, fg: CREAM, accent: PAPER.rose },
  { id: 'world', bars: 8, bg: PAPER.cobalt, fg: CREAM, accent: PAPER.marigold },
  { id: 'genres', bars: 4, bg: PAPER.cream, fg: INK, accent: PAPER.tomato },
  { id: 'artists', bars: 6, bg: PAPER.rose, fg: INK, accent: CREAM },
  { id: 'songs', bars: 4, bg: PAPER.teal, fg: CREAM, accent: PAPER.marigold },
  { id: 'top', bars: 6, bg: PAPER.ink, fg: CREAM, accent: PAPER.marigold },
  { id: 'once', bars: 4, bg: PAPER.night, fg: CREAM, accent: PAPER.marigold },
  { id: 'face', bars: 6, bg: PAPER.cream, fg: INK, accent: PAPER.rose },
];
let at = 0;
export const SCENES: Scene[] = scenes.map((s) => { const r = { ...s, bar: at }; at += s.bars; return r; });
export const FILM_BARS = at;
/** After the last scene the soundtrack loops this many bars while the closing card stays up. */
export const LOOP_BARS = 4;
export const FILM_SEC = FILM_BARS * BAR;

/** Each countdown song gets its own bar and its own sleeve colour. */
export const SONG_PAPER = [
  { bg: PAPER.teal, fg: CREAM, dot: '#12777a' }, { bg: PAPER.marigold, fg: INK, dot: '#ff8a00' },
  { bg: PAPER.rose, fg: INK, dot: '#ff86b1' }, { bg: PAPER.tomato, fg: CREAM, dot: '#ff7a4d' },
];

export const start = (id: SceneId) => SCENES.find((s) => s.id === id)!.bar * BAR;
export function sceneAt(t: number): number {
  let i = 0;
  for (let k = 0; k < SCENES.length; k++) if (t >= SCENES[k].bar * BAR - 1e-4) i = k;
  return i;
}

/** 0-1 kick pulse, so the dots breathe with the beat. */
export function pulse(t: number): number {
  if (t < 0) return 0;
  const p = (t % BEAT) / BEAT;
  return Math.exp(-p * 5);
}
