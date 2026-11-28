# DAVID

DAVID is a voice-first running coach prototype for the Big Berlin Hack. It covers the session from workout planning through live coaching and debrief.

## Run locally

Requires Node.js 22 or newer and a Gemini API key in a local `.env` file. There are no package dependencies to install.

```sh
npm run dev
```

Open [the local preview](http://127.0.0.1:4173). Tap the coach’s name to switch personas. Type “I have 20 minutes” to adapt the sample workout, then start the run. Select **David** to see his four-second celebration when you finish. The previous planning dashboard is available at [the earlier prototype](http://127.0.0.1:4173/index.html).

## Test on iPhone

The development app uses a small native WebKit host for the shared interface. The Mac serves the app and API over paired HTTPS. Keep both devices on the same network and keep the server running. UI and backend changes can be tested without reinstalling the app.

1. Run `npm run phone:prepare` on the Mac. Set `DAVID_HOST` to the Mac’s reachable LAN IP or hostname if it has several network interfaces. The script generates an ignored TLS certificate, pairing credential and app configuration. Rebuild after changing the host or pairing configuration.
2. Run `npm run phone`. Open `ios/David.xcodeproj` in Xcode, select your development team, choose your paired iPhone and run the David scheme. On first launch, allow Local Network access. On the first voice turn, allow microphone access.
3. Ask “I have 15 minutes, what should I run?” by text or voice. A spoken turn goes to the Mac and then Gemini. The iPhone reads the reply, and the orb stays active for the next turn. Locking the screen or leaving the app ends microphone capture.

Conversation history is kept in the open page and cleared on reload. The phone build is for development on a local network. Release builds use the hosted backend and a private tester code.

## External beta

The TestFlight Release configuration opens [the hosted coach](https://david-run-coach.vercel.app/) with standard HTTPS. Debug builds continue to use the paired Mac. The Release archive excludes local pairing credentials.

Each invited tester receives a separate random access code. Vercel stores SHA-256 digests in the sensitive `BETA_CODE_HASHES` variable, as a comma-separated list of hex digests. The login exchanges the code for a secure, HTTP-only cookie. Remove a tester’s digest and redeploy to revoke access. The Gemini key is a separate sensitive production variable.

## Working together

Edit the current prototype in `public/coach.html`, `public/coach.css` and `public/coach.js`. The coach API accepts a typed message or an audio recording and returns a Gemini reply and an optional plan update. The orb opens a hands-free session. A pause ends each spoken turn, the device speaks the reply, and the microphone resumes. A second tap ends the session. Workout metrics are simulated. The experimental David celebration is a prerecorded clip from Gemini.

The [design brief and Gemini concepts](design/README.md) cover the shared interaction rules, athletic personas, reaction poses, and the inline F13 visualization. Generation prompts and scripts live beside their assets.

## Local configuration

Copy `.env.example` to `.env` and set `GEMINI_API_KEY` for coach turns and the design tools. `GEMINI_COACH_MODEL` overrides the default text/audio model. Only the Mac backend accesses the provider key. `GRADIUM_API_KEY` and `F13_API_KEY` are reserved for the planned live integrations.

## Partner references

- [Big Berlin Hack tracks](https://hackathons.techeurope.io/events/big-berlin-hack-350-builders-from-all-over-europe) lists Gradium’s real-time voice challenge and F13’s vector graphics challenge.
- [Gradium](https://gradium.ai/llm-info) documents streaming speech-to-text and text-to-speech.
- [F13](https://www.f13.com/) generates editable SVG. The hackathon Espresso reference describes a server-side Chat Completions-compatible endpoint. A generated run card could visualize a session for the debrief.
- [Strava API reference](https://developers.strava.com/docs/reference/#api-Segments-exploreSegments) lists segment discovery as an approved Extended Access Tier feature. KOM alerts are outside this prototype.
