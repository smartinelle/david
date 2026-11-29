#!/usr/bin/env node
// Conform every shot of the EDL from the SDR 4K masters (media/sdr4k, tone-mapped
// from HLG by avconvert) into graded 1080p30 H.264 files in media/shots/<id>.mp4.
// Punch-in/pan, optical-flow slow motion and the grade happen here, so Remotion
// only has to sequence ready-made shots.
// usage: node scripts/conform.mjs [shotId ...] [--force] [--fast]
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {SHOTS} from '../src/edl.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'media/sdr4k');
const OUT = join(ROOT, 'media/shots');
mkdirSync(OUT, {recursive: true});
const cacheFile = join(OUT, '.cache.json');
const cache = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, 'utf8')) : {};

const args = process.argv.slice(2);
const force = args.includes('--force');
const only = args.filter((a) => !a.startsWith('--'));

// One look for the whole film: gentle S-curve with lifted blacks and soft
// highlight roll-off, a touch of contrast/saturation, per-scene white balance,
// fine luma grain and a soft vignette.
const LOOK = [
  "curves=master='0/0.025 0.18/0.16 0.5/0.5 0.82/0.84 1/0.97'",
  'eq=contrast=1.04:saturation=1.06',
  'vignette=angle=0.32:mode=forward',
  'noise=c0s=4:c0f=t+u',
];
const WB = {
  ext: 'colorbalance=rs=0.015:bs=-0.02:rm=0.02:bm=-0.025:rh=0.01:bh=-0.015',
  'ext-warm': 'colorbalance=rs=0.03:bs=-0.035:rm=0.035:bm=-0.04:rh=0.02:bh=-0.025',
  'int-warm': 'colorbalance=rs=-0.04:bs=0.04:rm=-0.06:gm=0.01:bm=0.05:rh=-0.03:bh=0.04,eq=saturation=0.92',
  'int-cool': 'colorbalance=rs=0.01:bs=-0.015:rm=0.02:bm=-0.02',
};

const ev = (v) => Math.round(v / 2) * 2;

function filterFor(s, pre = 0) {
  const z = s.zoom ?? 1;
  const dur = s.out - s.in;
  const f = [];
  if (z > 1.001) {
    const w = ev(3840 / z);
    const h = ev(2160 / z);
    const cx = s.cx ?? 0.5;
    const cy = s.cy ?? 0.5;
    const cx2 = s.cx2 ?? cx;
    const cy2 = s.cy2 ?? cy;
    const x0 = cx * 3840 - w / 2;
    const x1 = cx2 * 3840 - w / 2;
    const y0 = cy * 2160 - h / 2;
    const y1 = cy2 * 2160 - h / 2;
    f.push(
      `crop=w=${w}:h=${h}:x='clip(${x0.toFixed(1)}+(${(x1 - x0).toFixed(1)})*clip(t-${pre},0,${dur.toFixed(3)})/${dur.toFixed(3)},0,iw-ow)':y='clip(${y0.toFixed(1)}+(${(y1 - y0).toFixed(1)})*clip(t-${pre},0,${dur.toFixed(3)})/${dur.toFixed(3)},0,ih-oh)'`,
    );
  }
  f.push('scale=1920:1080:flags=lanczos');
  if (s.speed && s.speed < 1) {
    const fps = Math.round(30 / s.speed);
    // 'blend' (frame blending) for shots with fast camera moves: no optical-flow warping
    f.push(s.interp === 'blend' ? `minterpolate=fps=${fps}:mi_mode=blend` : `minterpolate=fps=${fps}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1`);
    f.push(`setpts=PTS/${s.speed}`, 'fps=30');
  }
  f.push(WB[s.grade ?? 'ext'], ...LOOK, 'format=yuv420p');
  return f.join(',');
}

function run(cmd, argv) {
  return new Promise((res, rej) => {
    const p = spawn(cmd, argv, {stdio: ['ignore', 'ignore', 'pipe']});
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    p.on('close', (c) => (c === 0 ? res() : rej(new Error(err.slice(-2000)))));
  });
}

async function conform(s) {
  const pre = Math.min(0.5, s.in);
  const vf = filterFor(s, pre);
  const key = createHash('md5').update(JSON.stringify([s.clip, s.in, s.out, vf])).digest('hex');
  const out = join(OUT, `${s.id}.mp4`);
  if (!force && cache[s.id] === key && existsSync(out)) return 'cached';
  // pre-roll (≤0.5 s) lets the temporal filters (grain, minterpolate) settle, then trim
  const outDur = (s.out - s.in) / (s.speed ?? 1);
  await run('ffmpeg', [
    '-v', 'error', '-y', '-ss', String(s.in - pre), '-t', String(s.out - s.in + pre + 0.2),
    '-i', join(SRC, `${s.clip}.mov`), '-an',
    '-vf', `${vf},trim=start=${(pre / (s.speed ?? 1)).toFixed(4)},setpts=PTS-STARTPTS`,
    '-t', outDur.toFixed(4),
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '15', '-g', '15', '-bf', '0',
    '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
    '-movflags', '+faststart', out,
  ]);
  cache[s.id] = key;
  writeFileSync(cacheFile, JSON.stringify(cache, null, 1));
  return 'ok';
}

const todo = SHOTS.filter((s) => !only.length || only.includes(s.id));
const N = Number(process.env.JOBS ?? 4);
let i = 0;
await Promise.all(
  Array.from({length: N}, async () => {
    while (i < todo.length) {
      const s = todo[i++];
      const t = Date.now();
      try {
        const r = await conform(s);
        console.log(`${s.id.padEnd(9)} ${r} ${((Date.now() - t) / 1000).toFixed(1)}s`);
      } catch (e) {
        console.error(`${s.id} FAILED`, e.message);
      }
    }
  }),
);
