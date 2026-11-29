#!/usr/bin/env python3
"""Synthesise crisp UI sound effects and extract ambience from the raw clips.

usage (from launch-video/edit): python3 -I scripts/sfx-make.py
Writes media/sfx/*.wav (48 kHz, 24-bit) and media/sfx/manifest.json.

UI SFX are synthesised from scratch (no samples). Each is matched to a max momentary
loudness of -20 LUFS so they sit ~4 LU under the VO (VO lines peak around -14 M).
Ambience comes from the clips' own audio: a room-tone/ambience loop from the quietest
stretch of each clip (no speech) and the strongest transients of the door clips as
candidates (picked by onset strength, not by ear: check before using).
"""
import json
import os
import re
import subprocess

import numpy as np

EDIT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(EDIT, "media/sfx")
CLIPS = os.path.join(EDIT, "media/vo/raw/clips")
SR = 48000
rng = np.random.default_rng(42)


def t(sec):
    return np.arange(int(sec * SR)) / SR


def env_exp(n, tau):
    return np.exp(-np.arange(n) / SR / tau)


def bandpass(x, lo, hi):
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    w = 1 / (1 + ((f - np.sqrt(lo * hi)) / ((hi - lo) / 2)) ** 4)
    return np.fft.irfft(X * w, len(x))


def save(path, x, stereo=False):
    x = np.asarray(x, np.float32)
    ch = 2 if x.ndim == 2 else 1
    p = subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", str(ch), "-i", "-",
                        "-c:a", "pcm_s24le", path], input=np.ascontiguousarray(x).tobytes())
    assert p.returncode == 0


def mmax(path):
    err = subprocess.run(["ffmpeg", "-nostats", "-v", "verbose", "-i", path, "-af", "apad=pad_dur=0.5,ebur128=framelog=verbose:peak=true",
                          "-f", "null", "-"], capture_output=True, text=True).stderr
    ms = [float(m) for m in re.findall(r"M:\s*(-?[\d.]+)", err)]
    tp = re.findall(r"Peak:\s+(-?[\d.]+) dBFS", err[err.rfind("Summary:"):])
    return (max(ms) if ms else None), (float(tp[0]) if tp else None)


def finish(name, x, target_m=-20.0, desc=""):
    x = x / (np.abs(x).max() + 1e-9) * 0.5
    fade = int(0.003 * SR)
    x[-fade:] *= np.linspace(1, 0, fade)
    path = os.path.join(OUT, f"{name}.wav")
    save(path, x)
    for _ in range(3):
        m, tp = mmax(path)
        g = target_m - m
        if tp is not None and tp + g > -1.0:
            g = -1.0 - tp
        if abs(g) < 0.2:
            break
        x = x * 10 ** (g / 20)
        save(path, x)
    m, tp = mmax(path)
    return {"id": name, "file": f"media/sfx/{name}.wav", "duration": round(len(x) / SR, 3), "kind": "ui (synthesised)",
            "description": desc, "momentaryMax": m, "truePeak": tp}


def ui_sfx():
    out = []
    # tap: tiny high click + short body blip
    n = int(0.05 * SR)
    click = bandpass(rng.standard_normal(n), 2500, 7000) * env_exp(n, 0.0025)
    blip = np.sin(2 * np.pi * 1700 * t(0.05)) * env_exp(n, 0.008)
    out.append(finish("ui_tap", click * 0.8 + blip * 0.5, -22, "Short crisp tap / button press (50 ms). Attack at 0."))
    # pop: rising pitched bubble
    tt = t(0.12)
    f = 380 + 700 * (1 - np.exp(-tt / 0.02))
    ph = 2 * np.pi * np.cumsum(f) / SR
    pop = np.sin(ph) * env_exp(len(tt), 0.03) * (1 - np.exp(-tt / 0.002))
    pop[: int(0.004 * SR)] += bandpass(rng.standard_normal(int(0.004 * SR)), 1500, 6000) * 0.3
    out.append(finish("ui_pop", pop, -20, "Rounded rising pop for UI elements appearing (120 ms)."))
    # check: two-note rising marimba-ish (E6 -> B6)
    def mallet(freq, dur, tau):
        tt = t(dur)
        return (np.sin(2 * np.pi * freq * tt) + 0.25 * np.sin(2 * np.pi * 4 * freq * tt) * env_exp(len(tt), tau / 4)) \
            * env_exp(len(tt), tau) * (1 - np.exp(-tt / 0.001))
    chk = np.zeros(int(0.34 * SR))
    a = mallet(1318.5, 0.25, 0.07)
    b = mallet(1975.5, 0.25, 0.09)
    chk[: len(a)] += a
    o = int(0.075 * SR)
    chk[o:o + len(b)] += b * 1.1
    out.append(finish("ui_check", chk, -20, "Success check: two rising notes E6->B6, second at 75 ms (340 ms)."))
    # sparkle: random high bell grains
    dur = 0.7
    sp = np.zeros(int(dur * SR))
    for k in range(16):
        st = int(rng.uniform(0, 0.38) * SR)
        fr = rng.uniform(2600, 7200)
        g = t(0.25)
        grain = np.sin(2 * np.pi * fr * g) * env_exp(len(g), rng.uniform(0.03, 0.08)) * rng.uniform(0.3, 1.0)
        e = min(len(sp), st + len(grain))
        sp[st:e] += grain[: e - st]
    shimmer = bandpass(rng.standard_normal(len(sp)), 5000, 12000) * np.sin(np.pi * np.linspace(0, 1, len(sp))) ** 2 * 0.15
    out.append(finish("ui_sparkle", sp + shimmer, -21, "Magic sparkle: bell grains 2.6-7 kHz over 0.4 s, tail to 0.7 s (sculpting / reveal)."))
    # whoosh: band-swept noise swell
    dur = 0.55
    nz = rng.standard_normal(int(dur * SR))
    seg = 1024
    wh = np.zeros_like(nz)
    for i in range(0, len(nz) - seg, seg // 2):
        pos = i / len(nz)
        fc = 300 * (10 ** (pos * 1.1))
        blk = bandpass(nz[i:i + seg] * np.hanning(seg), fc * 0.6, fc * 1.8)
        wh[i:i + seg] += blk
    shape = np.sin(np.pi * np.clip(np.linspace(0, 1, len(wh)) ** 0.7, 0, 1)) ** 2
    out.append(finish("ui_whoosh", wh * shape, -20, "Whoosh / swipe: noise swell with a rising band, peak at ~0.3 s (550 ms)."))
    # chime: soft bell chord D6 F#6 A6 with slightly inharmonic partials
    dur = 1.6
    tt = t(dur)
    ch = np.zeros(len(tt))
    for k, f0 in enumerate([1174.7, 1480.0, 1760.0]):
        on = int(k * 0.06 * SR)
        g = tt[: len(tt) - on]
        tone = (np.sin(2 * np.pi * f0 * g) + 0.35 * np.sin(2 * np.pi * f0 * 2.76 * g) * env_exp(len(g), 0.15)
                + 0.15 * np.sin(2 * np.pi * f0 * 5.4 * g) * env_exp(len(g), 0.06)) * env_exp(len(g), 0.55) * (1 - np.exp(-g / 0.002))
        ch[on:] += tone
    out.append(finish("ui_chime", ch, -20, "Bright bell chime, D major arpeggiated in 60 ms steps, 1.6 s ring (matches the D major score)."))
    # heartbeat tick for the HR capsule
    n = int(0.25 * SR)
    lub = np.sin(2 * np.pi * 55 * t(0.25)) * env_exp(n, 0.035)
    dub = np.zeros(n)
    o = int(0.11 * SR)
    dub[o:] = (np.sin(2 * np.pi * 70 * t(0.25))[: n - o]) * env_exp(n - o, 0.03) * 0.7
    out.append(finish("ui_heartbeat", lub + dub, -22, "Soft low heartbeat (lub-dub, 250 ms) for the HR capsule / watch connect."))
    return out


def load_clip(clip):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", os.path.join(CLIPS, f"{clip}.wav"), "-f", "f32le", "-"],
                         check=True, capture_output=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).copy()


def ambience():
    out = []
    # speech windows to avoid (from the VO manifest), per clip
    vo = json.load(open(os.path.join(EDIT, "media/vo/manifest.json")))
    speech = {}
    for e in vo:
        if e.get("sourceClip"):
            speech.setdefault(e["sourceClip"], []).append((e["sourceIn"], e["sourceOut"]))
    for clip, label in [("IMG_9781", "flat, leaving"), ("IMG_9786", "front door / street"), ("IMG_9795", "wide boulevard"),
                        ("IMG_9792", "running, breathing"), ("IMG_9818", "street to the door"), ("IMG_9819", "at / through the door"),
                        ("IMG_9821", "hallway")]:
        x = load_clip(clip)
        dur = len(x) / SR
        mono = x.mean(1)
        win = int(2.5 * SR)
        hop = int(0.25 * SR)
        best = None
        for i in range(0, max(1, len(mono) - win), hop):
            a, b = i / SR, (i + win) / SR
            if any(not (b <= s0 or a >= s1) for s0, s1 in speech.get(clip, [])):
                continue
            seg = mono[i:i + win]
            # steadiest stretch: low variance of 50 ms RMS (no bumps), and not silent
            r = np.sqrt(np.mean(seg[: len(seg) // 2400 * 2400].reshape(-1, 2400) ** 2, 1))
            score = np.std(20 * np.log10(r + 1e-9))
            if best is None or score < best[0]:
                best = (score, i)
        if best is None:
            continue
        i = best[1]
        seg = x[i:i + win].copy()
        f = int(0.3 * SR)
        seg[:f] *= np.linspace(0, 1, f)[:, None]
        seg[-f:] *= np.linspace(1, 0, f)[:, None]
        path = os.path.join(OUT, f"amb_{clip}.wav")
        save(path, seg)
        out.append({"id": f"amb_{clip}", "file": f"media/sfx/amb_{clip}.wav", "duration": 2.5, "kind": "ambience (clip audio)",
                    "description": f"{label}: steadiest 2.5 s without speech, 0.3 s fades; loop/crossfade it under cuts. Raw level (not normalised).",
                    "sourceClip": clip, "sourceIn": round(i / SR, 2), "sourceOut": round(i / SR + 2.5, 2)})
    # transient candidates in the door clips (door clunks, footsteps)
    for clip in ["IMG_9786", "IMG_9819", "IMG_9821", "IMG_9781"]:
        x = load_clip(clip)
        mono = x.mean(1)
        hp = np.diff(mono, prepend=0)
        n = int(0.01 * SR)
        e = np.sqrt(np.mean(hp[: len(hp) // n * n].reshape(-1, n) ** 2, 1))
        base = np.convolve(e, np.ones(50) / 50, mode="same") + 1e-6
        ratio = e / base
        picked = []
        for k in np.argsort(ratio)[::-1]:
            tt = k * 0.01
            if any(abs(tt - p) < 0.8 for p in picked):
                continue
            if any(s0 - 0.1 <= tt <= s1 + 0.1 for s0, s1 in speech.get(clip, [])):
                continue
            if tt < 0.2 or tt > len(mono) / SR - 1.0:
                continue
            picked.append(tt)
            if len(picked) == 3:
                break
        for tt in sorted(picked):
            a, b = int((tt - 0.12) * SR), int((tt + 0.9) * SR)
            seg = x[a:b].copy()
            f = int(0.02 * SR)
            seg[:f] *= np.linspace(0, 1, f)[:, None]
            g = int(0.3 * SR)
            seg[-g:] *= np.linspace(1, 0, g)[:, None]
            name = f"evt_{clip}_{tt:05.2f}".replace(".", "_")
            save(os.path.join(OUT, f"{name}.wav"), seg)
            out.append({"id": name, "file": f"media/sfx/{name}.wav", "duration": round(len(seg) / SR, 3),
                        "kind": "transient candidate (clip audio)",
                        "description": "Strongest transient in the clip outside speech (door, step or handling noise). "
                                       "Chosen by onset strength only: check against picture before use. Transient at 0.12 s.",
                        "sourceClip": clip, "sourceIn": round(tt - 0.12, 2), "transientAt": round(tt, 2),
                        "onsetRatio": round(float(ratio[int(tt / 0.01)]), 1)})
    return out


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    items = ui_sfx() + ambience()
    json.dump(items, open(os.path.join(OUT, "manifest.json"), "w"), indent=1)
    for it in items:
        print(it["id"], it["duration"], it.get("momentaryMax", ""), it.get("truePeak", ""), it.get("sourceIn", ""))
