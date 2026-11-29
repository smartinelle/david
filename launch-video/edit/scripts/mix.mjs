#!/usr/bin/env node
// Audio mix from the same EDL/lines the picture uses → media/mix/mix.wav
//  - ambience bed: each shot's own clip audio (slow-mo shots: muffled real-time sound),
//    ducked under Fynn's cleaned lines (their wavs carry their own street tone)
//  - voice: coach lines + Fynn's lines (media/vo), dialogue first
//  - music: sidechain-style gain envelope (ducks under every line, cuts dead where the
//    edit wants silence), SFX on UI beats
//  - master: limiter + 2-pass loudnorm to -14 LUFS integrated, true peak <= -1 dBTP
// usage: node scripts/mix.mjs [--no-norm]
import {execFileSync, spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {at, END_FRAMES, END_START, FPS, HOOD_START, SHOT_START, shotFrames, SHOTS, TOTAL_FRAMES} from '../src/edl.ts';
import {LINES} from '../src/lines.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const M = join(ROOT, 'media');
const OUT = join(M, 'mix');
mkdirSync(OUT, {recursive: true});
const SR = 48000;
const TOTAL = TOTAL_FRAMES / FPS;
const sec = (f) => f / FPS;
const assets = JSON.parse(readFileSync(join(ROOT, 'src/data/assets.json'), 'utf8'));
import {MUSIC, SFX} from '../src/cues.ts';
const cues = {music: MUSIC, sfx: SFX, musicCuts: []};

// ------------------------------------------------------------- envelopes
// piecewise-linear gain curves rendered to 48 kHz float wavs, applied with amultiply
function envelope(name, points /* [t, gainLin] sorted */) {
  const n = Math.ceil(TOTAL * SR) + SR;
  const buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * 4, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(3, 20); // float
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(32, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * 4, 40);
  let k = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    while (k < points.length - 2 && points[k + 1][0] <= t) k++;
    const [t0, g0] = points[k];
    const [t1, g1] = points[Math.min(k + 1, points.length - 1)];
    const g = t <= t0 ? g0 : t >= t1 ? g1 : g0 + ((g1 - g0) * (t - t0)) / (t1 - t0);
    buf.writeFloatLE(g, 44 + i * 4);
  }
  const p = join(OUT, `env-${name}.wav`);
  writeFileSync(p, buf);
  return p;
}
const db = (d) => Math.pow(10, d / 20);
/** gain curve: base level with dips (dB) over [a,b] windows, attack/release ramps */
function curve(base, dips, att = 0.12, rel = 0.35) {
  const pts = [[0, db(base)]];
  const sorted = [...dips].sort((x, y) => x.a - y.a);
  for (const d of sorted) {
    pts.push([Math.max(0, d.a - att), db(base)], [d.a, db(d.db)], [d.b, db(d.db)], [d.b + rel, db(base)]);
  }
  pts.push([TOTAL + 1, db(base)]);
  // merge overlapping dips by taking the min gain at each breakpoint
  const ts = [...new Set(pts.map((p) => +p[0].toFixed(4)))].sort((a, b) => a - b);
  const evalAt = (t) => {
    let g = db(base);
    for (const d of sorted) {
      let gd = db(base);
      if (t >= d.a && t <= d.b) gd = db(d.db);
      else if (t > d.a - att && t < d.a) gd = db(base) + ((db(d.db) - db(base)) * (t - (d.a - att))) / att;
      else if (t > d.b && t < d.b + rel) gd = db(d.db) + ((db(base) - db(d.db)) * (t - d.b)) / rel;
      g = Math.min(g, gd);
    }
    return g;
  };
  return ts.map((t) => [t, evalAt(t)]);
}

// ------------------------------------------------------------- inputs
const inputs = [];
const chains = [];
const mixIns = [];
const addInput = (args) => {
  inputs.push(...args);
  return inputs.filter((a) => a === '-i').length - 1;
};

const AMB_BASE = 10; // phone-mic street sound sits ~25 dB under the voice; lift the bed
// voice windows (timeline seconds)
const voice = LINES.map((l) => ({id: l.id, who: l.who, a: sec(l.from), b: sec(l.from + l.dur)}));
const fynnWin = voice.filter((v) => v.who === 'Fynn');
// the cleaned line replaces the raw voice in the bed: keep ~30 % of the raw clip air under
// it (perspective), but fully remove raw speech that the cut leaves out (F4 "…to the hotel")
const fynnFull = LINES.filter((l) => l.who === 'Fynn').map((l) => ({a: sec(l.from), b: sec(l.from + l.dur), c: sec(l.from + (l.duckDur ?? l.dur))}));
// far-away runner shots get a touch of distance (less top end, a short room)
const FAR = new Set(['F0', 'F1', 'F4', 'F5', 'F6']);

// 1) ambience bed per shot
for (const s of SHOTS) {
  const start = sec(SHOT_START[s.id]);
  const dur = sec(shotFrames(s));
  const slow = s.speed && s.speed < 1;
  const idx = addInput(['-ss', String(s.in), '-t', String(dur + 0.1), '-i', join(M, 'sdr4k', `${s.clip}.mov`)]);
  const amb = s.amb ?? 0;
  let f = `[${idx}:a:0]aformat=sample_rates=${SR}:channel_layouts=stereo,atrim=0:${dur.toFixed(3)}`;
  if (slow) f += ',lowpass=f=700,aecho=0.6:0.5:60|120:0.3|0.2';
  if (s.id === 'hall') f += `,volume='if(lt(t,0.45),0,1)':eval=frame`; // hard cut to silence, then the hallway
  f += `,volume=${amb}dB,afade=t=in:d=0.03,afade=t=out:st=${Math.max(0, dur - 0.04).toFixed(3)}:d=0.04,adelay=${Math.round(start * 1000)}:all=1`;
  chains.push(`${f}[amb${s.id}]`);
}
const ambLabels = SHOTS.map((s) => `[amb${s.id}]`).join('');
chains.push(`${ambLabels}amix=inputs=${SHOTS.length}:normalize=0:dropout_transition=0[ambraw]`);
// duck the bed under Fynn's cleaned lines (their wavs carry the street tone) and kill it in the outro
const ambEnv = envelope(
  'amb',
  curve(
    AMB_BASE,
    [
      ...fynnFull.map((w) => ({a: w.a - 0.03, b: w.b + 0.03, db: AMB_BASE - 10})),
      ...fynnFull.filter((w) => w.c > w.b + 0.05).map((w) => ({a: w.b, b: w.c, db: AMB_BASE - 40})),
      {a: sec(HOOD_START), b: TOTAL + 1, db: -90},
    ],
    0.05,
    0.08,
  ),
);
const ambEnvIdx = addInput(['-i', ambEnv]);
chains.push(`[${ambEnvIdx}:a]aformat=channel_layouts=stereo[ambenv]`, `[ambraw][ambenv]amultiply[amb]`);
mixIns.push('[amb]');

// 2) voice lines
for (const l of LINES) {
  const v = assets.vo[l.id];
  if (!v) continue;
  const idx = addInput(['-i', join(M, v.src)]);
  const fy = l.who === 'Fynn';
  const d = sec(l.dur);
  const shape = fy ? `,atrim=0:${(d + 0.02).toFixed(3)},afade=t=out:st=${Math.max(0, d - 0.06).toFixed(3)}:d=0.06` : '';
  // short Fynn lines are quiet in the source: lift them (critic v2 P1.11)
  const LIFT = {F0: 4, F6: 5, F4: 3};
  const lift = LIFT[l.id] ? `,volume=${LIFT[l.id]}dB` : '';
  const far = FAR.has(l.id) ? ',lowpass=f=7500,aecho=0.85:0.6:23|41:0.10|0.06' : '';
  chains.push(
    `[${idx}:a]aformat=sample_rates=${SR}:channel_layouts=stereo${shape}${far}${lift},afade=t=in:d=0.01,adelay=${Math.round(sec(l.from) * 1000)}:all=1[v${l.id}]`,
  );
  mixIns.push(`[v${l.id}]`);
}

// 3) music (if delivered): cues from src/data/audio-cues.json → {file, at, from, gain}
for (const [i, c] of (cues.music ?? []).entries()) {
  const p = join(M, 'music', c.file);
  if (!existsSync(p)) continue;
  const idx = addInput(['-ss', String(c.from ?? 0), '-i', p]);
  const dur = c.dur ?? TOTAL;
  chains.push(
    `[${idx}:a]aformat=sample_rates=${SR}:channel_layouts=stereo,atrim=0:${dur},volume=${c.gain ?? 0}dB,afade=t=in:d=${c.fadeIn ?? 0.01},afade=t=out:st=${Math.max(0, dur - (c.fadeOut ?? 0.05))}:d=${c.fadeOut ?? 0.05},adelay=${Math.max(0, Math.round(c.at * 1000))}:all=1[mus${i}]`,
  );
}
const musN = (cues.music ?? []).filter((c) => existsSync(join(M, 'music', c.file))).length;
if (musN) {
  chains.push(`${(cues.music ?? []).map((_, i) => `[mus${i}]`).slice(0, musN).join('')}amix=inputs=${musN}:normalize=0[musraw]`);
  // sidechain-style ducking under every spoken line + explicit cuts (cues.musicCuts)
  const dips = voice.map((v) => ({a: v.a, b: v.b, db: v.who === 'Fynn' ? -14 : -11}));
  for (const c of cues.musicCuts ?? []) dips.push({a: c.a, b: c.b, db: c.db ?? -90});
  const musEnv = envelope('music', curve(0, dips, 0.15, 0.45));
  const mi = addInput(['-i', musEnv]);
  chains.push(`[${mi}:a]aformat=channel_layouts=stereo[musenv]`, `[musraw][musenv]amultiply[mus]`);
  mixIns.push('[mus]');
}

// 4) sfx: {file, at, gain}
for (const [i, c] of (cues.sfx ?? []).entries()) {
  const p = join(M, 'sfx', c.file);
  if (!existsSync(p)) continue;
  const idx = addInput(['-i', p]);
  chains.push(`[${idx}:a]aformat=sample_rates=${SR}:channel_layouts=stereo,volume=${c.gain ?? 0}dB,adelay=${Math.max(0, Math.round(c.at * 1000))}:all=1[sfx${i}]`);
  mixIns.push(`[sfx${i}]`);
}

chains.push(`${mixIns.join('')}amix=inputs=${mixIns.length}:normalize=0:dropout_transition=0,atrim=0:${TOTAL.toFixed(3)},apad=whole_dur=${TOTAL.toFixed(3)}[pre]`);
const graph = chains.join(';\n');
writeFileSync(join(OUT, 'graph.txt'), graph);
const pre = join(OUT, 'pre.wav');
const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...inputs, '-/filter_complex', join(OUT, 'graph.txt'), '-map', '[pre]', '-c:a', 'pcm_f32le', pre], {stdio: 'inherit'});
if (r.status !== 0) process.exit(r.status ?? 1);

// ------------------------------------------------------------- master
const norm = !process.argv.includes('--no-norm');
const TARGET = -14;
const TP = -1.5; // margin so the AAC encode stays <= -1 dBTP
if (norm) {
  const meas = spawnSync('ffmpeg', ['-hide_banner', '-i', pre, '-af', `loudnorm=I=${TARGET}:TP=${TP}:LRA=11:print_format=json`, '-f', 'null', '-'], {encoding: 'utf8'});
  const js = meas.stderr.slice(meas.stderr.lastIndexOf('{'));
  const j = JSON.parse(js.slice(0, js.indexOf('}') + 1));
  execFileSync('ffmpeg', [
    '-v', 'error', '-y', '-i', pre, '-af',
    `loudnorm=I=${TARGET}:TP=${TP}:LRA=11:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true,alimiter=limit=${db(TP).toFixed(4)}:attack=2:release=60:level=false,aresample=${SR}`,
    '-c:a', 'pcm_s24le', join(OUT, 'mix.wav'),
  ]);
} else {
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', pre, '-c:a', 'pcm_s24le', join(OUT, 'mix.wav')]);
}
const st = spawnSync('ffmpeg', ['-hide_banner', '-i', join(OUT, 'mix.wav'), '-af', 'ebur128=peak=true', '-f', 'null', '-'], {encoding: 'utf8'}).stderr;
const sum = st.slice(st.lastIndexOf('Summary:'));
console.log(sum.replace(/\s+/g, ' ').trim());
void at;
void END_START;
void END_FRAMES;
