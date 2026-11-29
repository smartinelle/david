import pg from "pg";
import { availableScene, chooseScene, plainScene, sceneCatalog, sceneTitles, workoutScene } from "./workout-scenes.mjs";
import {planTimeline, publicChart} from "./chart-library.mjs";
import { createHash } from "node:crypto";

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: 3,
  connectionTimeoutMillis: 7000,
});
pool.on("error", error => console.error("Idle workout database connection closed", error.code || error.name));
let ready;
const schema = `
CREATE TABLE IF NOT EXISTS david_personas (
  athlete text NOT NULL, id text NOT NULL, profile jsonb NOT NULL, mime text NOT NULL, portrait bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(athlete,id)
);
CREATE TABLE IF NOT EXISTS david_turns (
  athlete text NOT NULL, id uuid NOT NULL, at timestamptz NOT NULL DEFAULT now(),
  message text NOT NULL, answer jsonb NOT NULL, workout_id uuid, PRIMARY KEY (athlete,id)
);
CREATE INDEX IF NOT EXISTS david_turn_history ON david_turns(athlete,at DESC);
CREATE TABLE IF NOT EXISTS david_workouts (
  athlete text NOT NULL, id uuid NOT NULL, sport text NOT NULL,
  started timestamptz NOT NULL DEFAULT now(), changed timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'active', elapsed_ms bigint NOT NULL DEFAULT 0,
  distance_m int,plan jsonb, PRIMARY KEY(athlete,id)
);
ALTER TABLE david_workouts ADD COLUMN IF NOT EXISTS scene text;
CREATE TABLE IF NOT EXISTS david_scene_art (scene text PRIMARY KEY, svg text NOT NULL);
CREATE TABLE IF NOT EXISTS david_next_scene (athlete text PRIMARY KEY, scene text NOT NULL);
CREATE TABLE IF NOT EXISTS david_chat_reset (athlete text PRIMARY KEY, at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX IF NOT EXISTS david_active ON david_workouts(athlete) WHERE status <> 'finished';
CREATE TABLE IF NOT EXISTS david_samples (
  athlete text NOT NULL, workout uuid NOT NULL, id uuid NOT NULL, at timestamptz NOT NULL,
  hr int, lat double precision, lon double precision, speed real, accuracy real,
  segment text NOT NULL, PRIMARY KEY(athlete,workout,id),
  FOREIGN KEY(athlete,workout) REFERENCES david_workouts(athlete,id)
);
CREATE INDEX IF NOT EXISTS david_track ON david_samples(athlete,workout,at);
-- Charts stored by older builds carried the internal illustration prompt.
UPDATE david_turns SET answer = answer #- '{chart,artPrompt}' WHERE answer->'chart' ? 'artPrompt';`;
export const problem = (status, message) =>
  Object.assign(new Error(message), { status });
export function athleteId(code) {
  return createHash("sha256")
    .update("David athlete v1:" + code)
    .digest("hex");
}
export function uuid(id) {
  if (
    typeof id !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  )
    throw problem(400, "Invalid record ID.");
  return id;
}
async function transaction(fn) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
async function init() {
  if (!process.env.DATABASE_URL)
    throw problem(503, "Workout storage is unavailable.");
  ready ??= transaction(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(19102611)");
    await c.query(schema);
  }).catch((err) => {
    ready = null;
    throw err;
  });
  await ready;
}
export async function getSceneArt(id) {
  await init();
  const {rows} = await pool.query("SELECT svg FROM david_scene_art WHERE scene=$1", [id]);
  return rows[0]?.svg;
}

export async function storeSceneArt(id, svg) {
  await pool.query("INSERT INTO david_scene_art(scene,svg) VALUES ($1,$2) ON CONFLICT DO NOTHING", [id, svg]);
  return getSceneArt(id);
}

// A plan is its timing only. The coach's spoken reply stays out of it, so a
// different coach never reads another coach's conversation through the plan.
function planFromAnswer(answer) {
  return { minutes: answer.planMinutes, steps: answer.planSteps || [], groups: answer.planGroups, ...(answer.planSport === "ride" ? { sport: "ride" } : {}) };
}

// A saved plan only counts if it was set in the current chat or the last
// 12 hours, so a forgotten plan from last week never attaches to a new run.
const PLAN_WINDOW_MS = 12 * 3600 * 1000;
async function planFor(c, athlete, chatStartedAt = null) {
  const since = Math.min(Date.now() - PLAN_WINDOW_MS, Number.isFinite(chatStartedAt) ? chatStartedAt : Infinity);
  const { rows } = await c.query(
    `SELECT answer FROM david_turns WHERE athlete=$1 AND (answer->>'planMinutes')::int > 0
     AND at >= GREATEST(
       to_timestamp($2::double precision / 1000),
       coalesce((SELECT at FROM david_chat_reset WHERE athlete=$1), '-infinity'::timestamptz)
     ) ORDER BY at DESC LIMIT 1`,
    [athlete, since],
  );
  const a = rows[0]?.answer;
  return a
    ? {...planFromAnswer(a), chartTurnId:a.chart?.metric === "session_plan" ? a.turnId : undefined}
    : null;
}

// Weekly distance is counted per calendar day in Berlin, the beta's time zone.
export const WEEK_TIME_ZONE = "Europe/Berlin";

export async function stateFor(athlete, { forCoach = false, chatStartedAt = null } = {}) {
  await init();
  const [turns, workouts, plan, days, preference, completed] = await Promise.all([
    forCoach ? null : pool.query(
      `SELECT at,workout_id,message,answer FROM david_turns WHERE athlete=$1
       AND at >= coalesce((SELECT at FROM david_chat_reset WHERE athlete=$1), '-infinity'::timestamptz)
       ORDER BY at DESC LIMIT 40`,
      [athlete],
    ),
    pool.query(
      "SELECT * FROM david_workouts WHERE athlete=$1 ORDER BY started DESC LIMIT 8",
      [athlete],
    ),
    planFor(pool, athlete, chatStartedAt),
    pool.query(
      `SELECT d::date::text AS day, coalesce(sum(w.distance_m), 0) AS meters
       FROM generate_series((now() AT TIME ZONE $2)::date - 6, (now() AT TIME ZONE $2)::date, interval '1 day') AS d
       LEFT JOIN david_workouts w ON w.athlete=$1 AND w.status='finished'
         AND (w.started AT TIME ZONE $2)::date = d::date
       GROUP BY d ORDER BY d`,
      [athlete, WEEK_TIME_ZONE],
    ),
    pool.query("SELECT scene FROM david_next_scene WHERE athlete=$1", [athlete]),
    forCoach ? null : pool.query(
      `SELECT w.sport,w.started,w.elapsed_ms,w.distance_m,h.avg_hr,h.peak_hr FROM david_workouts w
       LEFT JOIN LATERAL (SELECT round(avg(s.hr))::int AS avg_hr, max(s.hr) AS peak_hr FROM david_samples s
         WHERE s.athlete=w.athlete AND s.workout=w.id AND s.hr IS NOT NULL) h ON true
       WHERE w.athlete=$1 AND w.status='finished' ORDER BY w.started DESC,w.id DESC LIMIT 30`,
      [athlete],
    ),
  ]);
  const w = workouts.rows[0];
  const points = w
    ? (
        await pool.query(
          "SELECT at,hr,lat,lon,speed,accuracy,segment FROM david_samples WHERE athlete=$1 AND workout=$2 ORDER BY at,id",
          [athlete, w.id],
        )
      ).rows
    : [];
  const weekly = days.rows.map(({ day, meters }) => ({ day, km: Number((Number(meters) / 1000).toFixed(2)) }));
  return {
    owner: athlete,
    nextScene: availableScene(preference.rows[0]?.scene),
    ...(!forCoach && {sceneCatalog: sceneCatalog.map(({id, title, caption}) => ({id, title, caption}))}),
    weekly,
    ...(!forCoach && {planChart:planTimeline(plan)}),
    plan,
    ...(!forCoach && {turns: turns.rows.reverse().map(t => ({...t, at: t.at.getTime(), answer: {...t.answer, chart: publicChart(t.answer.chart)}}))}),
    workout: w ? summarize(w, points) : null,
    ...(!forCoach && {workoutHistory: completed.rows.map(({sport, started, elapsed_ms, distance_m, avg_hr, peak_hr}) => ({
      sport, started: started.getTime(), elapsedSeconds: Math.floor(elapsed_ms / 1000), distanceM: distance_m,
      avgHr: avg_hr ?? null, peakHr: peak_hr ?? null,
    }))}),
    recent: workouts.rows.map(({ id, sport, started, status, elapsed_ms }) => ({
      id,
      sport,
      started: started.getTime(),
      status,
      elapsedSeconds: Math.floor(elapsed_ms / 1000),
    })),
    gradium: Boolean(process.env.GRADIUM_API_KEY),
  };
}
function meters(a, b) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) *
      Math.cos(b.lat * rad) *
      Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(Math.min(1, h)));
}
function summarize(w, points) {
  let distance = 0,
    last = null,
    hrTotal = 0,
    hrCount = 0,
    peakHr = null,
    latestHr = null;
  const hr = [],
    speed = [],
    track = [];
  for (const p of points) {
    const t = p.at.getTime();
    if (p.hr !== null) {
      hr.push([t, p.hr]);
      hrTotal += p.hr;
      hrCount++;
      peakHr = Math.max(peakHr || 0, p.hr);
      latestHr = { at: t, value: p.hr };
    }
    if (p.lat === null) continue;
    let measuredSpeed = p.speed;
    if (last && last.segment === p.segment) {
      const dt = (t - last.at.getTime()) / 1000,
        d = meters(last, p);
      if (dt > 0 && dt <= 90 && d / dt < 35 && d > 2) distance += d;
      if (measuredSpeed == null && dt >= 1 && dt <= 30 && d / dt < 35) {
        measuredSpeed = d <= 2 ? 0 : d / dt;
      }
    }
    last = p;
    track.push([p.lat, p.lon]);
    if (measuredSpeed != null) speed.push([t, measuredSpeed]);
  }
  return {
    id: w.id,
    sport: w.sport,
    status: w.status,
    started: w.started.getTime(),
    changed: w.changed.getTime(),
    elapsedMs: Number(w.elapsed_ms),
    plan: w.plan,
    scene: workoutScene(w),
    distanceM: Math.round(distance),
    avgHr: hrCount ? Math.round(hrTotal / hrCount) : null,
    peakHr,
    latestHr,
    hrCount,
    hr: thin(hr, 240),
    speed: thin(speed, 240),
    track: thin(track, 400),
  };
}
export function thin(points, count) {
  return points.length <= count
    ? points
    : Array.from(
        { length: count },
        (_, i) => points[Math.round((i * (points.length - 1)) / (count - 1))],
      );
}
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// One sensor reading, or null when it can't be stored. A bad reading is
// dropped on its own so the rest of the batch still saves.
export function validatedPoint(p) {
  if (!p || typeof p !== "object" || !UUID_RE.test(p.id) || !UUID_RE.test(p.segment)) return null;
  const num = (v, min, max) => Number.isFinite(v) && v >= min && v <= max;
  const fix =
    num(p.lat, -90, 90) && num(p.lon, -180, 180) && num(p.accuracy, 0, 65);
  const hr = Number.isInteger(p.hr) && num(p.hr, 25, 245);
  if ((!fix && !hr) || !num(p.at, 0, Date.now() + 60000)) return null;
  return {
    id: p.id,
    at: new Date(p.at),
    hr: hr ? p.hr : null,
    lat: fix ? p.lat : null,
    lon: fix ? p.lon : null,
    accuracy: fix ? p.accuracy : null,
    speed: fix && num(p.speed, 0, 35) ? p.speed : null,
    segment: p.segment,
  };
}
async function updateRecordedDistance(c, w) {
  const { rows } = await c.query(
    "SELECT at,hr,lat,lon,speed,accuracy,segment FROM david_samples WHERE athlete=$1 AND workout=$2 ORDER BY at,id",
    [w.athlete, w.id],
  );
  await c.query(
    "UPDATE david_workouts SET distance_m=$3 WHERE athlete=$1 AND id=$2",
    [w.athlete, w.id, summarize(w, rows).distanceM],
  );
}
async function setWorkoutScene(c, athlete, workoutId, request) {
  const { rows } = await c.query("SELECT id,scene FROM david_workouts WHERE athlete=$1 AND status<>'finished'", [athlete]);
  const current = rows[0];
  if ((current?.id ?? null) !== workoutId) throw problem(409, "Your workout changed. Open the library again.");
  if (request === plainScene || (!current && request !== "shuffle")) {
    await c.query("INSERT INTO david_next_scene(athlete,scene) VALUES($1,$2) ON CONFLICT(athlete) DO UPDATE SET scene=excluded.scene", [athlete, request]);
  } else {
    await c.query("DELETE FROM david_next_scene WHERE athlete=$1 AND (scene=$2 OR $3)", [athlete, plainScene, !current]);
  }
  if (current) {
    current.scene = request === "shuffle" ? chooseScene(workoutScene(current).id) : request;
    await c.query("UPDATE david_workouts SET scene=$3 WHERE athlete=$1 AND id=$2", [athlete, current.id, current.scene]);
    return { workoutScene: workoutScene(current) };
  }
  return { nextScene: request === "shuffle" ? null : request };
}

async function insertWorkout(c, athlete, id, sport, plan) {
  const preference = await c.query("SELECT scene FROM david_next_scene WHERE athlete=$1", [athlete]);
  const scene = availableScene(preference.rows[0]?.scene);
  // The no-scene preference persists. A themed choice is for the next workout.
  if (preference.rowCount && scene !== plainScene) {
    await c.query("DELETE FROM david_next_scene WHERE athlete=$1", [athlete]);
  }
  const { rows } = await c.query(
    "INSERT INTO david_workouts(athlete,id,sport,plan,scene) VALUES($1,$2,$3,$4,$5) RETURNING id,sport,changed,status,scene,elapsed_ms",
    [athlete, id, sport, plan, scene || chooseScene()],
  );
  return rows[0];
}

const workoutStatus = row => ({
  id: row.id, status: row.status, changed: row.changed.getTime(), elapsedMs: Number(row.elapsed_ms),
});

// Every action answers with what changed, so the client never has to refetch
// the whole state to learn the new `changed` stamp or scene.
export async function changeWorkout(athlete, input) {
  await init();
  if (!input || typeof input !== "object") throw problem(400, "Unknown workout action.");
  if (input.action === "reset_chat") {
    return transaction(async (c) => {
      await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [athlete]);
      const { rows } = await c.query(
        "INSERT INTO david_chat_reset(athlete, at) VALUES($1, clock_timestamp()) ON CONFLICT(athlete) DO UPDATE SET at=excluded.at RETURNING at",
        [athlete],
      );
      return { saved: true, resetAt: rows[0].at.getTime() };
    });
  }
  const id = input.action === "scene" && input.id == null ? null : uuid(input.id);
  return transaction(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [athlete]);
    if (input.action === "scene") {
      if (input.scene !== "shuffle" && !Object.hasOwn(sceneTitles, input.scene)) throw problem(400, "Choose a scene from the library.");
      const result = await setWorkoutScene(c, athlete, id, input.scene);
      const sceneId = result.workoutScene?.id ?? result.nextScene;
      return { saved: true, scene: sceneId ? { id: sceneId, title: sceneTitles[sceneId] } : null };
    }
    if (input.action === "start") {
      if (!["run", "ride"].includes(input.sport))
        throw problem(400, "Choose a run or ride.");
      const prev = await c.query(
        "SELECT id,sport,status,changed,elapsed_ms FROM david_workouts WHERE athlete=$1 AND (id=$2 OR status<>'finished')",
        [athlete, id],
      );
      const replay = prev.rows.find((r) => r.id === id);
      if (replay) return { saved: true, workout: { ...workoutStatus(replay), sport: replay.sport } };
      if (prev.rowCount) throw problem(409, "A workout is already open.");
      const row = await insertWorkout(c, athlete, id, input.sport, await planFor(c, athlete, input.chatStartedAt));
      return { saved: true, workout: { ...workoutStatus(row), sport: row.sport } };
    }
    const result = await c.query(
      "SELECT * FROM david_workouts WHERE athlete=$1 AND id=$2 FOR UPDATE",
      [athlete, id],
    );
    const w = result.rows[0];
    if (!w) throw problem(404, "Workout not found.");
    if (input.action === "samples") {
      if (!Array.isArray(input.points) || input.points.length > 250)
        throw problem(400, "Invalid sample batch.");
      // Core Location can return a cached fix when recording starts. Delayed
      // uploads can also include a fix captured just after the workout ended.
      const pts = input.points.map(validatedPoint).filter(p => p &&
        p.at.getTime() >= w.started.getTime() - 5000 &&
        (w.status !== "finished" || p.at.getTime() <= w.changed.getTime() + 1000)
      );
      const counts = { saved: true, accepted: pts.length, rejected: input.points.length - pts.length };
      if (!pts.length) return counts;
      const inserted = await c.query(
        `INSERT INTO david_samples(athlete,workout,id,at,hr,lat,lon,speed,accuracy,segment)
        SELECT $1,$2,p.* FROM jsonb_to_recordset($3::jsonb) AS p(id uuid,at timestamptz,hr int,lat float8,lon float8,speed real,accuracy real,segment text)
        ON CONFLICT DO NOTHING`,
        [athlete, id, JSON.stringify(pts)],
      );
      if (w.status === "finished" && inserted.rowCount)
        await updateRecordedDistance(c, w);
      return counts;
    }
    const next = { pause: "paused", resume: "active", finish: "finished" }[
      input.action
    ];
    if (!next) throw problem(400, "Unknown workout action.");
    if (w.status === next) return { saved: true, workout: workoutStatus(w) };
    if (w.status === "finished")
      throw problem(409, "Workout already finished.");
    if (input.expectedChanged !== w.changed.getTime())
      throw problem(409, "Workout changed. Refresh and retry.");
    if (next === "finished") {
      await updateRecordedDistance(c, w);
    }
    const { rows } = await c.query(
      `UPDATE david_workouts SET status=$3, changed=clock_timestamp(),
      elapsed_ms=elapsed_ms+CASE WHEN status='active' THEN greatest(0,extract(epoch from (clock_timestamp()-changed))*1000)::bigint ELSE 0 END
      WHERE athlete=$1 AND id=$2 RETURNING id,status,changed,elapsed_ms`,
      [athlete, id, next],
    );
    return { saved: true, workout: workoutStatus(rows[0]) };
  });
}
export async function chartCatalog(athlete) {
  await init();
  const result = await pool.query(
    `SELECT id,at,answer->'chart'->>'title' AS title,answer->'chart'->>'metric' AS metric
     FROM david_turns WHERE athlete=$1 AND answer->'chart'->>'svg' IS NOT NULL
     ORDER BY at DESC LIMIT 24`, [athlete]);
  return result.rows;
}

// The coach only sees its own conversation in the current chat, so switching
// coaches never leaks the previous coach's turns.
export async function chatHistory(athlete, coachId, since = null, limit = 6) {
  await init();
  const { rows } = await pool.query(
    `SELECT at,message,jsonb_build_object('reply',answer->'reply','offeredSport',answer->'offeredSport') AS answer
     FROM david_turns WHERE athlete=$1 AND answer->>'coachId'=$2
     AND at >= coalesce((SELECT at FROM david_chat_reset WHERE athlete=$1), '-infinity'::timestamptz)
     AND ($3::double precision IS NULL OR at >= to_timestamp($3::double precision / 1000))
     ORDER BY at DESC LIMIT $4`,
    [athlete, coachId, Number.isFinite(since) ? since : null, limit],
  );
  return rows.reverse();
}

export async function cachedTurn(athlete, id) {
  await init();
  return (
    await pool.query(
      "SELECT answer FROM david_turns WHERE athlete=$1 AND id=$2",
      [athlete, uuid(id)],
    )
  ).rows[0]?.answer;
}
export async function saveTurn(athlete, id, message, answer, workout, startSport = null, sceneRequest = null, chatStartedAt = null) {
  const insert = (c, linkedWorkout) => c.query(
    "INSERT INTO david_turns(athlete,id,message,answer,workout_id) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING",
    [athlete, id, message, answer, linkedWorkout],
  );
  const starting = ["run", "ride"].includes(startSport);
  const changingScene = sceneRequest === "shuffle" || Object.hasOwn(sceneTitles, sceneRequest);
  if (!starting && !changingScene) {
    const inserted = await insert(pool, workout);
    return inserted.rowCount ? answer : cachedTurn(athlete, id);
  }
  return transaction(async c => {
    await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [athlete]);
    const prior = await c.query("SELECT answer FROM david_turns WHERE athlete=$1 AND id=$2", [athlete, id]);
    if (prior.rowCount) return prior.rows[0].answer;
    if (!starting) {
      Object.assign(answer, await setWorkoutScene(c, athlete, workout, sceneRequest));
      await insert(c, workout);
      return answer;
    }
    const open = await c.query("SELECT id,sport,changed,status,scene FROM david_workouts WHERE athlete=$1 AND status<>'finished'", [athlete]);
    const row = open.rows[0] || await insertWorkout(c, athlete, id, startSport,
      answer.planMinutes ? planFromAnswer(answer) : await planFor(c, athlete, chatStartedAt));
    if (changingScene) Object.assign(answer, await setWorkoutScene(c, athlete, row.id, sceneRequest));
    if (row.status === "active") answer.startedWorkout = { id:row.id, sport:row.sport, changed:row.changed.getTime() };
    await insert(c, row.id);
    return answer;
  });
}

export async function saveChart(athlete, id, chart) {
  const updated = await pool.query(
    "UPDATE david_turns SET answer=jsonb_set(answer,'{chart}',$3::jsonb) WHERE athlete=$1 AND id=$2::uuid AND answer->'chart'->>'illustrationTurnId'=($2::uuid)::text",
    [athlete, id, JSON.stringify(chart)],
  );
  return updated.rowCount ? chart : (await cachedTurn(athlete, id))?.chart;
}

export async function savedPersonas(athlete) {
  await init();
  return (await pool.query("SELECT profile FROM david_personas WHERE athlete=$1 ORDER BY created_at", [athlete])).rows.map(row => row.profile);
}
export async function personaPortrait(athlete, id) {
  await init();
  return (await pool.query("SELECT mime,portrait FROM david_personas WHERE athlete=$1 AND id=$2", [athlete,id])).rows[0];
}
export async function storePersona(athlete, profile, image, limit) {
  await init();
  await transaction(async c => {
    await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [athlete]);
    const {rows} = await c.query("SELECT count(*)::int AS n, bool_or(id=$2) AS stored FROM david_personas WHERE athlete=$1", [athlete, profile.id]);
    // A retried request stores its coach once.
    if (rows[0].stored) return;
    if (rows[0].n >= limit) throw problem(429, "Your coach roster is full.");
    await c.query("INSERT INTO david_personas(athlete,id,profile,mime,portrait) VALUES($1,$2,$3,$4,$5)", [athlete,profile.id,profile,image.mime,image.bytes]);
  });
}
