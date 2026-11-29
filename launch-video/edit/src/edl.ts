// Edit decision list: the single timeline that drives Remotion (picture) and
// scripts/conform.mjs + scripts/mix.mjs (graded shots + audio mix).
// All times are seconds. Source times refer to the raw clips (IMG_xxxx).
// Shots play back to back; overlay/audio events are anchored to a shot.

export const FPS = 30;

export type Shot = {
  id: string;
  clip: string; // IMG_9781 …
  in: number; // source in (s)
  out: number; // source out (s)
  speed?: number; // <1 = slow motion (optical-flow interpolated in conform)
  zoom?: number; // punch-in factor on the 4K source (1 = full frame)
  cx?: number; // crop centre x (0..1 of source) at shot start
  cy?: number;
  cx2?: number; // crop centre at shot end (linear pan); defaults to cx/cy
  cy2?: number;
  grade?: 'ext' | 'ext-warm' | 'int-warm' | 'int-cool';
  amb?: number; // ambience gain (dB) of the clip's own audio, default 0
  interp?: 'flow' | 'blend'; // slow-motion interpolation (default optical flow)
};

export const SHOTS: Shot[] = [
  // 0:00 cold open: hardest moment toward camera
  {id: 'cold', clip: 'IMG_9792', in: 10.5, out: 12.9, zoom: 1.6, cx: 0.55, cy: 0.55, cx2: 0.3, cy2: 0.6},
  // "Meet David." over leaving the flat
  {id: 'hall', clip: 'IMG_9781', in: 0.0, out: 4.2, grade: 'int-warm', amb: -6},
  // out of the front door, phone out → S01
  {id: 'door', clip: 'IMG_9786', in: 1.85, out: 6.99, zoom: 1.2, cx: 0.55, cy: 0.6, cx2: 0.6, cy2: 0.6},
  // watch tap → S02
  {id: 'watch', clip: 'IMG_9788', in: 17.65, out: 19.95, zoom: 1.55, cx: 0.5, cy: 0.5},
  // picker: David (L01) → doubt ~2.75–3.5
  {id: 'pick1', clip: 'IMG_9788', in: 0.3, out: 4.0, zoom: 1.15, cx: 0.5, cy: 0.43},
  // Gavid (L02) → stronger doubt ~6.25–7.0
  {id: 'pick2', clip: 'IMG_9788', in: 4.0, out: 7.6, zoom: 1.3, cx: 0.52, cy: 0.38},
  // create your own: idea ~9.5–10.5
  {id: 'pick3', clip: 'IMG_9788', in: 7.6, out: 10.4, zoom: 1.45, cx: 0.53, cy: 0.36},
  // sculpting + reveal: smile 10.5–15.5
  {id: 'pick4', clip: 'IMG_9788', in: 10.4, out: 16.6, zoom: 1.6, cx: 0.53, cy: 0.34},
  // "Cute." (audio at 0.0) walking
  {id: 'cute', clip: 'IMG_9789', in: 0.0, out: 1.7, zoom: 1.7, cx: 0.52, cy: 0.5},
  // starts running toward camera
  {id: 'runoff', clip: 'IMG_9789', in: 8.9, out: 10.6, zoom: 1.15, cx: 0.5, cy: 0.5},
  // F1 "Bruno, am I faster than yesterday?" (1.04–3.34) → L04
  {id: 'f1', clip: 'IMG_9791', in: 1.25, out: 5.7},
  // montage
  {id: 'mont1', clip: 'IMG_9792', in: 9.3, out: 10.4, zoom: 1.8, cx: 0.55, cy: 0.52, cx2: 0.55, cy2: 0.55},
  {id: 'mont2', clip: 'IMG_9795', in: 3.1, out: 5.0, speed: 0.43}, // slow-mo on the orchestra drop; F2 is J-cut over its end
  // push-ups: F2 → L05 (+chart) → F3 → reps
  // F2 is J-cut over the run before; we cut in once he stands still with the phone (2.65 s)
  {id: 'pushq', clip: 'IMG_9804', in: 2.65, out: 3.62, speed: 0.2, amb: -8},
  {id: 'pushf3', clip: 'IMG_9804', in: 3.62, out: 6.4},
  {id: 'reps', clip: 'IMG_9804', in: 8.5, out: 11.0, zoom: 1.35, cx: 0.4, cy: 0.62},
  // way home: F4 → L06 (Google Maps tool call) → F5
  {id: 'f4', clip: 'IMG_9808', in: 2.25, out: 4.2},
  {id: 'f4b', clip: 'IMG_9789', in: 11.3, out: 13.9, speed: 0.55},
  {id: 'f5', clip: 'IMG_9810', in: 1.0, out: 3.0},
  // L07 → "Okay." (1.5–2.9) → sprint with speed ramp
  {id: 'spr0', clip: 'IMG_9815', in: 0.0, out: 1.5, speed: 0.5, grade: 'ext-warm'},
  {id: 'spr1', clip: 'IMG_9815', in: 1.5, out: 4.1, grade: 'ext-warm'},
  {id: 'spr2', clip: 'IMG_9815', in: 4.1, out: 4.56, speed: 0.4, amb: -10, zoom: 1.45, cx: 0.6, cy: 0.52, cx2: 0.56, cy2: 0.5, grade: 'ext-warm'},
  {id: 'spr3', clip: 'IMG_9815', in: 6.5, out: 9.0, zoom: 1.35, cx: 0.56, cy: 0.42, grade: 'ext-warm'},
  // home stretch and through the door
  {id: 'home1', clip: 'IMG_9818', in: 2.5, out: 5.2},
  {id: 'home2', clip: 'IMG_9819', in: 0.2, out: 3.7},
  // hallway: F7 "Nice session, Bruno." (3.5–4.9) → L09 stinger
  {id: 'stair', clip: 'IMG_9821', in: 0.8, out: 5.4, grade: 'int-cool', zoom: 1.2, cx: 0.5, cy: 0.5, cx2: 0.5, cy2: 0.36},
  {id: 'stair2', clip: 'IMG_9821', in: 5.4, out: 6.53, speed: 0.22, grade: 'int-cool', amb: -12},
];

export const shotFrames = (s: Shot) => Math.round(((s.out - s.in) / (s.speed ?? 1)) * FPS);

export const SHOT_START: Record<string, number> = {};
let acc = 0;
for (const s of SHOTS) {
  SHOT_START[s.id] = acc;
  acc += shotFrames(s);
}
export const FOOTAGE_FRAMES = acc;
export const HOOD_FRAMES = 14 * FPS;
export const END_FRAMES = 5 * FPS;
export const TOTAL_FRAMES = FOOTAGE_FRAMES + HOOD_FRAMES + END_FRAMES;

/** timeline frame of a moment `sec` seconds into shot `id` (timeline seconds, after speed) */
export const at = (id: string, sec = 0) => SHOT_START[id] + Math.round(sec * FPS);
/** timeline frame of a source time inside a shot (accounts for speed) */
export const atSrc = (id: string, srcSec: number) => {
  const s = SHOTS.find((x) => x.id === id)!;
  return SHOT_START[id] + Math.round(((srcSec - s.in) / (s.speed ?? 1)) * FPS);
};
export const HOOD_START = FOOTAGE_FRAMES;
export const END_START = FOOTAGE_FRAMES + HOOD_FRAMES;
