#!/usr/bin/env python3
"""Word timings for caption sync: whisper-cli word-level pass over every voice
file in media/vo, mapped onto the caption text's words (numerals expanded).
Writes src/data/words.json {id: [{w, s, e}]} (seconds rel. to the wav start)."""
import json
import os
import re
import subprocess
import tempfile

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
MODEL = os.path.expanduser('~/.cache/whisper/ggml-small.en.bin')
ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split()
TENS = 'x x twenty thirty forty fifty sixty seventy eighty ninety'.split()


def spell(n):
    if n < 20:
        return [ONES[n]]
    if n < 100:
        return [TENS[n // 10]] + ([ONES[n % 10]] if n % 10 else [])
    if n < 1000:
        return [ONES[n // 100], 'hundred'] + (spell(n % 100) if n % 100 else [])
    return [str(n)]


def norm(w):
    return re.sub(r"[^a-z0-9']", '', w.lower())


def whisper_words(wav):
    with tempfile.TemporaryDirectory() as d:
        w16 = os.path.join(d, 'a.wav')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-ar', '16000', '-ac', '1', w16], check=True)
        subprocess.run([os.popen('which whisper-cli').read().strip(), '-m', MODEL, '-f', w16, '-ml', '1', '-sow',
                        '-oj', '-of', os.path.join(d, 'o'), '-np'], check=True, capture_output=True)
        segs = json.load(open(os.path.join(d, 'o.json')))['transcription']
    out = []
    for s in segs:
        t = s['text'].strip()
        if not t:
            continue
        a, b = s['offsets']['from'] / 1000, s['offsets']['to'] / 1000
        m = re.fullmatch(r'(\d+)([.,!?]*)', t.replace(',', '') if re.fullmatch(r'[\d,]+[.!?]*', t) else t)
        if m:
            parts = spell(int(m.group(1)))
            step = (b - a) / len(parts)
            out += [(p, a + i * step, a + (i + 1) * step) for i, p in enumerate(parts)]
        else:
            out.append((t, a, b))
    return out


def align(words, ww):
    import difflib
    a = [norm(w) for w in words]
    b = [norm(x[0]) for x in ww]
    for blk in difflib.SequenceMatcher(a=a, b=b, autojunk=False).get_matching_blocks():
        for k in range(blk.size):
            yield blk.a + k, blk.b + k


def fill(words, ww):
    m = dict(align(words, ww))
    out = [None] * len(words)
    for i, j in m.items():
        out[i] = [ww[j][1], ww[j][2]]
    # interpolate unmatched words between their matched neighbours
    for i in range(len(words)):
        if out[i] is None:
            prev = next((out[k][1] for k in range(i - 1, -1, -1) if out[k]), ww[0][1])
            nxt = next((out[k][0] for k in range(i + 1, len(words)) if out[k]), ww[-1][2])
            out[i] = [prev, max(prev + 0.05, nxt)]
    return [dict(w=w, s=round(a, 3), e=round(b, 3)) for w, (a, b) in zip(words, out)]


def main():
    man = json.load(open(os.path.join(ROOT, 'media/vo/manifest.json')))
    res = {}
    for l in man:
        wav = os.path.join(ROOT, l['file']) if not os.path.isabs(l['file']) else l['file']
        if not os.path.exists(wav):
            wav = os.path.join(ROOT, 'media/vo', os.path.basename(l['file']))
        words = l['text'].split()
        ww = whisper_words(wav)
        if len(ww) == len(words):
            res[l['id']] = [dict(w=w, s=round(a, 3), e=round(b, 3)) for w, (_, a, b) in zip(words, ww)]
            status = 'ok'
        elif ww and sum(1 for _ in align(words, ww)) >= max(2, len(words) // 2):
            res[l['id']] = fill(words, ww)
            status = f'aligned ({len(ww)} vs {len(words)})'
        else:
            # keep the speech span from whisper, distribute by length inside it
            a0 = ww[0][1] if ww else 0
            b0 = ww[-1][2] if ww else l.get('duration', 2)
            wt = [len(norm(w)) + 2 for w in words]
            tot = sum(wt)
            acc = 0
            arr = []
            for w, k in zip(words, wt):
                s = a0 + (b0 - a0) * acc / tot
                acc += k
                arr.append(dict(w=w, s=round(s, 3), e=round(a0 + (b0 - a0) * acc / tot, 3)))
            res[l['id']] = arr
            status = f'fallback ({len(ww)} vs {len(words)}: {" ".join(x[0] for x in ww)})'
        print(l['id'], status)
    json.dump(res, open(os.path.join(ROOT, 'src/data/words.json'), 'w'), indent=0)


if __name__ == '__main__':
    main()
