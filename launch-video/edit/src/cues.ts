// The timing plan shared by the picture (Main.tsx) and the mix (scripts/mix.mjs):
// phone PiP states, app screens, Bruno shots, chart lift, music sections, SFX hits.
// Pure TS (no React) so node can import it.
import {at, atSrc, END_START, FPS, HOOD_START, SHOT_START, shotFrames, SHOTS} from './edl.ts';
import assets from './data/assets.json' with {type: 'json'};
import {line, lineEnd, wordTimes} from './lines.ts';

export const s = (sec: number) => Math.round(sec * FPS);
export const shotEnd = (id: string) => SHOT_START[id] + shotFrames(SHOTS.find((x) => x.id === id)!);
/** timeline frame where a given word of a line is spoken */
export const wordAt = (id: string, word: string, nth = 0) => {
  const l = line(id);
  const ws = wordTimes(l).filter((x) => x.w.replace(/[^\w']/g, '').toLowerCase() === word.toLowerCase());
  return l.from + Math.round(ws[nth]?.s ?? 0);
};
export const perWord = (id: string) => Math.max(2, Math.round(line(id).dur / line(id).text.split(' ').length));

const L = (id: string) => line(id);

// ---------------------------------------------------------------- key moments
export const revealAt = at('pick4', 2.0); // the photo card morphs into Bruno
export const chartUp = L('L05').from + s(0.85); // the screen's chart card appears 0.8 s into L05
export const chartDown = wordAt('L05', 'Get') - 14;
export const getdownFrom = wordAt('L05', 'Get') - 8;
export const dropAt = wordAt('L04', "Don't"); // orchestra drop
export const sprintAt = lineEnd('F6') + 3; // climb hit: sprint starts after "Okay."
export const doorAt = at('home2', 0.8); // door pushed open → final chord
export const sprintPeak = at('spr2', 1.0);
// custom coach creation, told big in the free left third (phone small meanwhile)
export const create = {
  photo: at('pick3', 0.5), // bear photo lifts out of the library
  name: at('pick3', 1.3), // "Bruno"
  dictate: at('pick3', 1.9), // "Gruff Berlin bear. Short sentences. Zero excuses."
  sculpt: at('pick4', 0.6), // "Sculpting Bruno…" ring
  reveal: revealAt,
};
// Google Maps tool call, lifted out big (spinner ≥ 0.6 s → ✓ 350 m · 2 min)
export const tool = {
  start: lineEnd('F4') + 2,
  done: Math.max(lineEnd('F4') + 2 + 20, L('L06').from - 12),
  down: wordAt('L06', 'Two') - 6,
};
// L06 Bruno enters with the hand chop on "Two minutes"
export const l06Bruno = wordAt('L06', 'Two') - s(1.4);
// finish stats lifted out big, held ≥ 3.5 s through the cut into the hallway
const finishUp = L('L08').from + s(2.2) + 4;
export const finish = {up: finishUp, down: Math.min(finishUp + s(3.5), L('F7').from - 14)};
export const l09Bruno = wordAt('L09', 'Same') - 4;

// ---------------------------------------------------------------- phone PiP
// big (A) only when there is something to read; small (B) or off otherwise
export type PhoneSize = 'A' | 'B' | 'H' | 'HL' | 'off' | 'offB';
export type PKey = {at: number; size: PhoneSize; cut?: boolean};
const BASE_KEYS: PKey[] = ([
  {at: at('door', 3.0), size: 'A'}, // app opens: "Hey Fynn."
  {at: at('door', 4.6), size: 'B'},
  {at: at('pick1', 0), size: 'A'}, // picker: coach + speech bubble
  {at: at('pick3', 0.3), size: 'B'}, // create flow is told big on the left
  {at: revealAt - 10, size: 'H'}, // the photo card flies into the phone; Bruno is revealed in the app
  {at: SHOT_START.cute, size: 'off', cut: true},
  {at: at('f1', 0.3), size: 'A'}, // live transcript of F1
  {at: atSrc('f1', 2.85), size: 'off'}, // out of the way before Fynn's close pass
  {at: SHOT_START.mont2, size: 'HL', cut: true}, // mont2: Fynn runs left → right, the phone takes the left
  {at: SHOT_START.pushq, size: 'H', cut: true}, // he stands centre-left; L05 in the app
  {at: finish.up - 6, size: 'A'}, // finish screen, stats lift out
  {at: finish.down + 4, size: 'off'},
  {at: L('F7').from - 8, size: 'A'}, // stinger: voice glow while F7/L09 start
] as PKey[]).sort((a, b) => a.at - b.at);

// map: [timeline frame, screen-recording seconds] anchors; the recording is time-remapped
// (piecewise linear) so its own events (media/screens/manifest.json) land on our cues.
export type ScreenPlan = {id: string; from: number; to: number; t0: number; cues?: Record<string, number>; map?: [number, number][]};
const EV = (id: string) => ((assets.screens as Record<string, {events?: Record<string, number>}>)[id]?.events ?? {}) as Record<string, number>;
const ev = (id: string, k: string, fb: number) => EV(id)[k] ?? fb;
const createCue = at('pick3', 0.2);
const sculptCue = at('pick4', 0.6);
const s03End = Math.min(createCue + s(ev('S03', 'tapCreate', 6.08) > 0 ? 0.4 : 0), at('pick3', 0.6));
const BASE_SCREENS: ScreenPlan[] = [
  {id: 'S01', from: at('door', 3.0), to: at('watch', 0), t0: at('door', 3.3), map: [[at('door', 3.3), 0], [at('door', 3.3) + 300, 10]]},
  {id: 'S02', from: at('watch', 0), to: at('pick1', 0), t0: at('watch', 0),
    map: [[at('watch', 0), ev('S02', 'tapConnect', 0.6) - 0.5], [at('watch', 0.5), ev('S02', 'tapConnect', 0.6)], [at('watch', 2.3), ev('S02', 'liveHr', 2.5)], [at('watch', 2.3) + 60, ev('S02', 'liveHr', 2.5) + 2]]},
  {id: 'S03', from: at('pick1', 0), to: s03End, t0: at('pick1', 0),
    cues: {l1: L('L01').from, l2: L('L02').from, swipe: L('L02').from - 10, create: createCue},
    map: [[L('L01').from - s(ev('S03', 'L01Start', 0.95)), 0], [L('L01').from, ev('S03', 'L01Start', 0.95)], [L('L02').from, ev('S03', 'L02Start', 3.99)], [createCue, ev('S03', 'tapCreate', 6.08)], [createCue + 30, ev('S03', 'tapCreate', 6.08) + 1]]},
  {id: 'S04', from: s03End, to: SHOT_START.cute + 2, t0: at('pick3', 0.6),
    cues: {name: at('pick3', 2.0), sculpt: sculptCue, reveal: revealAt - 6, l3: L('L03').from},
    map: [[s03End, ev('S04', 'libraryOpen', 0.62) - 0.2], [sculptCue, ev('S04', 'sculptStart', 5.18)], [revealAt, ev('S04', 'reveal', 8.3)], [L('L03').from, ev('S04', 'L03Start', 8.75)], [lineEnd('L03'), ev('S04', 'L03Done', 12.17)], [lineEnd('L03') + 30, ev('S04', 'L03Done', 12.17) + 0.5]]},
  {id: 'S05', from: at('f1', 0), to: L('L04').from + 20, t0: at('f1', 0), cues: {user: L('F1').from, userPer: perWord('F1'), reply: L('L04').from},
    map: [[L('F1').from - s(ev('S05', 'F1Start', 0.6)), 0], [L('F1').from, ev('S05', 'F1Start', 0.6)], [lineEnd('F1'), ev('S05', 'F1Done', 2.66)], [L('L04').from, ev('S05', 'L04Start', 3.41)], [L('L04').from + 60, ev('S05', 'L04Start', 3.41) + 2]]},
  {id: 'S06', from: SHOT_START.mont2, to: shotEnd('pushf3'), t0: L('F2').from, cues: {user: L('F2').from, userPer: perWord('F2'), reply: L('L05').from},
    map: [[L('F2').from - s(ev('S06', 'F2Start', 0.5)), 0], [L('F2').from, ev('S06', 'F2Start', 0.5)], [lineEnd('F2'), ev('S06', 'F2Done', 2.48)], [L('L05').from, ev('S06', 'L05Start', 3.23)], [L('F3').from, ev('S06', 'F3Start', 8.56)], [L('F3').from + 90, ev('S06', 'F3Start', 8.56) + 3]]},
  {id: 'S07', from: at('f4', 0), to: at('f5', 0.5), t0: at('f4', 0), cues: {user: L('F4').from, userPer: perWord('F4'), tool: tool.start, done: tool.done, reply: L('L06').from},
    map: [[L('F4').from - s(ev('S07', 'F4Start', 0.5)), 0], [L('F4').from, ev('S07', 'F4Start', 0.5)], [lineEnd('F4'), ev('S07', 'F4Done', 2.3)], [tool.start, ev('S07', 'toolStart', 2.5)], [tool.done, ev('S07', 'toolDone', 3.6)], [L('L06').from, ev('S07', 'L06Start', 4.05)], [L('L06').from + 120, ev('S07', 'L06Start', 4.05) + 4]]},
  {id: 'S09', from: at('home2', 0), to: finish.down + 20, t0: lineEnd('L08') - 6,
    map: [[lineEnd('L08'), ev('S09', 'L08Start', 1.07) + 1.0], [lineEnd('L08') + 180, ev('S09', 'L08Start', 1.07) + 7]]},
  {id: 'S10', from: finish.down + 20, to: l09Bruno + 20, t0: L('F7').from,
    map: [[L('F7').from, ev('S10', 'F7Start', 0.3)], [lineEnd('F7'), ev('S10', 'F7Done', 1.71)], [L('L09').from, ev('S10', 'L09Start', 2.16)], [L('L09').from + 150, ev('S10', 'L09Start', 2.16) + 5]]},
];

// ---------------------------------------------------------------- Bruno in the app
// The app agent records one "Bruno-in-app" scene per coach line (media/screens/B-<line>.mp4,
// manifest lineStart = where the VO starts inside it). Where one exists, the phone goes hero
// size and plays it locked to the VO, and the floating Bruno for that line is dropped.
const SCENE_OF: Record<string, string> = {L04b: 'B-COLD', L04: 'B-L04', L05: 'B-L05', L06: 'B-L06', L07: 'B-L07', L08: 'B-L08', L09: 'B-L09'};
type SceneAsset = {dur: number; lineStart?: number | null; events?: Record<string, number>};
const SC = assets.screens as Record<string, SceneAsset>;
export const INAPP = Object.entries(SCENE_OF)
  .filter(([, sc]) => SC[sc] && SC[sc].dur > 0)
  .map(([lineId, sc]) => {
    const ls = SC[sc].lineStart ?? SC[sc].events?.lineStart ?? 0.6;
    const l = L(lineId);
    // scenes that open on an app event before the line (e.g. the Maps tool call) start there
    const lead = SC[sc].events?.toolStart !== undefined ? ls - (SC[sc].events!.toolStart as number) : Math.min(ls, 0.5);
    // never slide in over Fynn's close pass (f1: he passes the right side until 4.0 s)
    const NOT_BEFORE: Record<string, number> = {L04: atSrc('f1', 4.0), L05: SHOT_START.pushq, L07: SHOT_START.spr0};
    const start = Math.max(0, l.from - s(lead) - 4, NOT_BEFORE[lineId] ?? 0);
    const end = Math.min(l.from + l.dur + 10, l.from - s(ls) + Math.floor(SC[sc].dur * FPS) - 1);
    return {lineId, scene: sc, start, end, lineStart: ls};
  });
const inApp = (lineId: string) => INAPP.some((x) => x.lineId === lineId);

const stateAt = (keys: PKey[], f: number): PhoneSize => {
  let st: PhoneSize = 'off';
  let best = -1;
  for (const k of keys) if (k.at <= f && k.at >= best) {
    best = k.at;
    st = k.size;
  }
  return st;
};
// lines where the in-app scene plays on the left (Fynn runs on the right)
const LEFT: Record<string, boolean> = {};
export const PHONE_KEYS: PKey[] = (() => {
  let keys = [...BASE_KEYS];
  for (const x of INAPP) {
    const after = stateAt(keys, x.end);
    const keep = keys.filter((k) => k.cut && k.at >= x.start && k.at < x.end); // cuts inside the scene stay
    keys = keys.filter((k) => k.at < x.start || k.at > x.end);
    keys.push(...keep);
    if (!keep.some((k) => k.at === x.start)) keys.push({at: x.start, size: LEFT[x.lineId] ? 'HL' : 'H'});
    // if the plan changes size again shortly after, go there straight from H (no off/on blip)
    const next = keys.filter((k) => k.at > x.end).sort((a, b) => a.at - b.at)[0];
    // a scene that ends on the left phone hands over to the next screen there (F2 transcript)
    if ((!next || next.at - x.end > 45) && after !== 'HL') keys.push({at: x.end, size: after === 'H' ? 'off' : after});
  }
  keys.sort((a, b) => a.at - b.at);
  // drop an 'off' that is followed almost at once by another visible state (no blink)
  return keys.filter((k, i) => !(k.size.startsWith('off') && keys[i + 1] && !keys[i + 1].size.startsWith('off') && keys[i + 1].at - k.at < 20));
})();
export const SCREEN_PLAN: ScreenPlan[] = [
  ...INAPP.map((x) => ({
    id: x.scene,
    from: x.start - 2,
    to: x.end + 16,
    t0: L(x.lineId).from - s(x.lineStart),
    map: [
      [L(x.lineId).from - s(x.lineStart), 0],
      [L(x.lineId).from - s(x.lineStart) + 300, 10],
    ] as [number, number][],
  })),
  ...BASE_SCREENS,
];

// ---------------------------------------------------------------- Bruno big
export type BrunoPlan = {pose: string; from: number; to: number; clipAt: number; side?: 'right' | 'left' | 'corner' | 'phone'; tone?: 'cool'; enter?: 'pop' | 'none'};
const LINE_OF_POSE: Record<string, string> = {callout: 'L04b', reveal: 'L03', urge: 'L04', getdown: 'L05', sprint: 'L07', celebrate: 'L08'};
const BRUNO_ALL: BrunoPlan[] = [
  // cold open: callout in the corner, "Don't drop it now!" lands at clip 0.7 s
  {pose: 'callout', side: 'corner', from: at('cold', 0.1), to: shotEnd('cold'), clipAt: L('L04b').from - s(0.7)},
  // L03: the photo card morphs into Bruno on the left (reveal 0–2.4 s, chop on "More running."); gone on "Cute."
  {pose: 'reveal', side: 'phone', from: L('L03').from - 3, to: Math.min(L('L03').from + s(1.25), wordAt('L03', 'Less') - 2), clipAt: L('L03').from - s(0.4)},
  // L04: urge, "Don't drop it now" at clip 4.4 s; never over Fynn crossing in mont2
  {pose: 'urge', from: L('L04').from - 4, to: Math.min(lineEnd('L04') + 8, SHOT_START.mont2), clipAt: dropAt - s(4.4)},
  // L05: getdown, finger to the floor (clip 2.5–3.3) on "Get down", cut on Fynn's "Okay"
  {pose: 'getdown', from: getdownFrom, to: Math.min(wordAt('L05', 'Get') + s(1.0), L('F3').from), clipAt: wordAt('L05', 'Get') - s(2.6)},
  // L06: talk, hand chop (clip 1.4–2.4) on "Two minutes"; out on the cut to f5
  {pose: 'talk', from: l06Bruno, to: Math.min(lineEnd('L06') + 6, SHOT_START.f5), clipAt: l06Bruno},
  // L07: sprint — "Sprint it" 1.1–2.0, "All the way to your door!" 2.1–3.3
  {pose: 'sprint', from: wordAt('L07', 'Sprint') - s(1.1), to: lineEnd('L07') + 6, clipAt: wordAt('L07', 'Sprint') - s(1.1)},
  // L08: celebrate, in at 0.6 s; lands and winks before he goes
  {pose: 'celebrate', from: L('L08').from - 8, to: L('L08').from + s(2.2), clipAt: L('L08').from - s(0.6)},
  // L09: talk, pops in on "Same", the chop lands on "Seven sharp."
  {pose: 'talk', tone: 'cool', from: l09Bruno, to: lineEnd('L09') + 4, clipAt: wordAt('L09', 'Seven') - s(1.4)},
];

export const BRUNO_PLAN: BrunoPlan[] = BRUNO_ALL.filter((b) => {
  const lineId = LINE_OF_POSE[b.pose] ?? (b.from >= L('L09').from - 30 ? 'L09' : 'L06');
  return !inApp(lineId);
});

// ---------------------------------------------------------------- music (media/music, 120 BPM, bar = 2 s)
// {file, at (timeline s), from (s into file), dur (s)}; downbeats at 0.008 + 2k in every section
const sec = (f: number) => f / FPS;
const DB = 0.008;
const drop = sec(dropAt) - DB;
const space1 = drop + 4; // two bars of the drop, then thin out for the push-up questions
const drive = space1 + 8; // drive back on the reps
const climb = sec(sprintAt) - DB;
const home2 = sec(SHOT_START.home2);
const door = climb + 2 * Math.ceil((home2 - climb) / 2) - DB; // first climb bar end after he reaches the door
export const MUSIC = [
  {file: 'coldopen_peak.wav', at: 0, from: 3.0 - sec(shotEnd('cold')), dur: sec(shotEnd('cold')), fadeOut: 0.012},
  {file: 'score_drop.wav', at: drop, from: 0, dur: space1 - drop, fadeOut: 0.08},
  {file: 'score_space.wav', at: space1, from: 0, dur: drive - space1, fadeIn: 0.05, fadeOut: 0.08},
  {file: 'score_drive.wav', at: drive, from: 0, dur: Math.min(16, climb - drive - 0.02), fadeIn: 0.05, fadeOut: 0.15},
  ...(climb - drive > 16.2 ? [{file: 'score_space.wav', at: drive + 16, from: 0, dur: climb - drive - 16, fadeIn: 0.1, fadeOut: 0.05}] : []),
  {file: 'score_climb.wav', at: climb, from: 0, dur: Math.min(8, door - climb), fadeOut: 0.06},
  ...(door - climb > 8.05 ? [{file: 'score_peak.wav', at: climb + 8, from: 0, dur: door - climb - 8, fadeOut: 0.06}] : []),
  // a low bed under the setup (cut dead on the reveal) and a rising pulse from F1 into the drop
  {file: 'score_space.wav', at: sec(SHOT_START.door), from: 0, dur: 8, gain: -6, fadeIn: 1.0, fadeOut: 0.05},
  {file: 'score_space.wav', at: sec(SHOT_START.door) + 8, from: 0, dur: 8, gain: -6, fadeIn: 0.05, fadeOut: 0.05},
  {file: 'score_space.wav', at: sec(SHOT_START.door) + 16, from: 0, dur: Math.max(0.5, sec(revealAt) - sec(SHOT_START.door) - 16), gain: -6, fadeIn: 0.05, fadeOut: 0.02},
  {file: 'score_space.wav', at: sec(L('F1').from), from: 0, dur: Math.max(1, sec(dropAt) - DB - sec(L('F1').from)), gain: -5, fadeIn: 2.5, fadeOut: 0.03},
  {file: 'score_final.wav', at: door, from: 0, dur: 4.2, fadeOut: 0.6},
  {file: 'pizz_bed.wav', at: sec(HOOD_START), from: 0, dur: 14, fadeOut: 0.6, gain: 4},
  {file: 'end_stinger.wav', at: sec(END_START), from: 0, dur: 4.45, fadeOut: 0.5},
];

// ---------------------------------------------------------------- sfx (media/sfx)
const S04t0 = at('pick3', 0.6);
export const SFX: {file: string; at: number; gain?: number}[] = [
  {file: 'ui_whoosh.wav', at: sec(at('cold', 0.1)) - 0.15, gain: -6}, // Bruno pops in
  {file: 'ui_tap.wav', at: sec(at('hall', 0.35)) + (6 + 9 * 1.6 + 4) / FPS, gain: -2}, // the period lands
  {file: 'ui_pop.wav', at: sec(at('door', 3.3)), gain: -6}, // phone springs in
  {file: 'ui_tap.wav', at: sec(at('watch', 0)) + 14 / FPS, gain: -4},
  {file: 'ui_check.wav', at: sec(at('watch', 0)) + 40 / FPS, gain: -4},
  {file: 'ui_heartbeat.wav', at: sec(at('watch', 0)) + 56 / FPS, gain: -3},
  {file: 'ui_heartbeat.wav', at: sec(at('watch', 0)) + 81 / FPS, gain: -6},
  {file: 'ui_whoosh.wav', at: sec(L('L02').from - 10) - 0.2, gain: -10}, // swipe to Gavid
  {file: 'ui_tap.wav', at: sec(at('pick3', 0.2)), gain: -4}, // create your own
  {file: 'ui_tap.wav', at: sec(S04t0 + 10), gain: -6}, // bear photo
  {file: 'ui_sparkle.wav', at: sec(at('pick4', 0.5)), gain: -4}, // sculpting
  {file: 'ui_chime.wav', at: sec(revealAt), gain: -6}, // reveal
  {file: 'ui_whoosh.wav', at: sec(revealAt) - 0.2, gain: -9},
  {file: 'ui_heartbeat.wav', at: sec(atSrc('f1', 2.95)), gain: -6}, // capsule in
  {file: 'ui_pop.wav', at: sec(at('f1', 0.3)), gain: -8},
  {file: 'ui_whoosh.wav', at: sec(chartUp) - 0.15, gain: -8}, // chart lifts off
  {file: 'ui_pop.wav', at: sec(chartDown), gain: -10},
  {file: 'ui_tap.wav', at: sec(tool.start), gain: -6}, // tool call
  {file: 'ui_check.wav', at: sec(tool.done), gain: -4},
  {file: 'ui_pop.wav', at: sec(create.photo), gain: -6}, // photo lifts out
  {file: 'ui_whoosh.wav', at: sec(finish.up) - 0.15, gain: -9},
  {file: 'ui_heartbeat.wav', at: sec(sprintPeak), gain: -4},
  {file: 'ui_heartbeat.wav', at: sec(sprintPeak) + 0.34, gain: -6},
  {file: 'ui_pop.wav', at: sec(finish.up), gain: -8},
  // under the hood: a clean click per column
  ...[0, 1, 2, 3].map((i) => ({file: 'ui_tap.wav', at: sec(HOOD_START + 22 + i * 60), gain: -3})),
];
