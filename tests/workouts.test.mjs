// Run against a dedicated test database using DAVID_TEST_DATABASE_URL.
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

test(
  "ride survives replay, pause, finish, and a second tester",
  { skip: !process.env.DAVID_TEST_DATABASE_URL },
  async () => {
    process.env.DATABASE_URL = process.env.DAVID_TEST_DATABASE_URL;
    const { stateFor, changeWorkout, athleteId, saveTurn } =
      await import("../server/workouts.mjs");
    const { rideChart } = await import("../server/ride-chart.mjs");
    const a = athleteId(randomUUID()),
      b = athleteId(randomUUID()),
      id = randomUUID(),
      segment = randomUUID();
    await stateFor(a);
    const turnId = randomUUID(),
      answer = {
        reply: "Five easy, ten steady, five easy.",
        planMinutes: 20,
        planSteps: ["5 easy", "10 steady", "5 easy"],
      };
    await saveTurn(a, turnId, "Set a twenty minute ride", answer, null);
    await saveTurn(a, turnId, "Set a twenty minute ride", answer, null);
    const start = { action: "start", id, sport: "ride" };
    await changeWorkout(a, start);
    await changeWorkout(a, start);
    const first = await stateFor(a);
    assert.equal(first.turns.length, 1);
    assert.equal(first.workout.plan.minutes, 20);
    assert.deepEqual(first.workoutHistory, []);
    const t = first.workout.started;
    const points = [0, 1].map((i) => ({
      id: randomUUID(),
      segment,
      at: t + i * 400,
      hr: 144 + i * 2,
      lat: 52.5 + i * 0.00004,
      lon: 13.4,
      speed: 7,
      accuracy: 4,
    }));
    assert.deepEqual(
      await changeWorkout(a, { id, action: "samples", points: [{...points[0], id: randomUUID(), at: t - 60000}, ...points] }),
      { saved: true, accepted: 2, rejected: 1 },
    );
    assert.deepEqual(await changeWorkout(a, { id, action: "samples", points }), { saved: true, accepted: 2, rejected: 0 });
    await assert.rejects(changeWorkout(b, { id, action: "samples", points }), {
      status: 404,
    });
    await changeWorkout(a, {
      id,
      action: "pause",
      expectedChanged: first.workout.changed,
    });
    const paused = (await stateFor(a)).workout;
    await changeWorkout(a, {
      id,
      action: "resume",
      expectedChanged: paused.changed,
    });
    const active = (await stateFor(a)).workout;
    await changeWorkout(a, {
      id,
      action: "finish",
      expectedChanged: active.changed,
    });
    await changeWorkout(a, {
      id,
      action: "finish",
      expectedChanged: active.changed,
    });
    const result = await stateFor(a);
    assert.equal(result.workout.status, "finished");
    assert.equal(result.workout.hrCount, 2);
    assert.equal(result.workout.avgHr, 145);
    assert.ok(result.workout.distanceM >= 4);
    assert.equal((await stateFor(b)).workout, null);
    const chart = await rideChart(
      "hr_comparison",
      result.workout,
      result.weekly,
    );
    assert.match(chart.subtitle, /144–146 bpm/);
    assert.match(chart.svg, /<circle/);
    const delayed = { ...points[1], id: randomUUID(), at: t + 800, lat: 52.50010 };
    await changeWorkout(a, { id, action: "samples", points: [delayed, {...delayed, id: randomUUID(), at: result.workout.changed + 8000}] });
    const synced = await stateFor(a);
    assert.ok(synced.workout.distanceM >= 10);
    assert.equal(synced.weekly.at(-1).km, 0.01);
    await changeWorkout(a, { action: "start", id: randomUUID(), sport: "run" });
    assert.deepEqual((await stateFor(a)).workoutHistory, [{
      sport: "ride",
      started: t,
      elapsedSeconds: Math.floor(synced.workout.elapsedMs / 1000),
      distanceM: synced.workout.distanceM,
      avgHr: 145,
      peakHr: 146,
    }]);
    assert.equal(typeof (await stateFor(a)).recent[0].started, "number");
    assert.deepEqual((await stateFor(b)).workoutHistory, []);
  },
);

test("replaying a confirmed coach start keeps one workout and one plan", { skip: !process.env.DAVID_TEST_DATABASE_URL }, async () => {
  process.env.DATABASE_URL = process.env.DAVID_TEST_DATABASE_URL;
  const { stateFor, saveTurn, changeWorkout } = await import("../server/workouts.mjs");
  const athlete = randomUUID();
  await stateFor(athlete);
  const offer = {reply: "Say start to record.", offeredSport: "ride", planMinutes: 20, planSteps: ["Ride easy for 20 minutes."]};
  await saveTurn(athlete, randomUUID(), "Plan a ride for later", offer, null);
  assert.equal((await stateFor(athlete)).workout, null);
  const id = randomUUID(), reply = {reply: "Recording your ride.", planMinutes: 0};
  const starts = await Promise.all([1,2].map(() => saveTurn(athlete, id, "start", {...reply}, null, "ride")));
  assert.deepEqual(starts[0].startedWorkout, starts[1].startedWorkout);
  const state = await stateFor(athlete);
  assert.equal(state.recent.length, 1);
  assert.equal(state.workout.plan.minutes, 20);
  assert.equal(state.workout.sport, "ride");
  const points = [0,1].map(i => ({id: randomUUID(), segment:id, at:state.workout.started + i*2000, lat:52 + i*0.0001, lon:13, accuracy:5}));
  await changeWorkout(athlete,{action:"samples",id,points});
  const speed = (await stateFor(athlete)).workout.speed;
  assert.equal(speed.length, 1);
  assert.ok(speed[0][1] > 5 && speed[0][1] < 6);
});

test("stored interval plans retain exact durations and immutable SVG revisions", async () => {
  const {planTimeline, reviseChart} = await import("../server/chart-library.mjs");
  const steps = ["15 minute easy recovery run", "5 sets of 30 second sprints with 30 second easy jogs"];
  const chart = planTimeline({minutes:20, steps});
  assert.equal(chart.svg.match(/<rect /g).length, 11);
  assert.match(chart.svg, /width="228.00"/);
  assert.equal(planTimeline({minutes:25,steps}), null);
  assert.equal(planTimeline({minutes:20,steps:["Run by feel"]}), null);
  const blue = reviseChart(chart, "original", {color:"blue", title:"Tuesday strides"});
  const green = reviseChart(blue, "blue-version", {color:"green"});
  assert.equal(green.svg.match(/#28805b/g).length, 5);
  assert.equal(blue.svg.match(/#365fc9/g).length, 5);
  assert.equal(chart.svg.match(/#ff5a1f/g).length, 5);
  assert.equal(green.title, "Tuesday strides");
  assert.equal(green.parentTurnId, "blue-version");
});

test("revising five sets to ten updates the time axis and all work intervals", async () => {
  const {updatedPlan, planTimeline} = await import("../server/chart-library.mjs");
  for (const repeat of [5, 10]) {
    const plan = updatedPlan({planMinutes:0, planSteps:["15 min easy", repeat + " sets"],
      planGroups:[{repeat:1, phases:[{seconds:900, effort:"easy"}]},
        {repeat, phases:[{seconds:30, effort:"hard"}, {seconds:30, effort:"easy"}]}]});
    assert.equal(plan.minutes, 15 + repeat);
    const chart = planTimeline(plan);
    assert.equal(chart.svg.match(/height="50"/g).length, repeat);
    assert.equal(chart.phases.filter(phase => phase.effort === "hard").length, repeat);
    assert.ok(chart.svg.includes(plan.minutes + " min"));
  }
});

test("live readouts use fresh belt and speed data, including a stationary reading", async () => {
  const {liveReadings, quickReadout} = await import("../server/coach.mjs");
  const at = Date.now(), hr = {at, value:82};
  const w = {id:"run", status:"active", latestHr:{at:at-4000,value:79}, speed:[[at-4000,2]]};
  const live = liveReadings({hr, workoutId:w.id, speed:{at,value:3}}, w, at);
  assert.equal(quickReadout("What’s my heart rate and speed right now?", live), "Your heart rate is 82 beats per minute. Your speed is 10.8 kilometres per hour.");
  assert.equal(liveReadings({hr}, null, at).heartRateBpm, 82);
  assert.equal(liveReadings({workoutId:w.id,speed:{at,value:0}}, w, at).speedKmh, 0);
  assert.equal(liveReadings({hr}, w, at + 16000).heartRateBpm, null);
  assert.equal(liveReadings({hr}, {...w, status:"finished"}, at).speedKmh, null);
  assert.equal(quickReadout("Is my heart rate higher than usual?", live), null);
});

test("a workout keeps its scene until a runner asks to change it", { skip: !process.env.DAVID_TEST_DATABASE_URL }, async () => {
  process.env.DATABASE_URL = process.env.DAVID_TEST_DATABASE_URL;
  const { changeWorkout, stateFor, saveTurn } = await import("../server/workouts.mjs");
  const { coachTurn } = await import("../server/coach.mjs");
  const athlete = randomUUID(), id = randomUUID();
  await changeWorkout(athlete, { action: "start", id, sport: "run" });
  const original = (await stateFor(athlete)).workout;
  assert.deepEqual((await stateFor(athlete)).sceneCatalog.map(s => s.id), ["plain", "kebab", "club"]);
  assert.ok(["kebab", "club"].includes(original.scene.id));
  const request = { turnId: randomUUID(), coach: "mei", text: "Show me a different image." };
  const [answer, retry] = await Promise.all([coachTurn(request, athlete), coachTurn(request, athlete)]);
  assert.deepEqual(answer.workoutScene, retry.workoutScene);
  assert.notEqual(answer.workoutScene.id, original.scene.id);
  assert.equal(answer.workoutScene.workoutId, id);
  await changeWorkout(athlete, { id, action: "pause", expectedChanged: original.changed });
  const paused = (await stateFor(athlete)).workout;
  assert.deepEqual(paused.scene, answer.workoutScene);
  await coachTurn({ ...request, turnId: randomUUID(), text: "Make it Berghain" }, athlete);
  await changeWorkout(athlete, { id, action: "resume", expectedChanged: paused.changed });
  await saveTurn(athlete, randomUUID(), "Make it shorter", { reply: "Eight minutes.", planMinutes: 8, planSteps: ["8 minutes easy"] }, id);
  const resumed = (await stateFor(athlete)).workout;
  assert.equal(resumed.scene.id, "club");
  await changeWorkout(athlete, { id, action: "finish", expectedChanged: resumed.changed });
  await changeWorkout(athlete, { action:"scene", id:null, scene:"club" });
  assert.equal((await stateFor(athlete)).nextScene, "club");
  await coachTurn({ ...request, turnId: randomUUID(), text:"Use the kebab scene" }, athlete);
  assert.equal((await stateFor(athlete)).nextScene, "kebab");
  const startTurn = randomUUID();
  await saveTurn(athlete, startTurn, "Start a ride", { reply: "Recording." }, null, "ride");
  const ride = (await stateFor(athlete)).workout;
  assert.equal(ride.scene.workoutId, startTurn);
  assert.equal(ride.scene.id, "kebab");
  assert.equal((await stateFor(athlete)).nextScene, null);
  await changeWorkout(athlete, { action:"scene", id:ride.id, scene:"club" });
  assert.equal((await stateFor(athlete)).workout.scene.title, "On the list?");
  await assert.rejects(changeWorkout(athlete, { action:"scene", id:null, scene:"club" }), {status:409});
  await assert.rejects(changeWorkout(athlete, { action:"scene", id:ride.id, scene:"tide" }), {status:400});
  const plain = await coachTurn({ ...request, turnId: randomUUID(), text: "Show me just the workout chart" }, athlete);
  assert.equal(plain.workoutScene.id, "plain");
  const plainRide = (await stateFor(athlete)).workout;
  assert.equal(plainRide.scene.id, "plain");
  await changeWorkout(athlete, { id:ride.id, action:"finish", expectedChanged:plainRide.changed });
  const nextRun = randomUUID();
  await changeWorkout(athlete, { id:nextRun, action:"start", sport:"run" });
  const nextState = await stateFor(athlete);
  assert.equal(nextState.nextScene, "plain");
  assert.equal(nextState.workout.scene.id, "plain");
  assert.equal(nextState.planChart.totalSeconds, 480);
  await changeWorkout(athlete, { action:"scene", id:nextRun, scene:"kebab" });
  const reenabled = await stateFor(athlete);
  assert.equal(reenabled.workout.scene.id, "kebab");
  assert.equal(reenabled.nextScene, null);
});

test("scene artwork uses the reference, reuses a saved vector, and supports a text-only provider", {skip: !process.env.DAVID_TEST_DATABASE_URL}, async t => {
  process.env.DATABASE_URL = process.env.DAVID_TEST_DATABASE_URL;
  const {coachTurn} = await import("../server/coach.mjs");
  const {default:pg} = await import("pg");
  const {stateFor} = await import("../server/workouts.mjs");
  await stateFor("art-test");
  const db = new pg.Client({connectionString:process.env.DAVID_TEST_DATABASE_URL});
  await db.connect();
  t.after(() => db.end());
  await db.query("DELETE FROM david_scene_art WHERE scene IN ('club','kebab')");
  const previous = process.env.F13_API_KEY;
  process.env.F13_API_KEY = "test-key";
  t.after(() => { if (previous === undefined) delete process.env.F13_API_KEY; else process.env.F13_API_KEY = previous; });
  const calls = [];
  t.mock.method(globalThis, "fetch", async (_, options) => {
    const content = JSON.parse(options.body).messages[0].content;
    calls.push(content);
    if (Array.isArray(content) && content[0].text.includes("döner")) return new Response("", {status:415});
    return Response.json({choices:[{message:{content:'<svg viewBox="0 0 32 32"><circle r="8"/></svg>'}}]});
  });
  const request = scene => coachTurn({action:"scene_art",scene}, "art-test");
  const [first, concurrent] = await Promise.all([request("club"),request("club")]);
  assert.equal(first.source, "espresso");
  assert.deepEqual(first, concurrent);
  assert.deepEqual(first, await request("club"));
  assert.equal(calls.length, 1);
  assert.match(calls[0][1].image_url.url, /^data:image\/webp;base64,/);
  assert.equal((await request("kebab")).source, "espresso");
  assert.equal(calls.length, 3);
  assert.equal(typeof calls[2], "string");
  await assert.rejects(request("unknown"), {status:400});
});
