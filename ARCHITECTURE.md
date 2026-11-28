# David — System Architecture

**David** is a voice-first running coach built for **Big Berlin Hack**, targeting:
- **F13 Main Track** — Live comparative workout charts generated on demand via F13 `espresso` (Text-to-SVG).
- **Gradium Voice Side Challenge** — Sub-90 ms expressive TTS with distinct per-coach voices, 1-tap voice previews, optional Voice Design, and Semantic VAD STT built for mid-run breathing pauses.
- **Google DeepMind Best Use of Gemini Side Challenge** — Structured multimodal coaching orchestration (`gemini-3.1-flash-lite`), custom vinyl Funko-style coach generation (`gemini-3.1-flash-image`), and seamless 4-second studio reaction loops (`gemini-omni-1.2-flash`).

The repository is **zero-npm-dependency ESM on Node.js 24** (native `fetch`, `WebSocket`, `process.loadEnvFile`) so local dev, paired iPhone HTTPS testing, and Vercel TestFlight deploys stay instant.

---

## 1. High-Level Architecture

```mermaid
flowchart LR
  subgraph Client["Frontend (public/) — Mobile-First Web & iOS WebKit"]
    Home["Home Screen & Coach Switcher"]
    Chat["Live Chat & Inline SVG Renderer"]
    Corner["Corner Animated Funko Pop Overlay"]
    Picker["Coach & Voice Picker + Custom Creator"]
    Audio["Mic Capture & Web Audio (AnalyserNode)"]
    BLE["Web BLE HR (0x180D) / Live HR Slider"]
  end

  subgraph Server["Node 24 Server (dev.mjs / api/*.js)"]
    Telemetry["Telemetry Buffer & Strava Baseline (server/telemetry.mjs)"]
    Coach["Brain & Orchestrator (server/coach.mjs)"]
    Catalog["Coach Catalog & Custom Generator (server/coaches.mjs)"]
    Voice["Voice Layer (server/gradium.mjs)"]
    Charts["Live Visualizations (server/espresso.mjs)"]
  end

  subgraph External["External APIs & Data"]
    Strava["Strava Baseline / Future Strava OAuth"]
    Gemini["Google Gemini API (Flash-Lite / Flash-Image / Omni 1.2)"]
    Gradium["Gradium API (REST TTS / Voice Design / WS & Semantic VAD)"]
    F13["F13 espresso API (Text-to-SVG)"]
  end

  BLE -->|"1 Hz HR/pace: POST /api/telemetry"| Telemetry
  Strava -->|"Historical curves"| Telemetry

  Audio -->|"Audio/text: POST /api/turn"| Coach
  Chat -->|"Prompt/pills: POST /api/turn"| Coach

  Coach -->|"Merge live + baseline"| Telemetry
  Coach -->|"Persona & reactions"| Catalog
  Coach -->|"Structured JSON turn"| Gemini
  Coach -->|"visual.needed = true"| Charts
  Charts -->|"Text-to-SVG"| F13
  Charts -->|"Sanitized inline SVG"| Chat
  Coach -->|"Reply + reaction + chart"| Chat
  Coach -->|"Reaction trigger"| Corner

  Chat -->|"POST /api/tts"| Voice
  Picker -->|"1-tap preview: POST /api/tts"| Voice
  Voice -->|"Audio stream / WAV"| Gradium
  Voice -->|"Audio + AnalyserNode"| Audio
  Audio -.->|"Amplitude bounce"| Corner

  Picker -->|"POST /api/coaches/custom"| Catalog
  Catalog -->|"Funko image + 4s clip"| Gemini
  Catalog -->|"Voice assignment"| Voice
  Home -->|"GET /api/coaches"| Catalog
```

### Layer Breakdown

#### 1. Frontend (`public/`)
Plain HTML, CSS, and vanilla JS (`public/coach.html`, `public/coach.css`, `public/coach.js`, `public/voice.js`) designed for iOS WebKit (`100svh`, safe-area insets, warm-ivory `#FCFBF7` editorial aesthetic, Chat/Map tab switch preserving active session state):
- **Home Screen**: Hero display of the active vinyl coach figure (`public/assets/coaches/<id>-figure.jpg`), brief greeting, quick coach switcher, and a single primary **"Start Live Session"** CTA.
- **Live Chat & Inline SVG Renderer**: Compact top telemetry bar (`Watch · ♥ bpm · Strava`), active audio-reactive voice orb, conversation bubbles, quick demo prompt pills, and inline sanitized F13 `espresso` SVG chart cards rendered directly as turns.
- **Corner Animated Funko Pop Overlay**: Floats cleanly above the composer; plays silent 4-second studio reaction clips (`listen`, `callout`, `celebrate`, `thinking`) for template coaches and drives smooth CSS spring bounce/glow via Web Audio `AnalyserNode` for custom coaches and active speech (with a static pose fallback for `prefers-reduced-motion`).
- **Coach & Voice Picker + Custom Coach Creator**: 2×2 grid of tactile vinyl coach cards (**David**, **Nia**, **Luca**, **Mei** + user-created coaches) with 1-tap Gradium voice previews and an inline creation flow.
- **Audio & Sensors**: Hands-free microphone capture + Web Audio API playback (`public/voice.js`), plus Web BLE Heart Rate Service (`0x180D`) ingestion with a built-in **Live HR Demo** slider fallback (`POST /api/telemetry`) for testing without physical BLE hardware.

#### 2. Voice Layer — Gradium (`server/gradium.mjs`)
- **Real-Time TTS (<90 ms)**: `synthesizeSpeech({ text, voiceId, style, coach, outputFormat })` calls Gradium `POST /api/speech/tts` (`only_audio: true`), serving both live spoken coach replies and 1-tap picker previews via `POST /api/tts`.
- **Distinct Per-Coach Voices & Custom Styles**: Curated `VOICE_STYLES` presets mapped per coach (`david` → Garrett / `warm-coach`, `nia` → Zoey / `energetic`, `luca` → Toby / `calm-steady`, `mei` → Tamsin / `crisp-analytical`, plus 4 extra styles for custom coaches). Includes optional `designCustomVoice()` (Gradium Voice Design embeddings → library voice UID) and `createGradiumToken()` for short-lived browser WebSocket auth without exposing `GRADIUM_API_KEY`.
- **STT with Semantic VAD**: Designed for mid-workout speech where runners pause mid-sentence to breathe—Semantic VAD distinguishes breathing pauses from end-of-turn (with Gemini multimodal audio transcription in `server/coach.mjs` retained as a rock-solid fallback so voice turns never break).
- **Why Gradium + Gemini together (instead of Gemini-only)**:
  1. **Distinct per-character voices** & Voice Design give every coach (and user-created coach) a recognizable voice identity.
  2. **Reliable structured JSON / tool calling** from Gemini (`responseSchema`) stays deterministic and fast without coupling to a single audio-only model.
  3. **Hackathon alignment**: cleanly leverages and qualifies for both the **Gradium Voice Side Challenge** and **Google DeepMind Best Use of Gemini Side Challenge**.

#### 3. Brain & Orchestrator — Gemini (`server/coach.mjs`, `server/coaches.mjs`)
- **Persona & Catalog (`server/coaches.mjs`)**: Exports `DEFAULT_COACHES` (**David**, **Nia**, **Luca**, **Mei**), `listCoaches()`, `getCoach(idOrName)`, `createCustomCoach(...)`, and `generateCoachCelebrationClip(coach)`. Custom coaches persist to `.local/custom-coaches.json` (with in-memory fallback on read-only serverless runtimes).
- **Structured Coaching Turn (`server/coach.mjs`)**: Calls Gemini (`GEMINI_COACH_MODEL`, default `gemini-3.1-flash-lite`) with the active coach's `personaPrompt`, conversation history, and merged live telemetry + Strava baseline context (`buildComparisonContext`). Returns strict JSON:
  ```json
  {
    "reply": "You're running 14 bpm above your usual 14-minute mark on the canal loop. Ease back 10 seconds per km for the next two minutes.",
    "transcript": "Is my heart rate higher now than normally at this time?",
    "planMinutes": 0,
    "reaction": "callout",
    "visual": {
      "needed": true,
      "title": "Heart rate vs. normal",
      "prompt": "Compare live HR curve against 30-day Canal loop baseline up to minute 14",
      "metric": "hr_comparison"
    }
  }
  ```
- **Visual & Reaction Routing**: Automatically detects explicit *or* implicit data questions (setting `visual.needed = true`) and selects corner reactions (`none` | `listen` | `callout` | `celebrate` | `thinking`).
- **Generative Character Media**:
  - **Custom Funko Pop Figures (`gemini-3.1-flash-image`)**: Anchored on `design/motion/david-reference.jpg` to produce studio-consistent 3:4 warm-ivory vinyl figures (`public/assets/coaches/custom-<id>.jpg`).
  - **Seamless 4-Second Studio Reaction Loops (`gemini-omni-1.2-flash`)**: Anchor-frame 9:16 silent clips that start and end on the exact resting pose (`david-celebrate.mp4`, `david-listen.mp4`, `david-callout.mp4`, `david-thinking.mp4`), plus optional non-blocking background `generateCoachCelebrationClip` for custom coaches.

#### 4. Live Telemetry Buffer + Strava Baseline (`server/telemetry.mjs`)
- **1 Hz Time-Series Ring Buffer**: In-memory per-session `Map` storing up to `7200` points (2 hours at 1 Hz) of `{ ts, elapsedSec, minute, hr, paceSecPerKm, distanceKm, source }` via `recordTelemetry()`, `getLiveSeries()`, and `resetSession()`. Designed for a clean drop-in **ClickHouse** upgrade if multi-session persistence or fleet analytics are needed later.
- **Strava Historical Baseline**: `getStravaBaseline()` serves pre-loaded 30-day Berlin Canal loop curves (`DEFAULT_STRAVA_BASELINE`: minute-by-minute HR/pace curve, `weeklyDistanceKm`, `recoveryHistory`) and exposes `setStravaAdapter(fn)` so real Strava OAuth plugs in without touching orchestration code.
- **Why a time-series buffer instead of a single HR snapshot?** A single current-bpm number cannot reveal warm-up ramp, cardiac drift, or how effort evolved over the run. Buffering 1 Hz telemetry lets `buildComparisonContext()` downsample and align the **live curve** against the athlete's **normal historical curve** at the same elapsed minute so F13 `espresso` can render a true comparative trend chart (e.g., *"Is my heart rate higher now than normally at this time?"*).

#### 5. Live Visualizations — F13 `espresso` (`server/espresso.mjs`)
- **Clean Data-First Prompting**: Gemini never writes raw chart SVG itself; instead, `server/telemetry.mjs` computes verified series and `summaryStats` (exact bpm, deltas, pace, units, and labels) and `server/espresso.mjs` sends those structured values to F13 `espresso` (Chat Completions-compatible Text-to-SVG API).
- **SVG Sanitization & Resilience**: `generateEspressoSvg(...)` + `sanitizeSvg(raw)` extracts `<svg>...</svg>`, strips any `<script>`, `<foreignObject>`, or inline event handlers (`on*`), validates renderability, and returns `{ svg, source: "espresso" | "fallback" }` (falling back to a deterministic local SVG only if the remote F13 endpoint fails).

---

## 2. Core Data Flows

### Flow A — Live Visual Comparison (BLE + Strava → Gemini → F13 `espresso` → Chat + Gradium TTS)

```mermaid
sequenceDiagram
  participant Sensor as Web BLE / HR Slider
  participant UI as Live Chat UI
  participant Tel as server/telemetry.mjs
  participant Coach as server/coach.mjs (Gemini)
  participant F13 as server/espresso.mjs (F13)
  participant TTS as server/gradium.mjs

  Sensor->>Tel: POST /api/telemetry { sessionId, hr, elapsedSec }
  UI->>Coach: POST /api/turn ("Is my HR higher than normal?")
  Coach->>Tel: buildComparisonContext(sessionId, workout)
  Tel-->>Coach: liveSeries + baselineSeries + summaryStats (+14 bpm)
  Coach->>Coach: Gemini structured JSON -> reply, reaction, visual.needed=true
  Coach->>F13: generateEspressoSvg({ question, title, liveSeries, baselineSeries, summaryStats })
  F13-->>Coach: Sanitized SVG + source ("espresso" | "fallback")
  Coach-->>UI: { reply, transcript, reaction, voiceId, chart: { title, svg, source } }
  UI->>UI: Render coach bubble + inline SVG card + trigger corner reaction
  UI->>TTS: POST /api/tts { text: reply, voiceId }
  TTS-->>UI: WAV/Opus audio -> Web Audio playback + AnalyserNode pulse
```

### Flow B — Mid-Workout Coaching & Corner Reactions

```mermaid
sequenceDiagram
  participant Runner as Runner (Voice / Text)
  participant UI as Chat + Corner Overlay
  participant Coach as server/coach.mjs
  participant Voice as public/voice.js (Web Audio)

  Runner->>UI: Speaks mid-run (hands-free orb active)
  UI->>Coach: POST /api/turn { coach, audio/text, history, workout }
  Coach-->>UI: { reply, reaction: "listen" | "callout" | "celebrate" | "thinking", voiceId }
  alt Template Coach with 4s Anchor-Frame Clip (e.g. David)
    UI->>UI: Play muted 4s seamless loop (assets/coaches/david-<reaction>.mp4)
    UI->>UI: Settle back to anchor pose / orb when clip finishes
  else Custom Coach (Instant Figure) or Reduced Motion
    UI->>Voice: POST /api/tts -> play via AudioContext + AnalyserNode
    Voice-->>UI: Real-time RMS amplitude -> CSS spring bounce & orb glow
    Note over UI: Optional background gemini-omni-1.2-flash clip upgrades celebrate reaction once ready
  end
```

### Flow C — Custom Coach Creation

```mermaid
sequenceDiagram
  participant User as Runner (Creator Sheet)
  participant API as POST /api/coaches/custom
  participant Catalog as server/coaches.mjs
  participant Gemini as Gemini Image / Omni API
  participant Gradium as server/gradium.mjs

  User->>API: { name, vibe, appearance, voiceStyle }
  API->>Gradium: resolveVoice({ style: voiceStyle }) (+ optional designCustomVoice)
  API->>Catalog: createCustomCoach({ name, vibe, appearance, voiceStyle, gradiumVoiceId })
  Catalog->>Gemini: gemini-3.1-flash-image (anchored on david-reference.jpg)
  Gemini-->>Catalog: 3:4 warm-ivory vinyl figure (public/assets/coaches/custom-id.jpg)
  Catalog->>Catalog: Persist to .local/custom-coaches.json
  opt generateClip = true (non-blocking)
    Catalog->>Gemini: Async background gemini-omni-1.2-flash 4s celebrate clip
  end
  Catalog-->>API: New coach object (face, figure, voiceStyle, gradiumVoiceId)
  API-->>User: Add to roster, select coach & open live chat immediately
```

---

## 3. Cofounder Handoff & Integration Points

### Division of Ownership

| Area | Owner | Files | Status / Notes |
| --- | --- | --- | --- |
| UI, Chat, Picker, Creator, Web Audio | `feat/david-app` | `public/coach.html`, `public/coach.css`, `public/coach.js`, `public/voice.js` | Mobile-first iOS WebKit ready; includes Live HR Demo slider |
| Vinyl Character Assets & Catalog | `feat/david-app` | `public/assets/coaches/*`, `server/coaches.mjs` | David, Nia, Luca, Mei portraits/figures + 4 David reaction `.mp4` clips + custom generator |
| Gradium Voice Layer | `feat/david-app` | `server/gradium.mjs` | Live REST TTS, 8 curated voice styles, optional Voice Design & WS token minting |
| Gemini Orchestrator & F13 `espresso` | `feat/david-app` | `server/coach.mjs`, `server/espresso.mjs` | Structured JSON turns, chart triggering, sanitized SVG output |
| **Real BLE HR Device Stream** | **Cofounder plug-in** | `server/telemetry.mjs` (`POST /api/telemetry`) | Push live 1 Hz readings from Web BLE `0x180D` or iOS CoreBluetooth |
| **Real Strava OAuth & History** | **Cofounder plug-in** | `server/telemetry.mjs` (`setStravaAdapter` / `getStravaBaseline`) | Swap mock 30-day Canal loop baseline for live athlete activities |

### Exact Plug-In Contracts (`server/telemetry.mjs`)

1. **Plugging in Real Bluetooth HR (`0x180D` / CoreBluetooth)**:
   - Stream 1 Hz readings to `POST /api/telemetry` (or call `recordTelemetry()` directly):
     ```json
     {
       "sessionId": "run-2026-11-28",
       "hr": 156,
       "elapsedSec": 840,
       "paceSecPerKm": 335,
       "distanceKm": 2.51,
       "source": "ble",
       "watchConnected": true
     }
     ```
   - As soon as a session records `>= 4` points, `getLiveSeries()` automatically switches from `demo_live`/`live_slider` to `mode: "recorded"` and feeds the true BLE curve into both Gemini and F13 `espresso`—no UI or orchestrator changes required.

2. **Plugging in Real Strava OAuth**:
   - Call `setStravaAdapter(async (options) => ({ ... }))` during server boot (or update `getStravaBaseline()` in `server/telemetry.mjs`) returning the `DEFAULT_STRAVA_BASELINE` contract:
     - `route`, `periodLabel`, `avgHr`, `avgPaceSecPerKm`, `restingHr`, `maxHr`
     - `curve`: `[{ minute, elapsedSec, hr, paceSecPerKm }, ...]`
     - `weeklyDistanceKm`: `[{ day, km }, ...]`
     - `recoveryHistory`: `[{ label, restingHr, hrvMs, sleepHrs }, ...]`
   - `buildComparisonContext()` automatically merges the live BLE buffer against the Strava adapter output.

3. **Optional ClickHouse Upgrade**:
   - Replace the in-memory `sessions` `Map` inside `server/telemetry.mjs` (`recordTelemetry`, `getLiveSeries`, `resetSession`) while preserving the same exported signatures.

### HTTP API Surface (`dev.mjs` & `api/*.js`)

| Endpoint | Method | Vercel Handler | Purpose |
| --- | --- | --- | --- |
| `/api/coaches` | `GET` | `api/coaches.js` | List default + custom coaches and Gradium `voiceStyles` |
| `/api/coaches/custom` (`/api/custom-coach`) | `POST` | `api/custom-coach.js` | Generate a custom Funko Pop coach (`gemini-3.1-flash-image`) + assign Gradium voice |
| `/api/telemetry` | `POST` | `api/telemetry.js` | Record a 1 Hz HR/pace point into `server/telemetry.mjs` and return current series + baseline |
| `/api/tts` | `POST` | `api/tts.js` | Synthesize speech audio via Gradium (`server/gradium.mjs`) for coach replies and picker previews |
| `/api/turn` | `POST` | `api/turn.js` | Execute a Gemini coaching turn (`server/coach.mjs`) returning `reply`, `transcript`, `planMinutes`, `reaction`, `voiceId`, and optional sanitized `chart` SVG from F13 `espresso` |

### Running & Deploying (Zero-Dependency Node 24)

No `npm install` or build step is required.

- **Local web dev**: `npm run dev` → serves `http://127.0.0.1:4173` via `dev.mjs` (auto-loads `.env`).
- **Paired iPhone HTTPS dev** (native WebKit host in `ios/David.xcodeproj`):
  ```sh
  npm run phone:prepare   # generates local TLS cert + pairing token in .local/
  npm run phone           # serves paired HTTPS on port 4185
  ```
- **Vercel / TestFlight beta**: deploys `public/` statically with matching Node handlers in `api/*.js` (`vercel.json`), protected by `BETA_CODE_HASHES` (`server/beta-auth.mjs`).

### Required Environment Variables (`.env`)

Copy `.env.example` to `.env` (never commit `.env`—only the server accesses provider keys):

| Variable | Required | Used By | Purpose |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | Yes | `server/coach.mjs`, `server/coaches.mjs` | Coaching turns, custom Funko Pop image gen (`gemini-3.1-flash-image`), 4s reaction clips (`gemini-omni-1.2-flash`) |
| `GRADIUM_API_KEY` | Yes | `server/gradium.mjs` | Real-time TTS (`/api/tts`), voice previews, optional Voice Design & WebSocket tokens |
| `F13_API_KEY` | Yes | `server/espresso.mjs` | F13 `espresso` Text-to-SVG chart generation |
| `GEMINI_COACH_MODEL` | Optional | `server/coach.mjs` | Overrides default coach model (`gemini-3.1-flash-lite`) |
| `BETA_CODE_HASHES` | Prod only | `server/beta-auth.mjs` | Comma-separated SHA-256 hashes of TestFlight/Vercel beta invite codes |
