# Bruno motion: status

Owner: bruno agent. **Done** (resumed after the crash; nothing committed).

## Deliverables
All clips: 720x1280, 24 fps, true alpha, all generated from one reference
(`design/motion/bruno-reference.jpg` = `design/v3/assets/bruno-figure.png`), so Bruno is identical in every clip.

| Pose | Length | Source take | Use |
|---|---|---|---|
| `bruno-talk` | 8.0 s | talk-3 | L03, L06, L09 (loopable) |
| `bruno-urge` | 8.0 s | urge-2 | L04 (talk, then point + shout on "Don't drop it now") |
| `bruno-callout` | 4.0 s | callout-2 | cold open "Don't drop it now!" |
| `bruno-sprint` | 4.0 s | sprint-1 | L07 (talk, then point "Sprint it", arm sweep + fist pump) |
| `bruno-getdown` | 4.0 s | getdown-1 | L05 (talk, then points at the floor on "Get down") |
| `bruno-celebrate` | 4.0 s | celebrate-1 | L08 |
| `bruno-reveal` | 4.0 s | reveal-1 | S04 reveal (frozen 1 s, then blink, nod, salute) |
| `bruno-listen` | 4.0 s | listen-1 | Fynn's questions F1/F2/F4/F7 (loopable) |

- App: `public/assets/coaches/bruno-<pose>.{mp4,webm,mov}` + `bruno-<pose>-cutout.png`,
  `bruno-face.png` (1024², alpha), `bruno-avatar.png` (160², alpha); `design/v3/assets/faces/bruno-face.png` (cropped).
- Editor: `media/bruno/bruno-<pose>.{webm,mov,mp4}`, `bruno-<pose>-prores.mov`, cutouts, face, avatar,
  and `media/bruno/manifest.json` (pose, files, duration, loopable, fits_lines, in_points, figure_bbox, notes).
- Alpha for Remotion: `bruno-<pose>-prores.mov` is ProRes 4444 (yuva444p12le) and `bruno-<pose>.webm` is VP9
  with alpha (alpha_mode=1). Both decode with alpha (checked by compositing on black and orange). Use
  `<OffthreadVideo transparent>` with either; Chrome's `<Video>` plays the webm with alpha too. The `.mov`
  (HEVC alpha) is for Safari/iOS only.

## Line to clip fit (VO lengths estimated; align to the real `media/vo` durations)
| Line | Clip | In-point | Why |
|---|---|---|---|
| Cold open "Don't drop it now!" | callout | 0.7 | lunges, points, shouts 0.8-1.6, second shout 2.1-2.7 |
| L03 "I'm Bruno. Less talking. More running." | reveal 0.0-2.4, then talk | talk 0.0 | hand chop 1.4-2.4 lands on "More running." |
| L04 "Eight seconds faster… Don't drop it now." | **urge** (new) | 4.4 − (len − 1.3) ≈ 0.9 | talk to 4.2, point + shout 4.4-6.0 |
| L05 "Three hundred eighty… Get down." | **getdown** (new) | 2.5 − (len − 0.8) | points at the floor 2.5-3.3 |
| L06 "Three hundred fifty metres…" | talk | 4.0 | calm talking, no big gesture |
| L07 "Last hundred metres. Sprint it. All the way to your door!" | **sprint** (new) | 0.0 | talk 0-1.0, point 1.1-2.0, sweep + fist 2.1-3.3 |
| L08 "That's how it's done." | celebrate | 0.6 | hop with fists up + cheer 1.0-2.0 |
| L09 "Solid work, Fynn…" | talk (if Bruno is shown) | 4.5 | calm talking, back to rest at 7.6 for the hard cut |
| F1/F2/F4/F7 | listen | 0.0 | head tilt, nods, arms crossed |

The talk, callout and celebrate clips alone did not fit L04, L05 and L07 (the shout or gesture landed on the wrong
words), so I made `urge`, `getdown` and `sprint` for them.

## QA
- I read every pick at 8 fps (fast moves at 12-24 fps, details at full res): same character, no morphing, no
  extra limbs, no text. The small gold chest logo is part of the reference figure.
- Alpha bounding box per frame (`finish-bruno.sh check`): no frame touches an edge, so nothing is clipped and
  no box remains. Edges are clean on black and orange.
- Minor: a quick cheeky wink in celebrate at 2.6 s; 2 motion-blurred frames in sprint at 2.2 s. The 8 s clips
  (talk, urge) show Bruno about 7% smaller than the 4 s clips, so scale them by about 1.07 to match.
- Loop seams (PSNR first vs last frame): talk 36 dB, listen 40 dB (loop with a 4-6 frame crossfade); the others are one-shots.

## Notes for main / PLAN.md
- Clips are 24 fps, not the 30 fps delivery rate. Remotion retimes them on its own, so nothing needs converting.
- New poses `urge`, `sprint` and `getdown` are added to the Bruno asset contract.
- Rejected takes and matted frames are in `media/bruno/takes/` and `media/bruno/work/` (git-ignored).
  Delete `work/` (1.5 GB) to free space if needed; `finish-bruno.sh` rebuilds it.

## Tools
- `design/motion/generate-bruno.mjs`: Gemini video (`gemini-omni-1.2-flash`, 4s or 8s) and `face` headshot
  (`gemini-3.1-flash-image`); prompts are in `design/motion/bruno-*-prompt.md`.
  Run it as `node --env-file=.env design/motion/generate-bruno.mjs [--takes N] [--duration 8s] <pose…>`.
- `design/motion/finish-bruno.sh check <take…>` / `export <pose> <take> [still-s] [trim-s]`
  (Vision matte via `design/matting/matte.swift`, per-frame bbox check, webm/HEVC/ProRes export).
