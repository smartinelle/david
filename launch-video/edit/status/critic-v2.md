# Critic review 2: preview-v6.mp4

_Reviewed `out/preview-v6.mp4` (960×540, 1:48.65). Timestamps refer to this render._

**Method:**
- Watched at 5 fps through 19 contact sheets, plus 10 fps strips at each Bruno sync point and each phone change.
- Checked privacy at full resolution on the graded 1080 shots (`media/shots/`).
- Audio: EBU R128 (integrated, short-term, momentary per line, true peak), silencedetect, and 50 ms RMS at every music seam.
- Gemini judges: 3.1 Pro, 3.8 Flash and 4 Neon each watched and listened to the whole render. Neutral-prompt Gemini ASR was then run on four short clips where the judges disagreed.
- Scratch files: `media/critic2/`.

**Note:** `src/cues.ts` and `src/Main.tsx` were saved 13:13:55, after this render finished (13:13:38), and `media/mix/mix.wav` was re-mixed at 13:17. v7 is already moving, so tick off whatever it has fixed.

## Verdict
1. **Not ready to ship.** The spine, voices, captions, lifts and music drop all work. But four explicit requirements still fail: the hero phone hides Fynn at two key beats, Bruno stands outside the app for all of L03, there are privacy leaks (street signs, his own house number "16", unblurred plates in spr3), and the phone is veiled while Bruno talks.
2. Every P0 is an edit, blur or re-time. No new assets are needed. About half a day's work.
3. After the P0s, the biggest gains are:
   - remove the grey veil on the phone,
   - fix the HR/pace numbers that run backwards on the sprint,
   - add a quiet bed under the 38 s without music,
   - land the final chord on the door cut.

## P0: must fix before the final

1. **The hero phone hides Fynn at the two action beats.**
   - **41.4–42.43 (mont2).** Fynn runs left to right and disappears behind the phone exactly on "Don't drop it now" and the orchestra drop (41.16). He never comes back, so the drop lands on an empty boulevard (frames 41.5, 41.9, 42.2). Neon even called it "a random shot with no runner".
     - **Fix:** for mont2 only, put the hero phone on the left (x ≈ 4–28 %). Fynn is on the left only for the first 0.25 s after the cut.
     - Cut mont2 when he leaves frame right, at source ≈ 4.3 instead of 5.0.
     - Let "…it now." (to 42.33) run over the head of pushq.
   - **62.9–63.83 (f5).** The "Ah, nice!" grin pass is behind the phone, and at 63.3 his face is completely covered. Cause: phone H for B-L07 enters at 62.50.
     - **Fix:** move that key to the spr0 cut at 63.83. "Last hundred meters" (63.15–64.05) then plays as caption and voice over the clean grin.
     - The point still lands on "Sprint" (64.80).

2. **The reveal breaks the "Bruno lives in the app" rule.** Bruno stands outside the phone for 4.2 s (26.13–30.33): all of L03, with the phone gone (`offB` at 26.07). He grows out of the photo card rather than out of the phone, and he is cut at the thighs with no ground contact. All three judges named this the one moment that looks pasted on.
   - **Fix:**
     - Keep the phone and spring it to H at 26.0.
     - Bruno pops out of the phone screen on "I'm Bruno." (26.13–27.3, ≤ 1.2 s, shared-element move from the screen rect).
     - He springs back into the hero phone by 27.6 for "Less talking. More running.", with the talk clip in the app and the chop on "More" (28.95).
     - Phone off on the cut to "Cute." (30.33).

3. **Privacy leaks** (PLAN: no street names, no house number, no plates):
   - **55.07–56.0, f4 head.** Street signs "Liebigstraße" and "Proskauer Straße" are crisp, upper right (1080: x ≈ 1150–1700, y ≈ 160–400). **Fix:** track-blur both signs for f4 0–1.0 s, or punch in f4 to zoom 1.25, cx 0.4, cy 0.6.
   - **32.03–≈32.9, runoff head.** House number **"16"** of his own building is crisp, next to the Vegan Vibes sign (1080: x ≈ 530–575, y ≈ 60–115). This is the number the PLAN lists. **Fix:** blur box until his body covers it.
   - **70.6–73.1, spr3.** It has no blur track (`blur.json` has none for spr3), and the punch-in did not push the plates out of frame. At 1080 these plates are partly legible: the white Golf, the black Skoda (72.5, bottom right) and the blue car on the left (71.2). **Fix:** track all three.
   - **34.03–36.3, f1.** House plaque "26" is crisp (x ≈ 1070–1115, y ≈ 250–300). It isn't his home, but the brief says no readable house number. **Fix:** blur it.
   - **Already fine:** cold van plate, smart plate, doorbell panel (home2), spr0–spr2 plates (they held at 960; re-check spr2 70.0–70.6 at 1080).

## P1: should fix

4. **The phone is veiled grey during the lifts** (45.8–48.8, 56.4–60.4, 79.8–82.6). Bruno talks inside a ghosted phone for half of L05 and for all of "Three hundred fifty meters to your door". It reads as disabled, and in effect it makes Bruno translucent again.
   - **Fix:** no veil. Scale the phone to 0.94 and blur only the chat layer 4 px, keeping the Bruno layer at 100 %. Or grey out only the slot the card lifted from.

5. **Bruno doesn't gesture on the key words of L06 and L09.**
   - L06: no gesture on "Two minutes" (60.43–61.0), and the first half is veiled (see 4).
   - L09: no gesture on "Seven sharp." (88.45–89.2).
   - All three judges said "idle while speaking" here.
   - **Fix:** remap B-L06 and B-L09 so the talk clip's hand chop (clip 1.4–2.4 s) starts on "Two" (60.43) and on "Seven" (88.45).

6. **The phone screen glitches at 56.03–56.3.** For about 3 frames the screen jumps from S07 to another scroll state (a "380" chart card at the top) and back, just as the tool chip lifts out. The size also springs three times in 0.9 s: B at 55.17, A at 55.37, H at 56.03.
   - **Fix:**
     - Start B-L06 on the same scroll state, or start it at 56.37 under the lift.
     - Go from off straight to H at 55.4.

7. **The sprint numbers run backwards.** During L07 (63.6–67.8) the phone shows 4:05 /km and HR climbing 166 → 175 while Fynn only jogs. At the "Okay." cut (68.0) the capsule drops back to 166 · 4:40, then climbs to 176 · 4:05. Neon caught it.
   - **Fix:** hold the phone at 166 bpm · 4:40 /km through L07. The climb 166 → 176 and 4:40 → 4:05 starts only after "Okay." (68.43).

8. **The Wahoo connect beat can't be read (11.73–14.03).** Phone B is about 95 px wide at 1080 ("Meet David · Wahoo ELEMNT · Continue"), and there is no readable ♥ 72 bpm. All three judges flagged it. v1 P1.9 was not done.
   - **Fix:** a capsule next to the watch (1080: x ≈ 1000–1450, y ≈ 560) reading "Wahoo ELEMNT · connected ♥ 72 bpm". Spring in at 12.4, check on `ui_check` at 13.07, hold to 14.0.

9. **38 s with no score (2.87–41.16).** Short-term loudness is −26 LUFS at 5.5–10 s and about −20 at 21–26 s, against −12 to −14 in the run. All three judges called it dead air, dry or unfinished.
   - **Fix:**
     - A low bed (`score_space` material, not the pizz used for the hood) from 6.6 to 26.07 at about −26 LUFS short-term, −8 dB under L01/L02. Cut it dead on the reveal chime (26.13), so the reveal and "Cute." still punch.
     - From 34.0 (F1), a 4-bar pulse or riser under L04 at ≤ −24 LUFS, so the drop at 41.16 arrives rather than restarts.
     - Keep the 2.4–2.87 silence.

10. **The final chord misses the door and sits on L08.** He arrives on the cut at 76.40. Then `score_peak` plays 76.53–77.19 (0.67 s, cut mid-bar), and the chord lands at 77.19, under "That's" at 77.31. The climb also keeps hammering while he slows to a walk behind the van (74.5–76.4).
    - **Fix:**
      - Go from the climb straight into `score_final` at 76.525 (the climb's bar end, 0.12 s after the cut) and drop `score_peak`.
      - Duck the chord −6 dB from 77.25 under L08.
      - Trim home1 out to source 5.2 (−0.6 s).

11. **Fynn's short lines are too quiet.** Max momentary loudness:
    - "Cute." (F0): −14.8 LUFS. A neutral Gemini ASR hears it as "Two." (v1 heard "Phew.").
    - "Okay." (F6): −16.4.
    - F4: −13.1.
    - Every coach line sits at −8.6 to −10.4.

    **Fix:** F0 +4 dB, F6 +5 dB (and the music −6 dB at 67.9–68.5), F4 +3 dB, all through the limiter.

12. **The film ends on an empty hallway with holes in the sound.** stair2 (84.5–89.63) is 5.1 s at 0.22× of an empty hallway under L09; Fynn leaves frame at 84.6. Between L09's phrases the audio falls below −45 dBFS (86.06–86.45 and 88.10–88.42), and there is digital silence at 89.45–89.60, right before the wipe, so it sounds gated.
    - **Fix:**
      - Push in 1.00 → 1.10 toward the phone across stair2.
      - Lay continuous room tone (`amb_9821` at about −42 LUFS) from 84.5 to 89.75 and fade it under the wipe.

## P2: nice to have

13. **L07 big gestures come early.** The arm sweep (65.6–66.0) and fist pump (66.2–66.4) land on "it." / "All", and Bruno is idle on "door!" (67.12). This is in the PLAN table itself. **Fix:** map clip 2.1–3.3 to 66.25–67.45 and keep the point on 64.80.
14. **Seam from drive into climb (68.45–68.60).** Drive is cut mid-bar (7.67 bars after 53.159). That leaves a 150 ms hole at −37 dB, and the climb enters 0.13 s off the beat. Two judges loved this hit; Neon heard a splice.
    - **Fix:** end drive on the beat at 68.159 with a 0.35 s reverb tail. "Okay." then sits in stop-time, and the hit stays at 68.525.
15. **The tool chip drops back across Bruno's chest** inside the phone (60.3–60.5). **Fix:** drop it into the tool-row rect (about 22 % down the screen), over 8 frames.
16. **Numbers count twice.**
    - The lifted chart shows 253 while the phone already shows 307 (46.5), still v1 #23.
    - S09 stats keep ticking 175 → 176 after "Run done." (77.0).
    - The finish lift counts pace up from 0:00 through "1:16 /km" (79.8–80.2).

    **Fix:** leave an empty slot in the phone while the card is lifted. Count only distance and time; pace and HR fade in at their final values.
17. **The HR capsule sits on top of the phone's status bar** (34.4–36.3). **Fix:** hide the capsule while the phone is at A or H.
18. **Speaker tags are about 12 px at 1080, in orange on grey pavement** (Neon flagged them). **Fix:** ≥ 22 px with the same faint shadow as the words. No box.
19. **Pacing:**
    - door: source out 6.99 → 6.2 (−0.8 s).
    - Hood: the cards are all in by 96.5, then about 7 s static. Cut the section to 11 s.
    - End card: the last 2.5 s are silent (106.1–108.65). End at 107.4, or let the stinger ring to the last frame.
20. **Gavid's take sounds calm.** One judge in three heard David ≈ Gavid, and the measured levels are equal (0.6 LU apart). **Fix:** pick a hotter, shouted take. The likeness and IP question from v1 #33 is still open.
21. **The end card has no call to action** (v1 #21; main declined). Neon also found the David/Bruno naming confusing. Consider one 28 px grey line with a URL or "Built at …".
22. **Inside the phone:**
    - It blips from A to off to H (36.3–37.43).
    - At 43.2 the dark run UI hard-switches to the light chat.

    **Fix:** spring from A straight to H, and crossfade the two UIs over 6 frames.

## Keep
- **Cold open:** in-app Bruno points on "Don't drop", then a hard cut to 0.47 s of silence.
- **"Meet David.":** per-letter rise over the footage with the sub-line, and no white card.
- **Captions:** plain white words, timed word by word, no box or pill. Legible everywhere I checked.
- **Music hits:**
  - The drop at 41.16 is exactly on "Don't" (41.17).
  - The climb hits 0.1 s after "Okay.", which two judges praised.
- **Bruno inside the app lands on his sync words:**
  - L04 point (41.2–41.6) on "Don't drop".
  - L05 floor point (48.9–49.6) on "Get down".
  - L07 point (64.6–65.2) on "Sprint".
  - L08 jump with arms up (78.0–78.4) on "done."
  - The chat in the hero phone streams word by word in step with the voice.
- **Lifts:**
  - Create-your-own: photo, a 46 px prompt and the sculpt ring.
  - ToolLift: the spinner shows 0.6 s, then ✓ "350 m · 2 min" holds 3.4 s.
  - Chart lift with the F13 Espresso SVG.
  - Finish stats carried through the cut.
- **Coach picker comedy and the reaction faces.**
- **Under the hood:** readable at 1080 (body copy ≈ 26 px), the cards land in order, and the "Grounded in" row works.
- **Mix:** −14.1 LUFS integrated, −1.3 dBTP, LRA 8.9. The coach lines sit within 1.8 LU of each other. Bruno is word-perfect and unmistakable.
- **Runtime:** 1:48.65, under 2:00.

## AI judge claims checked

**Confirmed:**
- Street signs (Pro, Flash, Neon).
- "26" (Flash, Neon).
- "16" at 0:32 (Neon).
- spr3 plates (Neon).
- Sprint numbers running backwards (Neon).
- Reveal Bruno looking pasted (all three).
- Wahoo beat unreadable (all three).
- Boulevard with no runner, actually Fynn hidden behind the phone (Neon).
- Empty hallway (Neon).
- Maps card crossing Bruno's chest (Neon).
- "Cute." and "Okay." too quiet (Pro, Neon).
- Music silent through the setup (Pro, Neon).

**False or not confirmed:**
- **Pro, "house number 12 at 0:07":** false. It is a sticker reading "AE 3".
- **Pro, "phone covers the runner at 0:00":** false. The phone is at x 70–95 % and Fynn is in the centre.
- **Pro, "music chopped at 1:16 with no tail":** false. The chord decays over about 4 s (RMS −12 to −36 dB by 80.6).
- **Pro, "hood final state held barely 2 s":** false. It holds about 7 s.
- **Pro, "music restarts at 0:34":** false. There is no music from 2.87 to 41.16.
- **Pro, "Gavid quieter than David":** false. They are 0.6 LU apart.
- **Flash, "swell as he starts running at 0:30":** false. There is no music there.
- **Flash, "alpha halo around the ears at 0:25.5":** false. The green is the bronze patina in the design (`bruno-face.png`).
- **Flash, "hood impossible to read":** false.
- **Neon, "Bruno says German 'hundert' at 1:04":** false. A neutral-prompt ASR returns "Last hundred meters."; only a leading prompt produced "hundert". The sound agent's ASR was clean too.
- **Neon, "German passer-by at 0:25.4":** not confirmed. Neutral ASR finds no speech at 24.6–25.6; the "Yes." it hears at 25.4–26.4 is most likely the start of "I'm".
- **Neon, "Audi blur slips at 1:10.1":** not confirmed at 960. The blur holds; re-check at 1080.
- **Neon, "Apple Watch looks disabled":** false. It turns dark once it lands.
- **Neon, "David ≈ Gavid":** disputed. Pro and Flash both hear three distinct voices (see P2 20).
