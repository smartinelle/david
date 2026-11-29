#!/usr/bin/env node
// Records the launch-video app scenes (public/demo.js, ?demo=launch) frame by frame.
// Time is virtual: Playwright's clock drives timers and requestAnimationFrame, every
// CSS/Web animation is paused and set to the virtual time, and every <video> is
// seeked to it, so each frame is exact no matter how slow the capture is.
//
//   node scripts/record-demo.mjs [S01 S02 …]      (default: all scenes)
//
// Env: RECORDER_DIR   folder with `npm i playwright` (default .local/recorder)
//      OUT_DIR        output folder (default launch-video/edit/media/screens)
//      FPS            default 30
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { readFile, stat, mkdir, writeFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = path.join(root, "public");
const OUT = path.resolve(process.env.OUT_DIR || path.join(root, "launch-video/edit/media/screens"));
const FPS = Number(process.env.FPS || 30);
const RECORDER_DIR = process.env.RECORDER_DIR || path.join(root, ".local/recorder");
const { chromium } = createRequire(path.join(RECORDER_DIR, "package.json"))("playwright");

const ALL = ["S01", "S02", "S03", "S04", "S05", "S06", "S07", "S09", "S10",
  "B-COLD", "B-L04", "B-L05", "B-L06", "B-L07", "B-L08", "B-L09"];
const scenes = process.argv.slice(2).filter((a) => /^(S\d\d|B-[A-Z0-9]+)$/i.test(a)).map((a) => a.toUpperCase());
const wanted = scenes.length ? scenes : ALL;
// Keyframes to export as PNG stills: event names (or seconds) per scene.
const STILLS = {
  S01: [0.3, "standing", "wave", "end"],
  S02: ["tapConnect", "connecting", "connected", "liveHr", "end"],
  S03: ["L01Start", "swipe", "L02Start", "tapCreate"],
  S04: ["libraryOpen", "pickPhoto", "dictateDone", "sculptStart", "reveal", "L03Start", "end"],
  S05: ["F1Start", "F1Done", "replyStart", "end"],
  S06: ["F2Done", "replyStart", "chartIn", "end"],
  S07: ["F4Done", "toolStart", "toolDone", "end"],
  S09: [0.3, "finish", "L08Start", "end"],
  S10: ["listening", "L09Start", "end"],
  "B-COLD": ["lineStart", "end"], "B-L04": ["lineStart", "end"], "B-L05": ["lineStart", "chartIn", "end"],
  "B-L06": ["toolDone", "lineStart", "end"], "B-L07": ["lineStart", "end"], "B-L08": ["finish", "lineStart", "end"], "B-L09": ["lineStart", "end"],
};

// ---------------------------------------------------------------- voice lines (optional)
// The sound agent's manifest gives real line lengths; each wav also gives a loudness
// envelope (30 values a second) so the glow and waveforms move with the real voice.
async function loadVoice() {
  const dir = path.join(root, "launch-video/edit/media/vo");
  const manifestPath = path.join(dir, "manifest.json");
  if (!existsSync(manifestPath)) return { durations: {}, envelopes: {} };
  const list = JSON.parse(readFileSync(manifestPath, "utf8"));
  const durations = {}, envelopes = {};
  for (const line of Array.isArray(list) ? list : list.lines || []) {
    if (!line?.id || !line.file) continue;
    const file = path.isAbsolute(line.file) ? line.file : path.join(dir, path.basename(line.file));
    if (!existsSync(file)) continue;
    if (line.duration > 0) durations[line.id] = line.duration;
    const pcm = await new Promise((resolve, reject) => {
      const ff = spawn("ffmpeg", ["-v", "error", "-i", file, "-ac", "1", "-ar", "12000", "-f", "f32le", "-"]);
      const chunks = [];
      ff.stdout.on("data", (c) => chunks.push(c));
      ff.on("close", (code) => (code ? reject(new Error("ffmpeg " + code)) : resolve(Buffer.concat(chunks))));
    });
    const samples = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.byteLength / 4);
    const hop = 400; // 30 per second
    const env = [];
    for (let i = 0; i < samples.length; i += hop) {
      let sum = 0;
      for (let j = i; j < Math.min(samples.length, i + hop); j++) sum += samples[j] * samples[j];
      env.push(Math.sqrt(sum / hop));
    }
    const peak = Math.max(...env, 1e-6);
    envelopes[line.id] = env.map((v) => Math.min(1, Math.pow(v / peak, 0.7)));
    if (!durations[line.id]) durations[line.id] = samples.length / 12000;
  }
  return { durations, envelopes };
}

// ---------------------------------------------------------------- static server (same CSP as production)
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://tile.openstreetmap.org; media-src 'self' blob:; connect-src 'self' wss://api.gradium.ai; font-src 'self'; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";
const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript", css: "text/css", png: "image/png", jpg: "image/jpeg", webp: "image/webp", webm: "video/webm", mov: "video/quicktime", mp4: "video/mp4", mp3: "audio/mpeg", svg: "image/svg+xml", json: "application/json" };
function serve() {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    if (url.pathname.startsWith("/api/")) { res.writeHead(404).end("{}"); return; }
    const file = path.join(publicDir, decodeURIComponent(url.pathname === "/" ? "/coach.html" : url.pathname));
    if (!file.startsWith(publicDir)) { res.writeHead(404).end(); return; }
    try {
      const info = await stat(file);
      const type = TYPES[file.split(".").pop()] || "application/octet-stream";
      const headers = { "Content-Type": type, "Content-Security-Policy": CSP, "Accept-Ranges": "bytes", "Cache-Control": "max-age=3600" };
      const body = await readFile(file);
      const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range || "");
      if (range) {
        const start = range[1] ? Number(range[1]) : 0;
        const end = range[2] ? Number(range[2]) : info.size - 1;
        res.writeHead(206, { ...headers, "Content-Range": `bytes ${start}-${end}/${info.size}`, "Content-Length": end - start + 1 });
        res.end(body.subarray(start, end + 1));
      } else {
        res.writeHead(200, { ...headers, "Content-Length": info.size });
        res.end(body);
      }
    } catch {
      res.writeHead(404).end();
    }
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

// ---------------------------------------------------------------- in-page helpers (installed before any script)
function pageInit() {
  // Media plays on the virtual clock: play() only records when it started.
  const proto = HTMLMediaElement.prototype;
  proto.play = function () {
    if (!this.__vplaying) {
      // Resume where paused, or start at a set start position (playClip's `from`).
      this.__vstart = Date.now() - (this.__vpos ?? (this.currentTime || 0)) * 1000;
      this.__vplaying = true;
      this.__vended = false;
    }
    return Promise.resolve();
  };
  proto.pause = function () {
    if (this.__vplaying) this.__vpos = (Date.now() - this.__vstart) / 1000;
    this.__vplaying = false;
  };
  window.__sync = async (fps) => {
    const now = performance.now();
    for (const a of document.getAnimations()) {
      if (a.__v0 === undefined) {
        // Already finished before we saw it (settled before the scene): leave it.
        if (a.playState === "finished") { a.__v0 = -Infinity; continue; }
        a.__v0 = now;
        try { a.pause(); } catch { continue; }
      }
      if (a.__v0 === -Infinity) continue;
      const t = now - a.__v0;
      const end = a.effect?.getComputedTiming?.().endTime;
      try {
        if (Number.isFinite(end) && t >= end) { if (a.playState !== "finished") a.finish(); }
        else { if (a.playState !== "paused") a.pause(); a.currentTime = t; }
      } catch { /* removed meanwhile */ }
    }
    const videos = [...document.querySelectorAll("video")].filter((v) => v.isConnected && v.__vstart !== undefined);
    // Timers are virtual here, so every wait is on a real media event.
    const once = (v, name) => new Promise((resolve) => v.addEventListener(name, resolve, { once: true }));
    await Promise.all(videos.map(async (v) => {
      if (v.readyState < 1) await once(v, "loadedmetadata");
      const dur = v.duration;
      if (!Number.isFinite(dur)) return;
      let t = v.__vplaying ? (Date.now() - v.__vstart) / 1000 : v.__vpos || 0;
      if (v.loop) t %= dur;
      else if (t >= dur - 0.5 / fps) {
        t = dur - 0.02;
        if (!v.__vended && v.__vplaying) { v.__vended = true; v.__vplaying = false; v.__vpos = t; v.dispatchEvent(new Event("ended")); }
      }
      if (Math.abs(v.currentTime - t) > 0.004) {
        const seeked = once(v, "seeked");
        v.currentTime = t;
        await seeked;
      }
      if (v.readyState < 2) await once(v, "loadeddata");
    }));
  };
}

async function realWait(page, predicate, timeout = 15000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await page.evaluate(predicate)) return true;
    await page.clock.runFor(16);
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error("timed out waiting for " + predicate);
}

async function recordScene(browser, base, scene, voice) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, reducedMotion: "no-preference" });
  const page = await context.newPage();
  const problems = [];
  page.on("console", (m) => { if (["error", "warning"].includes(m.type())) problems.push(m.type() + ": " + m.text()); });
  page.on("pageerror", (e) => problems.push("pageerror: " + e.message));
  await page.clock.install({ time: new Date("2026-11-29T17:40:00") });
  await page.clock.pauseAt(new Date("2026-11-29T17:40:00"));
  await page.addInitScript(pageInit);
  await page.addInitScript(([d, e]) => { window.__demoVo = d; window.__demoEnvelopes = e; }, [voice.durations, voice.envelopes]);
  await page.goto(`${base}/coach.html?demo=launch&scene=${scene}&record=1`, { waitUntil: "load" });
  await page.clock.runFor(100);
  await page.evaluate(() => { window.__prepared = false; window.__demoPrepare().then(() => { window.__prepared = true; }); });
  await realWait(page, () => window.__prepared === true);
  // Let images settle and app timers (home settle at 1.2 s) run before the scene starts.
  await page.clock.runFor(1500);
  await new Promise((r) => setTimeout(r, 300));
  const duration = await page.evaluate(() => window.__demoStart());
  const frames = Math.round(duration * FPS);

  await mkdir(path.join(OUT, "stills"), { recursive: true });
  const outFile = path.join(OUT, scene + ".mp4");
  const ff = spawn("ffmpeg", ["-v", "error", "-y", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "png", "-i", "-",
    "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
    "-c:v", "libx264", "-preset", "slow", "-crf", "12", "-profile:v", "high", "-tune", "animation",
    "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-movflags", "+faststart", outFile], { stdio: ["pipe", "inherit", "inherit"] });

  let elapsed = 0;
  for (let f = 0; f < frames; f++) {
    const target = Math.round((f * 1000) / FPS);
    if (target > elapsed) { await page.clock.runFor(target - elapsed); elapsed = target; }
    await page.evaluate((fps) => window.__sync(fps), FPS);
    const png = await page.screenshot({ type: "png" });
    if (!ff.stdin.write(png)) await new Promise((r) => ff.stdin.once("drain", r));
    if (f % 30 === 0) process.stdout.write(`\r${scene} ${f}/${frames}`);
    if (process.env.DEBUG_ANIM && f < 2) console.log(await page.evaluate(() => document.getAnimations().map((a) => (a.animationName || a.transitionProperty || "waapi") + "@" + (a.effect?.target?.id || a.effect?.target?.className) + ":" + Math.round(a.currentTime))));
    if (process.env.DEBUG_VIDEO && f % 15 === 0) console.log(await page.evaluate(() => [...document.querySelectorAll("video")].map((v) => ({ now: Date.now(), vs: v.__vstart, id: v.__id || (v.__id = Math.random()), src: v.currentSrc.split("/").pop(), d: v.duration, t: v.currentTime, rs: v.readyState, p: v.__vplaying, cls: v.className }))));
  }
  ff.stdin.end();
  await new Promise((r) => ff.on("close", r));
  const events = await page.evaluate(() => window.__demoEvents);
  process.stdout.write(`\r${scene} ${frames}/${frames} done\n`);
  await context.close();
  return { duration: Math.round(frames / FPS * 1000) / 1000, frames, events, problems };
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const voice = await loadVoice();
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required", "--font-render-hinting=none", "--force-color-profile=srgb"] });
  const manifestPath = path.join(OUT, "manifest.json");
  const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) : {};
  for (const scene of wanted) {
    const result = await recordScene(browser, base, scene, voice);
    manifest[scene] = {
      file: scene + ".mp4", duration: result.duration, fps: FPS, width: 1170, height: 2532,
      voiceTimings: Object.keys(voice.durations).length ? "media/vo/manifest.json" : "estimated",
      events: result.events,
      ...(result.events?.lineStart != null ? { lineStart: result.events.lineStart } : {}),
    };
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
    // Stills from the finished file at the event times.
    const times = (STILLS[scene] || []).map((k) => (k === "end" ? result.duration - 0.05 : typeof k === "number" ? k : result.events[k] != null ? result.events[k] + 0.4 : null))
      .filter((t) => t != null);
    for (const [i, t] of times.entries()) {
      const name = `${scene}-${String(i + 1).padStart(2, "0")}-${String((STILLS[scene] || [])[i]).replace(/[^a-z0-9.]/gi, "")}.png`;
      await new Promise((r) => spawn("ffmpeg", ["-v", "error", "-y", "-ss", t.toFixed(3), "-i", path.join(OUT, scene + ".mp4"), "-frames:v", "1", path.join(OUT, "stills", name)]).on("close", r));
    }
    if (result.problems.length) console.log(scene + " console:\n  " + [...new Set(result.problems)].join("\n  "));
  }
  await browser.close();
  server.close();
}

main().catch((e) => { console.error(e); process.exit(1); });
