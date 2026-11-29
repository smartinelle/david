#!/usr/bin/env node
// Gradium TTS/ASR helper for the launch video voice-over (sound agent).
// Reads GRADIUM_API_KEY from the repo's .env at runtime (never stored here).
//
//   node scripts/vo-gradium.mjs tts --voice <id> --text "..." --out f.wav [--temp 0.6] [--pad 0] [--rewrite en]
//   node scripts/vo-gradium.mjs asr f.wav                 transcribe (clarity check)
//   node scripts/vo-gradium.mjs batch jobs.json           [{voice,text,out,temp,pad,rewrite}] -> wavs + ASR report
//   node scripts/vo-gradium.mjs voices [--q gruff]        list catalogue voices (en/de, male)
//
// Requests run one at a time so the app's own voice traffic keeps its slots.
// Existing outputs are skipped unless --force, so a crash mid-batch resumes cheaply.

import { readFile, writeFile, mkdir, access } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../../..");
const API = "https://api.gradium.ai/api";

let cachedKey;
async function apiKey() {
  if (cachedKey) return cachedKey;
  if (process.env.GRADIUM_API_KEY) return (cachedKey = process.env.GRADIUM_API_KEY);
  const env = await readFile(resolve(repoRoot, ".env"), "utf8");
  const line = env.split(/\r?\n/).find((l) => l.startsWith("GRADIUM_API_KEY="));
  if (!line) throw new Error("GRADIUM_API_KEY missing in .env");
  return (cachedKey = line.slice("GRADIUM_API_KEY=".length).trim().replace(/^['"]|['"]$/g, ""));
}

function args(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--force") out.force = true;
    else if (a.startsWith("--")) out[a.slice(2)] = argv[++i];
    else out._.push(a);
  }
  return out;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const exists = (p) => access(p).then(() => true, () => false);

export async function tts({ voice, text, temp = 0.6, pad = 0, rewrite = "en" }) {
  const key = await apiKey();
  const body = {
    text,
    voice_id: voice,
    model_name: "default",
    output_format: "wav",
    only_audio: true,
    json_config: { temp: Number(temp), padding_bonus: Number(pad), rewrite_rules: rewrite },
  };
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetch(`${API}/speech/tts`, {
      method: "POST",
      headers: { "x-api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) return Buffer.from(await res.arrayBuffer());
    const msg = await res.text().catch(() => "");
    if (res.status === 429 || res.status >= 500) { await sleep(1500 * (attempt + 1)); continue; }
    throw new Error(`TTS ${res.status}: ${msg.slice(0, 300)}`);
  }
  throw new Error("TTS kept failing (busy)");
}

export async function asr(wav) {
  const key = await apiKey();
  const url = `${API}/speech/asr?json_config=${encodeURIComponent(JSON.stringify({ language: "en" }))}`;
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { method: "POST", headers: { "x-api-key": key, "Content-Type": "audio/wav" }, body: wav });
    if (!res.ok) {
      if (res.status === 429 || res.status >= 500) { await sleep(1500 * (attempt + 1)); continue; }
      throw new Error(`ASR ${res.status}: ${(await res.text()).slice(0, 300)}`);
    }
    const lines = (await res.text()).split("\n").filter(Boolean).map((l) => JSON.parse(l));
    const err = lines.find((m) => m.type === "error");
    if (err) throw new Error("ASR error: " + JSON.stringify(err));
    return lines.filter((m) => m.type === "text").map((m) => m.text).join(" ").replace(/\s+/g, " ").trim();
  }
  throw new Error("ASR kept failing (busy)");
}

async function listVoices(q) {
  const key = await apiKey();
  const all = [];
  for (let skip = 0; ; skip += 500) {
    const res = await fetch(`${API}/voices/?include_catalog=true&limit=500&skip=${skip}`, { headers: { "x-api-key": key } });
    const page = await res.json();
    all.push(...page);
    if (page.length < 500) break;
  }
  const re = q ? new RegExp(q, "i") : null;
  for (const v of all) {
    if (!["en", "de"].includes(v.language) || String(v.gender).toLowerCase() !== "male") continue;
    if (re && !re.test(`${v.name} ${v.description}`)) continue;
    console.log([v.uid, v.name, v.locale, v.age, (v.description || "").slice(0, 120)].join(" | "));
  }
  console.error(`${all.length} voices in catalogue`);
}

async function main() {
  const a = args(process.argv.slice(2));
  const cmd = a._[0];
  if (cmd === "voices") return listVoices(a.q);
  if (cmd === "tts") {
    const wav = await tts({ voice: a.voice, text: a.text, temp: a.temp, pad: a.pad, rewrite: a.rewrite });
    await mkdir(dirname(resolve(a.out)), { recursive: true });
    await writeFile(a.out, wav);
    return console.log("wrote", a.out);
  }
  if (cmd === "asr") return console.log(await asr(await readFile(a._[1])));
  if (cmd === "batch") {
    const jobs = JSON.parse(await readFile(a._[1], "utf8"));
    const reportPath = a.report || a._[1].replace(/\.json$/, ".report.json");
    const prior = (await exists(reportPath)) ? JSON.parse(await readFile(reportPath, "utf8")) : [];
    const report = [];
    for (const job of jobs) {
      const done = prior.find((r) => r.out === job.out && r.text === job.text && r.voice === job.voice);
      if (!a.force && done && (await exists(job.out))) { report.push(done); continue; }
      const wav = await tts(job);
      await mkdir(dirname(resolve(job.out)), { recursive: true });
      await writeFile(job.out, wav);
      let heard = "";
      try { heard = await asr(wav); } catch (e) { heard = "ASR failed: " + e.message; }
      report.push({ ...job, heard });
      console.log(`${job.out}  <- "${heard}"`);
      await writeFile(reportPath, JSON.stringify(report, null, 2));
    }
    await writeFile(reportPath, JSON.stringify(report, null, 2));
    return console.log("report", reportPath);
  }
  console.error("usage: tts | asr | batch | voices (see header)");
  process.exit(1);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
