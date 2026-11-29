# Browser end-to-end checks

`app.e2e.mjs` drives the real app in headless Chromium (Playwright) against running servers. It is not part of `node --test tests/*.mjs`; run it on purpose before a demo or after a merge. Anything not configured is skipped, never failed.

## What it covers

| Block (`DAVID_E2E_ONLY`) | Checks |
| --- | --- |
| `signin` | Root redirect, wrong and junk codes, a real `<form>` post (regression for `Origin: null`), signed-in shortcut, opening from a link on another page, a forged cross-site post (403), 401 JSON on every API route, cookie cleared or tampered mid-session lands on the sign-in form. Prod-like server only. |
| `chat` | First-run onboarding (Escape can't skip it, shows once), whitespace never sends, rapid Enter/click sends once, thinking indicator, ten varied turns (German, emoji, very long, HTML, chart, plan, "start the run"), chart sizes, no horizontal scroll, reload restores the thread. The full script runs on prod mobile and dev desktop; the others send the chart and plan turns. |
| `coaches` | Every preset coach in the picker, greeting and placeholder, voice preview (`/api/tts` 200), history isolation (tell David a name, ask Nia), unknown coach 400, legacy alias. |
| `workouts` | Start, reload during a workout, realistic GPS and heart-rate samples, clock-skewed and invalid samples dropped one by one, live pace/HR/distance, pause/resume (clock stops), collapse to the banner, two-tap end, finish stats, history and weekly km in the profile, a weekly chart; a ride with km/h, two tabs with a stale pause, no second open workout. |
| `custom` | Validation messages, job and portrait probes; creating a coach without and with a photo, polling to the reveal, the new coach's voice and a turn with it, one request per double tap, the same requestId answers the same coach. Generation costs money, so it runs on prod mobile (2) and dev desktop (1) unless `DAVID_E2E_SCULPT=all`. |
| `errors` | A server with broken vendor keys: turn, voice token, TTS, preview and sculpt fail with plain words and the app stays usable; a real 429 after 20 turns a minute. In the page: offline and back, a 429 with Retry-After, an HTML 502 from a proxy. |
| `security` | Security headers and CSP, no-store on the API, path probes, no key patterns in the served page, scripts and styles. |

Every test also fails on console errors or warnings from the app (network errors the test caused on purpose are allowed per test).

## Run it

You need Node 22+, Postgres, the servers below, and a folder where `npm i playwright && npx playwright install chromium` has been run (`DAVID_E2E_HARNESS`).

1. A throwaway invitation code: `CODE=$(openssl rand -hex 16)`, and its digest `printf %s $CODE | shasum -a 256`.
2. The prod-like server: `DATABASE_URL=postgres://… BETA_CODE_HASHES=<digest> PORT=4185 node serve.mjs`, plus the provider keys in the environment.
3. A TLS terminator in front of it (the `__Host-` cookie needs HTTPS): any proxy on `https://localhost:4186` that forwards to `127.0.0.1:4185` and keeps the `Host` header, with a self-signed certificate (`openssl req -x509 -newkey rsa:2048 -nodes -subj /CN=localhost -days 1 -keyout key.pem -out cert.pem`). The browser runs with `ignoreHTTPSErrors`.
4. Optional, for `errors`: a second `serve.mjs` with `GEMINI_API_KEY=bad GRADIUM_API_KEY=bad F13_API_KEY=bad` behind its own terminator (for example 4189 → 4188).
5. Optional: `PORT=4187 node dev.mjs` for the no-sign-in dev server.

```sh
DAVID_E2E_HARNESS=/path/to/playwright-folder \
DAVID_E2E_PROD_URL=https://localhost:4186 \
DAVID_E2E_BAD_URL=https://localhost:4188 \
DAVID_E2E_DEV_URL=http://localhost:4187 \
DAVID_E2E_CODE=$CODE \
node --test-reporter=spec tests/e2e/app.e2e.mjs
```

| Variable | Meaning |
| --- | --- |
| `DAVID_E2E_ONLY` | Comma-separated blocks from the table above. |
| `DAVID_E2E_VIEWPORTS` | `mobile` (390×844), `desktop` (1440×900) or both (default). |
| `DAVID_E2E_FULL_CHAT=all` | Run the full chat script on every server and size. |
| `DAVID_E2E_SCULPT=all` | Create coaches on every server and size (paid image calls). |
| `DAVID_E2E_SHOTS` | Screenshot folder (default `.local/e2e-shots`); `findings.json` there lists soft findings. |
| `DAVID_E2E_VERBOSE=1` | Print each message, reply and failing API call. |


## Voice test (`voice.e2e.mjs`)

`voice.e2e.mjs` drives `coach.html` in headless Chromium with a fake microphone
against a running dev server, using the real recognizer, coach and speech. It
checks the hands-free loop (live recognition and the recorder fallback), mute,
End releasing the microphone, a denied permission, connection drops, silence,
long utterances, a coach switch, a hidden page, double taps and a speech failure.
It also prints latency from the end of the runner's speech to the first reply audio.

It is not part of `node --test tests/*.mjs`, and it skips when its variables are missing.

### Harness

A folder with Playwright and the voice samples:

```
harness/
  node_modules/playwright      # npm i playwright && npx playwright install chromium
  voice/how-many-kilometers-did-i-run-this-week.wav
  voice/is-my-heart-rate-higher-than-normal.wav
  voice/plan-a-thirty-minute-easy-run-for-me.wav
  voice/start-the-run.wav
```

Make the samples on macOS with `say -o <name>.wav --data-format=LEI16@48000 "<text>"`.
The test generates its other sounds (a click, a long utterance, a padded file for
Chromium's own capture device) in a temporary folder.

### Run

```
DATABASE_URL=postgres://david@localhost:5433/david_dev PORT=4183 node dev.mjs &
VOICE_E2E_HARNESS=/path/to/harness VOICE_E2E_BASE_URL=http://localhost:4183 \
  node --test --test-reporter=spec tests/e2e/voice.e2e.mjs
```

The dev server needs a real speech key in `.env`. The full run takes about six minutes.

- `VOICE_E2E_ONLY=<regex>` runs only matching tests, for example `live loop`, `recorder`, `drop`.
- `VOICE_E2E_TURNS=<n>` sets the number of live turns (default 6).

The last line, `VOICE_E2E_REPORT [...]`, is a JSON summary of turns and latencies.
