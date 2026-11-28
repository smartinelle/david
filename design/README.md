# David design decisions

The default view is Chat, ready to start a live session with one tap on the orb. This keeps Fynn’s one-action entry inside the familiar chat layout. The selected coach’s name opens a sheet over the conversation. Selecting a template closes the sheet. The custom-character entry lives there too.

- Keep Chat and Map one tap apart. Preserve the workout and voice session when changing views.
- Give the orb a thin active ring. Keep the voice session open across turns until the runner taps again. A text composer stays available.
- Use warm white, near-black type, fine rules and a restrained orange accent. Show Watch, heart rate in bpm and Strava together in one compact row reflecting actual connection state when integrated.
- Show the chosen vinyl coach in the picker. During chat, play a small corner reaction for a specific conversational beat. Reserve space clear of the composer, text and chart labels. After the clip, return to the orb. Use a still pose for reduced motion.
- Give charts a turn in the conversation when they answer a question. The proposed backend combines authorized Strava history with Bluetooth telemetry, computes the comparison, and sends the values, units and labels to F13 Espresso. Check that the SVG represents those values before displaying it. Gradium supplies the intended live voice layer.

## Shared references

- [Chat, picker and map](concepts/session.jpg)
- [Six younger athletic coaches](concepts/roster.jpg)
- [David reaction poses](motion/poses.jpg)
- [Celebration GIF](motion/celebrate.gif) · [source video](motion/celebrate.mp4)
- [Earlier layout reference](concepts/references/gemini-v3-review.jpg)

The charts and telemetry in the concept boards are illustrative. The browser prototype captures the earlier interaction flow. Custom characters, live voice, telemetry and generated charts are design targets.

## Generate the boards

From the repository root, use Node 22+ with a local Gemini key in the ignored `.env`. The generation scripts call Google directly. The session board takes the roster as a reference.

```sh
node --env-file=.env design/concepts/generate.mjs roster
node --env-file=.env design/concepts/generate.mjs session
```

The four-second celebration was generated with Gemini Omni 1.2 Flash. To regenerate it, run `node --env-file=.env design/motion/generate.mjs`. The product preview plays a muted copy from `public/assets/celebrate.mp4`.
