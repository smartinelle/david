# app agent status

Owner: app agent. Deliverables: `media/screens/<S-id>.mp4` (1170×2532, 30 fps, H.264) + `media/screens/manifest.json` + `media/screens/stills/`.

## Survey: what exists per screen (gap list)

| S-id | Exists in app | Gap → what I build |
|---|---|---|
| S01 App open | Chat home with static David cutout, greeting "Hey, it's David. What do you feel like doing today?", composer + ink voice button. `david-welcome.{mov,webm}` (crouch → stand → wave, 4 s, alpha) exists but is **not used** anywhere. | Home plays the welcome clip once (real feature, .mov/hvc1 + .webm), lands on the standing frame. Demo greeting "Hey Fynn." |
| S02 Connect watch | Onboarding + Profile have a generic "Heart-rate monitor" row; pairing only works in the native iOS shell. No connecting / live states. | Source row states: Connect → connecting spinner → ✓ "♥ 72 bpm" with glow pulse; device name ("Wahoo ELEMNT"); HR chip pops into the nav bar. |
| S03 Coach picker | Carousel sheet "Choose your coach", bubble + waveform, dots, "Create your own". Preview lines differ from L01/L02. | Demo lines L01/L02, scripted swipe (spring), speaking figure bob while the line plays. |
| S04 Custom coach | Capture → details → sculpting (conic ring, no shimmer) → reveal. No in-app photo grid (OS picker), no dictation, no reveal animation. | Photo library sheet (demo), photo lift-out into the thumb, typed name, dictated vibe, ring + shimmer sweep, spring reveal + L03 bubble. Bruno assets copied to `public/assets/coaches/bruno-*`. |
| S05 Live voice | Live run view (black): pace hero, HR, distance, caption card, coach callout cutout, voice capsule. No user transcript, no delta vs. yesterday. | Live transcript caption (word by word), "−8 s" delta, Bruno reply streaming into the caption card, speaking glow. |
| S06 Push-up chart | Inline chart cards (server SVG), footer = data source. No push-up metric, no draw-in. | Chart card "Push-ups this month", 380 / 400, cumulative line vs. dashed goal, draws itself, footer "F13 Espresso" (demo only, per PLAN). |
| S07 Maps tool | Nothing (route card only in native shell). | Tool row "Google Maps · Directions" spinner → ✓ "350 m · 2 min" in the thread. No map. |
| S08 | n/a (Bruno large on alpha) | Owned by bruno agent clips; not an app recording. |
| S09 Finish | Black finish view, celebrate cutout, 2×2 stats, coach line. No confetti, no count-up. | Confetti in hero zone, stat count-up, Bruno celebrate, 3.2 km · 17:40 · 5:31 /km · peak 176, L08. |
| S10 Stinger | Voice glow (bottom aura) exists; design bans an orb. | Voice bar "Bruno is speaking" + glow breathing with L09 amplitude. |

## Approach
- Demo mode: `public/coach.html?demo=launch&scene=Sxx` loads `public/demo.js` (returns at once without `?demo=launch`). It fakes the API, voice and sensors with the data sheet, keeps storage in memory, and drives the real app functions (hook: `window.davidDemo.attach(...)` at the end of coach.js init).
- Recorder: `node scripts/record-demo.mjs [S01 …]` (Playwright in `.local/recorder`). Virtual clock (paused, stepped 1/30 s), every CSS/WAAPI animation paused and set to virtual time, every `<video>` seeked to virtual time, so frames are exact. 390×844 @3× → 1170×2532 H.264 High, CRF 12, bt709. Status bar 9:41 + home indicator drawn in-page as a top-layer popover. Voice timings and loudness envelopes come from `media/vo/manifest.json` + wavs when present.
- Real app features built (not demo-only): alpha motion clips over cutouts (welcome on home, listen/talk/reactions in live view, celebrate on finish, all Bruno poses registered); word-by-word reply reveal; two-line tool row; source row Connect → Connecting… → ✓ Connected → ♥ 72 bpm; HR chip pop + heartbeat at the live bpm; live transcript bubble + "−8 s vs yesterday" in live view; capsule label one short word; sculpt shimmer; reveal spring; finish confetti + count-up + coach line as sub-line + peak HR stat; Bruno voice `gruff-bear` (Fafnir, rewrite_rules en, kept on the bare retry too) + vibe mapping.
- Demo-only: iOS photo library stand-in, dictation mic, touch dots, push-up chart data with "F13 Espresso" footer (PLAN), hidden distance cell, capsule shows mute + End only.

## Divergences from Paper spec (status/paper.md)
- S04 starts on the capture screen and taps the library button (0.45 s) before the photo library slides up (the real app flow).
- Reply text uses the PLAN copy verbatim (numbers as words, e.g. "Three hundred eighty."), typographic apostrophes.
- Dictation 150 ms/word (spec 110) so the words are readable.

## Scenes: ALL FINAL (media/screens/, manifest.json has duration + events; B-scenes also lineStart)
| Scene | Dur | Notes |
|---|---|---|
| S01 | 5.4 | welcome clip: crouch → stand (0.6) → wave (2.1) → rest (4.1) |
| S02 | 5.2 | onboarding, Wahoo ELEMNT Connect → Connecting… → ✓ Connected → ♥ 72 bpm, Continue → home with chip |
| S03 | 6.6 | picker L01 → swipe → L02 → tap Create your own (real VO lengths) |
| S04 | 13.2 | capture → library → bear lifts into thumb → "Bruno" → dictation → sculpt → bruno-reveal clip + L03 |
| S05 | 9.3 | live 12:40, 5:12, −8 s, 158; F1 transcript; listen → talk clip; L04 caption; text column clear of Bruno |
| S06 | 11.9 | chat 14:05, 142; Bruno in the chat (voice figure); F2 → L05 + real F13 Espresso chart → F3 |
| S07 | 10.1 | chat 16:10, 151; F4 "How many meters?", two-line Google Maps tool row, new L06, F5 |
| S09 | 6.2 | live 17:36 → End → finish; celebrate; L08 at +0.6 s as sub-line; 3.2 km · 17:40 · 5:31 · peak 176 |
| S10 | 7.5 | home Bruno listen → talk, L09 as title words, voice glow |
| B-COLD | 4.1 | live, bruno-callout, L04b at clip 0.7 (lineStart 0.8) |
| B-L04 | 6.6 | live, bruno-urge, "Don't drop it now" (3.94) at clip 4.4 (lineStart 0.6) |
| B-L05 | 6.4 | chat + Espresso chart, talk → bruno-getdown, "Get down" (4.05) at clip 2.6 (lineStart 0.6) |
| B-L06 | 6.8 | chat, two-line tool row done → bruno-talk in 4.0 (lineStart 1.4) |
| B-L07 | 5.9 | live sprint 4:05, HR 166 → 176, bruno-sprint "Sprint it" (1.67) at clip 1.37 (lineStart 0.6) |
| B-L08 | 4.5 | End → finish, celebrate starts on finish, L08 at clip 0.6 (lineStart 1.47) |
| B-L09 | 5.8 | home, listen → bruno-talk in 4.5, L09 title words + glow (lineStart 0.5) |

Re-render anything: `node scripts/record-demo.mjs [S01 … B-L09]` (Playwright in `.local/recorder`: `npm i playwright` there).

## Espresso chart
`public/assets/demo/pushups-espresso.svg`, made once by `node scripts/generate-pushup-chart.mjs` through server/espresso.mjs (deterministic for this prompt). Espresso uses its own template (x labels Nov 1, 4 … 28; it would not do "Today"; footnote "Some figures are approximate"). The file is untouched; the chart card themes it to V3 via Espresso's data-role hooks (coach.css), demo.js crops the viewBox to the plot.

## Word timings (whisper.cpp small.en on media/vo)
L04 "don't" 3.94 · L05 "Get" ~4.05 · L07 "sprint" 1.67, "all" 3.05 · L09 "seven" 3.85.

## Log
- Survey done, gap list written.
- Machine crash; resumed. Recorder lives in `scripts/record-demo.mjs`.
- S01–S10 rendered and reviewed frame by frame; recorder fix: animations finished before the scene are no longer rewound at frame 0.
- Coordinator items done: gruff-bear voice, elapsed clocks, HR per scene, short capsule label, two-line tool row, finish sub-line, chart axis, WebKit blur fix (verified in Playwright WebKit), real Espresso chart.
- Bruno-in-app: chat voice-mode figure added (real feature); all 7 B-scenes rendered and reviewed. Live layout: transcript/reply column ≥ 16 pt clear of Bruno's head, figure −10 %.
- Final pass done: 16 videos, 56 stills, manifest complete. Unit tests pass (14/14 run, rest skipped). Normal app (no ?demo) checked: no demo hooks, real storage, welcome clip.
- Later (after the video, per main): run-screen bar voice-only (talk + End), rest of the audit.

## 13:37 status (stopped for the final render)
- User reversed the dark in-run Q&A: answers during a run stay in the WHITE chat. Code: `liveResultsOn()` returns false (dark live-rich CSS/markup still present, unused; remove after 14:00).
- media/screens WRONG right now: S06, S07, B-L05 are the rejected dark versions; B-L06 is truncated (4.8 s). Correct white renders are complete in `media/screens/.tmp-<id>/<id>.mp4` (S06 11.87, S07 10.07, B-L05 6.43, B-L06 6.80 with the "Two minutes" chop). Move them into place after 14:00.
- Still to do after 14:00: real app stays in the chat during a run (no auto-jump to live); compact run strip (pace 5:12, −8 s) under the banner; white re-records of B-COLD, S05, B-L04, B-L07 (166 · 4:40 hold coded); B-L09 "Seven sharp." chop (coded, not recorded).
- Done since last log: clip crossfade (no flash of the still cutout on a clip swap, real app), talk-loop chop timing helper, B-L07 hold-then-climb timing (coded).
