# V3 sync: shared contract for the three fix branches

Three agents work in parallel on separate branches cut from `feat/v3-sync`. They merge back together, so each one stays inside its own files and codes against this contract rather than against each other's unfinished work.

## File ownership

| Branch | Owns (may edit freely) | May touch minimally | Must not edit |
| --- | --- | --- | --- |
| **P0: robustness, auth, infra, native** | `server/security.mjs`, `server/beta-auth.mjs`, `fly.toml`, `api/voice-token.js`, `api/workout.js`, `api/coaches.js`, `api/telemetry.js`, `public/voice.js`, `public/voice-pcm.js`, `public/workout.js`, `ios/David/*.swift`, `dev.mjs`, `serve.mjs`, `README.md` (setup and deploy sections) | the auth/401 lines at the top of `api/turn.js`, `api/tts.js`, `api/custom-coach.js` | `public/coach.{html,css,js}`, `server/coach.mjs`, `server/workouts.mjs` |
| **P1: backend contract and data** | `server/coach.mjs`, `server/coaches.mjs`, `server/workouts.mjs`, `server/gradium.mjs`, `server/espresso.mjs`, `server/ride-chart.mjs`, `server/chart-library.mjs`, `server/telemetry.mjs`, `server/scene-art.mjs`, `server/workout-scenes.mjs`, `api/turn.js`, `api/tts.js`, `api/custom-coach.js`, `tests/*`, `ARCHITECTURE.md`, `BACKEND-PLAN.md`, legacy `public/index.html`, `public/app.js`, `public/styles.css` and their legacy assets | | `public/coach.{html,css,js}`, `public/voice.js`, `public/workout.js`, `server/security.mjs` |
| **P2: V3 UI** | `public/coach.html`, `public/coach.css`, `public/coach.js`, `public/coach-motion.js`, `public/workout-worlds.js`, `public/track-map.js`, `public/session-timeline.js`, new files under `public/assets/v3/`, the HTML/CSS template inside `api/access.js` (markup and copy only) | | everything under `server/`, `public/voice.js`, `public/workout.js`, `public/api.js` |

`public/api.js` is already written and shared. Nobody rewrites it; propose changes in the final report instead.

## Shared rules

- **No plumbing in user-facing text.** No `F13`, `Espresso`, `Gemini`, `Gradium`, `API`, `demo`, `simulator`, `TestFlight`, build numbers or model names in any string a runner can see: UI copy, `error` messages from the API, native error strings, the sign-in page.
- **No fabricated data.** If the backend has no value (HR baseline, Strava, route names, runner name), the UI hides that element. Never hardcode a stand-in number.
- **Browser calls go through `window.davidApi.request`** (see `public/api.js`). It throws `ApiError` with `.status`, `.code` and a message that is already safe to show. It redirects to `/api/access` on 401.

## API contract after the fix

### Errors (all `/api/*` routes, P0 + P1)
- Every error response is JSON `{ "error": "<short sentence>" }`, never an empty body.
- Not signed in: **401** `{ "error": "Sign in again to keep coaching.", "code": "auth_required" }` on every route, including `voice-token` and `workout` (today 403 with an empty body).
- Wrong origin stays 403, now with a JSON body.
- `POST /api/turn`: errors with a status below 500 keep their status and message in production (today they collapse to 502). 5xx stays generic.

### Rate limits (P0)
- Window and concurrency are keyed by **athlete** (the beta cookie's athlete hash) when signed in, by IP otherwise. One venue Wi-Fi must not share one bucket.
- Keep a server-wide safety cap, but high enough for a jury testing at once (for example 12 concurrent turns).
- Only failed sign-in attempts count toward the `access` limit.

### `POST /api/turn` (P1)
- Request unchanged: `coach` (id), `text` **or** `audio`, `turnId`, `live`, `selectedSport`, `chatStartedAt`, `deferIllustration`.
- History is built only from turns of **the same coach** within the current chat (`chatStartedAt`). The client resets `chatStartedAt` whenever the coach changes.
- Unknown coach id: **400** `{ "error": "That coach isn't available any more." }`. No silent switch to David. The legacy aliases (`steady`, `spark`, `sarge`, `lab`) keep working.
- Every coach answer has the same shape, including readouts and scene commands:
  `{ turnId, reply, transcript, planMinutes, planSteps, planGroups|null, reaction, reactionClip|null, coachId, coachName, voiceId, voiceStyle, routeRequested, chart|null, startedWorkout?, workoutScene?, nextScene? }`
- `reply` is at most 600 characters, so TTS never truncates it.
- `chart` no longer contains `artPrompt` or `summary`. Plan charts keep `phases` and `totalSeconds`. Every chart gets `plot: { left, right, top, bottom }` in SVG viewBox units, so the client never derives geometry from the SVG. The `recovery` metric is removed until there is data for it.

### `POST /api/coaches/custom` (P1 backend, P2 UI)
- Request: `{ requestId: uuid, name (≤40), vibe (≤200, "How should they talk?"), appearance? (≤400), voiceStyle?, photo?: { mimeType: "image/jpeg"|"image/png"|"image/webp", data: base64 ≤ 6 000 000 chars } }`. Body limit 8 MB.
- Response: **202** `{ coachId, status: "sculpting" }` right away. Generation runs in the background, so no request outlives the proxy. The same `requestId` returns the same `coachId` and never creates a duplicate.
- Poll: `GET /api/coaches?job=<coachId>` returns `{ status: "sculpting" }`, `{ status: "ready", coach }` or `{ status: "failed", error }`. The client polls every 2 s for up to 3 minutes.
- When `photo` is sent, it is the subject reference for the figure (photo to figurine). Otherwise the figure is generated from the text.
- `generateClip` is removed from the contract.

### `GET /api/coaches` (P1)
- Unchanged list shape. Each coach also has `cutout` when a transparent full-body cutout exists (`assets/coaches/<id>-cutout.png` for david, nia, luca, mei, gavid; generated coaches omit it and the UI uses `figure`) and `motion: true|false`.

### `GET /api/workout` and `POST /api/workout` (P1)
- All timestamps are epoch milliseconds, including `workoutHistory[].started` and `recent[].started`.
- `turns[]` entries carry `at` (epoch ms) and the stored `answer` with `coachId`, so the UI restores only the current coach's turns from the current chat.
- `workoutHistory[]` entries also carry `avgHr` and `peakHr`.
- `samples`: invalid points are dropped, not the whole batch. Response `{ saved: true, accepted, rejected }`.
- `pause`, `resume`, `finish`: response `{ saved: true, workout: { id, status, changed, elapsedMs } }`.
- `scene`: response `{ saved: true, scene: { id, title } }`.
- The saved plan only attaches to a new workout if it was set in the current chat or the last 12 hours.

### `POST /api/tts` (P0 client, P1 server)
- `coach` is always the coach **id**, never the display name.

### Native bridge (P0 native, P2 caller)
- The page calls `window.davidVoice.setCoach(coachId)` (exported by `public/voice.js`, P0) whenever the coach changes or a new coach is created. It stops any running session (web or native) so the next session starts with the new coach.
- Native error strings are vendor-free.
