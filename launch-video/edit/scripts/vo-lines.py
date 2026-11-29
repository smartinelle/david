#!/usr/bin/env python3
"""Build the Gradium job list for every coach line (takes per line).
usage: python3 -I scripts/vo-lines.py > media/vo/raw/lines/jobs.json
       node scripts/vo-gradium.mjs batch media/vo/raw/lines/jobs.json
"""
import json

VOICES = {
    # who: (voice label, Gradium voice_id, padding_bonus, temps per take)
    "David": ("warm-direct / Garrett", "POBHtemksfWQbng0", 0.0, [0.65, 0.55, 0.75]),   # app VOICE_STYLES config
    "Gavid": ("hype-sarge / Russell", "_6Aslh2DxfmnRLmP", -0.6, [0.8, 0.7, 0.9]),      # app VOICE_STYLES config
    "Bruno": ("Fafnir (catalogue, de-de) + rewrite_rules en", "0rkPepm3KkWfeQYs", -0.2, [0.55, 0.65, 0.75]),
}

LINES = [
    ("L01", "David", "Hey Fynn! Ready when you are."),
    ("L02", "Gavid", "Who's gonna carry the boats?!"),
    ("L03", "Bruno", "I'm Bruno. Less talking. More running."),
    ("L04", "Bruno", "Eight seconds faster than yesterday. Heart rate's fine. Don't drop it now."),
    ("L04b", "Bruno", "Don't drop it now!"),
    ("L05", "Bruno", "Three hundred eighty. Twenty short of four hundred. Get down."),
    # L06 v2 (main, after F4 was trimmed to "How many meters?"): the answer carries "home".
    # The first L06 ("Three hundred fifty metres. Two minutes at this pace.") is kept as media/vo/L06-old.wav.
    ("L06", "Bruno", "Three hundred fifty metres to your door. Two minutes at this pace.", "L06v2"),
    ("L07", "Bruno", "Last hundred metres. Sprint it. All the way to your door!"),
    # L07 alternatives: Fafnir's German accent can turn "hundred" into "hundert"; the master picks
    # whichever take ASRs cleanly as English.
    ("L07", "Bruno", "Last hundred meters. Sprint it. All the way to your door!", "L07b"),
    ("L07", "Bruno", "Final hundred metres. Sprint it. All the way to your door!", "L07c"),
    ("L08", "Bruno", "That's how it's done."),
    ("L09", "Bruno", "Solid work, Fynn. Same time tomorrow. Seven sharp."),
]

if __name__ == "__main__":
    jobs = []
    for lid, who, text, *stem in LINES:
        label, vid, pad, temps = VOICES[who]
        stem = stem[0] if stem else lid
        for n, temp in enumerate(temps, 1):
            jobs.append({"id": lid, "who": who, "voiceLabel": label, "voice": vid, "text": text,
                         "temp": temp, "pad": pad, "rewrite": "en",
                         "out": f"media/vo/raw/lines/{stem}_t{n}.wav"})
    print(json.dumps(jobs, indent=1))
