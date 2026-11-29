# Critic review: preview-v1.mp4

_Reviewed `out/preview-v1.mp4` (960×540, 1:55.3). Method: 4 fps contact sheets and stills at every beat, EBU R128 per line, silence detection, frame matching of the preview against the footage proxies, and audio cross-correlation for the F lines. A Gemini 3.1 Pro and a Gemini 3.8 Flash "judge" each watched the video, and Gemini 3.1 Pro transcribed the dialogue. I checked every AI claim against frames and measurements; the ones that turned out false are listed at the end. Scratch files are in `media/critic/`._

_Timestamps refer to preview-v1. `edl.ts` changed after this render (12:18 vs 12:17), so from about 1:13 on, v1 runs about 1.7–2.0 s later than the current EDL._

## Verdict
1. The spine works. The cold open hooks, the coach picker gets a real laugh from Fynn's faces, Bruno's voice is the star (every line is intelligible, the accent works, three clearly different voices), and the dialogue level is very even.
2. Three of the app's proof beats don't read for a first-time viewer: **create a coach from a photo** (0:21–0:27), **the Gemini → Google Maps tool call** (1:00, visible for 0.4 s at thumbnail size), and **"Get down"** (Bruno hidden behind the phone). Bruno's L07 gestures also land 1.1 s early because of a code bug.
3. Before anything is public there are privacy misses (readable plates 1:08–1:18, unblurred doorbell panel), and the climax slow-mo has heavy optical-flow warping. Then: overlays that cover Fynn, ghost fades, and a bare end card.

## P0 must-fix

1. **1:06.4–1:10.9, L07 gestures land 1.08 s early (bug).** In `Bruno.tsx`, `startFrom = max(0, from − clipAt)` clamps to 0 when `clipAt > from`, so the clip starts at `from` instead of at `clipAt`. Sprint: `from` = 66.4, `clipAt` = 67.48. The point lands on "metres." (67.5–68.0) instead of "Sprint it" (68.58), and the fist pump lands on "Sprint it" instead of "door!". **Fix:** when `clipAt > from`, wrap the video in `<Freeze frame={0}>` for `clipAt − from` frames, or start the `<Sequence>` at `clipAt`. For L07, simply set `from: wordAt('L07','Sprint') - s(1.1)` (= 67.48). That also fixes item 5c.
2. **0:50.8–0:52.0, "Get down" Bruno is invisible.** The getdown clip renders under phone A. Only a brown arm shows at the phone's left edge (stills 0:51.0–0:51.6). The gag is lost. **Fix:** add a phone key `{at: brunoGetdownFrom - 8, size: 'off'}` and drop the `chartDown + 30` key. Keep the chart drop at `chartDown`. Let getdown play to `wordAt('L05','Get') + s(0.9)` (finger to the floor at clip 2.5–3.3), then cut on Fynn's "Okay".
3. **1:00.6–1:01.1, the tool call is unreadable and has no "working" state.** Phone A is up for only 0.43 s (`off` at `L06.from+10`). Cue order is inverted: `done` (60.63) comes before `tool` (60.73), so the spinner never shows. This is the Gemini tool-calling proof for the judges. **Fix:** build a `ToolLift` like `ChartLift`. A white chip of 760×150 px at x 120, y 400 shows "Google Maps · Directions" with a spinner for 18 frames, then ✓ and a second line "350 m · 2 min". It holds until "metres." (62.4), then drops back into the phone. Set `tool = F4.end + 2` and `done = tool + 18`. Push L06 back 0.4 s so the spinner can breathe.
4. **0:21.0–0:27.0, "create your own coach from a photo" is illegible.** Six seconds without a line. The photo grid, name field, the "Gruff Berlin bear…" prompt and "Sculpting Bruno…" are all body text of about 10 px (of 540) inside the phone, and the bear photo is a 30 px thumbnail. This is the most novel feature, and someone new to the app can't see it. **Fix:** in the free left third (door, x 80–640 at 1080p), lift the bear photo out of the grid to a 520 px card (23.4 s). Type the dictated style next to it in 48 px, starting at 24.0 s: "Gruff Berlin bear. Short sentences. Zero excuses." Ring "Sculpting Bruno…" around the big photo (25.6–26.9 s), then morph the photo into Bruno for the reveal at 27.0 s. Leave the phone small (B) during this.
5. **Overlays cover Fynn's action:**
   - (a) **0:42.6–0:43.5.** Fynn runs left→right behind the urge Bruno and is fully hidden at 0:43.3. **Fix:** for mont2 only, place Bruno on the left (`left: 60` instead of `right: 60`). Fynn is on the left only for the first 0.2 s.
   - (b) **0:47.2–0:51.0.** The chart card (x 560–1340, scale 1) covers Fynn's whole body while he walks at the centre (x 0.43–0.55). **Fix:** set the `ChartLift` target to `{x: 80, y: 190, s: 0.85}` (right edge ≈ 743 px, about 0.39 of the width).
   - (c) **1:06.4–1:07.0.** Sprint Bruno pops in on top of Fynn's close, grinning pass (IMG_9810 2.5–2.75 s). Fixed by starting at 67.48 (item 1).
6. **Privacy (PLAN rule), readable plates and doorbell:**
   - **1:08.2–1:13.5:** Audi "B NR 6868" and VW "B TH 2590".
   - **1:14.5–1:16.5:** Skoda "KS PR 127" fully readable; Caddy partly readable.
   - **1:17–1:19:** grey Toyota plate.
   - **1:22.5–1:26:** the doorbell panel in IMG_9819 is crisp, and "Vorderhaus/Seitenflügel" can be read (crop `media/critic/c2.jpg`).

   **Fix:** tracked blur boxes on every plate in spr0–spr3. Blur the doorbell panel for all of home2 (≈ x 150–470, y 190–1080 at 1080p). Re-check the "anziehend second hand" sign question with main.
7. **1:14.5–1:16.5, optical-flow warping in the sprint slow-mo.** The left 40 % melts: the Skoda bonnet smears, the facade wobbles, and there's a vertical tear at x ≈ 150–230 (`media/critic/smo.jpg`). It happens right at the climax. **Fix:** set spr2 to `zoom 1.45, cx 0.68, cy 0.5`, which crops out the artefacts and the Skoda plate, and keep the speed ≥ 0.4. Also QA `pushwait` (0.23×) and `stair2` (0.22×) frame by frame: those factors are extreme.

## P1 should-fix

8. **0:02.4–0:06.8, "Meet David." over a man walking reads as "this guy is David".** Gemini Flash flagged the David/app/coach naming too. **Fix:** add a 30 px sub-line under it, 8 frames after the period: "your live AI running coach". Or cut "Meet David." on the first frame where the S01 phone shows the David figure.
9. **The phone is big when nothing is worth reading, and small when the live proof happens.** S01 and S02 run at size A for 6 s and are unreadable. S05 (F1 transcribing, 0:35–0:38) and S07 run at B, 236 px wide. **Fix:**
   - S01: 2 s at A, then B.
   - S02: B, plus a capsule "Wahoo ELEMNT · ♥ 72 bpm" next to the watch, reusing `HRCapsule`, 14.0–15.5.
   - S05: A while F1 transcribes, then `off` as Bruno enters.
10. **Captions vs "chat shown dynamically".** v1 shows the whole line in one grey pill that wraps into orphans ("Get / down.", "Don't / drop it now.", 0:38–0:52). The current `Captions.tsx` pages by phrase, so confirm in v2. **Fix (premium):** style captions as the app's chat. Fynn gets a right-aligned light bubble with "listening" dots before the words. Bruno gets a left bubble with `bruno-avatar.png` at 44 px. Pop in with a spring from scale 0.92 over 8 frames. Keep ≤ 40 characters per page, bottom at y ≥ 980, and never overlap the phone's bottom 90 px (overlap now at 0:47–0:52).
11. **Bruno exits are opacity dissolves ("ghosts"), and some cross cuts.** Seen at 0:31.0, 1:04.4–1:04.7 (fades over the next shot), 1:24.4 (fades mid-hop; Gemini Flash called it a "transparency glitch") and 1:30.7 (fade-in). A solid vinyl figure should never be translucent. **Fix:** in `BrunoBig`, keep opacity at 1. Exit with scale 1 → 0.6 plus `translate y +220` over 6 frames with an `Easing.in(back)` overshoot, or simply end `to` exactly on the shot cut. L06: `to = SHOT_START.f5`. L08: `to = L08.from + s(2.7)`, so he lands and winks first.
12. **0:26.6–0:27.2, the reveal is a crossfade, not "jumps out of the phone".** **Fix:** use a shared-element move. Start Bruno at the phone screen rect (x ≈ 1460, y ≈ 300, h ≈ 420 at 1080p) and spring him to the big position over 12 frames (`stiffness 180, damping 16`) while the phone slides `off`. Hold "Meet Bruno." on the phone for 10 frames before that.
13. **1:01.2–1:04.3, L06 plays over an empty plaza (IMG_9798, no Fynn).** It's the dullest frame in the film; the footage log even marks 9798 "not used". **Fix:** replace f4b with IMG_9808 5.1–6.4 (Fynn from behind, after the Peugeot plate leaves at 5.1) plus IMG_9810 0.0–1.2. Or hold the ToolLift chip (item 3) over a 1.6× punch-in on f4.
14. **L06 and L09: Bruno's body is stiff while he talks.** Both AI viewers flagged 1:01–1:04 and 1:31–1:35. The talk clip at 2.5–7.6 has "no big gestures". **Fix:**
    - L06: put talk-clip 1.4–2.4 (hand chop) on "Two minutes" (`clipAt = wordAt('L06','Two') - s(1.4)`). Bruno enters at `clipAt`, after the ToolLift.
    - L09: play the first half ("Solid work, Fynn.") over Fynn and the S10 orb, as PLAN intended. Bruno pops in at "Same" (`clipAt = wordAt('L09','Seven') - s(1.4)`) so the chop lands on "Seven sharp."
15. **0:58.9, F4 caption and audio disagree.** Gemini's verbatim transcript, like the sound agent's ASR, hears "How many meters **to the hotel**?" while the caption says "home". Judges read and hear both. **Fix:** caption it "How many meters to the hotel?" (L06 still works). Or duck the last 0.5 s of F4 by −12 dB under a UI tap SFX and keep "home".
16. **0:30.9, "Cute." is heard as "Phew."** The onset is clipped in the recording. **Fix:** this is the punchline, so carry it visually. Hold the caption 1.5 s, at 64 px, alone (no Bruno caption overlap), and cut Bruno exactly at 30.87 so Fynn's line is the only thing on screen.
17. **Fynn's lines sound "dubbed" (both AI viewers said lip sync is off).** Measured: picture frame-exact (frame match on f1, 0 frames), audio +20–40 ms (F1–F5), so the offset is fine. The cause is perspective: a close, denoised, compressed voice on a runner 10–15 m away whose face is about 40 px tall. **Fix:**
    - Mix back 30 % of the raw clip air under each F line (raw at −10 dB, high-pass 150 Hz).
    - Lower afftdn to `nr 6`.
    - Punch in during F1: f1 `zoom 1.5, cx 0.5, cy 0.45` from source 1.6 to 3.0.
    - F2: `zoom 1.3, cy 0.4`.
18. **1:23.7–1:26.0, the finish stats (the payoff numbers) sit in phone A for about 2 s and then cut away.** **Fix:** lift the S09 summary card big (same `ChartLift` treatment), 760 px wide at x 120. Show 3.2 km · 17:40 · 5:31 /km · 176 peak (176 in orange). Count each number up over 12 frames and hold 2.5 s, through the cut into the hallway.
19. **1:35.6–1:36.25, after L09 the film sits on an empty hallway for 0.6 s, then hard-cuts to a white slide.** **Fix:** cut at L09 end + 6 frames. Then do a white push: the hallway scales to 1.04 while a white panel wipes up from the bottom over 10 frames with `Easing.inOut(cubic)`, and "Under the hood." types on the wipe edge.
20. **1:36.25–1:50.25, "Under the hood".**
    - (a) The Gemini card copy overflows: "Maps tool calls" sits 7 px from the card bottom. Cut it to "Brain · coach figure · Maps tool calls" (2 lines).
    - (b) 105.0–110.25 is a 5 s static hold. Add a slow push-in 1.00 → 1.03 and a sequential highlight (each card lifts 6 px with a shadow for 1 s, in order), or trim the section to 12 s.
    - (c) Use the partners' real wordmarks or logos on the cards, if their brand rules allow.
    - (d) Add one pipeline line under the cards: "You talk → Gradium → Gemini (+ Google Maps tool) → Gradium → Bruno answers". Add a latency figure only if it's measured.
21. **1:50.25–1:55.3, the end card has no call to action and doesn't resolve Bruno.** Both AI viewers flagged the missing CTA. **Fix:** under the tagline in 28 px grey, add the URL or repo plus "Built at Big Berlin Hack · <team>". Put Bruno's avatar next to David (Bruno at 0.8× scale, joining the hop) so the hero of the film is on the last frame.
22. **Mix headroom (plan it before the music arrives).** All 18 lines sit at −10.6 to −13.1 LUFS integrated (max momentary −8.7 to −11.7). Once a music bed fills the gaps, the −14 LUFS integrated target will drive the limiter hard. **Fix:**
    - Dialogue at −16 LUFS short-term.
    - Music under VO at ≤ −28 LUFS short-term, and −20 to −18 in the open stretches (0:07–0:13, 0:55–0:58, 1:13–1:22).
    - Program limiter at −1 dBTP.
23. **0:48–0:51, two charts count out of sync.** The lifted card shows 353 while the in-phone card already shows 377 (`media/critic/q12.jpg`). **Fix:** while the card is lifted, leave an empty 8 % grey slot in the phone where it came from. Axis labels should be "Nov 1 / Today" (data sheet); the card shows "Nov 29".
24. **0:00–0:32.6, the setup takes 28 % of the runtime before the run starts.** **Fix (−4.6 s):**

    | Shot | Now | New |
    |---|---|---|
    | hall | 4.9 s | 3.5 s |
    | door | 6.1 s | 4.6 s |
    | pick3 | 2.8 s | 2.2 s |
    | runoff | 2.5 s | 1.8 s |

    Give the time to items 3, 18 and 21.

## P2 nice

25. **0:55.0–0:58.6, 3.6 s of push-ups with no information.** Trim reps to 2.5 s (source 8.5–11.0), and land the cut on a rep's down-beat for the music.
26. **0:32.5–0:33.3, the phone pops back for 0.8 s (S04 "Meet Bruno").** It's a distracting blip; remove the `cute 0.6 → B` and `1.4 → offB` keys.
27. **Bruno's feet are cropped inconsistently.** The 4 s clips cut his shoes at the frame edge (0:27, 1:06, 1:23); the 8 s clips show them. Put the soles at y = 1040 at 1080p for all poses: bottom `-150` for the 4 s clips and about `-110` for the 8 s clips. Add a soft contact shadow ellipse (240×36 px, 35 % black, blur 14) at his feet.
28. **1:30.7–1:35.6, Bruno is warm and bright against the cool, dim hallway, so he looks pasted on.** Grade him per shot: in `int-cool` shots, brightness 0.9, contrast 0.95, a slight cool tint (hue −4°), and a rim of the lamp colour on the left.
29. **0:15.6–0:30.9, punch-ins alternate 1.2 → 1.45 → 1.2 → 1.5.** That reads as jumpy. Make it a monotonic build, 1.15 → 1.3 → 1.45 → 1.6, so tension rises into the reveal.
30. **1:08.2, colour jump.** The warm, saturated f5 cuts to the cold cobbles of spr0. Warm spr0–spr3 slightly (+150 K) or cool f5 so the street run feels like one evening.
31. **1:30.2, F7: Fynn's head leaves the frame top while he says "Bruno."** **Fix:** stair `zoom 1.2, cy 0.38` from source 4.4 to 5.4.
32. **0:00–0:02.07, the cold open cuts while the callout clip is mid-gesture (second shout at clip 2.1–2.7).** Extend cold to 2.4 s (source out 12.9 s), or cut exactly on the shout peak so the cut to silence hits harder.
33. **"Gavid Doggins" and "Who's gonna carry the boats?!" parody a real person (David Goggins).** It's a fun beat, but for a public launch video judge the likeness and IP risk. A neutral drill line would avoid it.
34. **Data check for the real app recordings.** The S06 placeholder header shows ♥ 158; the data sheet says **142** at the push-ups and **151** at S07.
35. **Under the hood, 1:36.25–1:37.5.** The title sits alone on white for 1.2 s before the first card. Start card 1 eight frames after the title lands.

## Keep — what already works
- **Cold open:** the callout point lands on "drop it" (0:00.7–0:01.1), then a hard cut to silence. Strong hook.
- **"Meet David."** The per-letter rise and orange period over real footage (no white card) is exactly the brief.
- **Coach picker comedy:** L01 → small doubt, L02 → stronger doubt at 0:21.5, then the grin at the reveal. Fynn's face performance carries the beat.
- **Voices:** all three are clearly distinct (both AI viewers agree unprompted). Bruno's German accent is understood word-perfect (Gemini transcript: every line 5/5) and reads as gruff.
- **Dialogue loudness:** within 2.5 LU across 18 lines. Nothing is too quiet, so both AI claims of "uneven levels" are false.
- **F-line sync:** picture is frame-exact and audio is within 1 frame.
- **L04 "Don't drop it now":** the urge point lands exactly at 0:42.2–0:43.2.
- **L08 celebrate:** the hop is on "That's how it's done".
- **Chart lift:** the concept and the 0 → 380 count-up read instantly, once the overlap is fixed.
- **HR capsule:** the numbers match the data sheet: 158 · 5:12 · −8 s, then the sprint goes 166 → 171 → 176 with an orange peak and 4:05 /km.
- **Under the hood visuals:** the photo → figure card and the orb, chart and shield mini-illustrations are good. "Grounded in" is a nice context row.
- **End card:** the David hop and the orange italic "live" are on brand.
- **Runtime:** 1:55.3 in v1 (1:53.3 in the current EDL), under 2:00.

## AI viewer claims that did not hold up
- **"Fynn's lips never move / audio leads."** False: the offset is 0 frames on picture and +1 frame on audio. The real issue is perspective (item 17).
- **"Bruno quieter than Fynn" and "runner quieter than coaches".** Both false (see the loudness numbers above).
- **"Under the hood is rushed".** Only partly true: the cards arrive every 1.75 s and then sit static for 5 s (item 20b).
