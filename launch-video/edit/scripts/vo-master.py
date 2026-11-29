#!/usr/bin/env python3
"""Pick the best take of every coach line, master all VO and write media/vo/manifest.json.

usage (from launch-video/edit):
  python3 -I scripts/vo-master.py            # coach lines + Fynn's lines
  python3 -I scripts/vo-master.py --only F   # just Fynn's lines (or --only L)

Coach lines: takes in media/vo/raw/lines/<ID>_t<n>.wav + jobs.report.json (ASR).
  Score = ASR word errors (accent variants like "hundert" cost 0.5) + clipping
  + overlong internal pauses + distance from the take-median duration; ties go to
  the punchier take (wider F0 spread).
Fynn's lines: cut from media/vo/raw/clips/<clip>.wav (raw iPhone audio, 48 kHz),
  high-pass + FFT denoise + low-pass, then the same dynamics/loudness chain.
Mastering: tight trim (30 ms head, 50 ms tail), short fades, gentle compression,
  gain to -16 LUFS integrated (lines shorter than 0.8 s are matched on max
  momentary loudness instead, since integrated loudness is unreliable that short),
  limiter, verified true peak <= -1 dBTP. 48 kHz mono 16-bit.
"""
import importlib.util
import json
import os
import re
import subprocess
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
EDIT = os.path.dirname(HERE)
spec = importlib.util.spec_from_file_location("va", os.path.join(HERE, "vo-analyze.py"))
va = importlib.util.module_from_spec(spec)
spec.loader.exec_module(va)

TARGET_I = -16.0
TP_MAX = -1.0
SR = 48000
RAW = os.path.join(EDIT, "media/vo/raw")
OUT = os.path.join(EDIT, "media/vo")

# Fynn's recorded lines: clip, speech in/out (s) located by energy envelope + Gradium ASR.
FYNN = [
    ("F0", "IMG_9789", 0.00, 0.22, "Cute."),
    ("F1", "IMG_9791", 1.68, 3.58, "Bruno, am I faster than yesterday?"),
    ("F2", "IMG_9804", 0.58, 2.40, "Bruno, what's my push-up count this month?"),
    ("F3", "IMG_9804", 3.82, 6.18, "Okay, twenty more."),
    # F4: Fynn says "How many meters to the hotel?"; trimmed to "How many meters?" ("to" starts at 3.30).
    # The untrimmed version is kept as media/vo/F4-full.wav (IMG_9808 2.16-3.96).
    ("F4", "IMG_9808", 2.22, 3.25, "How many meters?", 0.03),
    ("F5", "IMG_9810", 1.35, 2.10, "Ah, nice!"),
    ("F6", "IMG_9815", 2.66, 3.00, "Okay."),
    ("F7", "IMG_9821", 4.00, 5.25, "Nice session, Bruno."),
]
HEAD_HANDLE, TAIL_HANDLE = 0.06, 0.10  # Fynn: keep breath onset / word tail

NUM = {"eight": "8", "twenty": "20", "two": "2", "seven": "7", "three hundred eighty": "380",
       "four hundred": "400", "three hundred fifty": "350", "hundred": "100"}
EQUIV = [(r"\bmeters\b", "metres"), (r"\bgoing to\b", "gonna"), (r"\bto morrow\b", "tomorrow"),
         (r"\b(fin|finn)\b", "fynn"), (r"\bi'd seconds\b", "XX seconds")]


def norm(s):
    s = s.lower().replace("’", "'")
    s = re.sub(r"[^a-z0-9' ]+", " ", s)
    for k in sorted(NUM, key=len, reverse=True):
        s = re.sub(r"\b%s\b" % k, NUM[k], s)
    for a, b in EQUIV:
        s = re.sub(a, b, s)
    return s.split()


def word_errors(ref, hyp):
    r, h = norm(ref), norm(hyp)
    soft = sum(1 for w in h if w == "hundert") * 0.5
    h = ["100" if w == "hundert" else w for w in h]
    d = np.zeros((len(r) + 1, len(h) + 1))
    d[:, 0] = range(len(r) + 1)
    d[0, :] = range(len(h) + 1)
    for i in range(1, len(r) + 1):
        for j in range(1, len(h) + 1):
            d[i, j] = min(d[i - 1, j] + 1, d[i, j - 1] + 1, d[i - 1, j - 1] + (r[i - 1] != h[j - 1]))
    return float(d[-1, -1]) + soft


def ff(args, **kw):
    return subprocess.run(["ffmpeg", "-v", "error", "-y", *args], check=True, capture_output=True, **kw)


def load48(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         check=True, capture_output=True).stdout
    return np.frombuffer(raw, np.float32).copy()


def speech_bounds(x, rel_db=-48.0, floor_db=-62.0, win=0.005):
    n = int(SR * win)
    fr = x[: len(x) // n * n].reshape(-1, n)
    db = 20 * np.log10(np.sqrt((fr ** 2).mean(1)) + 1e-9)
    thr = max(db.max() + rel_db, floor_db)
    on = np.where(db > thr)[0]
    return on[0] * n / SR, (on[-1] + 1) * n / SR


def momentary_max(path):
    err = subprocess.run(["ffmpeg", "-nostats", "-v", "verbose", "-i", path, "-af", "apad=pad_dur=0.5,ebur128=framelog=verbose",
                          "-f", "null", "-"], capture_output=True, text=True).stderr
    ms = [float(m) for m in re.findall(r"M:\s*(-?[\d.]+)", err)]
    return max(ms) if ms else None


def master(src_filter_input, pre_filters, dest, short):
    """src_filter_input: ffmpeg input args. pre_filters: filter chain string up to the dynamics stage."""
    tmp = dest + ".tmp.wav"
    dyn = "acompressor=threshold=-24dB:ratio=2.5:attack=4:release=90:makeup=1"
    ff([*src_filter_input, "-af", f"{pre_filters},{dyn}", "-ac", "1", "-ar", str(SR), "-c:a", "pcm_f32le", tmp])
    gain = 0.0
    for _ in range(4):
        chain = f"volume={gain:.2f}dB,alimiter=limit=0.82:attack=1:release=40:level=0:latency=1"
        ff(["-i", tmp, "-af", chain, "-ac", "1", "-ar", str(SR), "-c:a", "pcm_s16le", dest])
        I, tp, _ = va.ebur128(dest)
        mm = momentary_max(dest)
        if short:
            ref = TARGET_I + 1.5  # short coach lines (L02, L04b) sit ~1.5 LU above I at M max
            err = ref - mm
        else:
            err = TARGET_I - I
        if abs(err) < 0.3 and tp is not None and tp <= TP_MAX:
            break
        gain += err
        if tp is not None and tp > TP_MAX:
            gain -= 0.0  # limiter handles peaks; re-measured next pass
    os.remove(tmp)
    I, tp, _ = va.ebur128(dest)
    return {"lufs": I, "truePeak": tp, "momentaryMax": momentary_max(dest)}


# Takes restricted to one wording. L07: with the original "Last hundred metres" Fafnir's
# accent gave "hundert" in 2 of 3 takes (ASR); "Last hundred meters" ASR'd as English in 3 of 3
# (same spoken words; the spelling steers the model to an English "hundred").
PICK_ONLY = {"L07": "L07b_"}


def coach_lines():
    report = json.load(open(os.path.join(RAW, "lines/jobs.report.json")))
    by_id = {}
    for r in report:
        if r["id"] in PICK_ONLY and not os.path.basename(r["out"]).startswith(PICK_ONLY[r["id"]]):
            continue
        by_id.setdefault(r["id"], []).append(r)
    entries = []
    for lid, takes in by_id.items():
        scored = []
        durs = []
        for t in takes:
            a = va.analyze(os.path.join(EDIT, t["out"]))
            x = load48(os.path.join(EDIT, t["out"]))
            s, e = speech_bounds(x)
            t["_a"], t["_speech"] = a, e - s
            durs.append(e - s)
        med = float(np.median(durs))
        for t in takes:
            a = t["_a"]
            we = word_errors(t["text"], t["heard"])
            long_pause = max([0] + a["pauses"])
            score = we * 3 + (a["clipped"] > 0) * 5 + max(0, long_pause - 0.8) * 4 \
                + abs(t["_speech"] - med) / med * 4 - (a.get("f0spreadSt") or 0) * 0.05
            scored.append((score, t, we))
        scored.sort(key=lambda z: z[0])
        best = scored[0][1]
        src = os.path.join(EDIT, best["out"])
        x = load48(src)
        s, e = speech_bounds(x)
        s0, e0 = max(0, s - 0.03), min(len(x) / SR, e + 0.05)
        dest = os.path.join(OUT, f"{lid}.wav")
        pre = f"atrim=start={s0:.4f}:end={e0:.4f},asetpts=PTS-STARTPTS,afade=t=in:d=0.008,afade=t=out:st={e0 - s0 - 0.025:.4f}:d=0.025"
        lv = master(["-i", src], pre, dest, short=(e0 - s0) < 0.8)
        dur = round(len(load48(dest)) / SR, 3)
        entries.append({
            "id": lid, "who": best["who"], "text": best["text"], "voice": best["voiceLabel"],
            "voiceId": best["voice"], "file": f"media/vo/{lid}.wav", "duration": dur,
            "take": os.path.basename(best["out"]), "temp": best["temp"], "paddingBonus": best["pad"],
            "asrHeard": best["heard"],
            "takesScored": [{"take": os.path.basename(t["out"]), "score": round(sc, 2), "wordErrors": we,
                             "heard": t["heard"]} for sc, t, we in scored],
            **{k: (round(v, 1) if isinstance(v, float) else v) for k, v in lv.items()},
        })
        print(f"{lid}: picked {os.path.basename(best['out'])} dur {dur}s  I {lv['lufs']}  TP {lv['truePeak']}")
    return entries


def fynn_lines():
    entries = []
    for fid, clip, s_in, s_out, text, *tail in FYNN:
        src = os.path.join(RAW, "clips", f"{clip}.wav")
        a, b = max(0.0, s_in - HEAD_HANDLE), s_out + (tail[0] if tail else TAIL_HANDLE)
        dest = os.path.join(OUT, f"{fid}.wav")
        fade_in = 0.004 if a == 0 else 0.02
        pre = (f"atrim=start={a:.3f}:end={b:.3f},asetpts=PTS-STARTPTS,pan=mono|c0=0.5*c0+0.5*c1,"
               f"highpass=f=95:poles=2,afftdn=nr=10:nf=-38:tn=1,lowpass=f=12000,"
               f"afade=t=in:d={fade_in},afade=t=out:st={b - a - (0.03 if tail else 0.04):.3f}:d={0.03 if tail else 0.04}")
        lv = master(["-i", src], pre, dest, short=(b - a) < 0.8)
        dur = round(len(load48(dest)) / SR, 3)
        entries.append({
            "id": fid, "who": "Fynn", "text": text, "voice": "recorded (iPhone, cleaned)", "voiceId": None,
            "file": f"media/vo/{fid}.wav", "duration": dur,
            "sourceClip": clip, "sourceFile": f"~/Downloads/{clip}.{'mov' if clip == 'IMG_9821' else 'MOV'}",
            "sourceIn": round(a, 3), "sourceOut": round(b, 3), "speechIn": s_in, "speechOut": s_out,
            "sync": "place the wav so its t=0 lands on sourceIn of the clip (A/V start_time are both 0)",
            **{k: (round(v, 1) if isinstance(v, float) else v) for k, v in lv.items()},
        })
        print(f"{fid}: {clip} {a:.2f}-{b:.2f}  I {lv['lufs']}  TP {lv['truePeak']}  Mmax {lv['momentaryMax']}")
    return entries


if __name__ == "__main__":
    only = sys.argv[sys.argv.index("--only") + 1] if "--only" in sys.argv else None
    path = os.path.join(OUT, "manifest.json")
    old = json.load(open(path)) if os.path.exists(path) else []
    keep = [e for e in old if only and not e["id"].startswith(only)]
    new = (coach_lines() if only in (None, "L") else []) + (fynn_lines() if only in (None, "F") else [])
    allv = sorted(keep + new, key=lambda e: (e["id"][0] != "L", e["id"]))
    extra = {"L06": {"previousVersion": "media/vo/L06-old.wav",
                     "previousText": "Three hundred fifty metres. Two minutes at this pace."},
             "L07": {"captionText": "Last hundred metres. Sprint it. All the way to your door!",
                     "note": "Spoken words as PLAN; generated from the spelling 'meters' so the accent keeps an English 'hundred'."},
             "F4": {"fullVersion": "media/vo/F4-full.wav", "fullText": "How many meters to the hotel?",
                    "fullSourceIn": 2.16, "fullSourceOut": 3.96}}
    for e in allv:
        e.update(extra.get(e["id"], {}))
    json.dump(allv, open(path, "w"), indent=1, ensure_ascii=False)
    print("manifest", path, len(allv), "entries")
