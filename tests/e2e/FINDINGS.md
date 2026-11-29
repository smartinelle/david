# QA findings (V3 sync, live demo hardening)

Found by `tests/e2e/app.e2e.mjs` and manual runs against a local prod-like server (`serve.mjs` behind a TLS terminator) and `dev.mjs`, at 390×844 and 1440×900, Chromium headless. Backend findings are fixed on the QA branch; UI and VOICE findings are for their owners. Screenshot paths are on the QA machine's scratch disk and only illustrative.

Severity: **P0** breaks the demo, **P1** visible to a jury member, **P2** rough edge, **P3** polish.

## Open: VOICE

### V1 (P1, VOICE) The voice service synthesises only two requests at a time; a third fails at once
- **Where:** `server/gradium.mjs:220` (`synthesizeSpeech`), `api/tts.js:24-37`.
- **Repro:** with the dev server up, fire 3 concurrent `POST /api/tts` (`{text, coach:"david"}`): two answer 200 after ~4 s, the third answers 502 after ~0.4 s, every time (`node tts-probe.mjs 3`). In the browser: type 8-10 messages in a row; 1-2 replies show no audio and the server logs `Voice synthesis failed` (502).
- **Expected:** a third request waits for a free slot (a small FIFO semaphore around the upstream fetch, max 2 in flight per process, wait up to ~8 s), so a jury of several people all hear their replies.
- **Actual:** it fails, and with several testers at once most voice replies would fail. The server cap (`server/security.mjs` `tts.globalConcurrent: 12`) can't help because the handler can't wait; the queue has to live in `synthesizeSpeech` (or `api/tts.js`).

### V2 (P1, VOICE) A cancelled reply's synthesis keeps running and keeps its slot
- **Where:** `public/voice.js:107-123` (`stop()` aborts the fetch), `api/tts.js:24-37`, `server/gradium.mjs:220` (fetch uses only `AbortSignal.timeout(20000)`).
- **Repro:** type three messages quickly. Each new reply calls `player.speak`, which aborts the previous `/api/tts` fetch, but the server finishes the aborted synthesis and holds the athlete's tts slot (2 per athlete) and an upstream slot until it does.
- **Expected:** `api/tts.js` passes an AbortSignal tied to `req.on("close")` into `synthesizeSpeech`, which combines it with the timeout (`AbortSignal.any`), so the upstream call stops too.
- **Actual:** with replies 3.3 s apart (e2e full chat run, 10:05), replies 5 and 6 showed "David needs a moment. Try again in 2 s." under a good text reply (`429 POST /api/tts`).
- **Partly fixed on the QA branch:** `server/security.mjs` `enforceLimit` now releases the slot on the response's `close`, so our own 429 goes away (verified in the e2e chat run at 10:15: no 429s left, only upstream 502s from V1; it relies on the edge proxy closing the upstream request when the browser cancels, which a local proxy must also do). The upstream call still runs to the end and holds one of the voice service's two slots (V1), so the abort still matters.

### V3 (P2, VOICE) A failed spoken reply shows up as a chat error under a good text reply
- **Where:** `public/voice.js:231` (`onError?.(voiceIsApiError(error) ? error.message : ...)`), wired to `showError` at `public/coach.js:125`.
- **Repro:** any `/api/tts` 429/502 after a successful turn (see V1/V2).
- **Expected:** the text reply stands; at most a quiet "Voice unavailable for that reply" or nothing. Rate-limit/busy messages from `/api/tts` should not appear in `#coach-error`.
- **Actual:** "David needs a moment. Try again in 2 s." or "David couldn't speak that. Try again." appears below the coach's answer, which reads as if the answer failed.

## Open: UI

Checked: sign-in page, onboarding, home, picker, profile, chat cards, live run/ride, finish, create-coach sheet at 390×844 and in the 1440×900 phone frame. Chart cards shrinking in a long thread was fixed by the lead in `eded5eb`.

### U1 (P3, UI) No way to start a new chat with the same coach
- **Where:** `public/coach.js:634` `freshChat()` is only called from `chooseCoach()` (`public/coach.js:687`) when the coach changes.
- **Repro:** chat with David for a while, want a clean thread for the next juror: the only way is to switch to another coach and back.
- **Expected:** a "New chat" control (for example in the profile sheet or the nav) that calls `freshChat()`.
- **Actual:** the thread keeps growing; the next tester sees the previous tester's conversation after a reload.

### U2 (P3, UI) The finish screen fades in after the mode switch
- **Where:** `#view-finish` (`public/coach.html`), `setMode("finish")` at `public/coach.js` `setMode`.
- **Repro:** end a run; a screenshot right after `data-mode="finish"` shows the title but no stats and no Done button for a moment (`finish-run-prod-mobile.png`). The stats are in the DOM and appear shortly after.
- **Expected/Actual:** fine for people; noted only because the stats are not visible in the first frame.

## Fixed on the QA branch (backend)

- **P1, fixed** `server/workouts.mjs:123` a reload restored only the last 12 turns of any coach, so a demo chat longer than 12 messages (or one where the runner tried another coach) lost its start. Now 40 (`tests/restore.test.mjs`).
- **P1, partly fixed** `server/security.mjs` `enforceLimit` held a voice slot until a cancelled synthesis finished; it now frees it when the browser closes the request (see V2; `tests/limits.test.mjs`).
- **P3, fixed** `dev.mjs` custom-coach route validated after the limit, like the production route did.

- **P1, fixed** `api/custom-coach.js` counted every request, including validation errors, toward the 5 sculpts per 10 minutes, so a few form mistakes locked a runner out with a 429. Validation now runs before the limit (`tests/limits.test.mjs`).
- **P1, fixed** `public/workout.js` `action()`: pausing/resuming/ending from a stale tab (or after the phone changed the workout) showed "Workout changed. Refresh and retry." Now it refreshes and retries once, skips actions that are already done, and opens an already-running workout instead of erroring.
- **P1, fixed** `server/ride-chart.mjs` weekly distance chart: "0"/"0" y axis on an empty week, "1 … 7 day" x labels, subtitle repeating the footer; workout charts showed "-0.1 … 0.0 min". Now weekday labels (today last), y axis 0 to a round number ≥ 1 km, "12.4 km this week", m:ss time labels never negative (`tests/charts.test.mjs`).
- **P2, fixed** `server/security.mjs` + `api/turn.js`: chart illustration requests used the runner's `turn` slots (2 in flight), so a slow drawing could block the next message with "David is still on your last request". They have their own `illustrate` bucket now (`tests/limits.test.mjs`).
- **P2, fixed** `api/access.js:34` signed-in runners opening David from a link in chat or mail saw the sign-in form again (`SameSite=Strict` cookie not sent on cross-site navigation). Now `SameSite=Lax`; every API route still checks the origin (`tests/production-server.test.mjs`).
- **P3, fixed** `server/scene-art.mjs:25` read `public/...` relative to the working directory (ENOENT when started elsewhere).
- **P3, fixed** `scripts/security-check.mjs` expected the old referrer policy, a 413 from the retired telemetry route and zero npm dependencies; it now passes (20/20) and its oversize custom-coach probe can never start a real generation.
