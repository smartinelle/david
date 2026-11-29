// End-to-end voice test: drives the coach page in Chromium with a fake
// microphone against a running David dev server (real recognizer, coach and
// speech). Not part of `node --test tests/*.mjs`; run it on its own:
//
//   VOICE_E2E_HARNESS=/path/to/harness VOICE_E2E_BASE_URL=http://localhost:4183 \
//     node --test tests/e2e/voice.e2e.mjs
//
// See tests/e2e/README.md for the harness layout. Skips cleanly without both variables.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";

const HARNESS = process.env.VOICE_E2E_HARNESS;
const BASE = (process.env.VOICE_E2E_BASE_URL || "").replace(/\/$/, "");
const ONLY = process.env.VOICE_E2E_ONLY ? new RegExp(process.env.VOICE_E2E_ONLY, "i") : null;
const TURNS = Number(process.env.VOICE_E2E_TURNS || 6);
const missing = !HARNESS || !BASE || !existsSync(path.join(HARNESS, "node_modules", "playwright"));
const skip = missing ? "set VOICE_E2E_HARNESS and VOICE_E2E_BASE_URL (see tests/e2e/README.md)" : false;
const only = (name) => (skip ? skip : ONLY && !ONLY.test(name) ? "filtered by VOICE_E2E_ONLY" : false);

const PHRASES = {
  km: "how-many-kilometers-did-i-run-this-week.wav",
  hr: "is-my-heart-rate-higher-than-normal.wav",
  plan: "plan-a-thirty-minute-easy-run-for-me.wav",
  start: "start-the-run.wav",
};
const EXPECT = { km: /kilomet|km/i, hr: /heart/i, plan: /thirty|30|easy/i, start: /start|run/i, long: /knee|sunday|warm/i };
const LONG_TEXT =
  "I want to plan a long run for Sunday, starting easy for the first five kilometers, then picking up the pace a little " +
  "through the middle section and finishing with a few relaxed strides, but my left knee felt a bit sore after the last " +
  "session, so what would you suggest for the pacing and for the warm up before I head out";

let chromium;
let browser;
let deviceBrowser;
let voiceDir;
let extraDir;
const report = [];

// 16-bit mono WAV writer for generated test sounds.
function writeWav(file, samples, rate = 48000) {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((v, i) => data.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v * 32767))), i * 2));
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  writeFileSync(file, Buffer.concat([header, data]));
}

function readWavSamples(file) {
  const buf = readFileSync(file);
  const dataAt = buf.indexOf("data") + 8;
  const out = [];
  for (let i = dataAt; i + 1 < buf.length; i += 2) out.push(buf.readInt16LE(i) / 32768);
  return out;
}

function prepareSounds() {
  extraDir = mkdtempSync(path.join(tmpdir(), "david-voice-e2e-"));
  // 120 ms click-like blip: louder than the room, far too short to be a turn.
  const blip = [];
  for (let i = 0; i < 48000 * 0.12; i++) blip.push(0.5 * Math.sin((2 * Math.PI * 440 * i) / 48000));
  writeWav(path.join(extraDir, "blip.wav"), blip);
  // A long (> 15 s) single utterance; `say` on macOS, otherwise the phrases twice.
  const long = path.join(extraDir, "long.wav");
  try {
    execFileSync("say", ["-o", long, "--data-format=LEI16@48000", LONG_TEXT], { stdio: "ignore" });
  } catch {
    const all = [];
    for (const round of [1, 2]) for (const f of Object.values(PHRASES)) all.push(...readWavSamples(path.join(voiceDir, f)), ...new Array(4800).fill(0));
    writeWav(long, all);
  }
  // Single-utterance file for Chromium's own fake capture device (with leading/trailing silence).
  const device = [...new Array(24000).fill(0), ...readWavSamples(path.join(voiceDir, PHRASES.km)), ...new Array(48000 * 8).fill(0)];
  writeWav(path.join(extraDir, "device.wav"), device);
}

const soundPath = (name) =>
  PHRASES[name] ? path.join(voiceDir, PHRASES[name]) : path.join(extraDir, `${name}.wav`);

// Runs before any page script: a controllable microphone, a getUserMedia spy
// and a WebSocket spy so the test can count sessions and break connections.
function initScript({ scripted, deny }) {
  localStorage.setItem("david-onboarded", "1");
  const e2e = (window.__e2e = { gumCalls: 0, streams: [], sockets: [], scripted, deny, said: [] });
  const NativeSocket = window.WebSocket;
  window.WebSocket = class extends NativeSocket {
    constructor(...args) {
      super(...args);
      e2e.sockets.push(this);
    }
  };
  let micCtx = null;
  let micDest = null;
  const ensureMic = () => {
    if (!micCtx) {
      micCtx = new AudioContext();
      micDest = micCtx.createMediaStreamDestination();
      // A whisper of noise keeps the track "live" like a real room.
      const noise = micCtx.createBuffer(1, micCtx.sampleRate, micCtx.sampleRate);
      const ch = noise.getChannelData(0);
      for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * 0.0008;
      const src = micCtx.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      src.connect(micDest);
      src.start();
    }
    micCtx.resume();
    return micDest;
  };
  e2e.say = async (url) => {
    const dest = ensureMic();
    const data = await (await fetch(url)).arrayBuffer();
    const buffer = await micCtx.decodeAudioData(data);
    const src = micCtx.createBufferSource();
    src.buffer = buffer;
    src.connect(dest);
    const lead = 0.3;
    const startAt = performance.now() + lead * 1000;
    src.start(micCtx.currentTime + lead);
    await new Promise((resolve) => (src.onended = resolve));
    const entry = { url, startAt, endAt: performance.now(), seconds: buffer.duration };
    e2e.said.push(entry);
    return entry;
  };
  const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (constraints) => {
    e2e.gumCalls += 1;
    if (e2e.deny) throw new DOMException("Permission denied", "NotAllowedError");
    const stream = e2e.scripted ? new MediaStream([ensureMic().stream.getAudioTracks()[0].clone()]) : await original(constraints);
    e2e.streams.push(stream);
    return stream;
  };
  e2e.liveTracks = () => e2e.streams.flatMap((s) => s.getTracks()).filter((t) => t.readyState === "live").length;
  e2e.openSockets = () => e2e.sockets.filter((s) => s.readyState <= 1).length;
}

async function openPage(b, { scripted = true, deny = false } = {}) {
  const context = await b.newContext({ permissions: ["microphone"] });
  await context.addInitScript(initScript, { scripted, deny });
  await context.route(`${BASE}/__e2e/voice/*`, (route) => {
    const name = decodeURIComponent(new URL(route.request().url()).pathname.split("/").pop());
    route.fulfill({ status: 200, contentType: "audio/wav", body: readFileSync(soundPath(name)) });
  });
  const page = await context.newPage();
  const log = { tts: [], turns: [], errors: [], console: [] };
  page.on("pageerror", (e) => log.errors.push(e.message));
  page.on("console", (m) => log.console.push(`${m.type()}: ${m.text()}`));
  page.on("request", (r) => {
    if (r.url().endsWith("/api/turn") && !String(r.postData() || "").includes('"illustrate"')) log.turns.push(JSON.parse(r.postData() || "{}"));
  });
  page.on("response", async (r) => {
    if (!r.url().endsWith("/api/tts")) return;
    const entry = { status: r.status(), voice: r.headers()["x-gradium-voice-id"], type: r.headers()["content-type"], request: r.request().postDataJSON() };
    log.tts.push(entry);
    try {
      entry.bytes = (await r.body()).length;
    } catch {
      entry.bytes = -1;
    }
  });
  // A previous run may have left a workout running (a coach reply can start one):
  // finish it so the page opens on the chat composer.
  const state = await context.request.get(`${BASE}/api/workout`, { headers: { Origin: BASE } });
  const active = state.ok() ? (await state.json()).workout : null;
  if (active && active.status !== "finished") {
    await context.request.post(`${BASE}/api/workout`, { headers: { Origin: BASE }, data: { action: "finish", id: active.id, expectedChanged: active.changed } });
  }
  await page.goto(`${BASE}/coach.html`);
  await page.waitForFunction(() => window.davidVoice && document.getElementById("voice-button"));
  // Let the workout state load (it tells the page whether live recognition exists).
  await page.waitForFunction(() => window.davidGradiumReady !== undefined, null, { timeout: 15000 }).catch(() => {});
  return { context, page, log };
}

const voiceState = (page) => page.evaluate(() => document.getElementById("app").dataset.voice || "off");
const waitState = (page, state, timeout = 30000) =>
  page.waitForFunction((s) => (document.getElementById("app").dataset.voice || "off") === s, state, { timeout, polling: 50 });
const counts = (page) =>
  page.evaluate(() => ({
    users: document.querySelectorAll("#thread .msg-user").length,
    coach: document.querySelectorAll("#thread .msg-coach:not(.thread-greeting)").length,
    timings: window.davidVoice.timings.length,
  }));
const say = (page, name) => page.evaluate((url) => window.__e2e.say(url), `${BASE}/__e2e/voice/${name}`);

async function tapVoice(page) {
  await page.click("#voice-button");
  await waitState(page, "listen", 20000);
}

// One full hands-free turn: speak, transcript bubble, reply, reply audio, back to listening.
async function turn(page, name, { expectAudio = true } = {}) {
  await waitState(page, "listen", 60000);
  const before = await counts(page);
  const spoken = await say(page, name);
  await page.waitForFunction((n) => document.querySelectorAll("#thread .msg-user").length > n, before.users, { timeout: 40000 });
  await page.waitForFunction((n) => document.querySelectorAll("#thread .msg-coach:not(.thread-greeting)").length > n, before.coach, { timeout: 60000 });
  if (expectAudio) {
    // Audio starts, or the voice service refused this reply even after the
    // retries (spoken === "unavailable"): the loop must go on either way.
    await page.waitForFunction(
      (n) => {
        const t = window.davidVoice.timings;
        return t.length > n && (t[t.length - 1].audioAt || t[t.length - 1].spoken === "unavailable");
      },
      before.timings,
      { timeout: 30000 },
    );
  }
  await waitState(page, "listen", 90000);
  return page.evaluate(
    ({ spoken }) => {
      const users = document.querySelectorAll("#thread .msg-user");
      const coach = document.querySelectorAll("#thread .msg-coach:not(.thread-greeting)");
      const t = window.davidVoice.timings.at(-1) || {};
      return {
        transcript: users[users.length - 1].textContent,
        reply: coach[coach.length - 1].textContent,
        mode: t.mode,
        // End of the runner's speech (mic playback ended) to the first reply sound.
        latencyMs: t.audioAt ? Math.round(t.audioAt - spoken.endAt) : null,
        endOfTurnMs: t.endAt ? Math.round(t.endAt - spoken.endAt) : null,
        turnMs: t.replyAt && t.sentAt ? Math.round(t.replyAt - t.sentAt) : null,
        speechToSoundMs: t.audioAt && t.replyAt ? Math.round(t.audioAt - t.replyAt) : null,
      };
    },
    { spoken },
  );
}

async function endVoice(page) {
  await page.click("#voice-end");
  await waitState(page, "off", 5000);
  await page.waitForFunction(() => window.__e2e.liveTracks() === 0, null, { timeout: 3000 });
}

function summarize(name, results) {
  const lat = results.map((r) => r.latencyMs).filter((v) => v != null).sort((a, b) => a - b);
  const median = lat.length ? lat[Math.floor(lat.length / 2)] : null;
  report.push({ name, turns: results.length, medianLatencyMs: median, latencies: lat, results });
  console.log(`\n[${name}] ${results.length} turns, end of speech -> first reply audio: median ${median} ms, all ${lat.join(", ")}`);
  for (const r of results) console.log(`  "${r.transcript}" -> ${r.reply.slice(0, 70)}… (${r.mode}; end of turn ${r.endOfTurnMs} ms, coach ${r.turnMs} ms, speech start ${r.speechToSoundMs} ms)`);
}

before(async () => {
  if (missing) return;
  voiceDir = path.join(HARNESS, "voice");
  prepareSounds();
  ({ chromium } = createRequire(path.join(HARNESS, "package.json"))("playwright"));
  const args = [
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
    "--autoplay-policy=no-user-gesture-required",
    // The out-of-process audio service hangs getUserMedia in sandboxed macOS shells.
    "--disable-features=AudioServiceOutOfProcess",
  ];
  browser = await chromium.launch({ args });
  deviceBrowser = await chromium.launch({ args: [...args, `--use-file-for-fake-audio-capture=${path.join(extraDir, "device.wav")}%noloop`] });
});

after(async () => {
  await browser?.close();
  await deviceBrowser?.close();
  if (report.length) console.log("\nVOICE_E2E_REPORT " + JSON.stringify(report.map(({ results, ...r }) => r)));
});

test("live recognition: hands-free loop, mute, end releases the mic", { skip: only("live loop") }, async () => {
  const { context, page, log } = await openPage(browser);
  try {
    await tapVoice(page);
    assert.equal(await page.evaluate(() => window.davidVoice.mode), "live");
    const order = ["km", "hr", "plan", "km", "hr", "plan", "km", "hr"].slice(0, TURNS);
    const results = [];
    for (const [i, name] of order.entries()) {
      const r = await turn(page, name);
      assert.match(r.transcript, EXPECT[name], `turn ${i + 1} transcript`);
      assert.equal(r.mode, "live");
      results.push(r);
      if (i === 1) {
        // Muted: speech is not heard and no turn is sent; unmuting resumes.
        const sent = log.turns.length;
        await page.evaluate(() => window.davidVoice.setMicMuted(true));
        await say(page, "start");
        await page.waitForTimeout(3000);
        assert.equal(log.turns.length, sent, "muted speech must not send a turn");
        assert.equal(await voiceState(page), "listen");
        await page.evaluate(() => window.davidVoice.setMicMuted(false));
      }
    }
    summarize("live", results);
    // The shared voice service can refuse a reply (5xx) even after the retries;
    // that must stay rare and must never stop the loop (checked above).
    const refused = log.tts.filter((t) => t.status !== 200);
    console.log(`  speech requests: ${log.tts.length}, refused upstream: ${refused.length}`);
    assert.ok(refused.every((t) => t.status >= 500), "only upstream failures");
    assert.ok(refused.length <= Math.max(1, Math.floor(log.tts.length / 4)), "most replies are spoken");
    for (const tts of log.tts.filter((t) => t.status === 200)) {
      assert.equal(tts.request.coach, "david");
      assert.equal(tts.voice, "POBHtemksfWQbng0", "reply spoken with David's voice");
      assert.match(tts.type, /^audio\/pcm/);
    }
    await endVoice(page);
    assert.equal(await page.evaluate(() => window.__e2e.openSockets()), 0, "recognizer socket closed");
    assert.deepEqual(log.errors, []);
  } finally {
    await context.close();
  }
});

test("recorder fallback when the voice token fails: hands-free loop", { skip: only("recorder") }, async () => {
  const { context, page, log } = await openPage(browser);
  await page.route("**/api/voice-token", (route) =>
    route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "Live voice isn't available right now. Type your message instead." }) }),
  );
  try {
    await tapVoice(page);
    assert.equal(await page.evaluate(() => window.davidVoice.mode), "recorder");
    assert.equal(await page.textContent("#coach-error"), "", "fallback is silent");
    const order = ["km", "plan", "hr", "km", "plan"].slice(0, Math.max(5, Math.min(TURNS, 5)));
    const results = [];
    for (const name of order) {
      const r = await turn(page, name);
      assert.match(r.transcript, EXPECT[name]);
      assert.equal(r.mode, "recorder");
      results.push(r);
    }
    summarize("recorder", results);
    // Silence and a short click never send a turn.
    const sent = log.turns.length;
    await say(page, "blip");
    await page.waitForTimeout(4000);
    assert.equal(log.turns.length, sent, "a click is not a turn");
    assert.ok(log.turns.every((t) => t.audio && /^audio\/(webm|mp4)$/.test(t.audio.mimeType)));
    await endVoice(page);
  } finally {
    await context.close();
  }
});

test("real capture device: one turn, then End releases the microphone", { skip: only("device") }, async () => {
  const { context, page } = await openPage(deviceBrowser, { scripted: false });
  try {
    const before = await counts(page);
    await tapVoice(page);
    await page.waitForFunction((n) => document.querySelectorAll("#thread .msg-user").length > n, before.users, { timeout: 30000 });
    assert.match(await page.evaluate(() => [...document.querySelectorAll("#thread .msg-user")].at(-1).textContent), /kilomet/i);
    await page.waitForFunction(() => window.davidVoice.timings.at(-1)?.audioAt, null, { timeout: 60000 });
    await waitState(page, "listen", 90000);
    await endVoice(page);
    assert.equal(await page.evaluate(() => window.__e2e.streams[0].getAudioTracks()[0].readyState), "ended");
  } finally {
    await context.close();
  }
});

test("permission denied: vendor-free message, composer usable", { skip: only("denied") }, async () => {
  const { context, page } = await openPage(browser, { deny: true });
  try {
    await page.click("#voice-button");
    await waitState(page, "off", 5000);
    const message = await page.textContent("#coach-error");
    assert.match(message, /microphone/i);
    assert.doesNotMatch(message, /gradium|gemini|api|f13|espresso/i);
    assert.equal(await page.isVisible("#composer"), true);
    await page.fill("#message", "hello");
    assert.equal(await page.isEnabled("#send-btn"), true);
  } finally {
    await context.close();
  }
});

test("connection drop mid-utterance and between turns never leaves it stuck", { skip: only("drop") }, async () => {
  const { context, page, log } = await openPage(browser);
  try {
    await tapVoice(page);
    // Drop while the runner is talking: what was heard is answered, then it reconnects.
    const before = await counts(page);
    const speaking = say(page, "km");
    await page.waitForFunction(() => window.__e2e.sockets.length && window.davidVoice.timings.at(-1)?.firstWordAt, null, { timeout: 15000 });
    await page.evaluate(() => window.__e2e.sockets.at(-1).close());
    await speaking;
    await page.waitForFunction((n) => document.querySelectorAll("#thread .msg-coach:not(.thread-greeting)").length > n, before.coach, { timeout: 60000 });
    await waitState(page, "listen", 90000);
    // Drop while idle: reconnects and the next turn works.
    await page.evaluate(() => window.__e2e.sockets.at(-1).close());
    await page.waitForTimeout(300);
    const r = await turn(page, "plan");
    assert.match(r.transcript, EXPECT.plan);
    assert.ok((await page.evaluate(() => window.__e2e.openSockets())) <= 1);
    assert.equal(await page.evaluate(() => window.davidVoice.mode), "live");
    // Recognizer unreachable on every retry: falls back to recording, still answers.
    await page.route("**/api/voice-token", (route) => route.fulfill({ status: 502, contentType: "application/json", body: '{"error":"x"}' }));
    await page.evaluate(() => window.__e2e.sockets.at(-1).close());
    await page.waitForFunction(() => window.davidVoice.mode === "recorder", null, { timeout: 15000 });
    const r2 = await turn(page, "hr");
    assert.match(r2.transcript, EXPECT.hr);
    assert.ok(log.turns.length >= 3);
    await endVoice(page);
  } finally {
    await context.close();
  }
});

test("silence sends nothing; a long utterance is answered in one turn", { skip: only("long") }, async () => {
  const { context, page, log } = await openPage(browser);
  try {
    await tapVoice(page);
    await page.waitForTimeout(6000);
    assert.equal(log.turns.length, 0, "silence sends no turn");
    assert.equal(await voiceState(page), "listen");
    const r = await turn(page, "long");
    assert.match(r.transcript, EXPECT.long);
    assert.equal(log.turns.length, 1, "one turn for one long utterance");
    const seconds = await page.evaluate(() => window.__e2e.said.at(-1).seconds);
    console.log(`  long utterance ${seconds.toFixed(1)} s -> "${r.transcript.slice(0, 80)}…"`);
    await endVoice(page);
  } finally {
    await context.close();
  }
});

test("coach switch mid-session stops it; the next session speaks with the new coach", { skip: only("coach") }, async () => {
  const { context, page, log } = await openPage(browser);
  try {
    await tapVoice(page);
    await page.evaluate(() => window.davidVoice.setCoach("nia"));
    await waitState(page, "off", 5000);
    assert.equal(await page.evaluate(() => window.__e2e.liveTracks()), 0);
    // Pick Nia in the coach picker (the page calls setCoach itself).
    await page.click("#coach-switch");
    await page.click('#picker-track [data-index="0"]');
    await page.waitForFunction(() => document.getElementById("picker-name").textContent === "Nia");
    await page.click("#picker-choose");
    await page.waitForFunction(() => document.getElementById("nav-name").textContent === "Nia");
    const sent = log.tts.length;
    await tapVoice(page);
    const r = await turn(page, "hr");
    assert.match(r.transcript, EXPECT.hr);
    const spoken = log.tts.slice(sent).filter((t) => t.request.stream);
    assert.ok(spoken.length >= 1);
    for (const t of spoken) {
      assert.equal(t.request.coach, "nia");
      assert.equal(t.voice, "NbpkqMVS3CJeq2j8", "Nia's voice");
    }
    assert.equal(log.turns.at(-1).coach, "nia");
    await endVoice(page);
  } finally {
    await context.close();
  }
});

test("hidden page stops cleanly; double taps never open two sessions", { skip: only("hidden") }, async () => {
  const { context, page } = await openPage(browser);
  try {
    await tapVoice(page);
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await waitState(page, "off", 3000);
    assert.equal(await page.evaluate(() => window.__e2e.liveTracks()), 0);
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    });
    // Two taps in one frame: start then stop, nothing left open.
    await page.evaluate(() => {
      const b = document.getElementById("voice-button");
      b.click();
      b.click();
    });
    await page.waitForTimeout(3000);
    assert.equal(await voiceState(page), "off");
    assert.equal(await page.evaluate(() => window.__e2e.liveTracks()), 0);
    assert.equal(await page.evaluate(() => window.__e2e.openSockets()), 0);
    // Three taps: exactly one session.
    await page.evaluate(() => {
      const b = document.getElementById("voice-button");
      b.click();
      b.click();
      b.click();
    });
    await waitState(page, "listen", 20000);
    await page.waitForTimeout(1500);
    assert.equal(await page.evaluate(() => window.__e2e.liveTracks()), 1);
    assert.equal(await page.evaluate(() => window.__e2e.openSockets()), 1);
    await endVoice(page);
  } finally {
    await context.close();
  }
});

test("speech failure: reply text still shown, loop continues", { skip: only("tts") }, async () => {
  const { context, page } = await openPage(browser);
  try {
    await page.route("**/api/tts", (route) =>
      route.fulfill({ status: 502, contentType: "application/json", body: JSON.stringify({ error: "David couldn't speak that. Try again." }) }),
    );
    await tapVoice(page);
    const r = await turn(page, "km", { expectAudio: false });
    assert.ok(r.reply.length > 0);
    assert.equal(await voiceState(page), "listen");
    await page.unroute("**/api/tts");
    const r2 = await turn(page, "plan");
    assert.ok(r2.latencyMs != null, "audio plays again once speech works");
    await endVoice(page);
  } finally {
    await context.close();
  }
});
