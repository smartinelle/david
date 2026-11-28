# DAVID

DAVID is a voice-first running coach prototype for the Big Berlin Hack. It covers the session from workout planning through live coaching and debrief.

## Run locally

Requires Node.js 20 or newer. There are no package dependencies to install.

```sh
npm run dev
```

Open [the local preview](http://127.0.0.1:4173). Tap the coach’s name to switch personas. Type “I have 20 minutes” to adapt the sample workout, then start the run. Select **David** to see his four-second celebration when you finish. The previous planning dashboard is available at [the earlier prototype](http://127.0.0.1:4173/index.html).

## Working together

Edit the current prototype in `public/coach.html`, `public/coach.css` and `public/coach.js`. The chat replies and telemetry are simulated. The orb demonstrates the single-tap voice interaction. The experimental David celebration is a prerecorded clip from Gemini.

The [design brief and Gemini concepts](design/README.md) cover the shared interaction rules, athletic personas, reaction poses, and the inline F13 visualization. Generation prompts and scripts live beside their assets.

## Local configuration

Copy `.env.example` to `.env` for local server-side generation. The browser preview needs no keys. Use `GEMINI_API_KEY` for the design tools. `GRADIUM_API_KEY` and `F13_API_KEY` are reserved for the planned live integrations.

## Partner references

- [Big Berlin Hack tracks](https://hackathons.techeurope.io/events/big-berlin-hack-350-builders-from-all-over-europe) lists Gradium’s real-time voice challenge and F13’s vector graphics challenge.
- [Gradium](https://gradium.ai/llm-info) documents streaming speech-to-text and text-to-speech.
- [F13](https://www.f13.com/) generates editable SVG. The hackathon Espresso reference describes a server-side Chat Completions-compatible endpoint. A generated run card could visualize a session for the debrief.
- [Strava API reference](https://developers.strava.com/docs/reference/#api-Segments-exploreSegments) lists segment discovery as an approved Extended Access Tier feature. KOM alerts are outside this prototype.
