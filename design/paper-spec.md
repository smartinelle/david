# DAVID — Paper UI/UX Design Specification (V2 Editorial Minimal)

> **Source of Truth (Paper Pro Design Document):** [David — Running Coach App](https://app.paper.design/file/01M8HJSMTJZ41P19SBETPER9EB/p-1-0) (`fileId: 01M8HJSMTJZ41P19SBETPER9EB`, Page: `V2 — David Editorial Minimal`)
> **Tooling Note:** Local `claude` CLI returned an expired OAuth session (`Failed to authenticate: OAuth session expired and could not be refreshed`), so the V2 redesign ran directly against the local **Paper MCP Pro** server (`/Users/fynnvanriessen/.paper/bin/paper mcp`) following `get_guide("paper-mcp-instructions")` and `get_guide("mobile-status-bar")`. All 5 screens (`390×844`) were built with the real generated Funko Pop assets (`public/assets/coaches/`) including David's new settled welcome entrance (`david-welcome.mp4` / `david-welcome-end.jpg`) and visually verified at 2× retina.

---

## 1. Non-Negotiable V2 Design Principles (Zero AI Slop)

Inspired by Apple, Teenage Engineering, and Opal restraint:

1. **ZERO uppercase tracked eyebrow kickers** (`TODAY'S SESSION · CANAL LOOP`, `COACH NAME`, `COACHING VIBE`, etc.). Every section and field label uses calm sentence-case (`Name`, `Coaching vibe`, `Appearance`, `Voice`, `Coach`, `Connections`).
2. **ZERO colored-dot tracked brand headers** (`● DAVID`).
3. **ZERO floating personality-tag pills with colored dots** slapped over character photography.
4. **NO coach-switcher pill (`David ⌄`) and NO "Switch or create coach" row on the Home screen.** Once chosen, your coach is *your* coach. Coach switching & creation live cleanly inside the **Profile** sheet opened via the quiet top-right Profile icon button (`44×44`).
5. **Unboxed character presence on Home & Chat:** David stands directly on the open warm-ivory canvas — NO bordered card box around him on Home, and NO bordered box around his corner reactions in Chat.
6. **Clean, glanceable Live Session top bar:** NO `● Watch` or `● Strava` connection pills in the Live Session header (Watch & Strava live cleanly in Profile → Connections). Instead, the Live Session top bar gives generous breathing room to three effortless mid-run targets: a large **`44×44` Home button** on the left, a **large glanceable Live Heart Rate pill (`♥ 148 bpm ⌄`)** in the center (tappable to open the Live HR Demo slider), and a **`44×44` Profile button** on the right.

---

## 2. Design Tokens (Drop-in CSS Variables)

```css
:root {
  /* Surfaces */
  --color-desktop-bg: #e7e4dc;
  --color-canvas: #f8f6f0;
  /* Home canvas matched seamlessly to david-welcome.mp4 sampled edge hexes */
  --color-home-bg: linear-gradient(180deg, #ebe9dc 0%, #efece1 52%, #f4f1e8 100%);
  --color-home-flat: #efece1;
  --color-surface: #efece4;
  --color-surface-elevated: #ffffff;
  --color-stage: #f6f3ec;
  --color-scrim: rgba(20, 19, 17, 0.42);

  /* Ink */
  --color-ink: #141311;
  --color-ink-secondary: #625d55;
  --color-ink-muted: #948e84;
  --color-ink-inverse: #ffffff;

  /* Hairlines */
  --color-border: #e6e2d8;
  --color-border-strong: #d4cfc4;

  /* Single Accent & Semantics */
  --color-accent: #ea4b0a;
  --color-accent-hover: #d64207;
  --color-accent-soft: #fdf0ea;
  --color-status-live: #2e7d52;
  --color-bubble-user: #141311;

  /* Coach Hues (for dynamic orb tinting) */
  --color-coach-david: #ea4b0a; /* hue: 18 */
  --color-coach-nia: #2563eb;   /* hue: 221 */
  --color-coach-luca: #4f774b;  /* hue: 118 */
  --color-coach-mei: #d93829;   /* hue: 6 */

  /* Typography */
  --font-sans: "Inter", -apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", sans-serif;

  /* Radii */
  --radius-phone: 28px;
  --radius-sheet: 28px;
  --radius-card: 18px;
  --radius-chart: 16px;
  --radius-input: 14px;
  --radius-tab: 10px;
  --radius-pill: 9999px;

  /* Elevation (restraint-first) */
  --shadow-cta: 0 10px 26px rgba(234, 75, 10, 0.22);
  --shadow-sheet: 0 -8px 32px rgba(20, 19, 17, 0.16);
  --shadow-orb: 0 0 14px rgba(234, 75, 10, 0.30);
}
```

---

## 3. Typography Scale

Apply `font-variant-numeric: tabular-nums` to all live heart-rate (`bpm`), pace (`/km`), elapsed timers, and chart axes.

| Role | Size | Weight | Line-Height | Tracking | Color |
| --- | --- | --- | --- | --- | --- |
| Home Welcome (`Welcome back, Fynn.`) | `32px` | `650` | `36px` | `-0.04em` | `--color-ink` |
| Session Coach Name (`David`) | `28px` | `700` | `32px` | `-0.045em` | `--color-ink` |
| Profile Sheet Title (`Profile`) | `24px` | `700` | `28px` | `-0.04em` | `--color-ink` |
| Sub-sheet Title (`Choose coach`, `Create coach`) | `19px` | `700` | `24px` | `-0.03em` | `--color-ink` |
| Glanceable Live HR Numeral (`148`) | `17px` | `700` | `20px` | `-0.025em` | `--color-ink` |
| Coach Reply Copy / Primary CTA Label | `17px` | `450` / `600` | `24px` / `20px` | `-0.015em` | `--color-ink` / `#FFFFFF` |
| User Message Bubble / Body / Form Inputs | `15px` | `450–500` | `21px` | `-0.01em` | `#FFFFFF` / `--color-ink` |
| Chart Title / Voice Row Title / Tabs | `14px` | `550–600` | `19px` | `-0.015em` | `--color-ink` |
| Sentence-Case Labels (`Name`, `Coach`, `Voice`) | `13px` | `500` | `18px` | `0em` | `--color-ink-secondary` / `--color-ink-muted` |
| Prompt Pills / Voice Descriptions | `12px` | `450–500` | `16px` | `0em` | `--color-ink-secondary` |
| Card Tagline / Chart Axes / Preview Button | `11px` | `450–600` | `15px` | `0em` | `--color-ink-secondary` / `--color-ink` |

---

## 4. Coach Assets & Seamless Unboxed Blending (`public/assets/coaches/`)

- **David Home Entrance Animation:**
  - Video: `assets/coaches/david-welcome.mp4` (`720×1280` 9:16, 4.0s, silent, H.264) — starts relaxed in a side crouch, notices the user, stands smoothly into center, waves warmly, and settles into ready stance.
  - Settled final-frame poster: `assets/coaches/david-welcome-end.jpg` (hold cleanly on end and under `prefers-reduced-motion: reduce`).
  - **Sampled edge hexes (verified by `@characters`):** Top `#EBE9DC` · Mid `#EFECE1` · Bottom `#F4F1E8`.
  - **Zero-seam CSS blend recipe for Home `<video>` & `<img>`:**
    ```css
    #view-home {
      background: var(--color-home-bg);
    }
    .home-hero-media {
      width: min(64vw, 248px);
      aspect-ratio: 9 / 16;
      max-height: 430px;
      object-fit: contain;
      /* Soft border-only edge dissolve — 100% opaque across David's hair & shoes, invisible edges */
      -webkit-mask-image:
        linear-gradient(to right, transparent 0%, #000 10%, #000 90%, transparent 100%),
        linear-gradient(to bottom, transparent 0%, #000 7%, #000 92%, transparent 100%);
      -webkit-mask-composite: source-in;
      mask-image:
        linear-gradient(to right, transparent 0%, #000 10%, #000 90%, transparent 100%),
        linear-gradient(to bottom, transparent 0%, #000 7%, #000 92%, transparent 100%);
      mask-composite: intersect;
    }
    ```
    For non-David coaches (`nia`, `luca`, `mei`, or custom coaches), show `coach.figure` (`3:4`) with the exact same border-only dissolve mask so every coach floats unboxed on the open canvas.
- **Coach Portrait (`1:1`) & Full-Body (`3:4`) Map:**
  - `david`: `david-face.jpg` / `david-figure.jpg` + reactions `{ welcome, welcomePoster, celebrate, listen, callout, thinking }`
  - `nia`: `nia-face.jpg` / `nia-figure.jpg`
  - `luca`: `luca-face.jpg` / `luca-figure.jpg`
  - `mei`: `mei-face.jpg` / `mei-figure.jpg`

---

## 5. Five-Screen V2 Blueprint

### Screen 01 — Home (`#view-home`)
Calm, single-focus welcome screen.

1. **Top Bar (`padding: 8px 20px 0`, `justify-content: flex-end`)**:
   - **ONLY** the quiet circular **Profile button** (`44×44`, `background: rgba(255,255,255,0.56)`, `border: 1px solid rgba(20,19,17,0.08)`, single-stroke user glyph `#141311`). Opens Screen 03 (`#sheet-profile`).
   - ZERO `● DAVID` header, ZERO Watch/Strava pills, ZERO coach switcher pill.
2. **Open Unboxed Hero Stage (`flex: 1`, centered)**:
   - When David is active: plays muted `playsinline` `david-welcome.mp4` once on arrival (with `poster="assets/coaches/david-welcome-end.jpg"`), holding the crisp settled pose when ended (or showing `david-welcome-end.jpg` immediately if `prefers-reduced-motion: reduce`).
   - When another coach is active: shows `coach.figure` unboxed with the edge-dissolve mask.
   - ZERO bordered card around the character. ZERO floating tag pills.
3. **Human Welcome Copy (`text-align: center`, `padding: 4px 28px 28px`, `gap: 6px`)**:
   - Headline: `Welcome back, Fynn.` (`32px`, `650`, `-0.04em`, `#141311`).
   - Subtitle: `Easy 30 min when you’re ready.` (`15px`, `450`, `#625D55`).
4. **Single Primary Action (`padding: 0 24px 22px`)**:
   - Full-width `58px` vermilion pill (`#EA4B0A`, `box-shadow: var(--shadow-cta)`): centered white mic icon + `Start session` (`17px`, `600`, `-0.02em`, `#FFFFFF`).
   - Nothing below it. Transitions cleanly to Screen 02 (`#view-session`).

---

### Screen 02 — Live Session (`#view-session`, preserving `Chat` | `Map` tabs)
Ultra-clean mid-run coaching interface.

1. **Session Top Bar (`padding: 6px 20px 10px`, `justify-content: space-between`, `align-items: center`)**:
   - **Left — Large Home Button (`44×44` circular, `#EFECE4`)**: Crisp single-stroke house icon (`19px`, `#141311`). Returns cleanly to Screen 01.
   - **Center — Large Glanceable Live HR Pill (`height: 42px`, `padding: 0 16px`, `border-radius: 999px`, `#FFFFFF`, `1px solid #E6E2D8`)**:
     - Filled vermilion heart (`15px`) + **`148`** (`17px`, `700`, `tabular-nums`, `#141311`) + `bpm` (`13px`, `500`, `#625D55`) + subtle chevron `⌄`.
     - Tapping toggles the compact **Live HR Demo Popover** right underneath (`60–195 bpm` range slider + `Normal 136`, `Elevated 154`, `Sprint 172` presets → `POST /api/telemetry`).
     - **NO `Watch` or `Strava` connection pills here.**
   - **Right — Large Profile Button (`44×44` circular, `#EFECE4`)**: Opens Screen 03 (`#sheet-profile`) where Watch, Strava, and Coach switching live cleanly.
2. **Voice Orb & Coach Identity Row (`padding: 8px 20px 14px`, `border-bottom: 1px solid #E6E2D8`)**:
   - Left: Luminous audio-reactive **Voice Orb** (`54×54` outer thin ring + `44×44` glowing core driven by `--coach-h` and `--voice-level`) + `<Coach Name>` (`28px`, `700`, `-0.045em`, **no dropdown chevron**) + clean status text (`Listening` / `Speaking` / `Tap orb to talk` in `13px`, `500` — **no colored dot**).
   - Right: Quiet `Mute` / `Voice` pill (`#EFECE4`, `13px`, `500`, `#141311`).
3. **Conversation Stream (`flex: 1`, `overflow-y: auto`, `padding: 18px 20px 8px`, `gap: 15px`)**:
   - User bubble: right-aligned `#141311` fill, `#FFFFFF` text, `border-radius: 20px 20px 6px 20px`, `15px`.
   - Coach reply: left-aligned `17px` (`line-height: 24px`) directly on `#F8F6F0` (zero card box), with quiet `▶ Listen` replay action.
   - **Inline F13 `espresso` Chart Card**: `#FFFFFF` inset (`1px solid #E6E2D8`, `border-radius: 16px`, `padding: 14px 16px 12px`), header (`Heart rate vs. normal` + inline vermilion `+11 bpm` text — no noisy badge pill), crisp sanitized `<svg>`, quiet footer (`Watch · Strava 30d avg · F13 Espresso`).
4. **Prompt & Unboxed Corner Coach Lane (`padding: 0 20px 6px`, `align-items: flex-end`, `justify-content: space-between`)**:
   - Left: Compact borderless `#EFECE4` prompt pills (`"Is my HR higher than normal?"`, `"How’s my pace trend?"`, `"Shorten to 20 min"`).
   - Right: **Unboxed Corner Coach (`92×118`)** floating directly on `#F8F6F0` with edge-dissolve mask (ZERO box border, ZERO corner status dot!). Plays matched David `.mp4` reaction clips (`listen`, `callout`, `celebrate`, `thinking`) on turns and gently bounces via `--voice-level` from Gradium Web Audio `AnalyserNode` when speaking.
5. **Composer & Bottom Tabs**:
   - Minimal `#FFFFFF` pill composer (`height: 46px`, `1px solid #D4CFC4`, `34×34` obsidian send arrow).
   - Clean `Chat` | `Map` tab bar (`border-top: 1px solid #E6E2D8`, active tab `#EFECE4` `#141311` `600`).

---

### Screen 03 — Profile & Settings Sheet (`<dialog id="sheet-profile">`)
Opened from the `44×44` Profile button on Home or Live Session. Clean flat iOS sheet (`#F8F6F0`, `border-radius: 28px 28px 0 0`, hairline row dividers, ZERO nested boxes).

1. **Header**: Drag handle (`36×4`), `Profile` (`24px`, `700`), circular close `×` (`32×32`, `#EFECE4`).
2. **Runner Identity Row**: `48×48` obsidian monogram `F` + `Fynn` (`18px`, `650`) + `24 km this week · Canal loop` (`13px`, `#625D55`).
3. **Coach Section** (sentence-case label `Coach`, `13px`, `#948E84`):
   - **Active Coach Row**: `46×46` circular `coach.face` + `<Coach Name>` + `<coach.tagline>` + right `Change ›` (`#EA4B0A`, `550`) → opens Screen 04 (`#sheet-picker`).
   - **Create Custom Coach Row**: `46×46` `#EFECE4` circle with `+` + `Create your own coach` + `Custom vinyl figure & Gradium voice` + chevron `›` → opens Screen 05 (`#sheet-create`).
4. **Connections Section** (sentence-case label `Connections`, `13px`, `#948E84`):
   - `Apple Watch` → `Connected · <bpm> bpm` (`#2E7D52`)
   - `Strava` → `30-day baseline` (`#625D55`)
   - `Live voice` → `Gradium · <voiceName>` (`#625D55`)
   - `Heart rate demo` → `Simulate HR ›` (`#EA4B0A`, opens HR demo adjuster or jumps to live HR popover)

---

### Screen 04 — Coach & Voice Picker Sheet (`<dialog id="sheet-picker">`)
Reached from Profile → `Change`.

1. **Header**: Drag handle, circular Back `‹` (returns to Profile), `Choose coach` (`19px`, `700`), circular Close `×`.
2. **Dynamic `2×2` Vinyl Coach Grid** (`GET /api/coaches`):
   - Portrait well (`height: 152px`, `#F6F3EC`): `1:1` `coach.face` with `object-fit: cover; object-position: center 4%` (so Nia's braid & David's curls have full headroom with zero seam).
   - Selected card: `1.5px solid #EA4B0A` + `22×22` vermilion checkmark circle top-right.
   - Consistent `min-height: 44px` on name + tagline so rows stay razor-aligned.
   - **1-tap Gradium voice button** (`stopPropagation`, `POST /api/tts`): `#EFECE4` `▶ Preview` → `#FDF0EA` `#EA4B0A` animated 3-bar EQ `Playing`.
3. **Footer**: Full-width `52px` obsidian `#141311` pill `+ Create your own coach` → opens Screen 05.

---

### Screen 05 — Create Custom Coach Sheet (`<dialog id="sheet-create">`)
Reached from Profile or Coach Picker.

1. **Header**: Drag handle, circular Back `‹`, `Create coach` (`19px`, `700`), circular Close `×`.
2. **Sentence-Case Form Fields (ZERO uppercase kickers, ZERO promo banner box)**:
   - `Name`: `#FFFFFF` input (`height: 46px`, `1px solid #D4CFC4`, `radius: 14px`).
   - `Coaching vibe`: Wrap pills (`Warm & direct`, `High-energy grit`, `Calm trail`, `Data & pace`; selected `#141311` white text, unselected `#EFECE4` `#625D55`).
   - `Appearance`: `#FFFFFF` textarea (`min-height: 82px`).
   - `Voice`: Vertical selectable list populated from `GET /api/coaches` `voiceStyles`, each row showing style title + short subtitle + right-aligned 1-tap `▶ Preview` / `Playing` pill (`POST /api/tts`).
3. **Primary Submit CTA**: Full-width `54px` vermilion pill `Create & start session` (`POST /api/coaches/custom`, disabled `"Sculpting vinyl coach…"` state while Gemini generates, then selects the new coach and enters Live Session).
