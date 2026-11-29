# paper agent status

Owner: paper agent. **Done.** Deliverable: Paper file *David — Running Coach App*, page **Launch video — App screens (final)**.
Copy and numbers follow `PLAN.md`. Structure follows the real app (`public/coach.html` / `coach.css`, including the app agent's new demo CSS), so the Paper frames and the app recordings line up.

## Page layout

One row per S-id. Column 0 is a spec card ("Sxx · spec + motion") with the beat, copy notes and the motion of every keyframe. Keyframes run left → right (① start … final) at 470 pt spacing. Frame names carry the moment in the motion (t=…).

| Row (y) | Artboards (left → right) | Shows |
|---|---|---|
| S01 App open (0) | ① App opens, David crouched (0.1 s) · ② stands up (0.5 s) · ③ waves (2.5 s) · ④ Home at rest (4.0 s, final) | Chat home: nav (profile · "David ⌄"), real `david-welcome` alpha-clip frames, "Hey Fynn.", "Last run yesterday", `Start a run`, composer "Ask David" + ink voice button |
| S02 Connect watch (1100) | ① Connect · ② Connecting… · ③ ✓ pops + row flashes orange · ④ ✓ ♥ 72 bpm live (final) | Onboarding "Meet David." with the app's lede; rows **Wahoo ELEMNT** and Strava "Sign in"; `Continue` |
| S03 Coach picker (2200) | ① David speaking L01 · ② swipe mid-drag · ③ Gavid speaking L02 · ④ tap "Create your own" | Sheet "Choose your coach", carousel (neighbours .82 / 35 %), name, role ("The straight talker" / "Stay hard"), speech bubble + playing waveform under the role, dots, `Coach with David/Gavid`, camera + "Create your own" |
| S04 Custom coach (3300 + 4400) | ① photo library · ② bear photo lifts · ③ photo flies into the thumb · ④ "Your coach" form at rest / ⑤ Sculpting 30 % · ⑥ 85 % + shimmer · ⑦ ring completes · ⑧ Bruno springs in · ⑨ "Meet Bruno." + L03 (final) | iOS photo picker (library, not camera; tiles are crops of our own footage, no house numbers/plates/street names) → Name "Bruno", "How should he talk?" "Gruff Berlin bear. Short sentences. Zero excuses.", `Sculpt my coach` → "Sculpting Bruno…" / "This takes about a minute." → Bruno **reveal pose**, L03 bubble, `Start running with Bruno`, "Try again" |
| S05 Live voice (5500) | ① Listening, F1 transcribing · ② heard, Bruno thinking · ③ L04 streaming · ④ L04 complete (final) | Black live-run view: elapsed **12:40**, pace 5:12 /km, "−8 s vs yesterday" (rises with the answer), ♥ 158 bpm, heard bubble (right), caption card (left), Bruno listen → talk pose, capsule "Listening / Thinking / **Speaking**" + talk, coach-mute, pause, End |
| S06 Push-up chart (6600) | ① Listening, F2 · ② L05 streaming, card enters · ③ line draws, count-up · ④ 380 / 400 (final) · ⑤ card lifts off the phone (editor) | Chat (nav: Bruno avatar, ♥ 142) + workout banner **"Run · 14:05"** / "Back to run". F13 Espresso card "Push-ups this month", 380 / 400, "20 to go", cumulative orange line vs dashed goal 400, axis **Nov 1 → Today**, footer "F13 Espresso" |
| S07 Maps tool (7700) | ① Listening, F4 · ② tool working · ③ ✓ 350 m · 2 min, L06 streaming · ④ final | Nav ♥ 151, workout banner **"Run · 16:10"**. Two-line tool row: line 1 "Google Maps · Directions" + spinner → green check-dot, line 2 "350 m · 2 min"; L06. **No map.** |
| S09 Finish (8800) | ① Bruno pops in, confetti · ② sheet rises, stats stagger · ③ Run done + L08 (final) | Black hero, Bruno **celebrate pose**, "Run done." with sub-line L08 "That's how it's done."; numbers only in the 2×2 sheet grid 3.2 km / 17:40 / 5:31 /km / 176 bpm Peak heart rate; `Done` |
| S10 Stinger (9900) | ① voice idle, glow off · ② listening, amber glow · ③ L09 starts, glow rises · ④ L09 peak, glow fully lit (final) | Chat thread ending in F7 "Nice session, Bruno." and L09; the "orb" is the V3 voice glow (no orb object) |
| S08 Bruno big (11000) | one 1920×1080 overlay layout on transparent | Bruno **callout pose** large right, L07 caption card, HR capsule at sprint peak (176 bpm orange · 4:05 /km); spec card lists pose per line |

Bruno art = the final assets in `public/assets/coaches/` (`bruno-avatar.png` in the nav, `bruno-{reveal,listen,talk,celebrate,callout}-cutout.png`). Faces/coaches for David, Gavid, Nia, Luca from `design/v3/assets/`.

## Motion specs (aligned with the app's implementation in coach.css)

Times in ms unless marked s. `out-expo` = `cubic-bezier(.2,.9,.3,1)`; `pop` = `cubic-bezier(.2,.9,.3,1.2)`; `reveal` = `cubic-bezier(.2,1.15,.35,1)`; `in-out` = `cubic-bezier(.65,0,.35,1)`.

| S-id | Moment | Element · property | Duration / easing | Notes |
|---|---|---|---|---|
| S01 | App open | `.home` opacity 0→1, y 12→0; title `rise` | 450 out-expo; title +180, 500 | |
| S01 | David stands up | `david-welcome` alpha clip plays once | 4.03 s | crouch 0.0 → standing 0.5–1.0 → wave 2.0–3.2 → rest 4.0; clip fades 180 over the identical still cutout |
| S02 | Tap Connect | pill (white on grouped gray) scale .96 | 100 ease-out | |
| S02 | Connecting | 14 pt spinner + "Connecting…" | 1 turn / 800 linear | hold ≥ 1.0 s |
| S02 | Live | green check-dot pop scale .5→1.12→1; row flash orange 14 %→0; "72 bpm" fade | 420 pop; 1.1 s ease-out; 300 | heart beats at 60/bpm = 833 ms: scale 1→1.22→.96→1; nav HR chip `pop` 450 |
| S03 | Sheet in | translateY 40→0 + fade; backdrop black 32 % | 320 out-expo | |
| S03 | Coach speaking | 4 bars 6→16 pt, orange while playing; figure talk-bob | 900 loop, stagger 150; 420 alternate | |
| S03 | Swipe David → Gavid | track one slide (≈215 pt) | spring 260/30 ≈ 450 | on snap: opacity .35↔1, scale .82↔1 (origin bottom) 250; info swaps; L02 plays |
| S03 | Tap "Create your own" | gray pill + scale .97 | 100 | |
| S04 | Lift | bear tile scale 1.08, radius 0→12, shadow `0 18px 40px rgba(0,0,0,.28)`; others → 55 % | 180 ease-out | library, never the camera |
| S04 | Photo → thumb | shared element to 112 pt circle | spring 300/28 ≈ 420 | picker slides down; "Your coach" sheet 320 out-expo |
| S04 | Name + voice | "Bruno" 60/char; vibe word by word | ≈110/word | |
| S04 | Sculpting | ring progress; shine band 105° across the photo; photo breathes to 1.03 | clip length; 1.7 s loop; 2.4 s alternate | step children `rise` 450, stagger 80/140 |
| S04 | Reveal | Bruno y 34→0, scale .82→1, blur 8→0; orange glow behind | 800 reveal; glow 1.6 s | title `rise` +300, L03 bubble +500, buttons +700 (500 each) |
| S05 | Fynn speaks | heard bubble `bubble-in` (scale .9→1); words fade + blur 4→0 | 320; 220 per word, paced by audio | interim word gray; Talk button white while listening |
| S05 | Thinking | caption card with 3 dots; glow shimmer ±12 % | 1.2 s pulse; 2.4 s | |
| S05 | Bruno answers | `card-in` y 18→0, scale .98→1; L04 word by word; heard bubble → 50 %; delta `rise` | 500 out-expo; 340 per word, stagger = speech rate; 300; 400 | glow h 220+80·level, op .85, 120 linear; listen → talk pose |
| S06 | Chart card | `card-in` | 500 out-expo | after first words of L05 |
| S06 | Line draws | stroke-dashoffset len→0; "380" counts up | 1.2 s in-out | area fill fades in +400; end dot pop ≈250 |
| S06 | Lift-off (editor) | card scale 1→1.9, y −120, shadow `0 30px 60px rgba(0,0,0,.25)`; phone dims 30–60 % | spring 200/24 ≈ 600 | |
| S07 | Tool call | tool row `card-in` (line 1 + spinner) | 500; 800/turn, hold ≥ 900 | voice bar "Bruno is thinking" |
| S07 | Tool done | spinner → check-dot pop; line 2 "350 m · 2 min" fades in below | 420 pop; 250 | then L06 streams. No map. |
| S09 | Finish | Bruno `reveal-pop`; confetti in hero only | 800 reveal; ~2.6 s per piece, staggered | floor glow fades up |
| S09 | Summary | "Run done." `rise` +200; sub-line L08 `rise` +300; sheet in; stat cells `rise` | 500; 500 out-expo +150; from +450, stagger 70 | numbers only in the grid |
| S10 | Stinger | glow 0 → listening (h 170, 90 %, hue +12°) → speaking (h 220+80·level, op .5+.1·level) | 500 ease; 120 linear | hard cut on the last word of L09 |
| S08 | Overlay | caption card pop scale .9→1 + fade | 320 `cubic-bezier(.2,.9,.3,1.15)` | HR capsule 158 → sprint 166 → 176, ticks per beat, orange at 176 peak |

## Decisions applied (from main)

1. Elapsed: S05 12:40 (live top), S06 14:05 and S07 16:10 (chat workout banner "Run · …"), finish 17:40.
2. S05 capsule keeps talk, coach-mute, pause and End; state label "Speaking" (also "Listening" / "Thinking" in ① / ②).
3. S07 tool row on two lines: "Google Maps · Directions" + spinner → ✓, "350 m · 2 min" below. Same row in S10's thread.
4. S06 chart axis "Nov 1" / "Today"; cumulative line ends at 380; dashed goal 400 (all chart copies, S06, S07 and S10).
5. S09: "Run done." + sub-line "That's how it's done."; numbers only in the 2×2 grid; sheet tightened.

6. Heart rate (PLAN.md): S05 ♥ 158, S06 nav chip ♥ 142, S07 nav chip ♥ 151, sprint 166 → 176 (S08 capsule). S10 has no chip (run finished).

## Log
- Page created; S01–S04 built before a machine crash; Paper content survived. Resumed, posted motion specs early.
- Swapped my helper Bruno face for the final `bruno-avatar.png` and pose cutouts (reveal, listen, talk, celebrate, callout).
- Aligned S02/S05/S07/S09 details with the app agent's CSS (check-dot, row flash, heard bubble, tool row, reveal-pop, stat stagger).
- All S01–S10 rows plus spec cards done; screenshots reviewed. Nothing committed.
- Applied main's five final decisions (elapsed times, capsule, two-line tool row, Nov 1 axis, S09 sub-line); re-screenshotted.
- Set S06/S07 nav HR chips to 142 / 151 per PLAN.md. Done.
