# DAVID

DAVID is a voice-first running coach prototype for the Big Berlin Hack. It covers the session from workout planning through live coaching and debrief.

## Run locally

Use Node.js 22 or later and a dedicated Postgres database. Run `npm ci`, then `npm run dev` and open `http://localhost:4173`. David creates its tables on first access.

`npm run dev` reads an ignored `.env` in the repository root (or the shell environment):

| Variable | Needed for |
| --- | --- |
| `DATABASE_URL` | Required. Turns, workouts and the coach list all use Postgres. The dev server exits at startup with instructions when it is missing. |
| `GEMINI_API_KEY` | Coach replies. Without it every turn answers 503. |
| `GRADIUM_API_KEY` | Streaming transcription and coach voices. Without it the browser records whole utterances and speaks no audio. |
| `F13_API_KEY` | Generated visuals. Optional. |
| `PORT` | Dev server port, default 4173. |

The dev server has no beta sign-in. It treats every local request as one athlete and returns the same JSON error shapes as production.

To run a throwaway Postgres inside the repository (Homebrew `postgresql` or any Postgres 14+ on the `PATH`; `.local/` is ignored):

```sh
export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8   # initdb needs a UTF-8 locale
initdb -D .local/pg -U david --auth=trust
pg_ctl -D .local/pg -o "-p 5433 -k /tmp" -l .local/pg.log start
createdb -h localhost -p 5433 -U david david_dev
createdb -h localhost -p 5433 -U david david_test
echo 'DATABASE_URL=postgres://david@localhost:5433/david_dev' >> .env
```

Stop it with `pg_ctl -D .local/pg stop`. To run the tests against the separate test database, run `DAVID_TEST_DATABASE_URL=postgres://david@localhost:5433/david_test node --test tests/*.mjs`.

## Test the workout flow

Open Start session, agree on a plan, then open Map and choose Run or Ride. Start, pause, resume and finish update an athlete-owned workout. The last workout, plan and chat restore after reopening. TestFlight build 2 adds Bluetooth heart-rate pairing, GPS capture, motion classification and a MapKit map. Touch and hold a destination on that map to request walking or cycling directions. The strap feeds the live workout after pairing. The web client can capture foreground GPS where the browser grants location access. Strava is disconnected.

Recorded GPS and HR samples are queued for upload during an active workout. Background capture needs the native build and appropriate iPhone permissions. Voice uses Gradium streaming STT and TTS when configured, Gemini for reasoning, and a device voice fallback. Voice capture ends when the interface is hidden.

Debug builds use `npm run phone:prepare` and `npm run phone` plus the paired certificate included only in the Debug app. TestFlight builds load the hosted backend directly.

## External beta

The TestFlight Release configuration opens the HTTPS origin set by the `DAVID_BACKEND_ORIGIN` Xcode build setting. Build 11 and later use [the Fly origin](https://david-run-coach.fly.dev/). Build 10 and earlier use [the legacy Vercel origin](https://david-run-coach.vercel.app/). For a new host, pass the verified origin and the next build number when archiving the Release scheme. Debug builds continue to use the paired Mac. The Release archive excludes local pairing credentials.

Each invited tester receives a separate random access code. The host stores SHA-256 digests in the sensitive `BETA_CODE_HASHES` variable, as a comma-separated list of hex digests. The login exchanges the code for a secure, HTTP-only cookie. Remove a tester’s digest and redeploy to revoke access. Keep the same database and hashes when changing hosts so existing invitation codes still open the same workout history. Testers sign in again on the new origin.

## Deploy to Fly

`npm start` serves the browser app and the beta API routes from the same origin. The Docker image runs this server behind Fly’s HTTPS proxy. The container needs `DATABASE_URL` and `BETA_CODE_HASHES`. Import the existing provider secrets for Gemini, Gradium, and F13 as well.

`fly.toml` keeps one machine running (`min_machines_running = 1`), so the first request after a quiet period does not wait for a cold start. Fly still stops and starts extra machines on demand.

Rate limits live in `server/security.mjs`. They are keyed per signed-in athlete, or per IP before sign-in, so many testers on one Wi-Fi do not share a limit. Each athlete may have 2 coach replies, 2 chart drawings and 2 voice requests in flight; the server caps the totals at 12 replies, 6 drawings and 12 voice requests. The voice service itself synthesises only two requests at a time per key. Only failed sign-in attempts count toward the sign-in limit (10 per IP per 15 minutes), and a valid code always signs in. The limits are per machine and reset on deploy.

For an initial setup, import the production secrets from a private local file. The app name is set in `fly.toml`. Deploy one machine:

```sh
fly secrets import --stage < /path/to/production-secrets.env
fly deploy --remote-only --ha=false
```

Check `/healthz`, beta sign-in, and a signed-in `/api/workout` response on the new HTTPS origin before archiving TestFlight. If using a custom domain, finish DNS and certificate setup before embedding that domain in the iOS build.

## Working together

Edit the current prototype in `public/coach.html`, `public/coach.css` and `public/coach.js`. The coach API accepts a typed message or an audio recording and returns a Gemini reply and an optional plan update. The orb opens a hands-free session. A pause ends each spoken turn, the device speaks the reply, and the microphone resumes. A second tap ends the session. Recorded metric cards use stored workout data. The experimental David celebration is a prerecorded clip from Gemini.

The [design brief and Gemini concepts](design/README.md) cover the shared interaction rules, athletic personas, reaction poses, and the inline F13 visualization. Generation prompts and scripts live beside their assets.

## Local configuration

Copy `.env.example` to `.env` and set `GEMINI_API_KEY` for coach turns and the design tools. `GEMINI_COACH_MODEL` overrides the default text/audio model. Only the Mac backend accesses the provider key. `GRADIUM_API_KEY` and `F13_API_KEY` enable the voice and visual integrations.

## Partner references

- [Big Berlin Hack tracks](https://hackathons.techeurope.io/events/big-berlin-hack-350-builders-from-all-over-europe) lists Gradium’s real-time voice challenge and F13’s vector graphics challenge.
- [Gradium](https://gradium.ai/llm-info) documents streaming speech-to-text and text-to-speech.
- [F13](https://www.f13.com/) generates editable SVG. The hackathon Espresso reference describes a server-side Chat Completions-compatible endpoint. A generated run card could visualize a session for the debrief.
- [Strava API reference](https://developers.strava.com/docs/reference/#api-Segments-exploreSegments) lists segment discovery as an approved Extended Access Tier feature. KOM alerts are outside this prototype.
