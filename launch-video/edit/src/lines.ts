// Spoken lines: where they sit on the timeline (frames) and what the captions show.
import assets from './data/assets.json' with {type: 'json'};
import {FPS, at, atSrc} from './edl.ts';

export type Who = 'Fynn' | 'David' | 'Gavid' | 'Bruno';
export type Line = {
  id: string;
  who: Who;
  text: string;
  from: number; // timeline frame where speech starts
  dur: number; // frames
  src?: string; // audio file
  words?: {w: string; s: number; e: number}[] | null; // seconds rel. to line start
  duckDur?: number; // frames the clip's own (raw) voice must stay ducked (≥ dur when the line is trimmed)
};

type VoEntry = {src: string; dur: number; temp: boolean; words?: {w: string; s: number; e: number}[] | null};
const VO = assets.vo as Record<string, VoEntry>;

const coach = (id: string, who: Who, text: string, from: number): Line => {
  const v = VO[id] as VoEntry & {text?: string};
  if (v?.text) text = v.text;
  text = text.replace(/metres/g, 'meters');
  return {id, who, text, from, dur: Math.round((v?.dur ?? 2) * FPS), src: v?.src, words: v?.words ?? null};
};
// Fynn's lines: the sound agent's cleaned wav starts at sourceIn (lip sync);
// fall back to the given window if the manifest has no entry yet.
const fynn = (id: string, text: string, shot: string, s: number, e: number, cut?: {at: number; words: {w: string; s: number; e: number}[]}, rawEnd?: number, jFrom?: number): Line => {
  const v = VO[id] as (VoEntry & {sourceIn?: number; sourceOut?: number}) | undefined;
  const a = v?.sourceIn ?? s;
  const b = v?.sourceOut ?? e;
  const full = jFrom !== undefined ? Math.round((b - a) * FPS) : atSrc(shot, b) - atSrc(shot, a);
  return {
    id,
    who: 'Fynn',
    text,
    // jFrom: J-cut — the line plays over the previous shot (off-screen, no lip sync to keep)
    from: jFrom ?? atSrc(shot, a),
    dur: cut ? Math.round(cut.at * FPS) : full,
    duckDur: Math.max(full, rawEnd ? atSrc(shot, rawEnd) - atSrc(shot, a) : 0) + 2,
    src: v && !v.temp ? v.src : undefined,
    words: cut ? cut.words : v?.words ?? null,
  };
};

// Fynn's windows: verified by the sound agent (energy envelope + ASR), see status/sound.md
export const LINES: Line[] = [
  coach('L04b', 'Bruno', "Don't drop it now!", at('cold', 0.4)),
  coach('L01', 'David', 'Hey Fynn! Ready when you are.', at('pick1', 0.25)),
  coach('L02', 'Gavid', "Who's gonna carry the boats?!", at('pick2', -0.3)),
  coach('L03', 'Bruno', "I'm Bruno. Less talking. More running.", at('pick4', 2.25)),
  fynn('F0', 'Cute.', 'cute', 0.0, 0.35),
  fynn('F1', 'Bruno, am I faster than yesterday?', 'f1', 1.68, 3.58),
  coach('L04', 'Bruno', "Eight seconds faster than yesterday. Heart rate's fine. Don't drop it now.", atSrc('f1', 3.8)),
  // F2 is heard over the end of the run; the push-up shot starts once he stands still
  fynn('F2', "Bruno, what's my push-up count this month?", 'pushq', 0.52, 2.5, undefined, undefined, at('pushq', 0) - Math.round(2.08 * FPS)),
  coach('L05', 'Bruno', 'Three hundred eighty. Twenty short of four hundred. Get down.', at('pushq', 0) - 2),
  fynn('F3', 'Okay, twenty more.', 'pushf3', 4.0, 6.18),
  // the recording says "…to the hotel?": the line is cut after "meters" (main's decision)
  // the sound agent trimmed F4 to "How many meters?"; the raw "…to the hotel?" (to 3.96 s) stays ducked
  fynn('F4', 'How many meters?', 'f4', 2.16, 3.28, undefined, 3.96),
  coach('L06', 'Bruno', 'Three hundred fifty metres. Two minutes at this pace.', at('f4b', 0.2)), // after the Google Maps tool call (S07: toolStart → toolDone)
  fynn('F5', 'Ah, nice!', 'f5', 1.35, 2.1),
  coach('L07', 'Bruno', 'Last hundred metres. Sprint it. All the way to your door!', atSrc('f5', 2.3)),
  fynn('F6', 'Okay.', 'spr1', 2.66, 3.0),
  coach('L08', 'Bruno', "That's how it's done.", at('home2', 0.9)),
  fynn('F7', 'Nice session, Bruno.', 'stair', 4.0, 5.25),
  coach('L09', 'Bruno', 'Solid work, Fynn. Same time tomorrow. Seven sharp.', atSrc('stair', 5.5)),
];

export const line = (id: string) => LINES.find((l) => l.id === id)!;
export const lineEnd = (id: string) => line(id).from + line(id).dur;

/** word timings: real ones if the sound agent delivered them, else weighted by length */
export const wordTimes = (l: Line) => {
  const words = l.text.split(' ');
  if (l.words && l.words.length === words.length) {
    return words.map((w, i) => ({w, s: l.words![i].s * FPS, e: l.words![i].e * FPS}));
  }
  const weight = (w: string) => w.replace(/[^\w']/g, '').length + 2 + (/[.,!?]$/.test(w) ? 3 : 0);
  const total = words.reduce((a, w) => a + weight(w), 0);
  let acc = 0;
  return words.map((w) => {
    const s = (acc / total) * l.dur;
    acc += weight(w);
    return {w, s, e: (acc / total) * l.dur};
  });
};
