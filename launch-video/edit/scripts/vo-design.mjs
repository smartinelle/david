#!/usr/bin/env node
// Gradium Voice Design: sample candidate voices from a written description.
//   node scripts/vo-design.mjs "<description>" [n=3] [cfg=5] > candidates.json
// Candidates (vox_emb_...) work on REST TTS for lines <= 100 chars and expire after 30 days.
// Converting one into a permanent voice (POST /voices/from-embedding) uses a custom-voice
// slot on the account, so that step is a human decision and is not done here.
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const API = "https://api.gradium.ai/api";
const env = await readFile(resolve(repoRoot, ".env"), "utf8");
const key = (process.env.GRADIUM_API_KEY ||
  env.split(/\r?\n/).find((l) => l.startsWith("GRADIUM_API_KEY=")).slice(16)).trim().replace(/^['"]|['"]$/g, "");

const [prompt, n = "3", cfg = "5"] = process.argv.slice(2);
const res = await fetch(`${API}/voice-generator/generate`, {
  method: "POST",
  headers: { "x-api-key": key, "Content-Type": "application/json" },
  body: JSON.stringify({ prompt, language: "en", n_samples: Number(n), json_config: { cfg_scale: Number(cfg) } }),
});
if (!res.ok) { console.error(res.status, await res.text()); process.exit(1); }
const ids = (await res.json()).embeddings.map((e) => e.embedding_id);
const deadline = Date.now() + 120000;
const ready = new Set();
while (ready.size < ids.length && Date.now() < deadline) {
  for (const id of ids) {
    if (ready.has(id)) continue;
    const r = await fetch(`${API}/voice-generator/embeddings?embedding_id=${id}`, { headers: { "x-api-key": key } });
    const e = (await r.json()).embeddings?.[0];
    if (e?.ready) ready.add(id);
  }
  if (ready.size < ids.length) await new Promise((r) => setTimeout(r, 2000));
}
console.log(JSON.stringify({ prompt, cfg: Number(cfg), ids, ready: [...ready] }, null, 1));
