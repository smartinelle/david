#!/usr/bin/env python3
"""Objective voice analysis for VO takes (nobody can listen for us).

usage: python3 -I scripts/vo-analyze.py a.wav b.wav ... [--json out.json]

Per file: duration, head/tail silence, internal pauses, integrated LUFS and true
peak (ffmpeg ebur128), clipped samples, median F0 and F0 spread (YIN on 16 kHz),
"body" = share of 70-300 Hz energy (chest depth, robust to pitch-tracker octave
errors), spectral centroid (brightness) and flatness of voiced frames (rasp).
"""
import json
import re
import subprocess
import sys

import numpy as np

SR = 16000


def load(path, sr=SR):
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(sr), "-f", "f32le", "-"],
        check=True, capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()


def ebur128(path):
    err = subprocess.run(["ffmpeg", "-nostats", "-i", path, "-af", "ebur128=peak=true", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    summary = err[err.rfind("Summary:"):]
    i = re.search(r"I:\s+(-?[\d.]+|-inf) LUFS", summary)
    tp = re.search(r"Peak:\s+(-?[\d.]+|-inf) dBFS", summary)
    lra = re.search(r"LRA:\s+(-?[\d.]+) LU", summary)
    f = lambda m: float(m.group(1)) if m and m.group(1) != "-inf" else None
    return f(i), f(tp), f(lra)


def frames(x, n, hop):
    count = max(0, 1 + (len(x) - n) // hop)
    idx = np.arange(n)[None, :] + hop * np.arange(count)[:, None]
    return x[idx]


def yin_f0(x, fmin=55, fmax=420, n=640, hop=160, thresh=0.2):
    fr = frames(x, n, hop)
    rms = np.sqrt((fr ** 2).mean(axis=1) + 1e-12)
    tau_min, tau_max = int(SR / fmax), int(SR / fmin)
    W = n - tau_max
    f0 = np.full(len(fr), np.nan)
    gate = rms > max(rms.max() * 0.06, 1e-4)
    for i in np.where(gate)[0]:
        s = fr[i]
        d = np.array([np.sum((s[:W] - s[t:t + W]) ** 2) for t in range(tau_max + 1)])
        cmnd = np.ones_like(d)
        cs = np.cumsum(d[1:])
        cmnd[1:] = d[1:] * np.arange(1, len(d)) / np.maximum(cs, 1e-12)
        cand = np.where(cmnd[tau_min:] < thresh)[0]
        if len(cand) == 0:
            continue
        t = cand[0] + tau_min
        while t + 1 < len(cmnd) and cmnd[t + 1] < cmnd[t]:
            t += 1
        if 1 <= t < len(cmnd) - 1:
            a, b, c = cmnd[t - 1], cmnd[t], cmnd[t + 1]
            denom = a - 2 * b + c
            t = t + 0.5 * (a - c) / denom if denom != 0 else t
        f0[i] = SR / t
    return f0, rms, gate


def silences(x, thr_db=-45.0, min_len=0.12, hop=160, n=480):
    fr = frames(x, n, hop)
    db = 20 * np.log10(np.sqrt((fr ** 2).mean(axis=1)) + 1e-9)
    ref = np.percentile(db, 95)
    quiet = db < max(thr_db, ref - 40)
    t = np.arange(len(fr)) * hop / SR
    loud = np.where(~quiet)[0]
    if len(loud) == 0:
        return None, None, []
    head = t[loud[0]]
    tail = len(x) / SR - (t[loud[-1]] + n / SR)
    pauses, start = [], None
    for i in range(loud[0], loud[-1] + 1):
        if quiet[i] and start is None:
            start = i
        elif not quiet[i] and start is not None:
            dur = (i - start) * hop / SR
            if dur >= min_len:
                pauses.append(round(dur, 2))
            start = None
    return head, max(tail, 0.0), pauses


def spectral(x, gate, n=640, hop=160):
    fr = frames(x, n, hop)[: len(gate)]
    fr = fr[gate[: len(fr)]] * np.hanning(n)
    if len(fr) == 0:
        return None, None
    mag = np.abs(np.fft.rfft(fr, axis=1)) + 1e-9
    freqs = np.fft.rfftfreq(n, 1 / SR)
    centroid = float(np.median((mag * freqs).sum(1) / mag.sum(1)))
    band = (freqs > 300) & (freqs < 4000)
    flat = np.exp(np.log(mag[:, band]).mean(1)) / mag[:, band].mean(1)
    return centroid, float(np.median(flat))


def analyze(path):
    x = load(path)
    full = load(path, 48000)
    f0, rms, gate = yin_f0(x)
    v = f0[~np.isnan(f0)]
    head, tail, pauses = silences(x)
    centroid, flat = spectral(x, gate)
    lufs, tp, lra = ebur128(path)
    X = np.abs(np.fft.rfft(x)) ** 2
    fq = np.fft.rfftfreq(len(x), 1 / SR)
    body = X[(fq > 70) & (fq < 300)].sum() / max(X[(fq > 70) & (fq < 5000)].sum(), 1e-12)
    out = {
        "file": path,
        "dur": round(len(x) / SR, 3),
        "head": round(head, 3) if head is not None else None,
        "tail": round(tail, 3) if tail is not None else None,
        "pauses": pauses,
        "lufs": lufs, "truePeak": tp, "lra": lra,
        "clipped": int(np.sum(np.abs(full) >= 0.999)),
        "voicedFrac": round(len(v) / max(1, gate.sum()), 2),
        "body": round(100 * float(body), 1),
    }
    if len(v) > 5:
        st = 12 * np.log2(v / np.median(v))
        out.update({
            "f0med": round(float(np.median(v)), 1),
            "f0p10": round(float(np.percentile(v, 10)), 1),
            "f0p90": round(float(np.percentile(v, 90)), 1),
            "f0spreadSt": round(float(np.percentile(st, 90) - np.percentile(st, 10)), 1),
        })
    out["centroidHz"] = round(centroid) if centroid else None
    out["flatness"] = round(flat, 4) if flat else None
    return out


if __name__ == "__main__":
    argv = sys.argv[1:]
    dest = None
    if "--json" in argv:
        i = argv.index("--json")
        dest = argv[i + 1]
        argv = argv[:i] + argv[i + 2:]
    rows = [analyze(p) for p in argv]
    keys = ["dur", "head", "tail", "lufs", "truePeak", "clipped", "f0med", "f0p10", "f0p90", "f0spreadSt",
            "body", "centroidHz", "flatness", "voicedFrac", "pauses"]
    print("file".ljust(30) + " ".join(k[:8].rjust(8) for k in keys))
    for r in rows:
        name = r["file"].split("/")[-1][:29].ljust(30)
        print(name + " ".join(str(r.get(k)).rjust(8)[:8] if k != "pauses" else " " + str(r.get(k)) for k in keys))
    if dest:
        json.dump(rows, open(dest, "w"), indent=1)
