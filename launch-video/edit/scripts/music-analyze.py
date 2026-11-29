#!/usr/bin/env python3
"""Objective music analysis: tempo, beat grid, hits, loudness curve, silence.

usage: python3 -I scripts/music-analyze.py a.wav [b.mp3 ...] [--curve] [--json out.json]
  tempo: autocorrelation of a spectral-flux onset envelope (60-180 BPM, octave-checked)
  beat0: phase of the beat grid (first beat time, s)
  hits:  strongest onsets (time, strength relative to median)
  curve: short-term loudness (3 s window) sampled every 0.5 s (--curve prints it)
"""
import json
import re
import subprocess
import sys

import numpy as np

SR = 22050
HOP = 256


def load(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         check=True, capture_output=True).stdout
    return np.frombuffer(raw, np.float32).copy()


def onset_env(x, n=1024):
    count = 1 + (len(x) - n) // HOP
    idx = np.arange(n)[None, :] + HOP * np.arange(count)[:, None]
    mag = np.log1p(30 * np.abs(np.fft.rfft(x[idx] * np.hanning(n), axis=1)))
    flux = np.maximum(0, np.diff(mag, axis=0)).sum(1)
    flux = np.concatenate([[0], flux])
    flux -= np.convolve(flux, np.ones(16) / 16, mode="same")
    return np.maximum(flux, 0)


def tempo(env):
    fps = SR / HOP
    e = env - env.mean()
    ac = np.correlate(e, e, mode="full")[len(e) - 1:]
    lags = np.arange(len(ac)) / fps
    bpm = 60 / np.maximum(lags, 1e-9)
    ok = (bpm >= 60) & (bpm <= 180)
    weight = np.exp(-0.5 * (np.log2(bpm / 120) / 0.9) ** 2)  # mild prior around 120
    score = np.where(ok, ac * weight, -np.inf)
    best = int(np.argmax(score))
    # parabolic refinement
    if 0 < best < len(ac) - 1:
        a, b, c = ac[best - 1], ac[best], ac[best + 1]
        d = a - 2 * b + c
        best = best + (0.5 * (a - c) / d if d else 0)
    period = best / fps
    # phase: comb over candidate offsets
    frames = np.arange(len(env))
    phases = np.linspace(0, period, 64, endpoint=False)
    sums = [env[np.clip(((np.arange(0, len(env) / fps, period) + p) * fps).astype(int), 0, len(env) - 1)].sum()
            for p in phases]
    return 60 / period, float(phases[int(np.argmax(sums))])


def short_term_curve(path):
    err = subprocess.run(["ffmpeg", "-nostats", "-v", "verbose", "-i", path, "-af", "ebur128=framelog=verbose",
                          "-f", "null", "-"], capture_output=True, text=True).stderr
    rows = re.findall(r"t:\s*([\d.]+)\s+TARGET.*?M:\s*(-?[\d.]+|-inf)\s+S:\s*(-?[\d.]+|-inf)", err)
    if not rows:
        rows = [(t, m, s) for t, m, s in re.findall(r"t:\s*([\d.]+).*?M:\s*(-?[\d.]+|-inf)\s+S:\s*(-?[\d.]+|-inf)", err)]
    out = []
    for t, m, s in rows:
        t = float(t)
        if abs(t * 2 - round(t * 2)) < 0.051:
            out.append((round(t, 1), None if m == "-inf" else float(m), None if s == "-inf" else float(s)))
    return out


def integrated(path):
    err = subprocess.run(["ffmpeg", "-nostats", "-i", path, "-af", "ebur128=peak=true", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    s = err[err.rfind("Summary:"):]
    g = lambda pat: (lambda m: float(m.group(1)) if m and m.group(1) != "-inf" else None)(re.search(pat, s))
    return g(r"I:\s+(-?[\d.]+|-inf) LUFS"), g(r"Peak:\s+(-?[\d.]+|-inf) dBFS")


def analyze(path, nhits=8):
    x = load(path)
    env = onset_env(x)
    fps = SR / HOP
    bpm, beat0 = tempo(env)
    med = np.median(env[env > 0]) if np.any(env > 0) else 1
    order = np.argsort(env)[::-1]
    hits = []
    for i in order:
        t = i / fps
        if all(abs(t - h[0]) > 0.4 for h in hits):
            hits.append((round(t, 2), round(float(env[i] / med), 1)))
        if len(hits) >= nhits:
            break
    I, tp = integrated(path)
    # trailing silence: last time the 50 ms RMS is within 50 dB of the max
    n = int(SR * 0.05)
    fr = x[: len(x) // n * n].reshape(-1, n)
    db = 20 * np.log10(np.sqrt((fr ** 2).mean(1)) + 1e-9)
    loud = np.where(db > db.max() - 50)[0]
    return {"file": path, "dur": round(len(x) / SR, 2), "bpm": round(bpm, 2), "beat0": round(beat0, 3),
            "lufs": I, "truePeak": tp, "soundStart": round(loud[0] * 0.05, 2), "soundEnd": round((loud[-1] + 1) * 0.05, 2),
            "hits": sorted(hits)}


if __name__ == "__main__":
    argv = sys.argv[1:]
    dest = None
    if "--json" in argv:
        i = argv.index("--json")
        dest = argv[i + 1]
        argv = argv[:i] + argv[i + 2:]
    curve = "--curve" in argv
    argv = [a for a in argv if a != "--curve"]
    rows = []
    for p in argv:
        r = analyze(p)
        rows.append(r)
        print(json.dumps(r))
        if curve:
            c = short_term_curve(p)
            print("  S(0.5s):", " ".join(f"{t:g}:{'-' if s is None else round(s)}" for t, m, s in c))
    if dest:
        json.dump(rows, open(dest, "w"), indent=1)
