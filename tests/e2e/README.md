# Voice end-to-end test

`voice.e2e.mjs` drives `coach.html` in headless Chromium with a fake microphone
against a running dev server, using the real recognizer, coach and speech. It
checks the hands-free loop (live recognition and the recorder fallback), mute,
End releasing the microphone, a denied permission, connection drops, silence,
long utterances, a coach switch, a hidden page, double taps and a speech failure.
It also prints latency from the end of the runner's speech to the first reply audio.

It is not part of `node --test tests/*.mjs`, and it skips when its variables are missing.

## Harness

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

## Run

```
DATABASE_URL=postgres://david@localhost:5433/david_dev PORT=4183 node dev.mjs &
VOICE_E2E_HARNESS=/path/to/harness VOICE_E2E_BASE_URL=http://localhost:4183 \
  node --test --test-reporter=spec tests/e2e/voice.e2e.mjs
```

The dev server needs a real speech key in `.env`. The full run takes about six minutes.

- `VOICE_E2E_ONLY=<regex>` runs only matching tests, for example `live loop`, `recorder`, `drop`.
- `VOICE_E2E_TURNS=<n>` sets the number of live turns (default 6).

The last line, `VOICE_E2E_REPORT [...]`, is a JSON summary of turns and latencies.
