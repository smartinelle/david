# Sascha's feedback (WhatsApp) and how to handle it

Source: WhatsApp chat "Sacha Martinelle AI hackathon". I read it only; nothing was sent or changed.
Window read: yesterday (28 Nov) 19:25 to today (29 Nov) 12:19. Before 19:41 yesterday it's Fynn's own pitch and logistics.
All times are local. Sascha hasn't seen the launch video preview. His feedback is about the TestFlight app
(web UI from Fly, branch `feat/v3-sync`, committed state). He doesn't have the uncommitted work
(clip animations, Bruno, `demo.js`).

Legend: Effort S (<1 h) / M (half day) / L (day+). Priority **now** (before anything else) /
**before video** (affects what the video shows) / **later** (after the launch video).

---

## A. App UI consistency

### A1. "You removed animations though? David is not moving anymore." (today 11:50, edited)
> "I created animations for all personas and made them move on the home page and on the conversation page. Also when you tapped them they would react."

- **What it refers to:** On `main`, `public/coach-motion.js` played Sascha's animated WebP loops per preset coach:
  `public/assets/coaches/motion/{david,luca,mei,nia}/{idle,poster,tap-1..4}.webp` (+ `mei/attend.webp`), from commit `2eadbc8`.
  They played on home (`#home-motion`) and in conversation (`#conversation-motion`), and the figure reacted on tap (`coachMotion.tap()`).
  Commit `43bad64` ("Rebuild the coach UI on the V3 design system") deleted `coach-motion.js` and every reference to it.
  The WebP assets are still in the repo but nothing uses them.
- **Already addressed in progress?** Only partly. The uncommitted `coach.js` adds `playClip()` (alpha `.mov`/`.webm`):
  David gets welcome/callout/celebrate/listen and Bruno gets all his poses, but they only play on events (home welcome once, live talk/listen, finish).
  There's **no idle loop and no tap reaction**. Nia, Luca, Mei and **Gavid** have no motion at all.
- **Fix:**
  1. Bring back an idle loop and tap reactions on the V3 figures. Re-use Sascha's WebPs as the idle layer under `playClip`.
     Either port `coach-motion.js` into the V3 markup (`home-figure` ground, picker slide figures) or add `idle`/`tap` to `PRESET_CLIPS`
     and loop `idle` whenever no event clip is playing. Tap on the home figure → one random `tap-N`, then back to idle.
  2. Check the V3 framing still fits: the WebPs were cut for the old layout. They need the same `CLIP_FRAMES` foot/centre numbers, or the figure jumps between poster, idle and event clip.
  3. Gavid (picker #2 in the video) has no motion at all. A subtle CSS breathing loop on his cutout is the cheap fallback (the `animateCustom` idea from the old `coach-motion.js`).
- **Effort:** M (port plus framing for 4 coaches). Gavid fallback S.
- **Priority:** **now.** It's the first thing Sascha noticed, and it's his work that disappeared. Tell him it was a casualty of the V3 rebuild, not a choice.

### A2. "The UI got a bit messy … older parts mixed with newer parts and many different screens now switching unpredictably? Important is the demo though." (today 11:53)
- **What it refers to:** V3 splits the app into three views: `#view-chat` (home = empty chat), `#view-live` (black run screen) and `#view-finish` (debrief).
  `setMode()`/`syncMode()` in `public/coach.js` switch between them automatically. The views carry two different bottom bars and two figure systems (cutout vs clip).
  Leftovers from the old UI also remain: the workout-scene library, the theme switch in Profile, and `workout-worlds.js`.
- **Already addressed in progress?** The read-only consistency audit (`launch-video/edit/status/app-audit.md`, not written yet when I checked) should list the specific leftovers. Use it as the fix list.
- **Fix:** Don't redesign before the video. (a) Make every view change caused by an action the user can see
  (Start run → live, End → finish, Done → chat), never by a background refresh. (b) Give each view one consistent way back (see B1).
  (c) Remove or hide the old-UI leftovers the audit finds.
- **Effort:** M. **Priority:** before video for anything visible in the S01–S09 recordings; the rest later.
- He also says himself that the demo matters most, so ship the demo first.

### A3. Model confusion: chat vs "training mode" (today 12:19)
> "Ah ok I see the logic a bit more. Like you have the conversation history then you « enter » training mode. I didn't make this distinction before between planning mode and training mode. I just had a single chat."

- **What it refers to:** On `main`, his design was one chat screen with live metrics, scene and chart inline, plus the same composer at all times.
  V3 (`design/v3/README.md` §4) deliberately separates chat (planning) from the black live run (training).
- **Fix:** Nothing to build. This needs a decision you share with him: keep the V3 split (it matches Apple Fitness, Runna and NRC, and the video is built on it), and make the switch obvious (B1, B2). Explain it to him in one message.
- **Effort:** S (explanation). **Priority:** now (alignment).

---

## B. Specific screens (screenshots he sent, 12:15–12:17)

Screenshots: (1) 12:15, the chat thread with coach "Gavid Doggins": user bubble "What's my training plan", Gavid's reply,
Session plan card (warmup + 10 orange bars, `Start run`), a "Run 1.47 km · 00:47" route card with `Open map`, and the composer "Ask Gavid" + voice button.
(2) 12:16, the live run screen (black): "0:32 Pace /km", "Extra scharf · Easy 14:59", döner scene "0 / 10 döner served",
Gavid figure, and a capsule "Recording · mic · speaker · pause · End".
(3) 12:17, the same screen with "1.22 Kilometres" and the End button turned orange "Tap to end".

### B1. "Not sure why we are redirected to this screen at the end of the run. Then we cannot go back to the original screen?" (12:15, screenshot 1)
- **What it refers to:** After End → finish → `Done` (`$("finish-done").onclick` → `syncMode()` → `setMode("chat")`), the user lands in the chat thread.
  "Original screen" most likely means **home**, the big figure with "Start a run" (`app.dataset.home`).
  Home only shows while the thread is empty, so once a run card is in the thread home is gone. The only way back is Profile → **New chat** (`#profile-new-chat`).
  It could also mean the **live screen**, but `#workout-banner` ("Back to run") only shows while a run is still active.
- **Fix:** Add a visible way home: a "new chat / home" button in the top bar (the V3 nav has a free right slot when no HR chip shows), or a "Start another run" button on the finish view.
  Alternatively, `Done` could return to home with the run summarised as one line instead of dropping into the full thread.
- **Effort:** S–M. **Priority:** later for the app, but not for the video (S09 → stinger never shows the post-run chat). **Question for you, see Q1.**

### B2. "The text bar is not consistent. We cannot even write in there." (12:15) / "The other screen" + "Also we cannot write in the bar and the bar is too messy." (12:16, screenshot 2)
- **What it refers to:** The chat uses `#composer` (pill "Ask Gavid" with text field + voice button). The live run uses a different capsule
  (`public/coach.html` ~L148–160: `#live-state` "Recording" · `#live-voice` mic · `#live-mute` speaker · `#pause` · `#finish` End). It has **no text input**, and its five elements look like a different component.
  The voice-active chat state (`#voice-bar`) is a third variant. V3 removed the composer from the live view on purpose (README §4 "04 Live run: Deleted: composer").
- **Already addressed in progress?** No. The PLAN only sets the S05 capsule to "mute + End" in demo mode, and the real app still shows all five.
- **Fix (recommended):** One pill component in all three places, the same 52 pt footprint and the same left-label / right-buttons layout:
  - Live: left "Ask Gavid" (tap → keyboard; the message goes into the same thread and the answer shows as the caption card), right voice button + End.
    Move mute and pause into a single "…" or a long-press, or put pause on the big pace numeral.
  - That gives typing in every view (what he expects) and cuts the clutter (his "too messy").
- **Effort:** M. **Priority:** before video **only if** S05–S07 show the capsule. The video's S05 already shows just mute + End, so for the video it's fine. For the app, later.
  **Question Q2** (should typing during a run exist at all?).

### B3. "You need to tap twice on « end » before being redirected to the debrief screen" (12:17, screenshot 3)
- **What it refers to:** `$("finish").onclick` in `public/coach.js` (~L1705): the first tap only arms ("Tap to end", orange, 3 s timeout) and the second tap ends. It's intentional, against pocket taps.
  V3 README asks for "End (hold)", which is a press-and-hold, not a double tap.
- **Fix:** Replace the double tap with press-and-hold (~0.8 s fill ring on the End button, like NRC/Apple), or keep the tap and confirm with a small "End run? / Keep going" sheet.
  Either way, show the result at once on the first deliberate action.
- **Effort:** S. **Priority:** later (not in the video; the video cuts from sprint to S09).

### B4. (Not raised by Sascha, but visible in his screenshots) "0:32 Pace /km" and "0 / 10 döner served"
- 0:32 /km is not a real pace. It comes from the simulated/HealthKit samples in the first seconds of a run.
- **Fix:** Show "—" until there are ≥ 20 s / 50 m of data (the code already has a "dim placeholder" path, `coach.js` ~L1523; check its threshold).
- **Effort:** S. **Priority:** later. The video's S05 uses the data sheet (5:12), not live numbers.

---

## C. Video / demo

### C1. "Important is the demo though." (11:53)
- Agrees with the current plan: demo mode (`public/demo.js`, `?demo=launch&scene=Sxx`) and the PLAN timeline come first. No action beyond keeping app fixes from blocking S05–S09.

### C2. Themes in the demo (today 08:48–08:49)
> "I had in mind that you would switch the « theme » during the demo, and show the kebab animation and the berghain line as different ways to workout." / "I put the theme selection in the settings … but we could also have it in the main chat page."

- **What it refers to:** His döner ("Extra scharf") and Berghain ("On the list?") workout scenes (`public/workout-worlds.js`, `server/scene-art.mjs`, `public/assets/workout-scenes/`) and the theme switch in Profile.
  `PLAN.md` doesn't show any theme. In `preview-v1` the döner scene appears nowhere (the S05 placeholder is a plain run screen).
  He's clearly attached to it, and it's also the F13 hook ("I thought it would be a way to compete for the F13 prize", 08:47).
- **Fix options (no reshoot needed):**
  - (a) Cheap: let the S05 live screen recording show the döner scene card ("Extra scharf · 3 / 10 döner served") instead of the plain card, and keep everything else.
  - (b) Add one 2–3 s beat to the "Under the hood" F13 card: döner → Berghain → swells cycling through the session-plan graph.
  - (c) A theme flip inside the app during S06 (more scenes, more risk).
- **Effort:** (a) S–M, (b) S, (c) M. **Priority:** before video. Recommend (a)+(b). **Question Q3.**

### C3. Is the chart really F13 Espresso? (today 08:45)
> "The normal grey and orange graph is the clearest. I'm not sure it's entirely generated by expresso though, this needs to be checked. The AI agent built a template for it in html and css before."

- **What it refers to:** The session-plan bar graph is built from a template. Espresso (`server/espresso.mjs`) is called for scene art (`server/scene-art.mjs`) and ride charts (`server/ride-chart.mjs`).
  `server/coach.mjs` (~L206) labels any stored SVG `source: "espresso"`, so the label alone doesn't prove where the chart came from.
  The video (S06 push-up chart, "Under the hood" card "Espresso: native SVG charts from live data") credits F13 for the chart.
- **Fix:** Before the final render, either make sure the S06 push-up chart SVG really comes from Espresso (generate it once through `generateEspressoSvg` with the data-sheet numbers and use that SVG in the demo), or reword the hood card to what's true
  ("Espresso: workout illustrations / scene art") and point the F13 moment at the döner/Berghain art (fits C2).
- **Effort:** S–M. **Priority:** before video (a judge-facing claim). **Question Q4.**

### C4. Originality of the chart art (today 00:49, about his own work)
> "I would like something much more original, like the previous concept images."

- Concept images he shared at 00:16: "Last train", "Drum machine" and "Three swells" interval cards (illustrated header + interval slider, coach Mei, "Message Mei…" composer, Coach/History/Map tabs).
  "We use f13 image to svg with pre-generated templates to generate original workout graphs on demand."
- This is his direction for the app, not a request to change the video. It supports C2(b): a 2 s montage of these concept cards in the F13 hood beat.
- **Effort:** S (montage). **Priority:** before video (optional).

---

## D. Other (context, decisions, no code)

| When | What he said | Handling |
|---|---|---|
| 28 Nov 19:43–19:44 | "Nice" / "Looks really good" (on V3 screens and the orb moved to the background) | Nothing to do. He approved V3 visually at that point. |
| 28 Nov 23:16 | "Added the api keys, gradium works but f13 not sure yet" / "Would need to work a bit more on the UI" / "HR belt connects correctly" | F13 status ties to C3. HR belt OK. |
| 29 Nov 02:18 | "You should find these animations in the settings normally" | The theme/scene animations are in Profile. Relates to C2. |
| 29 Nov 02:19 | "You can ask the agent for a plan, ask them to change the plan. Default theme is the grey and orange graph. Special themes … doner, berghain … adapt to changes in the training plan." | Describes his feature. Keep it working through the V3 rebuild (check that changing the plan re-renders the scene). |
| 29 Nov 08:33 | "Not necessarily all three tabs but I didn't know where to put history" (answer to "do you want all three of the tabs?") | V3 has no tabs. History goes in Profile or as a past-runs list on home. Later. |
| 29 Nov 08:38 | Backend moved to Fly (Vercel credits exhausted). The DB is Neon. | Infra only. |
| 29 Nov 09:28 | Swift/permissions/backend-URL changes need a new TestFlight build he deploys manually | Before merging the in-progress work: list which changes are web-only (no build) and which are Swift (needs his build). |

Media in the window (no voice notes): 00:16 concept images (3 cards); 00:49 screenshots of his kebab graph and run recap;
01:23–01:38 döner/ocean home and "Extra scharf" live screen prototypes; 02:31 döner + Berghain live screens; 12:15–12:17 three app screenshots (see B).
11:59: a voice **call** (not a voice note), answered on another device, so its content isn't in the chat.

---

## Questions for you

- **Q1 (B1):** By "original screen", does he mean home (big figure + Start a run) or the live run screen? I think home. Should `Done` land on home or in the chat?
- **Q2 (B2):** Should the runner be able to type during a run? (V3 says voice only. Sascha expects one text bar everywhere.) If yes: same pill everywhere. If no: tell him why and at least make the live capsule look like the composer.
- **Q3 (C2):** Should the video show his döner/Berghain themes (cheapest: the döner card on the S05 live screen + 2 s in the F13 hood card)?
- **Q4 (C3):** Is the push-up chart in S06 really made by Espresso? If not, reword the hood card or generate the chart through Espresso once.
- **Q5 (A1):** Restore his WebP idle/tap loops for all presets, or only for David + Gavid (the two in the video)?

## Recommended order
1. Reply to Sascha (A1 cause, A3 model, the plan below). No code.
2. A1 idle + tap motion (at least David + Gavid), before the S01/S03 recordings are final.
3. C3 Espresso claim check and C2 theme beat, before the final render.
4. After the video: B2 unified bar, B1 way home, B3 hold-to-end, B4 pace placeholder, A2 cleanup from the audit.
