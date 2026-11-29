# Editor status

_Last update: 13:36, FINAL full-res render running → out/david-launch.mp4 (deadline 14:00)._

## Renders
- `out/preview-v1.mp4` — first end-to-end (temp screens, no music). Sent to main.
- `out/preview-v2.mp4` — real VO + music + SFX + S01–S04 recordings + new captions + bigger outro.
- `out/preview-v3.mp4` — all real app screens S01–S09.
- `out/preview-v4.mp4` — critic v1 P0/P1 pass (see below).
- `out/preview-v4a.mp4` — critic pass only; `out/preview-v4.mp4` — + user notes (cut on action, plain captions).
- `out/preview-v5.mp4` — Bruno moves inside the app: hero phone (~90 % height, slight 3D turn) plays B-COLD/B-L04…B-L09 locked to each line (manifest lineStart; B-L06 opens on its tool call). Floating Bruno remains only for the L03 reveal. HR capsule hides under the hero phone.
- `out/preview-v6.mp4` — all final app recordings, f1 phone fix, spr1 blur re-anchor.
- **Final: `out/david-launch.mp4`** — 1920×1080, 30 fps, H.264 CRF 16, AAC 320k. Rendered 13:36 from the state below (no v7 preview, per main's deadline).

## Final pass (user gait notes + critic v2), applied
- Gait: every running shot starts mid-stride. f1 1.25, runoff 8.9, mont1 9.3, f4 2.25, f5 1.0. Push-ups: F2 is J-cut over mont2 (0.43× slow-mo on the drop); pushq starts at 2.65, when he stands still (0.2×).
- Privacy: blurs on the street signs (f4), house number 16 (runoff), plaque 26 (f1) and the spr3 plates, on top of the earlier ones. f4 signs, 16 and spr3 plates checked on full-res frames; plaque 26 not yet confirmed on a frame.
- Phone never over Fynn: hero phone on the left in mont2 (hard switch on the cut), L07 phone enters at the spr0 cut, L04 phone after the f1 pass, S05 phone A leaves before it.
- Reveal: the card flies into the hero phone, the app shows the reveal + L03, Bruno pops out for "I'm Bruno." (≤ 1.25 s) and back in; phone off on the cut to "Cute.".
- No grey veil on the phone; HR capsule holds 166 · 4:40 until "Okay."; F0 +4 / F6 +5 / F4 +3 dB; setup music bed + riser into the drop; final chord on the first climb bar after the door; home1 out 5.2.

## Not done (deadline)
- White re-records of B-COLD/S05/B-L04/B-L07 (not landed before 13:36), Wahoo capsule at the watch, stair2 push-in + room tone, hood/end-card trims, P2 items.

## User notes (v4/v5)
- Heads/tails cut on action (door 1.85, watch 17.65, mont1 9.0, mont2 3.1–5.0, f4 2.05, f5 –3.0; f4b = IMG_9789 11.3–13.9 at 0.72× running away instead of the empty plaza).
- Captions: plain SF Pro semibold white, faint 0 1px 3px shadow, no box; words appear one by one.
- Bruno-in-app: see v5. Cold open 2.4 s (≤ 3 s), hood card 1 eight frames after the title.

## Critic v1 → v4 (done)
- P0.1 Bruno sync bug: clips are frozen on frame 0 until their sync point (`<Freeze>`), every Bruno line re-timed from the PLAN table (cues.ts `BRUNO_PLAN`).
- P0.2 "Get down": phone goes off before getdown Bruno enters; he leaves on Fynn's "Okay".
- P0.3 Google Maps tool call lifted out big (`Lifts.tsx` ToolLift): "Gemini calls a tool · Google Maps · Directions", spinner ≥ 0.6 s → ✓ 350 m · 2 min; S07 recording remapped so its toolStart/toolDone land on the same beats; L06 starts after it.
- P0.4 Custom coach told big on the left (CreateLift): bear photo lifts out, "Bruno" name chip, dictated "Gruff Berlin bear. Short sentences. Zero excuses." in 46 px, "Sculpting Bruno…" ring + shimmer, white flash → Bruno pops out on the left (shared spot).
- P0.5 Overlays clear of Fynn: chart card at x 80 / 0.85×, urge Bruno ends before mont2, sprint Bruno enters at its sync point.
- P0.6 Privacy: tracked blurs on all spr0–spr2 plates (B NR…, B TM…, KS PR…, Caddy, Mitsubishi), bystander face, doorbell panel; spr3 punched in so the Toyota plate is out of frame.
- P0.7 Sprint slow-mo now 4.1–4.56 s (before the camera pans), 1.45× punch-in, flow interpolation clean; pushwait / stair2 frame-checked (clean).
- P1.8 "Meet David." + sub-line "your *live* AI running coach." (same mask rise).
- P1.9 Phone A only for reading (picker, F1 transcript, F2→chart, F4→tool, finish, stinger); B/off otherwise.
- P1.10 Captions in the left two-thirds, clear of the phone; "Cute." held 1.5 s at 66 px alone.
- P1.11 Bruno never translucent: spring pop-in from below, anticipation drop-out, soles at y≈1040, contact shadow.
- P1.12 Reveal as shared element (photo card → Bruno on the left).
- P1.14 L06 chop on "Two minutes", L09: S10 stinger phone for "Solid work, Fynn." then Bruno pops in on "Same", chop on "Seven sharp."; cool tone in the hallway.
- P1.15 F4 is now "How many meters?" (sound agent trimmed it; raw "to the hotel" ducked out of the bed). New L06 "…to your door." and L07 re-take swapped in; captions use "meters".
- P1.17 F-lines: 30 % raw clip air under them (perspective) + distance EQ/room on far shots (F0/F1/F4/F5/F6).
- P1.18 Finish stats lifted big (FinishLift), count-up, held ~3.4 s through the cut into the hallway.
- P1.19 Cut right after L09 + white push-up wipe into "Under the hood".
- P1.20 Gemini copy shortened, cards on the 2 s bar grid, slow push-in + each card lifts in turn during the hold.
- P1.21 End card: David as brand + Bruno hopping next to him (no footer, per main).
- P1.23 Lifted chart = the real F13 Espresso SVG (`public/assets/demo/pushups-espresso.svg`), themed like coach.css, cropped like demo.js, line draws on.
- P1.24/P2.25 Setup tightened (hall 4.2 s, door 5.6 s, runoff 2.0 s), reps 2.5 s.
- P2.27/28/29/30/31: feet + contact shadow, cool tone on Bruno in the hallway, punch-ins build 1.15→1.3→1.45→1.6, warmer sprint street, stair punch-in keeps Fynn's head in frame.
- Not done: P2.32 (cold open length), P2.33 (Gavid likeness: main's call), P2.34 (screen data: app agent).

## Pipeline (all driven by one timeline)
- `src/edl.ts` — shots (clip, in/out, punch-in/pan, slow motion, grade). Footage ≈ 1:34 + 14 s hood + 5 s end card ≈ 1:53.
- `src/lines.ts` — every spoken line on the timeline. Fynn's cleaned wavs start at `sourceIn` (lip sync); coach lines are placed per beat.
- `src/cues.ts` — shared timing plan: phone PiP states, screen time-remaps (recording events → our cues), Bruno shots (PLAN sync table), chart lift, music sections, SFX.
- `scripts/conform.mjs` — 4K SDR master → graded 1080p shots (`media/shots/`).
- `scripts/blur-build.py` + `track.py` — tracked privacy boxes → `src/data/blur.json`, check sheets `media/check/blur_<shot>.jpg`.
- `scripts/vo-words.py` — whisper word timings for captions → `src/data/words.json`.
- `scripts/sync-assets.mjs` — scans the delivery folders → `src/data/assets.json`. Re-run when anything lands.
- `scripts/mix.mjs` — ambience bed + VO + music (envelope ducking −11/−14 dB under lines) + SFX → 2-pass loudnorm. Result: **−14.0 LUFS integrated, −1.4 dBTP**, LRA ≈ 10 LU.
- `scripts/stills.mjs` — check stills from one bundle. Render: `npx remotion render DavidLaunch out/…`.

## What's in
- Grade: HLG → SDR via avconvert, gentle S-curve, lifted blacks, per-scene WB (warm hallway neutralised), fine grain, soft vignette.
- Punch-ins from 4K; optical-flow slow motion on the waiting beats (pushwait 0.23×, stair2 0.22×) and the sprint (spr2 0.4×, cut before the whip).
- "Meet David." per-letter mask rise with blur-to-sharp over the hallway; the orange period drops in last with an overshoot.
- Phone PiP: iPhone frame with titanium edge, island and soft shadow; spring between A/B/off. Real recordings S01–S04 are time-remapped to our beats.
- Chart card lifts off the phone (IG·02 style) and the line draws itself.
- HR capsule: 158 · 5:12 · −8 s on the run; 166 → 176 orange peak · 4:05 on the sprint.
- Bruno big on alpha: callout (cold open, corner), reveal (jumps out of the phone), urge, getdown, talk, sprint, celebrate, talk (L09). All synced to the PLAN table.
- Captions: phrase-by-phrase, 56 px words (≈ 40 px cap height), word-timed (whisper), speaker tag.
- Music: coldopen_peak → hard cut to silence → drop on "Don't" of L04 → space under the push-up questions → drive on the reps → climb hit after "Okay." → peak → final chord on the door → pizz bed → end stinger.
- SFX: UI taps/pops/check/heartbeat/sparkle/chime/whoosh on the UI beats.
- Privacy: "16" cropped out of the door shot (zoom 1.2, cy .6). Tracked blur boxes: van plate (cold), smart plate + phone-number sign (home1), doorbell panel (home2), sprint plates + bystander face (spr0/1/2). spr3 punched in 1.35× so the plates are out of frame. 9808 tail (Peugeot plate + bystander face) not used.

## Placeholders
- None. All app screens are real recordings (S01–S07, S09, S10); re-sync when the app agent re-renders them.

## Open questions
- "anziehend second hand" sign: left as is (user decision).
- L09: Bruno big (talk) instead of the S10 phone orb (main: keep for now).
