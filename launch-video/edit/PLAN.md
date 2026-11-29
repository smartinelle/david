# DAVID launch video: final edit plan (single source of truth)

All agents work from this file. If you change a fact here (a line, a number, a path),
say so in your status file and in your message to `main`. The coordinator (main) owns this file;
agents propose edits, they don't silently rewrite other agents' sections.

- **Footage:** 15 clips, nothing can be re-shot. Raw files: `~/Downloads/IMG_9781.MOV … IMG_9821.mov`
  (3840×2160, 30 fps, HEVC, landscape, stereo AAC 48 kHz). Read-only.
- **Delivery:** 1920×1080, **30 fps** (matches the footage), H.264 + AAC 48 kHz, ≤ 2:00 (target ≈ 1:50).
- **Language:** everything spoken and on screen is **English**.
- **Design:** V3 design system (`design/v3/README.md`): white `#FFFFFF`, near-black `#0A0A0A`,
  one accent signal orange `#FF5A1F`, SF Pro, hairlines. Coach figures always on true alpha, never a box.
- **Privacy:** the house number "16" (IMG_9786, 9818, 9819), the doorbell panel and every readable
  licence plate (9792, 9815, 9818, 9819) are blurred or cropped out. No street names on screen.
- **Workspace:** `launch-video/edit/` (Remotion project + scripts). Heavy files go in
  `launch-video/edit/media/` (git-ignored). Status notes: `launch-video/edit/status/<agent>.md`.
- **Nobody commits.** main commits at the end.

## Cast and voices

| Who | Voice (Gradium) | Where |
|---|---|---|
| Fynn | his own recorded voice from the clips | runner |
| David (default coach, picker #1) | `warm-direct` · Garrett (as in the app) | picker only + brand (title, end card) |
| Gavid Doggins (picker #2) | `hype-sarge` · Russell (as in the app) | picker only |
| **Bruno** (custom bear coach) | **Fafnir** `0rkPepm3KkWfeQYs` (Gradium catalogue, German accent), `rewrite_rules: "en"`, `padding_bonus: -0.2`, temp 0.6 → app style `gruff-bear` "Gruff & Dry" | from the reveal on, every coach line |

Speech windows measured by the sound agent (supersede the table below): F5 starts at 1.35 s, F6 "Okay." 2.66–3.00 s, F7 4.00–5.25 s; F0 "Cute." is clipped at the clip start. Exact in/outs: `media/vo/manifest.json`.

## Data sheet (every number on screen and in every line must match this)

- Today's pace while running: **5:12 /km**, yesterday **5:20 /km** → **8 s faster**. HR **158 bpm**.
- Push-ups this month: **380**, monthly goal **400** → **20 to go**.
- Way home: **350 m**, **about 2 min** (Gemini calls the Google Maps Directions tool; **no map widget** on screen).
- Sprint: HR climbs **166 → 176 bpm**, pace **4:05 /km**.
- Finish: **3.2 km · 17:40 · avg 5:31 /km · peak 176 bpm**.
- HR source: **Wahoo ELEMNT** watch, connected in the app (♥ 72 bpm resting at the door).
- Tomorrow: **7:00**.
- HR chip per scene: S05 **158**, S06 (stopped for push-ups) **142**, S07 (jogging again) **151**, sprint 166 → 176.
- Elapsed clock on screen: S05 **12:40**, S06 **14:05**, S07 **16:10**, finish **17:40**.
- Push-up chart (S06): cumulative push-ups, Nov 1 → today (Nov 29), ending at **380**, dashed goal line **400**; axis "Nov 1" / "Today". Curve shape is illustrative.

Decisions on Paper/app layout flags (main, final):
- S05 live capsule: keep mute + End; the status label is just "Speaking" (no coach name) so it never truncates.
- S07 tool row is **two lines**: "Google Maps · Directions" (with spinner → ✓) and below it "350 m · 2 min".
- S09: title "Run done." with L08 "That's how it's done." as the sub-line; the numbers appear **only** in the 2×2 grid (3.2 km · 17:40 · 5:31 /km · 176 peak), not repeated as a string.

## Lines (final copy)

Fynn's lines are his recorded audio (transcribed). Coach lines are generated (Gradium) and mixed in.

| ID | Who | Line | Clip / beat |
|---|---|---|---|
| L01 | David | "Hey Fynn! Ready when you are." | picker, coach 1 (Fynn: doubtful face) |
| L02 | Gavid | "Who's gonna carry the boats?!" | picker, coach 2 (Fynn: even more doubt) |
| L03 | Bruno | "I'm Bruno. Less talking. More running." | reveal → Fynn: **"Cute."** (IMG_9789 0.0 s) |
| F1 | Fynn | "Bruno, am I faster than yesterday?" | IMG_9791 1.0–3.3 s |
| L04 | Bruno | "Eight seconds faster than yesterday. Heart rate's fine. Don't drop it now." | answer to F1 (cold open teases "Don't drop it now!") |
| F2 | Fynn | "Bruno, what's my push-up count this month?" | IMG_9804 0.0–2.5 s |
| L05 | Bruno | "Three hundred eighty. Twenty short of four hundred. Get down." | answer + F13 chart |
| F3 | Fynn | "Okay, twenty more." | IMG_9804 4.0–6.2 s |
| F4 | Fynn | "How many meters?" (audio trimmed before "to the hotel"; L06 carries "home") | IMG_9808 2.1–3.7 s |
| L06 | Bruno | "Three hundred fifty meters to your door. Two minutes at this pace." | answer (Google Maps tool call) |
| F5 | Fynn | "Ah, nice!" | IMG_9810 0.0–2.2 s |
| L07 | Bruno | "Last hundred meters. Sprint it. All the way to your door!" | before sprint |
| F6 | Fynn | "Okay." → sprints | IMG_9815 1.5–2.9 s |
| L08 | Bruno | "That's how it's done." | finish / celebrate |
| F7 | Fynn | "Nice session, Bruno." | IMG_9821 3.5–4.9 s |
| L09 | Bruno | "Solid work, Fynn. Same time tomorrow. Seven sharp." | stinger → hard cut |

## Timeline (v1, the editor refines in/out points; keep the order)

| Time | Footage (in–out s) | On top | Audio |
|---|---|---|---|
| 0:00–0:03 | Cold open: IMG_9792 hardest running moment toward camera (~10–13) | Bruno pops in big at the corner: "Don't drop it now!" (end of L04) | music at its peak, breathing; **hard cut to silence** |
| 0:03–0:08 | IMG_9781 leaving the flat (0–4.9) | **"Meet David."** kinetic type *over the footage* (no white card), orange period | silence → one UI click, footsteps |
| 0:08–0:14 | IMG_9786 out of the front door, looks at phone | Phone PiP: **S01** app opens, David stands up | door, street |
| 0:14–0:17 | IMG_9788 watch tap (~18–20) | **S02** Wahoo ELEMNT connects, ♥ 72 bpm | UI pop |
| 0:17–0:31 | IMG_9788 picking (~0–14): doubt (~3), doubt (~6), idea (~10), smile (~12–14) | **S03** picker David → L01, Gavid → L02; **S04** create your own → bear photo from library → name + "how should he talk" → sculpting → reveal "Meet Bruno." → L03 | playful SFX, J-cuts |
| 0:31–0:35 | IMG_9789 "Cute." walking, then starts running | phone shrinks away | |
| 0:35–0:43 | IMG_9791 F1 → | transcript of F1 appearing live (S05), then **Bruno big, no phone**, talking (L04); live HR capsule `158 bpm · 5:12 /km · −8 s` | **orchestra drops in** on "Don't drop it now" |
| 0:43–0:49 | montage IMG_9792, IMG_9795 (wide boulevard), optionally 9798 | capsule only | music |
| 0:49–1:01 | IMG_9804 F2 → push-ups | **S06** transcript F2 → Bruno reply + **F13 Espresso chart** "Push-ups this month 380 / 400" that lifts off the phone big and draws itself → L05 → F3 → push-ups | music ducks for the question, back up on the reps |
| 1:01–1:08 | IMG_9808 F4, IMG_9810 F5 | **S07** transcript F4 → tool chip "Google Maps · Directions" (working → done) → Bruno reply L06 (no map) | duck, then surge |
| 1:08–1:18 | IMG_9815 L07 → F6 → sprint (speed ramp) | Bruno big for L07; HR capsule climbs 166 → 176, orange peak | music climbs |
| 1:18–1:25 | IMG_9818 past the van to the door, IMG_9819 at/through the door | **S09** finish: Bruno celebrates, stats; L08 | final chord |
| 1:25–1:32 | IMG_9821 hallway, F7 | phone/orb: L09 | music out for the line → hard cut |
| 1:32–1:46 | — | **Under the hood** partner infographic (IG·04): Gemini (brain, figure, reactions, Google Maps tool calling) · Gradium (voice) · F13 Espresso (charts) · Aikido (security); context row: Google Maps · Wahoo · Strava · Apple Watch | pizzicato / clicks |
| 1:46–1:51 | — | End card (IG·05): vinyl David hop, "David is your *live* coach." | stinger, fade |

## Phone screens (S-ids): shared contract for the app recordings AND the Paper designs

Portrait, 390×844 pt, recorded at 3× (1170×2532) 30 fps. Copy must be identical in app and Paper.

- **S01 App open:** chat home, David stands up (existing `david-welcome` clip), greeting "Hey Fynn." (or the app's existing greeting), composer + voice orb.
- **S02 Connect watch:** row "Wahoo ELEMNT" with Connect button → connecting → "♥ 72 bpm" live, micro check + glow pulse.
- **S03 Coach picker:** sheet "Choose your coach", David centred speaking L01 (bubble + playing waveform) → swipe → Gavid speaking L02 → "Create your own" link.
- **S04 Custom coach:** photo library grid → bear photo lifts out → name field "Bruno", "How should he talk?" dictated: "Gruff Berlin bear. Short sentences. Zero excuses." → `Sculpt my coach` → "Sculpting Bruno…" ring + shimmer → reveal "Meet Bruno." + bubble L03 → `Start running with Bruno`.
- **S05 Live voice, question:** live run screen or chat; Fynn's speech transcribing word by word ("Bruno, am I faster than yesterday?"), Bruno reply streaming in with the speaking orb.
- **S06 Push-up chart:** transcript F2 → Bruno reply L05 + inline F13 Espresso chart card: title "Push-ups this month", big "380 / 400", daily bars or cumulative line in orange against the goal line, footer "F13 Espresso".
- **S07 Maps tool:** transcript F4 → small tool row "Google Maps · Directions" (spinner → ✓ "350 m · 2 min") → Bruno reply L06. **No map.**
- **S08 (no phone):** Bruno large on alpha, talking/callout, used for L04, L07 and the cold open.
- **S09 Finish:** Bruno celebrates; "3.2 km · 17:40 · 5:31 /km · peak 176" summary; L08 as caption.
- **S10 Stinger:** voice orb lights up while L09 plays (phone in hand / orb close-up).

## Asset contracts (paths the editor reads)

| What | Owner | Path |
|---|---|---|
| Footage proxies 1080p H.264 + footage log | editor | `media/footage/<clip>.mp4`, `footage-log.md` |
| Voice lines | sound | `media/vo/<ID>.wav` (48 kHz mono, peak-safe, loudness-matched) + `media/vo/manifest.json` `[{id, who, text, voice, file, duration}]` |
| Music + SFX | sound | `media/music/*.wav`, `media/sfx/*.wav` + `media/music/manifest.json` (bpm, hit times) |
| App screen recordings | app | `media/screens/<S-id>.mp4` (1170×2532, 30 fps) + `media/screens/manifest.json` with event times (e.g. `replyAppears: 2.4`) |
| Bruno motion clips on alpha | bruno | `public/assets/coaches/bruno-<pose>.{mp4,webm,mov}` + copies in `media/bruno/` (incl. `-prores.mov` ProRes 4444) + `media/bruno/manifest.json`. **Done:** talk (8 s), urge (8 s), callout, sprint, getdown, celebrate, reveal, listen (4 s); 24 fps; 8 s clips render ~7 % smaller (scale ×1.07); only talk/listen loop (short crossfade). Face/avatar: `bruno-face.png`, `bruno-avatar.png`. |

### Bruno line → clip fit (from the bruno agent; place the words on these clip times)

| Line | Clip | Sync point |
|---|---|---|
| Cold open "Don't drop it now!" (L04b) | callout | in 0.7 s |
| L03 | reveal 0–2.4 s, then talk from 0.0 | hand chop lands on "More running." |
| L04 | urge | "Don't drop it now" at clip 4.4 s (point + shout 4.4–6.0) |
| L05 | getdown | "Get down" at clip 2.6 s (floor point 2.5–3.3) |
| L06 | talk | in 4.0 s |
| L07 | sprint | talk 0–1.0, "Sprint it" point 1.1–2.0, "All the way to your door!" arm sweep + fist pump 2.1–3.3 |
| L08 | celebrate | in 0.6 s |
| L09 | talk | in 4.5 s |
| F1/F2/F4/F7 (Fynn asks) | listen | any |
| Paper screens + transitions | paper | Paper file *David — Running Coach App*, page **Launch video — App screens (final)** |
| Render | editor | `out/david-launch.mp4` |
