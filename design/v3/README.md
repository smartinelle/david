# David V3: reset from first principles

V2 is retired. This file records what the Mobbin research showed, why each V2 decision was wrong, the element audit for every V3 screen, and the one design system every V3 screen uses. Paper page: **V3 — Native**.

---

## 1. What real apps do (Mobbin)

### AI chat and voice
- **[ChatGPT](https://mobbin.com/screens/a77a6fc9-76b5-40d1-b6cb-e6c334a3a15e?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)**: pure white ground. Chrome is two floating 40pt circle buttons (menu left, compose/more right) over the thread. No title, no status, no avatar. The assistant reply is plain text on white without a bubble. Only the user's message gets a bubble, and it's light gray, not black. Rich output (images, cards) sits inline at full column width with a 20pt radius. The composer is one floating pill: `+`, field, mic, and a filled voice button. Nothing sits under it.
- **[Copilot voice](https://mobbin.com/screens/dde18761-b196-4a1d-919e-10fbe3421871?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)**: voice mode is one sentence ("I'm listening") in the middle and a three-control capsule at the bottom (close · mic · settings). The voice screen holds no transcript history.
- **[Speak](https://mobbin.com/screens/55235d18-59b0-4708-b3dc-77d37a7fbea4?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)**: the closest analogue to David. A full-body 3D character is the whole screen in voice mode, with one caption card for what the character said and one big mic. The character appears once, large. Never small and large together.
- **[Copilot map answer](https://mobbin.com/screens/a5b4c105-1d22-4b5c-a0d1-1d866a1e0f48?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp) and [Lyft trip card](https://mobbin.com/screens/11ac09ba-98ab-49f1-aa3c-8df574a9c857?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)**: maps arrive as an inline card in the thread. The card has a mini-map on top, a title and meta line underneath, and one action. None of these apps has a Map tab next to Chat.

### Fitness and telemetry
- **[Apple Fitness](https://mobbin.com/screens/98936404-4997-4707-b71a-1d5e186e976a?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp), [Oura](https://mobbin.com/screens/1881d8d9-7b6a-4b94-ace8-53ed3549453c?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp), [Ultrahuman](https://mobbin.com/screens/5fad3d2c-5723-4f47-98e1-b72abc2fdf20?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)**: live workouts switch to true black. One or two numerals are huge (80–120pt) and secondary metrics are small. Controls sit in a bottom capsule. There's no chat and no navigation bar.
- **[Runna](https://mobbin.com/screens/2bcd311f-ae9f-4365-8f9a-7ca43544e6ee?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)**: a light live view also works, provided it shows one metric per row in very large numerals with tiny labels under each.
- **[Nike Run Club](https://mobbin.com/screens/a6727a3d-ea01-4270-a003-198139fcbd0d?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp), [AllTrails](https://mobbin.com/screens/db220f59-4415-4f0a-80ba-d29692ba549d?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)**: the map runs full-bleed. Controls float as white circles and the stats live in a bottom sheet.
- **[Bevel](https://mobbin.com/screens/ffce8bfe-c19b-4978-a37f-a858f29bcffa?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp), [Runna finish](https://mobbin.com/screens/dd04b27a-9195-44c7-8c19-f15cd7def913?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp), [BitePal](https://mobbin.com/screens/b72074d3-9a06-4b05-91ed-0c8d5b354b46?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)**: a celebration screen is one hero (character or medal), one headline, a 2×2 stat grid, and one dark `Done` pill. Confetti stays in the hero zone.
- **[Strava ↔ Health](https://mobbin.com/screens/ee4cda1a-85b0-4b00-bc39-6898a3772a19?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)**: connecting a source is one icon, one sentence, and one button. Connected states appear as plain list rows with a trailing status.

### Characters and avatars
- **[Speak picker](https://mobbin.com/screens/10598034-05f0-41f2-a001-1f9192e81362?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp), [Bevel personality](https://mobbin.com/screens/f5aab9fe-5429-4a39-a3f1-8dadb2328148?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp), [Grok bots](https://mobbin.com/screens/73b483f1-40c7-4da8-82fb-708de489fc01?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)**: the picker shows one character at a time, large and centred, with the neighbours peeking in at the edges. Under it sit the name, one line of personality, a speech bubble in the character's voice, page dots, a primary CTA and a quiet text-link secondary ("Create My Own"). It's never a 2×2 grid of small cards.
- **[Instagram avatar](https://mobbin.com/screens/a570ab53-9ca6-4692-9436-7188715889d5?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp), [Speak "Dressing the character…"](https://mobbin.com/screens/93063456-6a49-4534-a80c-7a65c0738be3?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)**: photo to character runs as three steps: a large circular capture, then a generating state that is one centred image with a progress ring and one line of copy, then the reveal. The forms are tiny, and the photo is the hero.

---

## 2. Every V2 decision, questioned

| V2 decision | Verdict | Why |
| --- | --- | --- |
| Warm cream canvas `#F8F6F0` / `#EFECE4` | **Killed** | It cut contrast and left a halo around every figurine (the JPGs have a baked ivory backdrop). It also reads as a templated "warm minimal" look. V3: pure white, iOS grouped gray, true black for workout mode. Figurines are now real transparent cutouts. |
| Home / HR pill / Profile header **plus** orb + 28pt "David" + Listening + Mute row | **Killed** | That's about 190pt of chrome before any content, and it showed the coach's identity twice. V3 uses one 44pt bar. |
| Glowing orange orb **and** floating figurine on one screen | **Killed** | Two Davids competing. V3 rule: one David per screen, either a face avatar in chat or the full figure in voice, picker and finish. |
| Stacked suggestion pills next to the figurine | **Killed** | They exist "just in case" and leave a dead void. Mid-run, suggestions are spoken, not tapped. |
| `Chat \| Map` tab bar under the composer | **Killed** | No AI app does this. A map is a tool result: an inline card that expands to full screen. |
| Black user bubble | **Changed** | Heavy black blocks outweigh David's answers. V3: light gray user bubble, plain-text David replies (ChatGPT). |
| `F13 Espresso` chart footer | **Killed** | Hackathon plumbing. The footer now says what the data is: `Apple Watch · Strava 30-day average`. |
| Separate Home screen with a "Start session" CTA | **Killed** | It's an extra screen before the product. The chat is home. Voice starts from the composer's voice button. |
| 2×2 coach grid with "Preview" buttons | **Replaced** | V3 uses a Speak-style full-figure carousel with the voice line as a speech bubble. |
| Custom coach as a text form (vibe pills, appearance textarea, voice list) | **Replaced** | The launch hero beat is *photo → figurine*. V3: capture → name + one voice line → sculpting → reveal. |
| Mute pill in the header | **Moved** | Mute belongs in the voice control capsule, where the thumb already is. |
| Watch/Strava connection detail on primary screens | **Moved** | It now lives in onboarding (once) and the Profile sheet. Primary screens show only the live number. |

---

## 3. V3 design system

**Mood:** *stadium floodlight.* White daylight UI for talking; true-black workout mode under the lights for moving. One accent, **signal orange**, taken from David's singlet and the race-number bibs.

### Color
| Token | Hex | Use |
| --- | --- | --- |
| `--v3-bg` | `#FFFFFF` | Every light screen |
| `--v3-fill` | `#F2F2F7` | iOS grouped gray: user bubble, composer, secondary buttons, grouped list background |
| `--v3-hairline` | `#E5E5EA` | Card borders, row dividers |
| `--v3-ink` | `#0A0A0A` | Primary text, primary dark buttons |
| `--v3-ink-2` | `#6E6E73` | Secondary text (≥4.5:1 on white) |
| `--v3-ink-3` | `#AEAEB2` | Placeholder text and disabled states only |
| `--v3-accent` | `#FF5A1F` | Signal orange: voice button, live HR line, route polyline, active states. One accent moment per screen. |
| `--v3-accent-ink` | `#E04A12` | Orange text on white (contrast) |
| `--v3-positive` | `#18804A` | Connected / ✓ text only (4.6:1 on white) |
| `--v3-workout` | `#000000` | Workout mode ground (Live Run, Finish) |
| `--v3-workout-fill` | `#1C1C1E` | Cards and capsules on black |
| `--v3-workout-ink-2` | `#98989F` | Secondary text on black |

There is no beige anywhere. Brand marks (Strava orange, Apple Watch black) appear only as small logo tiles.

### Type: SF Pro (native)
| Role | Font | Size / line | Weight | Tracking |
| --- | --- | --- | --- | --- |
| Display (hero headline) | SF Pro Display | 34 / 40 | 700 | -0.02em |
| Title (sheet titles) | SF Pro Display | 22 / 28 | 700 | -0.01em |
| Nav title | SF Pro Text | 17 / 22 | 600 | -0.01em |
| Body / David reply | SF Pro Text | 17 / 24 | 400 | -0.01em |
| Callout / user bubble | SF Pro Text | 16 / 22 | 400 | -0.01em |
| Subhead / row meta | SF Pro Text | 15 / 20 | 400 | 0 |
| Footnote / chart labels | SF Pro Text | 13 / 18 | 400–500 | 0 |
| Live metric (workout) | SF Pro Rounded | 96 / 96 (hero), 34 / 38 (secondary) | 700 | -0.02em, tabular-nums |
| Metric label | SF Pro Text | 13 / 16 | 500 | 0, sentence case |

### Spacing and shape
- 4pt grid. Screen side margin is **20**. Section gaps are 24–32, related items 8–12.
- Radii: buttons/pills `999`, cards `20`, sheets `28` (top corners), small tiles `10`, avatars round.
- Status bar 54pt (iPhone 15/16). Home indicator zone 34pt.
- Shadows: only on floating elements over content or maps: `0 8px 24px rgba(0,0,0,0.12)`. Never on cards inside a scroll.

### Components
- **Nav bar (the only top chrome):** 44pt tall, 20pt margins. Left: 36pt round **profile button** (runner monogram `F` on `--v3-fill`) that opens the Profile sheet. Centre: coach face avatar 24pt + coach name 17/600 + chevron 12pt, which opens the Coach Picker. Right: **live HR chip** `♥ 148`, 32pt tall on `--v3-fill`, visible only while a watch is streaming. Nothing else.
- **Composer (idle):** floating pill 52pt, `--v3-fill`, 20pt from the edges, sitting 8pt above the home indicator. Contains placeholder `Ask David` (17/400 `--v3-ink-3`) and a trailing 40pt ink **voice button** (waveform glyph, white). It stays ink rather than orange so orange means live data or voice activity only. The voice button turns into a send arrow when text is typed.
- **Voice bar (voice active, replaces composer):** the same 52pt pill footprint, carrying only a state word and two functional controls. Left: the state as text, `Listening` / `David is speaking` 15/500 ink. Right: 40pt mute (mic-slash, clearly a *mic* mute) on white and a 40pt **End** button (ink, white ✕). There's no waveform blob and no orb. The voice glow below shows activity.
- **Voice glow (replaces the orb entirely):** a Google / Siri-style ambient aura rising from the bottom edge behind the voice bar. It's a wide, heavily blurred ellipse, full screen width × ~220pt, centred on the bottom edge: `radial-gradient(ellipse at 50% 100%, #FF5A1F 0%, #FF9A3D 35%, rgba(255,184,77,0.35) 60%, transparent 75%)` at 45–60% opacity on white, 70–85% on black. It takes no layout space and sits behind content (absolute, pointer-events none). States: *idle* none; *listening* a low, calm amber band (~120pt tall); *David speaking* taller and more saturated orange, breathing with his voice level; *thinking* a slow left↔right shimmer. Mobbin: [Google listening](https://mobbin.com/screens/6446a9af-3532-4ed8-b83f-614e6963d748?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp), [Claude voice](https://mobbin.com/screens/1052f36b-9be7-458e-a041-ad086ef59602?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp).
- **Face avatar:** a circle filled with `--v3-fill` holding the transparent face PNG (`public/assets/coaches/{id}-face.png`), object-fit cover. No beige disc ever.
- **User bubble:** `--v3-fill`, 16/22, radius 20, max width 75%, right aligned.
- **David reply:** plain 17/24 text on white. No bubble, no avatar per message.
- **Inline card:** white, 1pt `--v3-hairline`, radius 20, full column width (350). Header 15/600 title + 13 meta. The footer is one action or source line, never plumbing.
- **Sheet:** white, top radius 28, grabber 36×5 `#D1D1D6`, title 22/700 left-aligned with a 30pt round close (`--v3-fill`, ✕). Grouped list rows are 56pt with fixed-width leading icon slots (32pt tiles).
- **Primary button:** 54pt, radius 999, `--v3-ink` with white 17/600. Use orange only for the voice button / live actions. Secondary is a text button 17/500 in ink.

### Character integration rules
0. **David is the vinyl figure. Nothing else represents him.** No orb, blob, sparkle or abstract "AI" glyph stands for David anywhere. Voice activity is the bottom glow, which is ambient light, not an entity.
1. **One David per screen.** Chat and sheets get the face avatar (24–44pt circle, transparent `*-face.png` on `--v3-fill`). Voice, Live Run, Picker, Reveal and Finish get the **full transparent cutout** (`design/v3/assets/*-cutout.png`). Never both.
2. Cutouts sit directly on the ground with no box, mask or halo. On white, add a soft elliptical contact shadow (`rgba(0,0,0,0.08)`, 60% of figure width) under the shoes. On black, use a subtle orange floor glow instead.
3. Reactions (callout, celebrate) replace the figure in place, at the same size and position. They never appear as a second floating copy.
4. Speech appears as a caption card next to the figure. Never more than 2 lines of display text.

### Assets
- Figures: `design/v3/assets/{david,nia,luca,mei}-cutout.png` (transparent, cropped to subject)
- David poses: `david-wave-cutout.png` (welcome wave), `david-crouch-cutout.png` (crouch)
- David reactions: `david-callout-cutout.png` (hands cupped, shouting), `david-celebrate-cutout.png` (mid-jump), `david-cheer-cutout.png` (landed, arms up)
- Faces: `public/assets/coaches/{id}-face.png` (transparent, full 1024² canvas) and `design/v3/assets/faces/{id}-face.png` (cropped)
- Template coach: `gavid-cutout.png` (Gavid Doggins: bald, heavily muscled drill-sergeant parody in all black; generated by `design/v3/generate-gavid.mjs`)
- Custom coach: `bruno-photo.png` (raw photo of a bronze bear statue by the canal), `bruno-cutout.png` (generated vinyl figure)

### Alpha pipeline (no character ever shows a box)
The Gemini renders come with a baked ivory studio backdrop. Feathering the edges or tinting the app to match is banned. Every character asset is matted to a true alpha channel instead:
- **Stills:** `design/matting/matte.swift` lifts the subject with Apple Vision (`VNGenerateForegroundInstanceMaskRequest`, macOS 14+) and writes a transparent PNG. Without `--crop` it keeps the source canvas, so `public/assets/coaches/{id}-{face,figure}.png` drop into the existing layouts. With `--crop` it trims to the subject for design work.
  `swiftc -O design/matting/matte.swift -o /tmp/matte && /tmp/matte public/assets/coaches public/assets/coaches/*-{face,figure}.jpg`
- **Reaction videos:** `design/matting/matte-videos.sh` splits each `public/assets/coaches/*.mp4` into frames, mattes every frame, and re-encodes two alpha formats per clip: `<clip>.webm` (VP9 + alpha for Chrome/Firefox/Android) and `<clip>.mov` (HEVC + alpha, `hvc1`, for Safari/iOS). Serve both with `<video>` sources ordered `.mov` (type `video/quicktime; codecs="hvc1"`) then `.webm`, and keep the `.mp4` only as a fallback.
- **New generations:** prompt for a *pure white* seamless background (not ivory) so the matte edge has maximum contrast, then run the same pipeline. Never ship a raw render.

---

## 4. Element audit per screen

Each element earns its place now or it's gone.

### 01 Onboarding: Connect (0:05–0:12)
- **Keep:** David wave cutout (a first impression of who you're talking to). Headline "Meet David." (the video's title line). One sentence on what he needs. Two single-line rows, Apple Watch and Strava, each with a logo tile and the name only (no "Live heart rate" / "30-day baseline" subtitles: each source feeds far more than one metric). A trailing Connect button turns into the live value (♥ 72 bpm) or ✓ Synced. Primary `Continue`.
- **Deleted:** pagination dots, skip link, privacy paragraph (it lives in the system permission prompt), the nav bar (there's nothing to navigate yet).

### 02 Coach picker (0:12–0:20): two frames, 02a David speaking, 02b Gavid Doggins speaking ("Fynn, who’s gonna carry the boats?!"). Roster order: Nia, David, Gavid, Luca, Mei.
- **Keep:** the grabber/close of a sheet over chat. Title "Choose your coach". The large centred cutout with neighbours peeking. Name + one-line personality. A speech bubble with the coach's voice line and a playing waveform (the reaction beat in the video). Page dots. `Coach with David` primary. `Create your own` text link with a camera glyph.
- **Deleted:** 2×2 grid, per-card Preview buttons, checkmark badges, voice style list.

### 03 Custom coach (0:18–0:24): four frames
1. **Capture:** a full-bleed dark viewfinder with a statue photo, a circular framing guide, "Point at anyone. Or anything." One shutter, plus a library thumbnail left and a flip button right. Close top-left.
2. **Name & voice:** a photo thumbnail (circle) at the top. `Name` field ("Bruno"). One `How should he talk?` field with a mic to dictate ("Gruff Berlin bear. Short sentences. Zero excuses."). `Sculpt my coach` primary. Deleted: vibe pills, appearance textarea, voice-style list.
3. **Sculpting:** the photo inside an orange progress ring with a shimmer sweep, and "Sculpting Bruno…" with one sub-line. Nothing else.
4. **Reveal:** the Bruno cutout, large, with the contact shadow. "Meet Bruno." A speech bubble with his first line. `Start running with Bruno` primary and a `Try again` text link.

### 04 Live run, proactive voice (0:24–0:35): workout mode
- **Keep:** a black ground. Top: elapsed time 17pt tabular and a GPS/route name. The **pace** hero numeral (96pt) with its label and a delta vs. last Tuesday (`−8 s` in orange). HR and distance as two secondary numerals. The David callout cutout at the right/bottom with a caption card "8 sec faster than Tuesday. Don't drop it now!". Bottom voice capsule: mute · End (hold).
- **Deleted:** nav bar, composer, chat history, suggestion pills, map.

### 05 Chat + inline chart (0:35–0:46)
- **Keep:** the nav bar (profile · David ⌄ · ♥ 162). The user's spoken question as a bubble (voice transcript). David's two-sentence reply. The **chart card**: title "Heart rate vs. your normal", `+11 bpm` in accent, an SVG with today's orange line against the dashed gray 30-day baseline, x labels, and the footer `Apple Watch · Strava 30-day average`. Voice bar at the bottom, since this is hands-free.
- **Deleted:** orb row, Mute pill, floating figurine, suggestion pills, Chat|Map tabs, F13 footer.

### 06a Chat + inline route card (0:46–0:52)
- **Keep:** the same nav bar. User bubble "Where's the nearest hill for a 30-second finisher?". One-line reply. The **route card**: mini-map (light streets, canal, orange polyline, pin), title "Stairs at Böcklerpark", meta `350 m · 2 min · 12 m climb`, primary `Start route` inside the card. Voice bar.
### 06b Live navigation (0:52–0:55)
- **Keep:** full-bleed light map. Orange polyline with a current-position dot and a destination pin. Top maneuver card (black, white text: arrow + "Left onto Paul-Lincke-Ufer" + "120 m"). Bottom floating **David voice pill**: face avatar, a live caption line, mute, end route. A small HR chip on the map's top-right.
- **Deleted:** tab bar, map layer buttons, recenter clutter (one recenter button max).

### 07 Finish & celebration (0:55–1:07)
- **Keep:** black workout-mode hero with confetti limited to the hero zone. David cutout (celebrating) on an orange floor glow. A big "Boss fight: won." headline with a sub-line "30-second finisher · peak 176 bpm". A summary sheet (white, rising from the bottom) holding a 2×2 grid of Distance 5.24 km, Time 27:48, Avg pace 5:18 /km and Avg HR 154, plus one line from David: "Fastest Canal loop this month." `Done` primary and a share icon button.
- **Deleted:** splits table, map thumbnail, achievements carousel, upsell.

### 08 Profile sheet
- **Keep:** a sheet over chat. Identity row (monogram, Fynn, "24 km this week"). **Coach** group: the active coach row (face, name, Change) and Create your own. **Sources** group: Apple Watch "Connected · 72 bpm", Strava "Connected". **Voice** group: Voice replies toggle, Proactive callouts toggle.
- **Deleted:** HR demo simulator (dev tooling, not consumer UI), Gradium voice name (plumbing).
