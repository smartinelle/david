#!/usr/bin/env node
// Render check stills (one bundle, many frames): node scripts/stills.mjs <sec|f123> ... [--scale=0.5]
import {bundle} from '@remotion/bundler';
import {renderStill, selectComposition} from '@remotion/renderer';
import {mkdirSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const scale = Number((args.find((a) => a.startsWith('--scale=')) ?? '--scale=0.5').split('=')[1]);
const frames = args.filter((a) => !a.startsWith('--')).map((a) => (a.startsWith('f') ? Number(a.slice(1)) : Math.round(Number(a) * 30)));
const out = join(ROOT, 'out/stills');
mkdirSync(out, {recursive: true});
const serveUrl = await bundle({entryPoint: join(ROOT, 'src/index.ts'), publicDir: join(ROOT, 'public')});
const composition = await selectComposition({serveUrl, id: 'DavidLaunch'});
for (const f of frames) {
  const p = join(out, `s${String(f).padStart(5, '0')}.jpg`);
  await renderStill({composition, serveUrl, frame: f, output: p, imageFormat: 'jpeg', jpegQuality: 85, scale});
  console.log(p);
}
