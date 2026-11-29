#!/usr/bin/env node
// Quick check of the final render: full-res frames at every privacy spot and at every
// shot head (+0.1 s, first stride), tiled into two sheets in out/verify/.
// usage: node scripts/verify-final.mjs [video=out/david-launch.mp4]
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {SHOT_START, SHOTS, FPS} from '../src/edl.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const video = join(ROOT, process.argv[2] ?? 'out/david-launch.mp4');
if (!existsSync(video)) throw new Error(`missing ${video}`);
const out = join(ROOT, 'out/verify');
mkdirSync(out, {recursive: true});
const blur = JSON.parse(readFileSync(join(ROOT, 'src/data/blur.json'), 'utf8'));

const grab = (sec, name) => {
  const p = join(out, `${name}.png`);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', sec.toFixed(3), '-i', video, '-frames:v', '1', p]);
  return p;
};
const sheet = (files, name, cols) => {
  const n = files.length;
  const layout = files.map((_, i) => `${(i % cols) * 960}_${Math.floor(i / cols) * 540}`).join('|');
  const inputs = files.flatMap((f) => ['-i', f]);
  const scale = files.map((_, i) => `[${i}]scale=960:540[s${i}]`).join(';');
  const refs = files.map((_, i) => `[s${i}]`).join('');
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...inputs, '-filter_complex', `${scale};${refs}xstack=inputs=${n}:layout=${layout}:fill=white`, join(out, name)]);
  console.log(join(out, name));
};

// privacy: middle and edges of every blur target's frame range
const priv = [];
for (const [shot, targets] of Object.entries(blur)) {
  for (const t of targets) {
    if (!t.boxes.length) continue;
    const fs = [t.boxes[0].f, t.boxes[Math.floor(t.boxes.length / 2)].f, t.boxes[t.boxes.length - 1].f];
    for (const [k, f] of fs.entries()) {
      const sec = (SHOT_START[shot] + f) / FPS;
      priv.push({sec, name: `priv_${shot}_${t.name.replace(/\W+/g, '-')}_${k}`});
    }
  }
}
const privFiles = priv.map((x) => grab(x.sec, x.name));
console.log(`${privFiles.length} privacy frames (full res in out/verify/priv_*.png)`);
for (let i = 0; i < privFiles.length; i += 12) sheet(privFiles.slice(i, i + 12), `sheet_privacy_${i / 12 + 1}.jpg`, 4);

// shot heads: +0.1 s into every shot
const heads = SHOTS.map((s) => grab((SHOT_START[s.id] + 3) / FPS, `head_${String(SHOT_START[s.id]).padStart(5, '0')}_${s.id}`));
for (let i = 0; i < heads.length; i += 12) sheet(heads.slice(i, i + 12), `sheet_heads_${i / 12 + 1}.jpg`, 4);
