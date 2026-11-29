#!/usr/bin/env python3
"""Tiny template tracker for privacy blur boxes (numpy only).

usage: track.py <video> <t_anchor> <x> <y> <w> <h> [t_from] [t_to]
Coordinates are in the video's own pixel space (e.g. 1920x1080 shot).
Tracks forward and backward from the anchor frame with normalised
cross-correlation on a 1/4-scale grayscale copy and prints JSON
[{f, x, y, w, h}] per frame (f = frame index relative to t_from).
"""
import json
import subprocess
import sys

import numpy as np

S = 4  # downscale factor


def probe(path):
    out = subprocess.check_output([
        "ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
        "stream=width,height", "-of", "csv=p=0", path]).decode().strip()
    w, h = out.split(",")[:2]
    return int(w), int(h)


def frames(path, t0, t1, W, H):
    w, h = W // S, H // S
    cmd = ["ffmpeg", "-v", "error", "-ss", str(t0), "-t", str(t1 - t0), "-i", path,
           "-vf", f"fps=30,scale={w}:{h},format=gray", "-f", "rawvideo", "-"]
    raw = subprocess.check_output(cmd)
    arr = np.frombuffer(raw, dtype=np.uint8).reshape(-1, h, w).astype(np.float32)
    return arr


def ncc_search(frame, tmpl, cx, cy, rad):
    th, tw = tmpl.shape
    H, W = frame.shape
    t = tmpl - tmpl.mean()
    tn = np.sqrt((t * t).sum()) + 1e-6
    best = (-2, cx, cy)
    for y in range(max(0, cy - rad), min(H - th, cy + rad) + 1):
        for x in range(max(0, cx - rad), min(W - tw, cx + rad) + 1):
            p = frame[y:y + th, x:x + tw]
            pm = p - p.mean()
            v = (pm * t).sum() / (np.sqrt((pm * pm).sum()) * tn + 1e-6)
            if v > best[0]:
                best = (v, x, y)
    return best


def main():
    path = sys.argv[1]
    ta, x, y, w, h = map(float, sys.argv[2:7])
    W, H = probe(path)
    t0 = float(sys.argv[7]) if len(sys.argv) > 7 else 0.0
    t1 = float(sys.argv[8]) if len(sys.argv) > 8 else 9999.0
    fr = frames(path, t0, t1, W, H)
    n = len(fr)
    k0 = min(n - 1, int(round((ta - t0) * 30)))
    sx, sy, sw, sh = int(x / S), int(y / S), max(4, int(w / S)), max(4, int(h / S))
    res = {}
    for direction in (1, -1):
        tmpl = fr[k0][sy:sy + sh, sx:sx + sw].copy()
        cx, cy = sx, sy
        k = k0
        while 0 <= k < n:
            if k != k0:
                score, cx, cy = ncc_search(fr[k], tmpl, cx, cy, 10)
                if score > 0.6:
                    tmpl = 0.85 * tmpl + 0.15 * fr[k][cy:cy + sh, cx:cx + sw]
            res[k] = (cx * S, cy * S)
            k += direction
    out = [{"f": k, "x": res[k][0], "y": res[k][1], "w": w, "h": h} for k in sorted(res)]
    json.dump(out, sys.stdout)


if __name__ == "__main__":
    main()
