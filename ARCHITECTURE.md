# David: system architecture

David is a voice-first running coach built for Big Berlin Hack. A runner talks to one of several coach characters, agrees a plan, records a run or ride with phone GPS and a heart-rate strap, and asks questions that are answered from the recorded data, sometimes with a chart.

This document describes what the code does today. The binding API contract for the V3 work is [`docs/v3-sync-contract.md`](docs/v3-sync-contract.md); the deviations from it are listed at the end.

## Components

| Layer | Files | Role |
| --- | --- | --- |
| Web client | `public/coach.{html,css,js}`, `public/voice.js`, `public/workout.js`, `public/api.js` | Chat, coach picker and creator, workout screen, charts. All API calls go through `window.davidApi.request`. |
| iOS host | `ios/David/*.swift` | WKWebView around the web client, plus Core Location, Core Bluetooth heart rate (service `180D`), MapKit directions and native voice. |
| HTTP entry points | `serve.mjs` (production, Express), `dev.mjs` (local and paired-phone dev), `api/*.js` (handlers shared with the legacy Vercel deploy) | Auth, origin checks, rate limits, body limits, routing. |
| Coaching turn | `server/coach.mjs` | Builds the prompt from the athlete's stored data, calls the text model, turns its structured answer into the turn response, starts workouts and changes scenes. |
| Coaches | `server/coaches.mjs` | Built-in roster, custom coach creation jobs, coach lookup. |
| Storage | `server/workouts.mjs` | Postgres schema and every query: turns, workouts, samples, personas, scenes. |
| Charts | `server/ride-chart.mjs`, `server/chart-library.mjs`, `server/espresso.mjs` | Deterministic SVG charts from recorded data and plans, optional generated illustration, SVG sanitizer. |
| Scenes | `server/workout-scenes.mjs`, `server/scene-art.mjs` | Workout scene catalog ("plain", "kebab", "club") and cached scene pictograms. |
| Voice | `server/gradium.mjs` | Voice styles, text-to-speech, short-lived streaming tokens. |
| Auth and hardening | `server/beta-auth.mjs`, `server/security.mjs` | Invitation-code cookie, same-origin checks, rate limits, security headers. |

## Runtime and deploy

- Production runs `node serve.mjs` in the Docker image (Node 24) on one Fly machine (`fly.toml`). It needs `DATABASE_URL` and `BETA_CODE_HASHES`.
- Local development runs `node dev.mjs` (Node 22 or later) against a dedicated Postgres database. `dev.mjs --phone` serves paired HTTPS for the Debug iOS build.
- `vercel.json` and the `api/*.js` default exports still serve older TestFlight builds that point at the Vercel origin.

## HTTP API

Every error is JSON `{ "error": "<short sentence>" }` with no vendor or model names. Handlers keep the status and message of errors below 500 and replace anything else with one generic sentence.

| Route | Method | Request | Response |
| --- | --- | --- | --- |
| `/api/access` | GET, POST | form `code` | Sign-in page, or a 303 that sets the beta cookie. |
| `/api/coaches` | GET | none | `{ coaches: Coach[], voiceStyles }`. Built-in coaches carry `cutout` (`assets/coaches/<id>-cutout.png`) and `motion` (`true` for david, nia, luca, mei). Custom coaches have `motion: false` and no `cutout`. |
| `/api/coaches?portrait=<id>` | GET | none | The custom coach's figure image. |
| `/api/coaches?job=<coachId>` | GET | none | `{ status: "sculpting" }`, `{ status: "ready", coach }` or `{ status: "failed", error }`. |
| `/api/coaches/custom` (alias `/api/custom-coach`) | POST | `{ requestId, name, vibe, appearance?, voiceStyle?, photo?: { mimeType, data } }`, body up to 8 MB | **202** `{ coachId, status }`. See "Custom coaches". |
| `/api/turn` | POST | `{ coach, text \| audio, turnId?, live?, selectedSport?, chatStartedAt?, deferIllustration? }` | A turn answer (below). Also `{ action: "illustrate", turnId }` and `{ action: "scene_art", scene }`. |
| `/api/tts` | POST | `{ text, coach (id), voiceId?, style?, format? }` | Audio (`wav` by default). |
| `/api/voice-token` | POST | none | `{ token }` for the client's streaming speech recognition. |
| `/api/workout` | GET | none | Athlete state (below). |
| `/api/workout` | POST | `{ action, ... }` | See "Workouts". |
| `/api/telemetry` | any | none | 410. The simulated telemetry endpoint is retired. |

### Turn answer

```
{ turnId, reply, transcript, planMinutes, planSteps, planGroups|null, reaction, reactionClip|null,
  coachId, coachName, voiceId, voiceStyle, routeRequested, chart|null,
  offeredSport?, startedWorkout?, workoutScene?, nextScene? }
```

- The coach is resolved by id: a built-in coach, a legacy alias (`steady` → luca, `spark` → nia, `sarge` → gavid, `lab` → mei) or one of the athlete's own coaches. Anything else is a 400, "That coach isn't available any more."
- History sent to the model is the last six turns with **the same coach** at or after `chatStartedAt` (all of that coach's recent turns when it is missing).
- Readouts ("what's my heart rate?"), scene commands and replays of a stored `turnId` return the same shape as a model answer. A readout carries a pending `offeredSport` forward so a following "start" still starts the offered workout.
- `reply` is at most 600 characters (prompt rule plus a server cap that ends on a sentence), below the 1200-character speech limit.
- `chart` is chosen by the model's `visual.metric`: `hr_comparison` (heart rate, bpm), `pace_trend` (speed in km/h; the stored id stays), `weekly_distance` (km per Berlin calendar day, last 7 days) or `session_plan`. An unknown metric, an unknown saved chart id, or a metric without recorded data gives `chart: null`, and sentences pointing at a chart are removed from the reply.
- `startedWorkout` is `{ id, sport, changed }` when the turn started recording.

### Charts

```
{ metric, title, subtitle, unit?, svg, plot: { left, right, top, bottom }, illustration|null, source,
  totalSeconds?, phases?: [{ seconds, effort }], color?, parentTurnId?, illustrationTurnId?, series? }
```

- `plot` is the data area in the SVG's viewBox units. Recorded charts use viewBox `0 0 320 126` with plot `{42, 287, 21, 94}`; plan charts use `0 0 320 84` with plot `{8, 312, 12, 62}`. A playhead at fraction `t` of a plan sits at `plot.left + t·(plot.right − plot.left)`.
- Plan charts list every phase with its `effort` (`easy`, `steady`, `hard`), so clients don't read bar heights.
- `series` holds up to 12 measured points in display units when an illustration may be requested later. The internal illustration prompt is never stored or returned.
- Charts stored by older builds are normalized on the way out (no `artPrompt`, `plot` added).

### Workouts

All timestamps are epoch milliseconds. Speeds in data are metres per second; every text, readout and chart shows km/h with one decimal.

| Action | Request | Response |
| --- | --- | --- |
| `start` | `{ id, sport: "run"\|"ride", chatStartedAt? }` | `{ saved, workout: { id, status, changed, elapsedMs, sport } }` (a replay returns the same workout) |
| `samples` | `{ id, points: [{ id, segment, at, hr?, lat?, lon?, accuracy?, speed? }] }` (≤ 250) | `{ saved, accepted, rejected }`. Invalid points and points outside the workout window are dropped individually. |
| `pause`, `resume`, `finish` | `{ id, expectedChanged }` | `{ saved, workout: { id, status, changed, elapsedMs } }` |
| `scene` | `{ id \| null, scene }` | `{ saved, scene: { id, title } \| null }` (`null` after a shuffle with no open workout) |

`GET /api/workout` returns `{ weekly, plan, planChart, turns, workout, workoutHistory, recent, sceneCatalog, nextScene, ... }`. `turns[]` (last 12) is `{ at, workout_id, message, answer }` with `at` in epoch ms and the full answer including `coachId`, so the client can restore only the current coach's turns from the current chat. `workoutHistory[]` is `{ sport, started, elapsedSeconds, distanceM, avgHr, peakHr }`. A saved plan is only used (in state, by the coach, and when a workout starts) if it was set in the last 12 hours or in the current chat.

### Custom coaches

1. `POST /api/coaches/custom` validates the request and answers 202 at once. The coach id is derived from the athlete and `requestId`, so the same request always returns the same `coachId` and never stores a second coach, even after a restart. A repeat returns the job's current status; a failed job is retried.
2. The figure is generated in the background by the image model. The David figure is always the style reference; an optional `photo` is added as the subject reference.
3. `GET /api/coaches?job=<coachId>` reports progress. Pending jobs live in memory on the single server machine; the finished coach is stored in `david_personas`. A job lost to a restart reports `failed`, and posting the same request again restarts it.
4. Limits: 20 custom coaches per athlete, 2 sculpts in progress per athlete, 6 per server.

## Persistence (Postgres)

`server/workouts.mjs` creates the tables on first use.

| Table | Contents |
| --- | --- |
| `david_turns` | One row per coach turn: athlete, turn id, time, message, the full answer JSON (including `coachId`, plan and chart snapshot), linked workout. |
| `david_workouts` | Athlete workouts with sport, status, start, last change, elapsed ms, distance, plan snapshot and scene. One open workout per athlete. |
| `david_samples` | Timestamped GPS and heart-rate samples per workout, idempotent on sample id. |
| `david_personas` | Custom coaches: profile JSON and figure image. |
| `david_next_scene` | Scene preference for the next workout. |
| `david_scene_art` | Cached scene pictograms, shared by all athletes. |

The athlete id is a SHA-256 of the invitation code. In memory only: rate-limit buckets and pending custom-coach jobs.

## Voice

- Replies are spoken through `POST /api/tts` with the coach's voice style. A custom coach speaks with the voice stored on its profile.
- Live listening runs in the client: `public/voice.js` opens the provider's streaming recognition socket with a token from `/api/voice-token` and ends a turn on the provider's inactivity signal. That audio never reaches the David server.
- A recorded turn (`audio` in `/api/turn`) is transcribed by the text model in the same call that answers it.

## Environment variables

| Variable | Needed | Used by |
| --- | --- | --- |
| `DATABASE_URL` | Always | `server/workouts.mjs` |
| `BETA_CODE_HASHES` | Production | `server/beta-auth.mjs` (comma-separated SHA-256 digests of invitation codes) |
| `GEMINI_API_KEY` | For coaching and custom coaches | `server/coach.mjs`, `server/coaches.mjs` |
| `GEMINI_COACH_MODEL` | Optional | Overrides the coaching model (default `gemini-3.1-flash-lite`) |
| `GRADIUM_API_KEY` | For voice | `server/gradium.mjs` |
| `F13_API_KEY` (or `ESPRESSO_API_KEY`), `F13_BASE_URL` | Optional | `server/espresso.mjs` chart illustrations and scene pictograms |
| `PORT` | Optional | `serve.mjs` (8080), `dev.mjs` (4173) |
| `DAVID_TEST_DATABASE_URL` | Tests | `tests/*.mjs` |

## Not built

- No Strava or other training-history import. There is no baseline; the coach is told so and the UI hides baseline elements.
- No recovery metric (removed until there is data for it).
- Heart rate comes from the iOS host's Core Bluetooth connection. The web client has no Web Bluetooth path.

## Deviations from `docs/v3-sync-contract.md`

- Turn answers may also carry `offeredSport` (the pending start offer), which the contract does not list.
- Recorded charts add `unit` and, when an illustration can follow, `series`.
- `POST /api/coaches/custom` returns 202 with the job's *current* status for a repeated `requestId` (`sculpting`, `ready` or, after a retry is started, `sculpting` again), not always `sculpting`.
- `GET /api/coaches?job=` for an unknown or lost job returns 200 `{ status: "failed", error }` rather than a 404, so the client has one failure path.
- `scene` returns `scene: null` after a shuffle with no open workout (there is no scene to name yet). `start` also returns the workout record.
- `chart.summary` was never produced by the server, so there was nothing to remove.
- Agreed with P2 after the contract was written: `cutout` is `assets/coaches/<id>-cutout.png` (not `assets/v3/`), and only for david, nia, luca, mei and gavid. Generated coaches have no alpha cutout, so they omit `cutout` and the UI uses `figure`.
- Agreed with P2: `GET /api/workout` `turns[]` entries carry `at` (epoch ms) and `answer.coachId`.
