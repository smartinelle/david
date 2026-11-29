#!/usr/bin/env python3
"""Build src/data/blur.json from the privacy target list below and write a check
sheet per shot (media/check/blur_<shot>.jpg) with the boxes drawn in red.

Targets are either tracked (scripts/track.py, template NCC) or linear
(static camera + linear crop pan → the object moves on a straight line).
Coordinates are 1920x1080 shot pixels.  usage: blur-build.py [shot ...]
"""
import json
import os
import subprocess
import sys

import numpy as np

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SHOTS = os.path.join(ROOT, 'media/shots')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import track  # noqa: E402

FPS = 30

TARGETS = [
    # IMG_9792 cold open: van plate "BAD…" (static camera, crop pans left)
    dict(shot='cold', name='van plate', linear=dict(f0=45, x=270, y=546, vx=10.9, vy=-1.8), w=84, h=50),
    # IMG_9818 home stretch: smart plate, tracked; grows as the camera nears it
    dict(shot='home1', name='smart plate', track=dict(t=0, x=1398, y=556), w=154, h=46, grow=1.5, interp=[(42, 62)]),
    dict(shot='home1', name='phone number sign', track=dict(t=0, x=1628, y=0), w=70, h=70, grow=1.0),
    # IMG_9819 at the door: doorbell panel (names)
    dict(shot='home2', name='doorbell panel', track=dict(t=0, x=318, y=398), w=156, h=510, pad=16),
    # IMG_9815 sprint: parked-car plates (camera pans to follow him)
    dict(shot='spr0', name='audi plate', track=dict(t=0, x=712, y=694), w=90, h=30),
    dict(shot='spr0', name='golf plate', track=dict(t=0, x=214, y=786), w=70, h=44),
    dict(shot='spr0', name='mitsubishi plate', track=dict(t=0, x=376, y=730), w=54, h=36),
    dict(shot='spr1', name='audi plate', track=dict(t=0, x=712, y=694), w=90, h=30),
    dict(shot='spr1', name='golf plate', track=dict(t=0, x=214, y=786), w=70, h=44),
    dict(shot='spr1', name='mitsubishi plate', track=dict(t=0, x=376, y=730), w=54, h=36),
    dict(shot='spr1', name='caddy plate', track=dict(t=2.56, x=256, y=810, **{'from': 36}), w=116, h=68),
    dict(shot='spr2', name='audi plate', track=dict(t=0, x=814, y=680, to=9), w=126, h=38),
    dict(shot='spr2', name='audi plate 2', track=dict(t=1.13, x=1815, y=690, **{'from': 15}), w=105, h=48),
    dict(shot='spr2', name='golf plate', track=dict(t=0, x=158, y=782), w=90, h=62),
    dict(shot='spr2', name='mitsubishi plate', track=dict(t=0, x=364, y=712), w=68, h=46),
    dict(shot='spr2', name='caddy plate', track=dict(t=1.13, x=436, y=876, **{'from': 12}), w=136, h=76, grow=1.0),
    dict(shot='spr2', name='bystander', track=dict(t=1.13, x=318, y=392, **{'from': 18}), w=60, h=66),
    dict(shot='spr1', name='bystander', track=dict(t=2.56, x=178, y=446, **{'from': 40}), w=62, h=72),
    # critic v2: street signs (f4 head), own house number "16" (runoff head), plaque "26" (f1), spr3 plates
    dict(shot='f4', name='sign proskauer', track=dict(t=0, x=1570, y=158, to=40), w=140, h=48),
    dict(shot='f4', name='sign liebig', track=dict(t=0, x=1430, y=226, to=40), w=130, h=52),
    dict(shot='f4', name='sign liebig small', track=dict(t=0, x=1150, y=380, to=40), w=66, h=28),
    dict(shot='runoff', name='house number 16', track=dict(t=0, x=422, y=58, to=30), w=54, h=60, pad=14),
    dict(shot='f1', name='plaque 26', track=dict(t=1.5, x=1380, y=218, to=75), w=70, h=62, pad=14),
    dict(shot='spr3', name='toyota plate', track=dict(t=0, x=1488, y=880, to=40), w=124, h=50),
    dict(shot='spr3', name='blue car plate', track=dict(t=1.5, x=0, y=810, **{'from': 20}), w=64, h=36),
    dict(shot='spr3', name='golf plate', track=dict(t=1.5, x=1455, y=805, **{'from': 25}), w=52, h=38),
    dict(shot='spr3', name='skoda plate', track=dict(t=2.4, x=1640, y=1008, **{'from': 30}), w=110, h=56),
    dict(shot='spr3', name='van plate', track=dict(t=2.4, x=1408, y=968, **{'from': 30}), w=56, h=36),
]


def nframes(path):
    out = subprocess.check_output(['ffprobe', '-v', 'error', '-count_packets', '-select_streams', 'v:0',
                                   '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', path])
    return int(out.decode().strip().rstrip(','))


def build(t):
    path = os.path.join(SHOTS, t['shot'] + '.mp4')
    n = nframes(path)
    boxes = []
    if 'linear' in t:
        L = t['linear']
        for f in range(n):
            x = L['x'] + L['vx'] * (f - L['f0'])
            y = L['y'] + L['vy'] * (f - L['f0'])
            if x + t['w'] < -20 or x > 1940 or y + t['h'] < -20 or y > 1100:
                continue
            boxes.append(dict(f=f, x=round(x), y=round(y), w=t['w'], h=t['h']))
    else:
        T = t['track']
        f_from = T.get('from', 0)
        f_to = T.get('to', n - 1)
        W, H = 1920, 1080
        fr = track.frames(path, f_from / FPS, (f_to + 1) / FPS, W, H)
        k0 = min(int(round(T['t'] * FPS)) - f_from, len(fr) - 1)
        S = track.S
        sw, sh = max(4, t['w'] // S), max(4, t['h'] // S)
        res = {}
        for d in (1, -1):
            cx, cy = int(T['x'] / S), int(T['y'] / S)
            tmpl = fr[k0][cy:cy + sh, cx:cx + sw].copy()
            k = k0
            while 0 <= k < len(fr):
                if k != k0:
                    score, cx, cy = track.ncc_search(fr[k], tmpl, cx, cy, T.get('rad', 10))
                    if score > 0.6:
                        tmpl = 0.85 * tmpl + 0.15 * fr[k][cy:cy + sh, cx:cx + sw]
                res[k] = (cx * S, cy * S)
                k += d
        # occlusions: replace a frame range by linear interpolation of its ends
        for a, b in t.get('interp', []):
            if a in res and b in res:
                for k in range(a + 1, b):
                    p = (k - a) / (b - a)
                    res[k] = (res[a][0] + (res[b][0] - res[a][0]) * p, res[a][1] + (res[b][1] - res[a][1]) * p)
        g = t.get('grow', 1.0)
        for k in sorted(res):
            p = k / max(1, len(fr) - 1)
            s = 1 + (g - 1) * p
            w, h = t['w'] * s, t['h'] * s
            # grow around the tracked template centre
            x = res[k][0] + t['w'] / 2 - w / 2
            y = res[k][1] + t['h'] / 2 - h / 2
            boxes.append(dict(f=k + f_from, x=round(x), y=round(y), w=round(w), h=round(h)))
    return boxes


def check_sheet(shot, targets):
    path = os.path.join(SHOTS, shot + '.mp4')
    W, H = 480, 270
    raw = subprocess.check_output(['ffmpeg', '-v', 'error', '-i', path, '-vf', f'fps=30,scale={W}:{H}',
                                   '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])
    fr = np.frombuffer(raw, dtype=np.uint8).reshape(-1, H, W, 3).copy()
    idx = list(range(0, len(fr), 6))
    sc = W / 1920
    for k in idx:
        for t in targets:
            for b in t['boxes']:
                if b['f'] != k:
                    continue
                x0, y0 = int(b['x'] * sc), int(b['y'] * sc)
                x1, y1 = int((b['x'] + b['w']) * sc), int((b['y'] + b['h']) * sc)
                x0, y0, x1, y1 = max(0, x0), max(0, y0), min(W - 1, x1), min(H - 1, y1)
                if x1 <= x0 or y1 <= y0:
                    continue
                fr[k, y0, x0:x1] = fr[k, y1, x0:x1] = (255, 0, 0)
                fr[k, y0:y1, x0] = fr[k, y0:y1, x1] = (255, 0, 0)
    sel = fr[idx]
    cols = 6
    rows = (len(sel) + cols - 1) // cols
    sheet = np.full((rows * H, cols * W, 3), 255, np.uint8)
    for i, im in enumerate(sel):
        r, c = divmod(i, cols)
        sheet[r * H:(r + 1) * H, c * W:(c + 1) * W] = im
    out = os.path.join(ROOT, f'media/check/blur_{shot}.jpg')
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s',
                          f'{sheet.shape[1]}x{sheet.shape[0]}', '-i', '-', out], stdin=subprocess.PIPE)
    p.communicate(sheet.tobytes())
    print(out)


def main():
    only = sys.argv[1:]
    out_path = os.path.join(ROOT, 'src/data/blur.json')
    data = json.load(open(out_path)) if os.path.exists(out_path) else {}
    shots = sorted({t['shot'] for t in TARGETS if not only or t['shot'] in only})
    for shot in shots:
        ts = []
        for t in TARGETS:
            if t['shot'] != shot:
                continue
            ts.append(dict(name=t['name'], pad=t.get('pad', 10), boxes=build(t)))
        data[shot] = ts
        check_sheet(shot, ts)
    json.dump(data, open(out_path, 'w'))


if __name__ == '__main__':
    main()
