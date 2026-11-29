// V3 contract checks (docs/v3-sync-contract.md). The model and image
// services are stubbed; the database is the dedicated test database.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";

const db = process.env.DAVID_TEST_DATABASE_URL;
const skip = !db;
if (db) process.env.DATABASE_URL = db;

// A Gemini stub that answers with `turns` in order and records each request.
function stubModel(t, turns) {
  const calls = [];
  const previousKey = process.env.GEMINI_API_KEY;
  const previousF13 = process.env.F13_API_KEY;
  process.env.GEMINI_API_KEY = "test-key";
  delete process.env.F13_API_KEY;
  delete process.env.ESPRESSO_API_KEY;
  t.after(() => {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = previousKey;
    if (previousF13 !== undefined) process.env.F13_API_KEY = previousF13;
  });
  t.mock.method(globalThis, "fetch", async (_url, options) => {
    const body = JSON.parse(options.body);
    calls.push(body);
    const turn = {
      reply: "Easy does it.", transcript: "", planMinutes: 0, planSteps: [], planGroups: [],
      reaction: "none", visual: { needed: false }, workoutIntent: "none",
      ...turns[Math.min(calls.length - 1, turns.length - 1)],
    };
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(turn) }] } }] });
  });
  return calls;
}

const ANSWER_KEYS = ["turnId", "reply", "transcript", "planMinutes", "planSteps", "planGroups", "reaction",
  "reactionClip", "coachId", "coachName", "voiceId", "voiceStyle", "routeRequested", "chart"];

function assertShape(answer) {
  for (const key of ANSWER_KEYS) assert.ok(Object.hasOwn(answer, key), "answer is missing " + key);
  assert.ok(answer.reply.length <= 600);
}

test("history only includes the same coach in the current chat", { skip }, async (t) => {
  const { coachTurn } = await import("../server/coach.mjs");
  const calls = stubModel(t, [
    { reply: "David here, Kasimir. Twenty easy minutes.", planMinutes: 20, planSteps: ["20 minutes easy"] },
    { reply: "Nia here." }, { reply: "David again." },
  ]);
  const athlete = randomUUID(), chatStartedAt = Date.now() - 1000;
  await coachTurn({ coach: "david", text: "Hello David", chatStartedAt }, athlete);
  await coachTurn({ coach: "nia", text: "Hello Nia", chatStartedAt: Date.now() }, athlete);
  const third = await coachTurn({ coach: "david", text: "Back to you", chatStartedAt }, athlete);
  const said = call => call.contents.map(c => c.parts[0].text);
  assert.deepEqual(said(calls[1]), ["Hello Nia"]);
  // The shared plan reaches Nia as timing only, never as David's words.
  const niaContext = calls[1].systemInstruction.parts[0].text;
  assert.match(niaContext, /20 minutes easy/);
  assert.doesNotMatch(niaContext, /Kasimir/);
  assert.deepEqual(said(calls[2]), ["Hello David", "David here, Kasimir. Twenty easy minutes.", "Back to you"]);
  assert.equal(third.coachId, "david");
  const { stateFor } = await import("../server/workouts.mjs");
  const turns = (await stateFor(athlete)).turns;
  assert.deepEqual(turns.map(t => t.answer.coachId), ["david", "nia", "david"]);
  assert.ok(turns.every(t => Number.isInteger(t.at) && t.at >= chatStartedAt));
  // A new chat starts empty.
  await coachTurn({ coach: "david", text: "Fresh chat", chatStartedAt: Date.now() + 1 }, athlete);
  assert.deepEqual(said(calls[3]), ["Fresh chat"]);
});

test("an unknown coach is a 400; legacy aliases still resolve", { skip }, async (t) => {
  const { coachTurn } = await import("../server/coach.mjs");
  stubModel(t, [{}]);
  await assert.rejects(coachTurn({ coach: "nobody", text: "Hi" }, randomUUID()),
    { status: 400, message: "That coach isn't available any more." });
  const legacy = await coachTurn({ coach: "sarge", text: "Hi" }, randomUUID());
  assert.equal(legacy.coachId, "gavid");
});

test("readouts keep the full shape and a pending start offer", { skip }, async (t) => {
  const { coachTurn } = await import("../server/coach.mjs");
  const { stateFor } = await import("../server/workouts.mjs");
  const calls = stubModel(t, [{ reply: "Twenty easy minutes. Say start when you're ready.", workoutIntent: "offer_ride" }]);
  const athlete = randomUUID(), chatStartedAt = Date.now() - 1000;
  const offer = await coachTurn({ coach: "mei", text: "Plan me a ride", chatStartedAt }, athlete);
  assert.equal(offer.offeredSport, "ride");
  const readout = await coachTurn({ coach: "mei", text: "What's my heart rate?", chatStartedAt }, athlete);
  assertShape(readout);
  assert.deepEqual([readout.reactionClip, readout.routeRequested, readout.planGroups, readout.chart], [null, false, null, null]);
  assert.equal(readout.offeredSport, "ride");
  assert.equal(calls.length, 1);
  const started = await coachTurn({ coach: "mei", text: "start", chatStartedAt }, athlete);
  assert.equal(started.startedWorkout.sport, "ride");
  assert.equal((await stateFor(athlete)).workout.sport, "ride");
  // A replay returns the stored answer in the same shape.
  const replay = await coachTurn({ coach: "mei", text: "What's my heart rate?", turnId: readout.turnId }, athlete);
  assert.deepEqual(replay, readout);
});

test("replies are capped and a missing chart is never announced", { skip }, async (t) => {
  const { coachTurn, capReply } = await import("../server/coach.mjs");
  const long = "Keep the effort smooth and relaxed. ".repeat(30);
  stubModel(t, [
    { reply: long },
    { reply: "Here's your recovery chart. Keep tomorrow easy.", visual: { needed: true, metric: "recovery" } },
    { reply: "Here's that graph again in blue.", visual: { needed: true, savedChartId: randomUUID(), color: "blue" } },
    { reply: "Your week so far.", visual: { needed: true, metric: "weekly_distance" } },
  ]);
  const athlete = randomUUID();
  const capped = await coachTurn({ coach: "david", text: "Talk to me" }, athlete);
  assertShape(capped);
  assert.ok(capped.reply.endsWith("."));
  const recovery = await coachTurn({ coach: "david", text: "Show my recovery" }, athlete);
  assert.equal(recovery.chart, null);
  assert.equal(recovery.reply, "Keep tomorrow easy.");
  const missing = await coachTurn({ coach: "david", text: "Show that graph in blue" }, athlete);
  assert.equal(missing.chart, null);
  assert.equal(missing.reply, "I don’t have recorded data for that graph yet.");
  const week = await coachTurn({ coach: "david", text: "Show my week" }, athlete);
  assert.equal(week.chart.metric, "weekly_distance");
  assert.deepEqual(week.chart.plot, { left: 42, right: 287, top: 21, bottom: 94 });
  assert.equal(week.chart.unit, "km");
  assert.equal("artPrompt" in week.chart, false);
  assert.equal(capReply("word ".repeat(200)).length <= 600, true);
});

test("plan charts carry explicit phases and plot", async () => {
  const { planTimeline, publicChart } = await import("../server/chart-library.mjs");
  const chart = planTimeline({ minutes: 2, steps: [], groups: [{ repeat: 2, phases: [{ seconds: 30, effort: "hard" }, { seconds: 30, effort: "easy" }] }] });
  assert.deepEqual(chart.plot, { left: 8, right: 312, top: 12, bottom: 62 });
  assert.deepEqual(chart.phases.map(p => p.effort), ["hard", "easy", "hard", "easy"]);
  const legacy = publicChart({ metric: "hr_comparison", svg: "<svg/>", artPrompt: "internal" });
  assert.equal("artPrompt" in legacy, false);
  assert.deepEqual(legacy.plot, { left: 42, right: 287, top: 21, bottom: 94 });
});

test("api/turn keeps client errors and hides server errors", { skip }, async (t) => {
  const code = randomBytes(16).toString("hex");
  const previous = process.env.BETA_CODE_HASHES;
  process.env.BETA_CODE_HASHES = createHash("sha256").update(code).digest("hex");
  t.after(() => { if (previous === undefined) delete process.env.BETA_CODE_HASHES; else process.env.BETA_CODE_HASHES = previous; });
  const { default: turn } = await import("../api/turn.js");
  const call = async body => {
    const res = { headers: {}, statusCode: 0, body: null,
      setHeader(k, v) { this.headers[k] = v; }, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
    await turn({ method: "POST", body, headers: { host: "david.example", origin: "https://david.example",
      cookie: "__Host-david=" + code, "content-type": "application/json" } }, res);
    return res;
  };
  const unknown = await call({ coach: "nobody", text: "Hi" });
  assert.deepEqual([unknown.statusCode, unknown.body], [400, { error: "That coach isn't available any more." }]);
  const badId = await call({ coach: "david", text: "Hi", turnId: "not-a-uuid" });
  assert.deepEqual([badId.statusCode, badId.body], [400, { error: "Invalid record ID." }]);
  const calls = [];
  process.env.GEMINI_API_KEY = "test-key";
  t.mock.method(globalThis, "fetch", async () => { calls.push(1); return new Response("upstream says no", { status: 500 }); });
  const failed = await call({ coach: "david", text: "Hi" });
  assert.deepEqual([failed.statusCode, failed.body], [502, { error: "David couldn't answer that. Try again." }]);
  assert.equal(calls.length, 1);
});

test("workout actions answer with what changed, in epoch ms", { skip }, async () => {
  const { changeWorkout, stateFor, saveTurn } = await import("../server/workouts.mjs");
  const athlete = randomUUID(), id = randomUUID(), segment = randomUUID();
  const started = await changeWorkout(athlete, { action: "start", id, sport: "run" });
  assert.equal(started.workout.status, "active");
  assert.equal(typeof started.workout.changed, "number");
  const t0 = (await stateFor(athlete)).workout.started;
  const good = { id: randomUUID(), segment, at: t0 + 1000, hr: 150 };
  const result = await changeWorkout(athlete, { id, action: "samples", points: [
    good,
    { ...good, id: "nope" },
    { ...good, id: randomUUID(), hr: 400 },
    { ...good, id: randomUUID(), at: Date.now() + 3_600_000 },
    null,
  ] });
  assert.deepEqual(result, { saved: true, accepted: 1, rejected: 4 });
  const paused = await changeWorkout(athlete, { id, action: "pause", expectedChanged: started.workout.changed });
  assert.deepEqual(Object.keys(paused.workout), ["id", "status", "changed", "elapsedMs"]);
  assert.equal(paused.workout.status, "paused");
  assert.ok(paused.workout.changed >= started.workout.changed);
  const again = await changeWorkout(athlete, { id, action: "pause", expectedChanged: 0 });
  assert.deepEqual(again, paused);
  const scene = await changeWorkout(athlete, { action: "scene", id, scene: "club" });
  assert.deepEqual(scene, { saved: true, scene: { id: "club", title: "On the list?" } });
  const finished = await changeWorkout(athlete, { id, action: "finish", expectedChanged: paused.workout.changed });
  assert.equal(finished.workout.status, "finished");
  const state = await stateFor(athlete);
  assert.equal(typeof state.recent[0].started, "number");
  assert.equal(state.workoutHistory[0].started, t0);
  assert.deepEqual([state.workoutHistory[0].avgHr, state.workoutHistory[0].peakHr], [150, 150]);
  assert.deepEqual(await changeWorkout(athlete, { action: "scene", id: null, scene: "kebab" }),
    { saved: true, scene: { id: "kebab", title: "Extra scharf" } });
  // The plan only attaches from the last 12 hours or the current chat.
  await saveTurn(athlete, randomUUID(), "Plan", { reply: "Ten easy.", planMinutes: 10, planSteps: ["10 minutes easy"] }, null);
  const { default: pg } = await import("pg");
  const client = new pg.Client({ connectionString: db });
  await client.connect();
  try {
    await client.query("UPDATE david_turns SET at = now() - interval '13 hours' WHERE athlete=$1", [athlete]);
    assert.equal((await stateFor(athlete)).plan, null);
    const stale = randomUUID();
    await changeWorkout(athlete, { action: "start", id: stale, sport: "run" });
    assert.equal((await stateFor(athlete)).workout.plan, null);
    const open = await stateFor(athlete);
    await changeWorkout(athlete, { action: "finish", id: stale, expectedChanged: open.workout.changed });
    const fresh = randomUUID();
    await changeWorkout(athlete, { action: "start", id: fresh, sport: "run", chatStartedAt: Date.now() - 14 * 3600_000 });
    assert.equal((await stateFor(athlete)).workout.plan.minutes, 10);
    // Weekly distance counts Berlin calendar days: 00:30 in Berlin is today there.
    await client.query(`UPDATE david_workouts SET distance_m=1500,
      started=(date_trunc('day', now() AT TIME ZONE 'Europe/Berlin') + interval '30 minutes') AT TIME ZONE 'Europe/Berlin'
      WHERE athlete=$1 AND id=$2`, [athlete, stale]);
    const weekly = (await stateFor(athlete)).weekly;
    assert.equal(weekly.length, 7);
    assert.equal(weekly.at(-1).day, new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(new Date()));
    assert.equal(weekly.at(-1).km, 1.5);
  } finally {
    await client.end();
  }
});

const TINY_PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

async function waitForJob(coachJob, athlete, coachId) {
  for (let i = 0; i < 100; i++) {
    const job = await coachJob(athlete, coachId);
    if (job.status !== "sculpting") return job;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  throw new Error("job never finished");
}

test("custom coaches sculpt in the background, once per request", { skip }, async (t) => {
  const { startCustomCoach, coachJob, rosterFor, findCoach } = await import("../server/coaches.mjs");
  const requests = [];
  let fail = false;
  process.env.GEMINI_API_KEY = "test-key";
  t.mock.method(globalThis, "fetch", async (_url, options) => {
    requests.push(JSON.parse(options.body));
    await new Promise(resolve => setTimeout(resolve, 30));
    if (fail) return new Response("{}", { status: 500 });
    return Response.json({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: TINY_PNG } }] } }] });
  });
  const athlete = randomUUID(), requestId = randomUUID();
  const input = { requestId, name: "Rosa", vibe: "Dry humour, short cues", voiceStyle: "calm-steady" };
  const [first, second] = await Promise.all([startCustomCoach(input, athlete), startCustomCoach(input, athlete)]);
  assert.equal(first.status, "sculpting");
  assert.equal(second.coachId, first.coachId);
  assert.equal((await coachJob(athlete, first.coachId)).status, "sculpting");
  const ready = await waitForJob(coachJob, athlete, first.coachId);
  assert.equal(ready.status, "ready");
  assert.equal(ready.coach.name, "Rosa");
  assert.equal(ready.coach.voiceStyle, "calm-steady");
  assert.equal(ready.coach.motion, false);
  // One image generation per request (the other call writes the coach's first line).
  const imageRequests = requests.filter(r => r.generationConfig?.responseModalities?.includes("IMAGE"));
  assert.equal(imageRequests.length, 1);
  assert.equal(imageRequests[0].contents[0].parts.filter(p => p.inlineData).length, 1);
  assert.ok(ready.coach.cue.length > 0);
  assert.deepEqual(await startCustomCoach(input, athlete), { coachId: first.coachId, status: "ready" });
  const roster = await rosterFor(athlete);
  assert.equal(roster.filter(c => c.id === first.coachId).length, 1);
  assert.equal(roster.find(c => c.id === "david").cutout, "assets/coaches/david-cutout.png");
  assert.equal(roster.find(c => c.id === "gavid").motion, false);
  assert.equal((await findCoach(athlete, first.coachId)).gradiumVoiceId, "dME3IWyZBvmh1n1q");

  // A photo becomes the subject reference next to the David style reference.
  const withPhoto = await startCustomCoach({ ...input, requestId: randomUUID(), photo: { mimeType: "image/png", data: TINY_PNG } }, athlete);
  assert.equal((await waitForJob(coachJob, athlete, withPhoto.coachId)).status, "ready");
  const parts = requests.at(-1).contents[0].parts;
  assert.deepEqual(parts.map(p => p.inlineData?.mimeType ?? "text"), ["text", "image/jpeg", "text", "image/png", "text"]);
  assert.match(parts[2].text, /SUBJECT PHOTO/);
  assert.match(parts[4].text, /clearly recognisable/);

  // Failures are reported without vendor names.
  fail = true;
  const broken = await startCustomCoach({ ...input, requestId: randomUUID() }, athlete);
  const failed = await waitForJob(coachJob, athlete, broken.coachId);
  assert.deepEqual(failed, { status: "failed", error: "The figure didn't come out. Try again." });
  assert.equal((await coachJob(athlete, "custom-000000000000")).status, "failed");
  await assert.rejects(startCustomCoach({ ...input, requestId: "x" }, athlete), { status: 400 });
  await assert.rejects(startCustomCoach({ ...input, requestId: randomUUID(), voiceStyle: "nope" }, athlete), { status: 400 });
});

test("a custom coach's voice and tagline follow how it should talk", async () => {
  const { styleFromVibe, taglineFromVibe } = await import("../server/coaches.mjs");
  assert.equal(styleFromVibe("Gruff Berlin bear. Short sentences. Zero excuses."), "gruff-bear");
  assert.equal(styleFromVibe("Drill sergeant, loud and relentless"), "hype-sarge");
  assert.equal(styleFromVibe("Calm trail runner"), "calm-steady");
  assert.equal(styleFromVibe("Data nerd who loves splits"), "crisp-analytical");
  assert.equal(styleFromVibe("Warm and motivating"), "warm-direct");
  assert.equal(taglineFromVibe("Gruff Berlin bear. Short sentences. Zero excuses."), "Gruff Berlin bear.");
  assert.ok(taglineFromVibe("a".repeat(30) + " " + "b".repeat(30)).length <= 49);
});

test("a fresh question never reuses an old saved chart", async () => {
  const src = await (await import("node:fs/promises")).readFile(new URL("../server/coach.mjs", import.meta.url), "utf8");
  assert.match(src, /if \(!pointsBack\) delete rawVisual\.savedChartId;/);
});
