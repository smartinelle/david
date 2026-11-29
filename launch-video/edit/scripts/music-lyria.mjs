#!/usr/bin/env node
// Generate music with Google Lyria through the Gemini API (Interactions API).
// Reads GEMINI_API_KEY from the repo's .env at runtime (never stored here).
//
//   node scripts/music-lyria.mjs <model> <out.mp3> "<prompt>"
//   node scripts/music-lyria.mjs batch music-jobs.json        [{model,out,prompt}] (skips existing outputs)
// model: lyria-3-clip-preview (always 30 s) | lyria-3.5 (full length, timestamps in prompt)
// Saves <out> (mp3 as returned), <out>.txt (structure/lyrics text) and <out>.json (response minus audio).

import { readFile, writeFile, mkdir, access } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const env = await readFile(resolve(repoRoot, ".env"), "utf8");
const key = (process.env.GEMINI_API_KEY ||
  env.split(/\r?\n/).find((l) => l.startsWith("GEMINI_API_KEY=")).slice(15)).trim().replace(/^['"]|['"]$/g, "");
const exists = (p) => access(p).then(() => true, () => false);

function findAudio(node, acc = []) {
  if (!node || typeof node !== "object") return acc;
  if (typeof node.data === "string" && node.data.length > 1000 && /audio/.test(node.mime_type || node.mimeType || node.type || "audio")) acc.push(node);
  for (const v of Object.values(node)) if (v && typeof v === "object") findAudio(v, acc);
  return acc;
}
function findText(node, acc = []) {
  if (!node || typeof node !== "object") return acc;
  if (node.type === "text" && typeof node.text === "string") acc.push(node.text);
  for (const v of Object.values(node)) if (v && typeof v === "object") findText(v, acc);
  return acc;
}
function strip(node) {
  if (Array.isArray(node)) return node.map(strip);
  if (!node || typeof node !== "object") return node;
  return Object.fromEntries(Object.entries(node).map(([k, v]) =>
    [k, typeof v === "string" && v.length > 1000 ? `<${v.length} chars>` : strip(v)]));
}

async function generate(model, out, prompt) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Api-Revision": "2026-05-20", "x-goog-api-key": key },
      body: JSON.stringify({ model, input: prompt }),
      signal: AbortSignal.timeout(600000),
    });
    const body = await res.text();
    if (!res.ok) {
      console.error(`HTTP ${res.status}: ${body.slice(0, 600)}`);
      if (res.status === 429 || res.status >= 500) { await new Promise((r) => setTimeout(r, 5000 * (attempt + 1))); continue; }
      throw new Error(`Lyria ${res.status}`);
    }
    const json = JSON.parse(body);
    const audio = findAudio(json);
    await mkdir(dirname(resolve(out)), { recursive: true });
    await writeFile(out + ".json", JSON.stringify(strip(json), null, 1));
    await writeFile(out + ".txt", findText(json).join("\n\n"));
    if (!audio.length) throw new Error("no audio in response, see " + out + ".json");
    await writeFile(out, Buffer.from(audio[audio.length - 1].data, "base64"));
    console.log("wrote", out, audio[audio.length - 1].mime_type || "");
    return;
  }
  throw new Error("Lyria kept failing");
}

const [cmd, a, b] = process.argv.slice(2);
if (cmd === "batch") {
  for (const job of JSON.parse(await readFile(a, "utf8"))) {
    if (await exists(job.out)) { console.log("skip", job.out); continue; }
    try { await generate(job.model, job.out, job.prompt); } catch (e) { console.error(job.out, e.message); }
  }
} else {
  await generate(cmd, a, b);
}
