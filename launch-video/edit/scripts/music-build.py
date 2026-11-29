#!/usr/bin/env python3
"""Cut the Lyria score into bar-aligned sections, build the v1 music bed and write
media/music/manifest.json.

usage (from launch-video/edit): python3 -I scripts/music-build.py

Source: media/music/raw/score_b.mp3 (Lyria 3.5, D minor, 120 BPM, 4/4, bar = 2.0 s,
downbeats at 0.02 + 2k s; measured by scripts/music-analyze.py), pizz_b.mp3 (Lyria 3
Clip, 120 BPM), stinger_b.mp3 (Lyria 3 Clip; only its opening hit is used, the tail
is a synthetic hall reverb).
All outputs: 48 kHz stereo 24-bit WAV. Sections keep the score's relative dynamics
(one common gain: whole score at -16 LUFS integrated, true peak <= -1 dBTP).
"""
import json
import os
import re
import subprocess

import numpy as np

EDIT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(EDIT, "media/music/raw")
OUT = os.path.join(EDIT, "media/music")
SR = 48000
BPM = 120.0
BAR = 4 * 60 / BPM
PHASE = 0.02  # first downbeat of score_b (s)


def load(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"],
                         check=True, capture_output=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).copy()


def save(path, x):
    p = subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-",
                        "-c:a", "pcm_s24le", path], input=np.ascontiguousarray(x, np.float32).tobytes())
    assert p.returncode == 0, path


def measure(path):
    err = subprocess.run(["ffmpeg", "-nostats", "-i", path, "-af", "ebur128=peak=true", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    s = err[err.rfind("Summary:"):]
    g = lambda pat: (lambda m: float(m.group(1)) if m and m.group(1) != "-inf" else None)(re.search(pat, s))
    return g(r"I:\s+(-?[\d.]+|-inf) LUFS"), g(r"Peak:\s+(-?[\d.]+|-inf) dBFS")


def db(g):
    return 10 ** (g / 20)


def fade(x, fin=0.005, fout=0.005, curve_out="lin"):
    x = x.copy()
    n_in, n_out = int(fin * SR), int(fout * SR)
    if n_in:
        x[:n_in] *= np.linspace(0, 1, n_in)[:, None]
    if n_out:
        r = np.linspace(1, 0, n_out)
        if curve_out == "exp":
            r = np.exp(-5 * np.linspace(0, 1, n_out)) * np.linspace(1, 0, n_out)
        x[-n_out:] *= r[:, None]
    return x


def cut(x, t0, t1, pre=0.008):
    """Cut [t0-pre, t1-pre): a few ms before the downbeat keeps the attack intact."""
    a, b = int(round((t0 - pre) * SR)), int(round((t1 - pre) * SR))
    return x[max(a, 0):b]


def hall_ir(rt60=2.6, seconds=3.2, seed=7):
    rng = np.random.default_rng(seed)
    n = int(seconds * SR)
    t = np.arange(n) / SR
    env = np.exp(-6.91 * t / rt60)
    ir = rng.standard_normal((n, 2)) * env[:, None]
    # darker tail: one-pole low-pass that closes over time
    out = np.zeros_like(ir)
    for c in range(2):
        y = 0.0
        for i in range(n):
            a = 0.35 + 0.6 * (i / n)
            y = a * y + (1 - a) * ir[i, c]
            out[i, c] = y
    out[: int(0.012 * SR)] = 0  # pre-delay
    return out / np.sqrt((out ** 2).sum(0))


def convolve(x, ir):
    n = len(x) + len(ir) - 1
    nfft = 1 << (n - 1).bit_length()
    X = np.fft.rfft(x, nfft, axis=0)
    H = np.fft.rfft(ir, nfft, axis=0)
    return np.fft.irfft(X * H, nfft, axis=0)[:n]


def limit(x, ceiling_db=-1.5):
    peak = np.abs(x).max()
    c = db(ceiling_db)
    if peak <= c:
        return x
    # soft clip just the overs (rare after common gain)
    return np.tanh(x / c) * c


def main():
    score = load(os.path.join(RAW, "score_b.mp3"))
    # common gain: score to -16 LUFS integrated
    tmp = os.path.join(OUT, "_tmp.wav")
    save(tmp, score)
    I, tp = measure(tmp)
    gain = min(-16.0 - I, -1.5 - tp)  # never push the true peak above -1.5 dBTP
    score = score * db(gain)
    bar = lambda k: PHASE + k * BAR  # downbeat time of bar k (0-based) in the score

    sections = {
        # name: (from bar, to bar, description, fade out s)
        "drop":  (1, 8, "Downbeat hit + full heroic theme (7 bars). Bar 1 downbeat = the drop.", 0.02),
        "drive": (8, 16, "Full driving theme, loud (8 bars). Montage / reps.", 0.02),
        "space": (16, 20, "Thinned texture, low strings + pulse (4 bars). Room for questions.", 0.02),
        "climb": (20, 24, "Rising climb, strong hit on bar 1, tension builds (4 bars). Sprint.", 0.02),
        "peak":  (24, 28, "Climax, loudest (4 bars).", 0.02),
        "final": (28, 30.1, "Final held chord and its natural decay (score ends ~59.7 s).", 0.6),
    }
    manifest = {"bpm": BPM, "meter": "4/4", "bar": BAR, "key": "D minor (final chord D major)",
                "generator": "Google Lyria via Gemini API (Interactions API); SynthID-watermarked",
                "sourceScore": "media/music/raw/score_b.mp3", "sourceDownbeat0": PHASE,
                "loudness": "score sections share one gain: full score -16 LUFS integrated; mix them under VO with ducking",
                "files": []}
    sec_audio = {}
    for name, (b0, b1, desc, fo) in sections.items():
        t0, t1 = bar(b0), min(bar(b1), len(score) / SR)
        x = fade(cut(score, t0, t1), 0.004, fo, "exp" if name == "final" else "lin")
        sec_audio[name] = x
        path = os.path.join(OUT, f"score_{name}.wav")
        save(path, limit(x))
        I2, tp2 = measure(path)
        manifest["files"].append({"id": f"score_{name}", "file": f"media/music/score_{name}.wav",
                                  "duration": round(len(x) / SR, 3), "bars": round(b1 - b0, 2),
                                  "sourceIn": round(t0 - 0.008, 3), "sourceOut": round(t1 - 0.008, 3),
                                  "firstDownbeat": 0.008, "description": desc, "lufs": I2, "truePeak": tp2,
                                  "hits": [round(0.008 + k * BAR, 3) for k in range(int(np.ceil(b1 - b0)))]})

    # full score too (for the editor's own cuts)
    full = fade(score, 0.004, 0.3)
    save(os.path.join(OUT, "score_full.wav"), limit(full))
    I3, tp3 = measure(os.path.join(OUT, "score_full.wav"))
    manifest["files"].append({"id": "score_full", "file": "media/music/score_full.wav", "duration": round(len(full) / SR, 3),
                              "description": "Whole Lyria cue. Downbeats at 0.02 + 2k s. Loud drive bars 8-15, thin bars 16-19, "
                                             "climb 20-23 (hit at 40.02), peak 24-27, final chord from 56.02, silence after 59.7.",
                              "lufs": I3, "truePeak": tp3, "downbeats": [round(bar(k), 2) for k in range(30)]})

    # cold open: 3.0 s of the climax, starting on a downbeat, hard cut at the end
    co = fade(cut(score, bar(25), bar(25) + 3.0), 0.004, 0.012)
    save(os.path.join(OUT, "coldopen_peak.wav"), limit(co))
    I4, tp4 = measure(os.path.join(OUT, "coldopen_peak.wav"))
    manifest["files"].append({"id": "coldopen_peak", "file": "media/music/coldopen_peak.wav", "duration": round(len(co) / SR, 3),
                              "sourceIn": round(bar(25) - 0.008, 3), "description": "3.0 s of the climax (same theme as the drop), "
                              "hard cut to silence at the end (12 ms fade). Downbeats at 0.008 and 2.008.",
                              "lufs": I4, "truePeak": tp4, "hits": [0.008, 1.008, 2.008]})

    # pizzicato bed: 14 s (7 bars) of pizz_b from its first downbeat, 1 s fade-out
    pz = load(os.path.join(RAW, "pizz_b.mp3"))
    pb0 = 0.016
    pzc = fade(cut(pz, pb0 + 2 * BAR, pb0 + 9 * BAR), 0.25, 1.0)
    tmp2 = os.path.join(OUT, "_tmp2.wav")
    save(tmp2, pzc)
    Ip, tpp = measure(tmp2)
    pzc = pzc * db(-20.0 - Ip)  # a bed: sits lower than the score
    save(os.path.join(OUT, "pizz_bed.wav"), limit(pzc))
    I5, tp5 = measure(os.path.join(OUT, "pizz_bed.wav"))
    manifest["files"].append({"id": "pizz_bed", "file": "media/music/pizz_bed.wav", "duration": round(len(pzc) / SR, 3),
                              "description": "Light pizzicato/celesta/marimba bed for the partner infographic (7 bars, 120 BPM, D major). "
                              "250 ms fade-in, 1 s fade-out. -20 LUFS.", "lufs": I5, "truePeak": tp5,
                              "sourceIn": round(pb0 + 2 * BAR - 0.008, 3),
                              "hits": [round(0.008 + k * BAR, 3) for k in range(7)]})

    # end stinger: the opening orchestral hit of stinger_b (first 1.25 s) + synthetic hall tail
    st = load(os.path.join(RAW, "stinger_b.mp3"))
    hit = fade(st[: int(1.25 * SR)], 0.002, 0.25)
    wet = convolve(hit, hall_ir())
    dry = np.pad(hit, ((0, len(wet) - len(hit)), (0, 0)))
    mix = dry * 0.85 + wet * 0.55
    mix = fade(mix, 0.0, 1.2, "exp")
    tmp3 = os.path.join(OUT, "_tmp3.wav")
    save(tmp3, mix)
    Is, tps = measure(tmp3)
    mix = mix * db(min(-16.0 - Is, -1.5 - tps))
    save(os.path.join(OUT, "end_stinger.wav"), limit(mix))
    I6, tp6 = measure(os.path.join(OUT, "end_stinger.wav"))
    manifest["files"].append({"id": "end_stinger", "file": "media/music/end_stinger.wav", "duration": round(len(mix) / SR, 3),
                              "description": "One full-orchestra D major hit at 0.0 s ringing out in a hall (~3 s). For the end card.",
                              "lufs": I6, "truePeak": tp6, "hits": [0.0]})

    # v1 bed laid on the PLAN timeline (a starting point; the editor moves pieces as the cut changes)
    total = 111.0
    bed = np.zeros((int(total * SR), 2), np.float32)

    def place(x, t, gain_db=0.0, xfade=0.03):
        a = int(round(t * SR))
        x = fade(x, xfade, 0.0) * db(gain_db)
        b = min(len(bed), a + len(x))
        bed[a:b] += x[: b - a]

    def seg(b0, b1, tail=0.07):
        # bar b0..b1 plus a 70 ms tail fading under the next piece's downbeat (no hole at the seam)
        return fade(cut(score, bar(b0), min(bar(b1), len(score) / SR) + tail), 0.012, tail)

    timeline = [
        ("coldopen_peak", 0.0, co),
        # orchestra drops in on "Don't drop it now" (assumes L04 starts at 0:37.1): bar-1 downbeat at 0:41.00
        ("score bars 1-4 (drop)", 41.0 - 0.008, fade(cut(score, bar(1), bar(5) + 0.07), 0.004, 0.07)),
        ("score bars 16-19 (space)", 49.0 - 0.008, seg(16, 20)),
        ("score bars 8-13 (drive)", 57.0 - 0.008, seg(8, 14)),
        ("score bars 20-23 (climb)", 69.0 - 0.008, seg(20, 24)),
        ("score bars 24-25 (peak)", 77.0 - 0.008, seg(24, 26)),
        ("score bars 28-end (final chord)", 81.0 - 0.008, fade(cut(score, bar(28), len(score) / SR), 0.012, 0.6, "exp")),
        ("pizz_bed", 92.0, pzc),
        ("end_stinger", 106.0, mix),
    ]
    for name, t, x in timeline:
        place(x, max(t, 0), 0.0, 0.0)
    save(os.path.join(OUT, "music_bed_v1.wav"), limit(bed))
    manifest["files"].append({"id": "music_bed_v1", "file": "media/music/music_bed_v1.wav", "duration": total,
                              "description": "All pieces laid on the PLAN v1 timeline, no ducking applied.",
                              "layout": [{"piece": n, "at": round(max(t, 0), 3)} for n, t, _ in timeline]})
    manifest["timelineHits_v1"] = {
        "coldOpenHardCut": 3.0, "drop": 41.0, "spaceStart": 49.0, "driveBackUp": 57.0,
        "sprintHit": 69.0, "climbBars": [69.0, 71.0, 73.0, 75.0], "peak": 77.0, "finalChord": 81.0,
        "finalChordRingsOutBy": 84.7, "pizzBed": [92.0, 106.0], "endStinger": 106.0}
    manifest["mixNotes"] = [
        "Coach and Fynn lines are -16 LUFS. Under dialogue duck the score by 10-12 dB (attack 80 ms, release 400 ms); "
        "in the clear, ride it at 0 to -3 dB.",
        "Cold open: coldopen_peak ends with a hard cut at 3.0 s; leave true silence after it (no ambience) for >= 0.5 s.",
        "The drop's downbeat is at 0.008 s into score_drop.wav: line it up with the 'D' of \"Don't drop it now\" in L04 "
        "(about 3.9 s into L04.wav).",
        "All pieces are 120 BPM, bar = 2 s, so any cut on a 2 s grid from a downbeat stays in time.",
    ]
    for f in (tmp, tmp2, tmp3):
        os.remove(f)
    json.dump(manifest, open(os.path.join(OUT, "manifest.json"), "w"), indent=1)
    for f in manifest["files"]:
        print(f["id"], f["duration"], f.get("lufs"), f.get("truePeak"))


if __name__ == "__main__":
    main()
