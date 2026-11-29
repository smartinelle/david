# Sound agent status

_Last update: 2026-11-29. VO, music and SFX done. Nothing committed._

## State
- [x] Bruno cast: **Fafnir** `0rkPepm3KkWfeQYs` (Gradium catalogue, de-de), always sent with `rewrite_rules: "en"`, `padding_bonus -0.2`
- [x] L01–L09 + L04b → `media/vo/<ID>.wav` (48 kHz mono 16-bit, -16 LUFS, TP ≤ -1.1 dBTP)
- [x] F0 ("Cute."), F1–F7 → `media/vo/F*.wav`
- [x] `media/vo/manifest.json` (18 entries)
- [x] Music generated with Google Lyria (Gemini API) → `media/music/*.wav` + `media/music/manifest.json`
- [x] UI SFX (synthesised) + clip ambience/transients → `media/sfx/*.wav` + `media/sfx/manifest.json`

## Bruno casting (why Fafnir)
Gradium has 1,432 catalogue voices (`GET /voices/?include_catalog=true`), not just the app's 8 `VOICE_STYLES`, plus Voice Design (describe → candidates).
Auditions in `media/vo/raw/audition/` (wavs, `analysis_all.json`, `jobs*.report.json` with ASR):
- Round 1, L03: Grumpold, Brummgrod, Sturmbart (de), Brakkol, Murgash, Bolgrun, Cormoran, Hamish, Senan, plus Garrett/Russell as references.
- Round 2, L03 + L07: 6 Voice Design candidates ("Masculine, middle-aged. Running coach. German/Berlin accent. Gruff, deadpan... very low, gravelly"), Dahaka, Thogrum, Grubnok, Cragmund, Fafnir.
- Round 3, L04, shortlist of 5: Fafnir, Cragmund, Grubnok, design D1a, Sturmbart.

Measured (YIN F0 median; "body" = share of 70–300 Hz energy; centroid; flatness = rasp):

| Voice | F0 med (L03/L07/L04) | body % | centroid Hz | flatness | notes |
|---|---|---|---|---|---|
| Garrett (David) ref | 98 | 60 | 1149 | 0.57 | smooth, narrow contour |
| Russell (Gavid) ref | 98 | 70 | 802 | 0.40 | dark, excited |
| **Fafnir** | **87 / 86 / 92** | **80–92** | 1675–2421 | 0.40–0.55 | lowest and most stable pitch, deepest chest, crisp consonants over gravel; ASR hears a German "hundert" → real German accent = Berlin bear |
| Cragmund | 104 / 87 / 92 | 69–85 | 995–1218 | 0.34–0.42 | runner-up, Australian, darker/duller like Russell |
| Grubnok | 95 / 125 / 105 | 47–62 | 908–1130 | 0.38–0.44 | kindly, less gruff |
| D1a (designed) | 88 / 146 / 117 | 21–26 | 1076–1540 | 0.30–0.41 | pitch unstable across lines, thin low end |
| Sturmbart | 107 / – / 110 | 42–70 | 1022–1805 | 0.46–0.60 | German, gravelly, but higher |
Rejected early: Brakkol/Thogrum (body < 7 %, pitch 160–210 Hz), Grumpold/Cormoran (138–152 Hz).
Fafnir is ~2 semitones under both existing coaches, much brighter/rougher in timbre than either, and accented, so he is unmistakable. Clarity: ASR word-perfect on every final line.

**For the app (not edited by me):** proposed `VOICE_STYLES` entry
`{ id: "gruff-bear", label: "Gruff & Dry", description: "Deep, gravelly German-accented coach, short and blunt", voiceId: "0rkPepm3KkWfeQYs", voiceName: "Fafnir", accent: "DE", config: { padding_bonus: -0.2, temp: 0.6, rewrite_rules: "en" } }`.
`rewrite_rules: "en"` matters: the voice is de-de, so without it Gradium would apply German text rewriting (digits like "5:12" read in German).

## Coach lines (picked takes)
3 takes each (temps per voice in `scripts/vo-lines.py`), scored by `scripts/vo-master.py`: ASR word errors, clipping, overlong pauses, distance from median duration, tie-break wider F0 spread.
L01 t1 2.09 s · L02 t3 1.39 s · L03 t2 3.42 s · L04 t2 5.10 s (t1 rejected: ASR "I'd seconds") · L04b t1 1.11 s · L05 t1 4.83 s · L06 v2 t1 4.50 s · L07b t3 4.33 s · L08 t3 0.96 s · L09 t3 4.85 s.
David = Garrett, Gavid = Russell with the app's own VOICE_STYLES settings.

## Revision 2 (main's request after F4 was trimmed)
- **F4** is now trimmed to "How many meters?". The file covers IMG_9808 2.16–3.28 with a 30 ms fade over the "s"; "to" starts at 3.30, so nothing of it is left. The old full line is `media/vo/F4-full.wav` (2.16–3.96).
- **L06** is new: "Three hundred fifty metres to your door. Two minutes at this pace." All 3 takes ASR word-perfect; picked t1, 4.50 s, -16.0 LUFS, TP -2.3. The previous L06 is kept as `media/vo/L06-old.wav`.
- **L07 "hundred" check:** with the PLAN spelling "Last hundred metres", ASR heard German "hundert" in 2 of 3 takes. The take I had picked was the one that passed, but it was borderline.
  - Tested two alternatives, 3 takes each. "Last hundred meters" (same spoken words, American spelling) ASR'd "hundred"/"100" in 3 of 3. "Final hundred metres" also ASR'd clean in 3 of 3.
  - **Using "Last hundred meters"** (take L07b_t3, 4.33 s), since the spoken words don't change. The manifest's `text` is the generation text, and `captionText` keeps "Last hundred metres…" for on-screen use.
  - `scripts/vo-master.py` restricts L07 to these takes (`PICK_ONLY`). The other picks are unchanged.

## Fynn's lines (exact source windows; A/V start_time both 0)
The wav covers `sourceIn`–`sourceOut` of the clip exactly: put its t=0 on `sourceIn`. Speech in/out located by energy envelope + Gradium ASR.
| ID | Clip | file span (sourceIn–out) | speech | ASR on final | PLAN said |
|---|---|---|---|---|---|
| F0 "Cute." | IMG_9789 | 0.00–0.32 | 0.00–0.22 | (onset clipped by the recording) | 0.0 |
| F1 | IMG_9791 | 1.62–3.68 | 1.68–3.58 | "Bruno, am I faster than yesterday?" | 1.0–3.3 |
| F2 | IMG_9804 | 0.52–2.50 | 0.58–2.40 | "Bruno, what's my push-up count this time?" | 0.0–2.5 |
| F3 | IMG_9804 | 3.76–6.28 | 3.82–6.18 | "okay 20 more" | 4.0–6.2 |
| F4 | IMG_9808 | 2.16–3.28 | 2.22–3.25 | "how many meters" (trimmed; "to the hotel" starts 3.30). Full take kept as `F4-full.wav` (2.16–3.96) | 2.1–3.7 |
| F5 | IMG_9810 | 1.29–2.20 | 1.35–2.10 | "ah nice" | 0.0–2.2 |
| F6 | IMG_9815 | 2.60–3.10 | 2.66–3.00 | "okay" (very quiet in raw, +~20 dB) | 1.5–2.9 |
| F7 | IMG_9821 | 3.94–5.35 | 4.00–5.25 | "nice session, (Bruno soft)" | 3.5–4.9 |
Chain: mono, high-pass 95 Hz, afftdn nr 10 (tracking), low-pass 12 kHz, same compressor/limiter/loudness as the coach lines. Street ambience remains under them (SNR 12–25 dB); it matches the picture, so lay clip ambience across the cut to hide the edges. F0/F6 are matched on max momentary loudness (too short for integrated).

## Scripts (`launch-video/edit/scripts/`, key read from `.env` at runtime)
- `vo-gradium.mjs` TTS / ASR / resumable batch / catalogue listing
- `vo-design.mjs` Gradium Voice Design candidates (does not convert to a permanent voice)
- `vo-lines.py` builds the take list for every coach line
- `vo-master.py` scores takes, trims, masters, writes the manifest (`--only L|F`)
- `vo-analyze.py` objective analysis (LUFS, true peak, clipping, silences, F0, body, centroid, flatness)
Rebuild VO: `python3 -I scripts/vo-lines.py > media/vo/raw/lines/jobs.json && node scripts/vo-gradium.mjs batch media/vo/raw/lines/jobs.json && python3 -I scripts/vo-master.py`

## Music (`media/music/`, manifest: `media/music/manifest.json`)
Generated with **Google Lyria through the Gemini API** (Interactions API, `POST /v1beta/interactions`, header `Api-Revision: 2026-05-20`):
`lyria-3.5` for the score (timestamped prompt), `lyria-3-clip-preview` (always 30 s) for the extra pieces. No downloads, no sign-ups. Audio carries Google's SynthID watermark.
Prompts never name artists or films (the API blocks those). One stinger prompt was refused for "recitation" and rephrased.
Raw outputs, prompts and responses: `media/music/raw/` (`jobs.json`, `jobs2.json`, `*.mp3`, `*.mp3.json`).
- Picked **score_b** over score_a. Both are D minor, 120 BPM. score_b has the stronger opening hit, a quieter "space" section (≈ -16 vs -14 LUFS short-term) and the strongest single downbeat (bar 20, 40.02 s) for the sprint.
- Grid: **120 BPM, 4/4, bar = 2.000 s**. Every section file starts 8 ms before its first downbeat, so downbeats sit at 0.008 + 2k s.
- Files: `score_full` (62 s cue), `score_drop` (bars 1–7, the big hit and the theme), `score_drive` (bars 8–15, loud), `score_space` (bars 16–19, thin, for questions), `score_climb` (bars 20–23, rising, sprint), `score_peak` (bars 24–27), `score_final` (final held D major chord and decay, 4.2 s), `coldopen_peak` (3.0 s of the climax with a hard cut), `pizz_bed` (14 s pizzicato/celesta bed, -20 LUFS), `end_stinger` (orchestral hit with a synthetic hall tail, 4.45 s).
- Levels: all score pieces share one gain (full cue at -16 LUFS integrated, TP ≤ -3.9 dBTP), so their dynamics stay intact. Duck by 10–12 dB under dialogue.
- `music_bed_v1.wav` (111 s, -17 LUFS, TP -1.6): every piece laid on the PLAN v1 timeline, no ducking. Cold open 0–3 s, then true silence. Drop hit at 41.0 (lined up with "Don't drop it now", ≈3.9 s into L04, assuming L04 starts at 37.1). Space 49, drive back up 57, sprint hit 69, peak 77, final chord 81 (rings out by 84.7), pizz 92–106, stinger 106. Seams are bar-aligned crossfades with 70 ms tails, checked for holes and clicks.
- Limitation: Lyria doesn't follow timestamp prompts to the second (the sections came out where they wanted), and it never leaves silence, so the sections were cut and re-assembled on the bar grid. None of this was listened to by a human; it is all measured (tempo by onset autocorrelation, bar phase by comb folding, loudness curves).

## SFX (`media/sfx/`, manifest: `media/sfx/manifest.json`)
- UI (synthesised with numpy, no samples): `ui_tap`, `ui_pop`, `ui_check` (E6→B6), `ui_sparkle`, `ui_whoosh`, `ui_chime` (D major, fits the score), `ui_heartbeat`. Max momentary loudness ≈ -20 to -24 LUFS, about 4–6 LU under the VO peaks.
- Ambience: `amb_<clip>.wav` is the steadiest 2.5 s of each clip without speech (9781, 9786, 9792, 9795, 9818, 9819, 9821), kept at raw level, for room tone and crossfades over cuts.
- `evt_<clip>_<t>.wav` are the 3 strongest transients in 9781, 9786, 9819 and 9821 outside speech (door, steps, handling). Picked by onset strength only, so check them against the picture.

Rebuild: `node scripts/music-lyria.mjs batch media/music/raw/jobs.json` (skips existing outputs), then `python3 -I scripts/music-build.py`, `python3 -I scripts/sfx-make.py`. `scripts/music-analyze.py` gives tempo, beats, hits and the loudness curve.
