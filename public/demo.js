// Launch-video recording mode. Inert unless the page is opened with ?demo=launch.
// It swaps the network, microphone and sensors for a fixed script (the data sheet
// in launch-video/edit/PLAN.md) and drives the real app UI through the same
// functions a live session uses. Nothing here runs in normal use.
(() => {
  const params = new URLSearchParams(location.search);
  if (params.get("demo") !== "launch") return;

  const SCENE = (params.get("scene") || "S01").toUpperCase();
  // Bruno-in-app scenes (one per coach line) reuse the screen of an S-scene.
  const BASE = { "B-COLD": "S05", "B-L04": "S05", "B-L05": "S06", "B-L06": "S07", "B-L07": "S09", "B-L08": "S09", "B-L09": "S10" }[SCENE] || SCENE;
  const AFTER_CREATE = ["S05", "S06", "S07", "S09", "S10"].includes(BASE);
  const nowMs = () => Date.now();

  // ------------------------------------------------------------ data sheet
  const LINES = {
    L01: { text: "Hey Fynn! Ready when you are.", dur: 1.9 },
    L02: { text: "Who’s gonna carry the boats?!", dur: 1.8 },
    L03: { text: "I’m Bruno. Less talking. More running.", dur: 2.6 },
    L04: { text: "Eight seconds faster than yesterday. Heart rate’s fine. Don’t drop it now.", dur: 4.6 },
    L05: { text: "Three hundred eighty. Twenty short of four hundred. Get down.", dur: 4.0 },
    L04b: { text: "Don’t drop it now!", dur: 1.1 },
    L06: { text: "Three hundred fifty meters to your door. Two minutes at this pace.", dur: 4.5 },
    L07: { text: "Last hundred meters. Sprint it. All the way to your door!", dur: 4.3 },
    L08: { text: "That’s how it’s done.", dur: 1.4 },
    L09: { text: "Solid work, Fynn. Same time tomorrow. Seven sharp.", dur: 3.2 },
    F1: { text: "Bruno, am I faster than yesterday?", dur: 2.3 },
    F2: { text: "Bruno, what’s my push-up count this month?", dur: 2.5 },
    F3: { text: "Okay, twenty more.", dur: 1.6 },
    F4: { text: "How many meters?", dur: 1.1 },
    F5: { text: "Ah, nice!", dur: 1.0 },
    F7: { text: "Nice session, Bruno.", dur: 1.4 },
  };
  // The sound agent's manifest replaces the estimates when it exists (see recorder).
  for (const [id, d] of Object.entries(window.__demoVo || {})) if (LINES[id] && d > 0) LINES[id].dur = d;

  const BRUNO = {
    id: "bruno", name: "Bruno", role: "Gruff Berlin bear", tagline: "Gruff Berlin bear. Short sentences. Zero excuses.",
    cue: LINES.L03.text, voiceStyle: "bruno", voiceId: "", custom: true,
    cutout: "assets/coaches/bruno-talk-cutout.png", figure: "assets/coaches/bruno-talk-cutout.png", face: "assets/coaches/bruno-avatar.png",
    clips: { talk: "bruno-talk", listen: "bruno-listen", reveal: "bruno-reveal", celebrate: "bruno-celebrate", callout: "bruno-callout", urge: "bruno-urge", sprint: "bruno-sprint", getdown: "bruno-getdown" },
  };
  const ROSTER = [
    { id: "nia", name: "Nia", role: "Your competitive friend", tagline: "Race you to the next lamppost. Loser picks the playlist.", cue: "Lace up—let’s build some rhythm today.", voiceStyle: "energetic-upbeat", face: "assets/coaches/nia-face.png", figure: "assets/coaches/nia-figure.png", custom: false },
    { id: "david", name: "David", role: "The straight talker", tagline: "Drop your shoulders. Yep, both of them.", cue: LINES.L01.text, voiceStyle: "warm-direct", face: "assets/coaches/david-face.png", figure: "assets/coaches/david-figure.png", custom: false },
    { id: "gavid", name: "Gavid Doggins", role: "Stay hard", tagline: "Stay hard. Zero excuses.", cue: LINES.L02.text, voiceStyle: "hype-sarge", face: "assets/coaches/gavid-face.png", figure: "assets/coaches/gavid-figure.png", custom: false },
    { id: "luca", name: "Luca", role: "The laid-back trail guide", tagline: "Still got enough breath to gossip? Perfect pace.", cue: "Breathe easy and let the miles come to you.", voiceStyle: "calm-steady", face: "assets/coaches/luca-face.png", figure: "assets/coaches/luca-figure.png", custom: false },
    { id: "mei", name: "Mei", role: "The splits nerd", tagline: "Five seconds fast. Yes, I counted.", cue: "Let’s check the numbers and dial in your effort.", voiceStyle: "crisp-analytical", face: "assets/coaches/mei-face.png", figure: "assets/coaches/mei-figure.png", custom: false },
    ...(AFTER_CREATE ? [BRUNO] : []),
  ];

  // ------------------------------------------------------------ storage (in memory only)
  const mem = new Map([
    ["david-selected-coach", AFTER_CREATE ? "bruno" : "david"],
    ["david-spoken-replies", "on"],
    ["david-proactive", "off"],
  ]);
  if (BASE !== "S02") mem.set("david-onboarded", "1");
  const memoryStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => { mem.set(k, String(v)); },
    removeItem: (k) => { mem.delete(k); },
    clear: () => mem.clear(),
    key: (i) => [...mem.keys()][i] ?? null,
    get length() { return mem.size; },
  };
  try { Object.defineProperty(window, "localStorage", { value: memoryStorage, configurable: true }); } catch { /* keep the real one */ }

  // ------------------------------------------------------------ fake API (no network)
  window.davidApi = Object.freeze({
    async request(url) {
      if (String(url).startsWith("/api/coaches")) return { coaches: ROSTER };
      return {};
    },
    ApiError: Error,
    GENERIC: "",
  });

  // The app believes it runs in the iOS shell with sensors (pairing UI enabled).
  window.webkit = { messageHandlers: { sensors: { postMessage() {} } } };

  // ------------------------------------------------------------ workout + sensors
  const T0 = nowMs();
  const state = {
    data: {
      workout: null,
      workoutHistory: [{ sport: "run", started: T0 - 86400000, distanceM: 0, elapsedSeconds: 0 }],
      weekly: [], turns: [], sceneCatalog: [], nextScene: "plain", gradium: true,
    },
    sensor: { deviceStatus: "", motion: null, latestHr: null, monitorConnected: false, lastFix: null, gpsStatus: "", route: [], native: true, busy: false, deviceName: "Wahoo ELEMNT" },
  };
  let notifyApp = () => {};
  const live = { hr: null, pace: null };
  function freshen() {
    const t = nowMs();
    if (live.hr) {
      state.sensor.latestHr = { value: live.hr, at: t };
      state.sensor.monitorConnected = true;
    }
    const w = state.data.workout;
    if (w && w.status === "active") {
      if (live.pace) w.speed = [[t, 1000 / live.pace]];
      if (live.hr) w.latestHr = { value: live.hr, at: t };
    }
  }
  function notify() { freshen(); notifyApp(state.data, state.sensor); }
  setInterval(() => { if (live.hr || state.data.workout) notify(); }, 1000);

  let runElapsed = 0;
  function startRun({ elapsed, pace, hr, delta = 0 }) {
    runElapsed = elapsed;
    live.pace = pace;
    live.hr = hr;
    const t = nowMs();
    state.data.workout = {
      id: "demo-run", sport: "run", status: "active", started: t - elapsed * 1000, changed: t, elapsedMs: elapsed * 1000,
      track: [[52.5163, 13.4505]], distanceM: 0, speed: [], latestHr: null, paceDeltaS: delta, scene: null,
    };
  }

  window.workoutClient = ({ onChange }) => {
    notifyApp = onChange;
    return {
      async refresh() { notify(); return state.data; },
      render: notify,
      async sync() {},
      setRoute() {},
      async flushSamples() {},
      async selectScene() {},
      liveReadings: () => ({}),
      async action(kind) {
        const w = state.data.workout;
        if (kind === "finish" && w) {
          Object.assign(w, { status: "finished", changed: nowMs(), elapsedMs: 1060 * 1000, distanceM: 3200, peakHr: 176,
            track: [[52.5163, 13.4505], [52.5170, 13.4440]] });
          live.pace = null;
          demo.onFinish?.();
        }
        notify();
      },
      post(kind) { demo.onPost?.(kind); },
      get data() { return state.data; },
    };
  };

  // ------------------------------------------------------------ voice (silent, scripted)
  let playerHooks = {};
  let speakingUntil = 0;
  let envelope = null;
  window.createVoicePlayer = (hooks = {}) => {
    playerHooks = hooks;
    return {
      unlock() {}, suspend: () => Promise.resolve(), isSpeaking: () => speakingUntil > nowMs(),
      stop() { if (speakingUntil) endSpeech(); },
      speak: ({ text }) => {
        const line = Object.values(LINES).find((l) => l.text === text);
        return speak(line ? line.dur : 1.5);
      },
    };
  };
  let speechDone = null;
  function speak(seconds, id) {
    speakingUntil = nowMs() + seconds * 1000;
    envelope = { start: nowMs(), dur: seconds * 1000, id };
    playerHooks.onSpeakingChange?.(true);
    return new Promise((resolve) => {
      speechDone = resolve;
      setTimeout(endSpeech, seconds * 1000);
    });
  }
  function endSpeech() {
    speakingUntil = 0;
    envelope = null;
    playerHooks.onAmplitude?.(0);
    playerHooks.onSpeakingChange?.(false);
    speechDone?.({ source: "demo" });
    speechDone = null;
  }
  // Voice level: the real line's loudness when the recorder provides it, else a speech-like pulse.
  function level() {
    if (!envelope) return 0;
    const t = (nowMs() - envelope.start) / 1000;
    const real = envelope.id && window.__demoEnvelopes?.[envelope.id];
    if (real) return real[Math.min(real.length - 1, Math.floor(t * 30))] || 0;
    const syll = Math.pow(Math.abs(Math.sin(Math.PI * t * 4.3)), 0.8);
    const phrase = 0.75 + 0.25 * Math.sin(t * 1.7 + 0.6);
    const fade = Math.min(1, t / 0.12, (envelope.dur / 1000 - t) / 0.18);
    return Math.max(0, (0.22 + 0.62 * syll) * phrase * fade);
  }
  let voiceOpts = {};
  window.voiceSession = (options) => {
    voiceOpts = options;
    return { start() { options.onState?.("listen"); }, stop() { options.onState?.("off"); } };
  };
  const voiceState = (s) => voiceOpts.onState?.(s);

  // ------------------------------------------------------------ demo chrome: status bar, home indicator, touches
  const css = `
:root { --safe-top: 54px; --safe-bottom: 34px; }
* { caret-color: transparent !important; }
#live-distance-cell, #live-voice, #pause, .run-card { display: none !important; }
#live-note { display: none !important; }
#live-caption.demo-cleared { display: none !important; }
#finish-sub:not(:has(.w)) { visibility: hidden; } /* numbers only in the grid; the sub-line is the coach's line */
.sculpt-ring { transition: none !important; }
.demo-overlay { position: fixed; inset: 0; width: 100%; height: 100%; margin: 0; padding: 0; border: 0; background: transparent; pointer-events: none; overflow: visible; color: #0a0a0a; }
.demo-overlay[data-theme="light"] { color: #fff; }
.demo-status { position: absolute; left: 0; right: 0; top: 0; height: 54px; display: flex; align-items: center; justify-content: space-between; padding: 6px 34px 0 52px; font: 600 17px/22px -apple-system, "SF Pro Text", sans-serif; letter-spacing: -0.02em; }
.demo-status .icons { display: flex; align-items: center; gap: 7px; }
.demo-home { position: absolute; left: 50%; bottom: 8px; width: 134px; height: 5px; margin-left: -67px; border-radius: 3px; background: currentColor; }
.demo-overlay[data-home-theme="dark"] .demo-home { background: #0a0a0a; }
.demo-overlay[data-home-theme="light"] .demo-home { background: #fff; }
.demo-touch { position: absolute; width: 44px; height: 44px; margin: -22px 0 0 -22px; border-radius: 50%; background: rgba(120,120,128,.38); box-shadow: 0 0 0 1px rgba(255,255,255,.5) inset; }
.demo-mic { position: absolute; right: 10px; bottom: 10px; width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; background: var(--v3-bg); color: var(--v3-ink); transition: background .2s, color .2s; }
.demo-mic svg { width: 18px; height: 18px; }
.demo-mic.is-on { background: var(--v3-accent); color: #fff; box-shadow: 0 0 0 0 rgba(255,90,31,.45); animation: mic-halo 1.1s ease-out infinite; }
@keyframes mic-halo { to { box-shadow: 0 0 0 12px rgba(255,90,31,0); } }
.field.has-mic { position: relative; }
.field.has-mic textarea { padding-right: 52px; }
.field .demo-focus, .field input.demo-focus { box-shadow: 0 0 0 2px var(--v3-ink); }
/* iOS photo library (system UI stand-in) */
.demo-photos { position: fixed; inset: auto 0 0 0; margin: 0; width: 100%; max-width: none; height: calc(100% - 54px); max-height: none; border: 0; padding: 0; border-radius: 12px 12px 0 0; background: #fff; display: none; flex-direction: column; overflow: hidden; }
.demo-photos[open] { display: flex; animation: photos-in .34s cubic-bezier(.2,.9,.3,1) both; }
.demo-photos.is-leaving { animation: photos-out .3s cubic-bezier(.4,0,1,1) both; }
@keyframes photos-in { from { translate: 0 100%; } }
@keyframes photos-out { to { translate: 0 100%; } }
.demo-photos::backdrop { background: rgba(0,0,0,.32); }
.demo-photos header { flex: none; height: 56px; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; padding: 0 16px; font: 17px/22px -apple-system, sans-serif; }
.demo-photos header b { font-weight: 600; }
.demo-photos header span { color: #007aff; }
.demo-photos .seg { flex: none; margin: 0 16px 10px; height: 32px; border-radius: 9px; background: #eeeef0; display: grid; grid-template-columns: 1fr 1fr; padding: 2px; font: 500 13px/28px -apple-system, sans-serif; text-align: center; }
.demo-photos .seg i { font-style: normal; border-radius: 7px; }
.demo-photos .seg i:first-child { background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.12); font-weight: 600; }
.demo-photos .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 2px; }
.demo-photos .grid img { width: 100%; aspect-ratio: 1; object-fit: cover; display: block; transition: opacity .18s ease-out, scale .18s ease-out, border-radius .18s ease-out, box-shadow .18s ease-out; }
.demo-photos .grid.is-picking img { opacity: .55; }
.demo-photos .grid img.flip { transform: scaleX(-1); }
.demo-photos .grid img.is-picked { opacity: 1; scale: 1.08; border-radius: 12px; box-shadow: 0 18px 40px rgba(0,0,0,.28); position: relative; z-index: 1; }
.demo-fly { position: absolute; object-fit: cover; box-shadow: 0 18px 40px rgba(0,0,0,.28); }
/* push-up chart */
.chart-figure { display: flex; align-items: baseline; gap: 8px; padding: 2px 16px 0; }
.chart-figure strong { font: 700 34px/40px var(--font-rounded); letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
.chart-figure span { color: var(--v3-ink-2); font: 600 17px/22px var(--font-rounded); }
.live-rich .chart-figure { padding: 0 14px; }
.live-rich .chart-figure strong { font-size: 28px; line-height: 32px; }
.live-rich .chart-figure span { color: var(--v3-workout-ink-2); }
.live-rich .chart-figure em { color: var(--v3-accent); }
.chart-figure em { margin-left: auto; font-style: normal; color: var(--v3-accent-ink); font-size: 15px; font-weight: 600; }
.chart-card.is-new .draw-line { stroke-dasharray: 1; stroke-dashoffset: 1; animation: draw 1.2s cubic-bezier(.65,0,.35,1) .25s forwards; }
.chart-card.is-new .draw-area { opacity: 0; animation: fade-in-full .4s ease 1.05s forwards; }
.chart-card.is-new .draw-dot { scale: 0; transform-box: fill-box; transform-origin: center; animation: dot-pop .35s cubic-bezier(.2,.9,.3,1.4) 1.4s forwards; }
.chart-card.is-new .draw-goal { opacity: 0; animation: fade-in-full .4s ease .1s forwards; }
@keyframes draw { to { stroke-dashoffset: 0; } }
@keyframes fade-in-full { to { opacity: 1; } }
@keyframes dot-pop { to { scale: 1; } }
/* finish: Bruno jumps until his celebrate clip exists */
.app[data-mode="finish"] #finish-figure.demo-jump { animation: demo-jump .7s cubic-bezier(.3,0,.3,1) .5s 2 both; transform-origin: 50% 100%; }
@keyframes demo-jump { 0% { translate: 0 0; scale: 1 1; } 12% { scale: 1.03 .95; } 45% { translate: 0 -40px; scale: .98 1.03; } 80% { translate: 0 0; scale: 1.04 .94; } 100% { translate: 0 0; scale: 1 1; } }
.speech-bubble.static .bubble-wave { margin-left: 4px; }
`;
  const style = document.createElement("style");
  style.textContent = css;
  document.head.append(style);

  const SVG = (inner, w, h) => `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="currentColor" aria-hidden="true">${inner}</svg>`;
  const overlay = document.createElement("div");
  overlay.className = "demo-overlay";
  overlay.setAttribute("popover", "manual");
  overlay.innerHTML = `<div class="demo-status"><span>9:41</span><span class="icons">${
    SVG('<rect x="0" y="7.5" width="3" height="4.5" rx="1"/><rect x="4.5" y="5.5" width="3" height="6.5" rx="1"/><rect x="9" y="3" width="3" height="9" rx="1"/><rect x="13.5" y="0.5" width="3" height="11.5" rx="1"/>', 17, 12)}${
    SVG('<path d="M8 2.3c2.3 0 4.4.9 6 2.4l1.1-1.1A10 10 0 0 0 8 .8 10 10 0 0 0 .9 3.6L2 4.7a8.5 8.5 0 0 1 6-2.4Zm0 3.3c1.4 0 2.6.5 3.6 1.4l1.1-1.1A6.7 6.7 0 0 0 8 4.1c-1.8 0-3.5.7-4.7 1.8l1.1 1.1c1-.9 2.2-1.4 3.6-1.4Zm0 3.3c-.6 0-1.2.2-1.6.6L8 11.1l1.6-1.6c-.4-.4-1-.6-1.6-.6Z"/>', 16, 12)}${
    SVG('<rect x="0.5" y="0.5" width="22" height="12" rx="3.8" fill="none" stroke="currentColor" opacity=".38"/><rect x="2" y="2" width="19" height="9" rx="2.5"/><path d="M24 4.5v4c.8-.3 1.3-1.1 1.3-2s-.5-1.7-1.3-2Z" opacity=".4"/>', 26, 13)}</span></div><div class="demo-home"></div>`;
  function raiseOverlay() {
    try { if (overlay.matches(":popover-open")) overlay.hidePopover(); overlay.showPopover(); } catch { /* no popover support */ }
  }
  const nativeShowModal = HTMLDialogElement.prototype.showModal;
  HTMLDialogElement.prototype.showModal = function (...args) {
    nativeShowModal.apply(this, args);
    raiseOverlay();
  };

  // A finger touch, like iOS "Show Touches": press, then release.
  function touchAt(x, y, hold = 180) {
    const dot = document.createElement("div");
    dot.className = "demo-touch";
    dot.style.left = x + "px";
    dot.style.top = y + "px";
    overlay.append(dot);
    dot.animate([{ opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1, offset: 0.25 }, { opacity: 1, scale: 1, offset: 0.7 }, { opacity: 0, scale: 1.15 }],
      { duration: hold + 260, easing: "ease-out", fill: "forwards" });
    setTimeout(() => dot.remove(), hold + 300);
  }
  function centre(el) {
    const r = el.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  }
  // Tap an element: the touch shows, the element dips, and the click lands on release.
  function tap(el, { hold = 160, click = true } = {}) {
    if (!el) return;
    const [x, y] = centre(el);
    touchAt(x, y, hold);
    el.animate([{ scale: 1 }, { scale: 0.96, offset: 0.4 }, { scale: 1 }], { duration: hold + 150, easing: "ease-out" });
    if (click) setTimeout(() => el.click(), hold);
  }
  function drag(from, to, duration) {
    const dot = document.createElement("div");
    dot.className = "demo-touch";
    overlay.append(dot);
    dot.animate([
      { left: from[0] + "px", top: from[1] + "px", opacity: 0 },
      { left: from[0] + "px", top: from[1] + "px", opacity: 1, offset: 0.1 },
      { left: to[0] + "px", top: to[1] + "px", opacity: 1, offset: 0.85 },
      { left: to[0] + "px", top: to[1] + "px", opacity: 0 },
    ], { duration, easing: "cubic-bezier(.3,.1,.3,1)", fill: "forwards" });
    setTimeout(() => dot.remove(), duration + 50);
  }

  // ------------------------------------------------------------ per-frame loop
  const tweens = new Set(); // { from, to, start, dur, ease, set, done }
  const ease = {
    linear: (t) => t,
    inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    out: (t) => 1 - Math.pow(1 - t, 3),
  };
  function tween(dur, set, { ease: e = "out", from = 0, to = 1 } = {}) {
    return new Promise((resolve) => tweens.add({ from, to, start: nowMs(), dur: dur * 1000, ease: ease[e], set, done: resolve }));
  }
  // Critically damped spring on a scroll position (thread and picker).
  const springs = new Map(); // el -> { prop, target, x, v, k, c }
  function springTo(el, prop, target, k = 260, c = 30) {
    const cur = springs.get(el);
    springs.set(el, { prop, target, x: cur ? cur.x : el[prop], v: cur ? cur.v : 0, k, c });
  }
  let lastFrame = nowMs();
  function frame() {
    const t = nowMs();
    const dt = Math.min(0.05, (t - lastFrame) / 1000);
    lastFrame = t;
    for (const tw of tweens) {
      const p = Math.min(1, (t - tw.start) / tw.dur);
      tw.set(tw.from + (tw.to - tw.from) * tw.ease(p));
      if (p >= 1) { tweens.delete(tw); tw.done(); }
    }
    for (const [el, s] of springs) {
      const steps = Math.max(1, Math.round(dt / 0.004));
      for (let i = 0; i < steps; i++) {
        const a = -s.k * (s.x - s.target) - s.c * s.v;
        s.v += a * (dt / steps);
        s.x += s.v * (dt / steps);
      }
      if (Math.abs(s.x - s.target) < 0.3 && Math.abs(s.v) < 2) { s.x = s.target; springs.delete(el); }
      realScroll(el, s.prop, s.x);
    }
    if (speakingUntil) playerHooks.onAmplitude?.(level());
    syncTheme();
    requestAnimationFrame(frame);
  }
  const scrollTopDesc = Object.getOwnPropertyDescriptor(Element.prototype, "scrollTop");
  const scrollLeftDesc = Object.getOwnPropertyDescriptor(Element.prototype, "scrollLeft");
  function realScroll(el, prop, v) {
    (prop === "scrollTop" ? scrollTopDesc : scrollLeftDesc).set.call(el, v);
  }

  function syncTheme() {
    const mode = hooks?.app.dataset.mode;
    const capture = document.getElementById("sheet-create")?.open && document.getElementById("sheet-create").dataset.step === "capture";
    const photos = document.querySelector(".demo-photos[open]");
    const dark = mode === "live" || mode === "finish";
    overlay.dataset.theme = dark && !document.querySelector("dialog.sheet[open]") ? "light" : "dark";
    overlay.dataset.homeTheme = (mode === "live" || capture) && !photos ? "light" : "dark";
  }

  // ------------------------------------------------------------ script helpers
  let hooks = null;
  const $ = (id) => document.getElementById(id);
  const events = {};
  let sceneStart = 0;
  const mark = (name) => { events[name] = Math.round((nowMs() - sceneStart) / 10) / 100; };
  const timeline = [];
  const at = (s, fn) => timeline.push([s, fn]);

  function words(text) { return text.split(/\s+/).filter(Boolean); }

  // Fynn's speech arriving word by word in a bubble (chat) or a caption (live view).
  function transcribe(el, id, { onDone } = {}) {
    const line = LINES[id];
    const list = words(line.text);
    const step = (line.dur * 1000) / list.length;
    el.replaceChildren();
    list.forEach((w, i) => setTimeout(() => {
      if (i) el.append(document.createTextNode(" "));
      const span = document.createElement("span");
      span.className = "w";
      span.style.setProperty("--i", "0");
      span.textContent = w;
      el.append(span);
      if (el.closest?.(".thread")) hooks.thread.scrollTop = hooks.thread.scrollHeight;
      if (i === list.length - 1) onDone?.();
    }, i * step));
  }

  function userSays(id) {
    mark(id + "Start");
    if (hooks.app.dataset.mode === "live") {
      // During a run the transcript stays on the live screen; a new utterance clears the last reply.
      const heard = $("live-heard");
      heard.hidden = false;
      heard.classList.remove("is-answered");
      $("live-caption").classList.add("demo-cleared");
      transcribe(heard, id);
      setTimeout(() => mark(id + "Done"), LINES[id].dur * 1000);
      return heard;
    }
    const bubble = hooks.appendUser("…");
    bubble.classList.add("is-live");
    transcribe(bubble, id);
    setTimeout(() => mark(id + "Done"), LINES[id].dur * 1000);
    return bubble;
  }

  function coachSays(id, { thread = true } = {}) {
    const line = LINES[id];
    mark(id + "Start");
    voiceState("speaking");
    const wordMs = (line.dur * 1000 * 0.92) / words(line.text).length;
    $("live-caption")?.classList.remove("demo-cleared");
    const el = thread ? hooks.appendCoachLine(line.text, { wordMs }) : null;
    speak(line.dur, id).then(() => { mark(id + "Done"); });
    return el;
  }

  // ------------------------------------------------------------ the push-up chart
  // Drawn by F13 Espresso (scripts/generate-pushup-chart.mjs), shown exactly as returned.
  let espressoSvg = "";
  function pushupChart() {
    return { title: "Push-ups this month", metric: "pushups", svg: espressoSvg };
  }
  // Animation hooks on Espresso's own elements (the file itself stays untouched).
  function prepareChart(card, animate) {
    const svg = card.querySelector(".chart-svg svg");
    if (!svg) return;
    svg.setAttribute("viewBox", "14 34 620 330"); // the plot; Espresso's footnote sits below it
    for (const path of svg.querySelectorAll('[data-role="series"] path')) {
      path.setAttribute("pathLength", "1");
      path.classList.add("draw-line");
    }
    svg.querySelector('[data-role="point"]')?.classList.add("draw-dot");
    for (const el of svg.querySelectorAll('[data-role="mark"], [data-role="label"]')) el.classList.add("draw-goal");
    if (animate) card.classList.add("is-new");
  }
  function showChart() {
    const shown = hooks.appendChartCard(pushupChart(), false);
    const card = shown || [...document.querySelectorAll(".chart-card")].at(-1);
    prepareChart(card, true);
    const figure = document.createElement("div");
    figure.className = "chart-figure";
    figure.innerHTML = "<strong>0</strong><span>/ 400</span><em>20 to go</em>";
    card.querySelector(".card-head").after(figure);
    card.querySelector(".card-foot span").textContent = "F13 Espresso";
    const num = figure.querySelector("strong");
    setTimeout(() => tween(1.2, (v) => { num.textContent = String(Math.round(v)); }, { from: 0, to: 380 }), 250);
    if (hooks.app.dataset.mode !== "live") hooks.thread.scrollTop = hooks.thread.scrollHeight;
    mark("chartIn");
  }

  // ------------------------------------------------------------ scenes
  const scenes = {
    S01() {
      // Home is held back until the scene starts, then David stands up and waves.
      hooks.app.dataset.home = "pending";
      at(0.1, () => { hooks.showHome(); mark("homeIn"); mark("figureStart"); });
      at(0.6, () => mark("standing"));
      at(2.1, () => mark("wave"));
      at(4.1, () => mark("figureRest"));
      return 5.4;
    },
    S02() {
      // Onboarding: Wahoo ELEMNT connects, then the live reading.
      const connect = $("onboarding-monitor");
      demo.onPost = (kind) => {
        if (kind !== "pair") return;
        state.sensor.deviceStatus = "Searching for heart-rate monitors…";
        notify();
      };
      at(0.6, () => { tap(connect); mark("tapConnect"); });
      at(0.78, () => mark("connecting"));
      at(1.9, () => { state.sensor.deviceStatus = "Monitor connected"; state.sensor.monitorConnected = true; notify(); mark("connected"); });
      at(2.5, () => { live.hr = 72; notify(); mark("liveHr"); });
      at(3.9, () => { tap($("onboarding-continue")); });
      at(4.06, () => { const chip = $("hr-chip"); chip.classList.remove("is-new"); void chip.offsetWidth; chip.classList.add("is-new"); mark("homeWithChip"); });
      return 5.2;
    },
    S03() {
      at(0.25, () => { tap($("coach-switch")); });
      at(0.42, () => mark("pickerOpen"));
      const l01End = 0.95 + LINES.L01.dur;
      at(0.95, () => { pickerSpeak("L01"); });
      at(l01End + 0.3, () => {
        const track = $("picker-track");
        const r = track.getBoundingClientRect();
        drag([r.right - 70, r.top + r.height * 0.55], [r.left + 90, r.top + r.height * 0.55], 520);
        mark("swipe");
        setTimeout(() => { hooks.scrollPickerTo(2, true); }, 90);
      });
      const l02Start = l01End + 0.95;
      at(l02Start, () => { pickerSpeak("L02"); });
      const tapAt = l02Start + LINES.L02.dur + 0.7;
      at(tapAt, () => { tap($("open-create"), { click: false }); mark("tapCreate"); });
      return tapAt + 0.55;
    },
    S04() {
      at(0.45, () => { tap(document.querySelector(".library-btn"), { click: false }); });
      at(0.62, () => { openPhotos(); mark("libraryOpen"); });
      at(1.55, () => { pickBear(); mark("pickPhoto"); });
      at(2.55, () => { typeName(); mark("typeName"); });
      at(3.25, () => { dictate(); mark("dictateStart"); });
      at(5.0, () => { tap($("create-submit"), { click: false }); });
      at(5.18, () => { startSculpt(); mark("sculptStart"); });
      at(8.3, () => { reveal(); mark("reveal"); });
      at(8.75, () => { revealSpeak(); });
      const tapAt = 8.75 + LINES.L03.dur + 0.5;
      at(tapAt, () => { tap($("reveal-start"), { click: false }); mark("tapStart"); });
      return tapAt + 0.55;
    },
    S05() {
      at(0.35, () => { voiceState("listen"); mark("listening"); });
      at(0.6, () => {
        const heard = $("live-heard");
        heard.hidden = false;
        heard.classList.remove("is-answered");
        mark("F1Start");
        transcribe(heard, "F1");
      });
      at(0.6 + LINES.F1.dur, () => mark("F1Done"));
      at(0.75 + LINES.F1.dur, () => { voiceState("reply"); mark("thinking"); });
      at(1.35 + LINES.F1.dur, () => { coachSays("L04"); mark("replyStart"); });
      return 1.35 + LINES.F1.dur + LINES.L04.dur + 0.8;
    },
    S06() {
      mark("listening");
      at(0.5, () => userSays("F2"));
      const t1 = 0.5 + LINES.F2.dur;
      at(t1 + 0.15, () => { voiceState("reply"); hooks.showThinking(); mark("thinking"); });
      at(t1 + 0.75, () => { coachSays("L05"); mark("replyStart"); });
      at(t1 + 1.55, () => showChart());
      const t2 = t1 + 0.75 + LINES.L05.dur;
      at(t2 + 0.3, () => { voiceState("listen"); });
      at(t2 + 0.5, () => userSays("F3"));
      return t2 + 0.5 + LINES.F3.dur + 0.8;
    },
    S07() {
      mark("listening");
      at(0.5, () => userSays("F4"));
      const t1 = 0.5 + LINES.F4.dur;
      let tool = null;
      at(t1 + 0.2, () => { voiceState("reply"); tool = hooks.appendToolRow({ name: "Google Maps", detail: "Directions" }); mark("toolStart"); });
      at(t1 + 1.3, () => { tool.done("350 m · 2 min"); mark("toolDone"); });
      at(t1 + 1.75, () => { coachSays("L06"); mark("replyStart"); });
      const t2 = t1 + 1.75 + LINES.L06.dur;
      at(t2 + 0.3, () => { voiceState("listen"); });
      at(t2 + 0.5, () => userSays("F5"));
      return t2 + 0.5 + LINES.F5.dur + 0.8;
    },
    S09() {
      demo.onFinish = () => {
        mark("finish");
        setTimeout(() => {
          const wordMs = (LINES.L08.dur * 900) / words(LINES.L08.text).length;
          hooks.appendCoachLine(LINES.L08.text, { wordMs });
          speak(LINES.L08.dur, "L08");
          hooks.syncMode();
          mark("L08Start");
        }, 600); // the celebrate clip is at 0.6 s when the line starts
      };
      at(0.45, () => { tap($("finish"), { hold: 120 }); });
      at(0.95, () => { tap($("finish"), { hold: 120 }); });
      return 6.2;
    },
    S10() {
      const ground = $("home-figure").parentElement;
      mark("listening");
      at(0.3, () => { mark("F7Start"); });
      at(0.3 + LINES.F7.dur, () => { mark("F7Done"); voiceState("reply"); });
      at(0.75 + LINES.F7.dur, () => {
        voiceState("speaking");
        hooks.playClip(ground, "bruno-talk", { loop: true });
        const title = $("thread-greeting");
        hooks.setWords(title, LINES.L09.text, (LINES.L09.dur * 900) / words(LINES.L09.text).length);
        speak(LINES.L09.dur, "L09").then(() => { mark("L09Done"); });
        mark("L09Start");
      });
      return 0.75 + LINES.F7.dur + LINES.L09.dur + 0.5;
    },
  };

  // Word onsets in each coach line (whisper.cpp small.en on media/vo/<ID>.wav).
  const WORDS = {
    L04: { "Don’t drop it now": 3.94 },
    L05: { "Get down": 4.05 },
    L07: { "Sprint it": 1.67, "All the way": 3.05 },
    L06: { "Two minutes": 3.0 },
    L09: { "Seven sharp": 3.85 },
  };
  // Play `name` so that clip time `clipT` lands on scene time `sceneT` (seconds).
  function syncClip(ground, name, sceneT, clipT, { loop = false } = {}) {
    const startAt = sceneT - clipT;
    const now = (nowMs() - sceneStart) / 1000;
    const go = () => {
      ground.dataset.lock = "1";
      const from = Math.max(0, (nowMs() - sceneStart) / 1000 - startAt);
      hooks.playClip(ground, name, { loop, from });
      mark("clip:" + name + "@" + Math.round(startAt * 100) / 100);
    };
    if (startAt > now) setTimeout(go, (startAt - now) * 1000); else go();
  }
  // The talk loop (8 s) has one hand chop starting at clip 1.4 s. Start the loop at
  // `atT` so the chop lands on scene time `chopT`.
  const TALK_CHOP = 1.4, TALK_LEN = 8;
  function talkWithChop(ground, atT, chopT) {
    const from = (((atT - (chopT - TALK_CHOP)) % TALK_LEN) + TALK_LEN) % TALK_LEN;
    ground.dataset.lock = "1";
    hooks.playClip(ground, "bruno-talk", { loop: true, from });
    mark("clip:bruno-talk-chop@" + Math.round(chopT * 100) / 100);
  }
  const liveGround = () => $("live-figure").parentElement;
  const voiceGround = () => $("voice-coach");

  Object.assign(scenes, {
    "B-COLD"() {
      const L = 0.8;
      syncClip(liveGround(), "bruno-callout", L, 0.7);
      at(L, () => { $("live-heard").hidden = true; coachSays("L04b"); mark("lineStart"); });
      return Math.max(L + LINES.L04b.dur + 1.2, L - 0.7 + 4.0);
    },
    "B-L04"() {
      const L = 0.6;
      syncClip(liveGround(), "bruno-urge", L + WORDS.L04["Don’t drop it now"], 4.4);
      at(L, () => { coachSays("L04"); mark("lineStart"); });
      return L + LINES.L04.dur + 0.9;
    },
    "B-L05"() {
      const L = 0.6;
      at(L, () => { coachSays("L05"); mark("lineStart"); });
      at(L + 0.8, () => showChart());
      at(L + WORDS.L05["Get down"] - 2.6, () => syncClip(voiceGround(), "bruno-getdown", L + WORDS.L05["Get down"], 2.6));
      return L + LINES.L05.dur + 1.0;
    },
    "B-L06"() {
      let tool = null;
      at(0.15, () => { tool = hooks.appendToolRow({ name: "Google Maps", detail: "Directions" }); mark("toolStart"); });
      at(1.0, () => { tool.done("350 m · 2 min"); mark("toolDone"); });
      const L = 1.4;
      at(L, () => { coachSays("L06"); talkWithChop(voiceGround(), L, L + WORDS.L06["Two minutes"]); mark("lineStart"); });
      return L + LINES.L06.dur + 0.9;
    },
    "B-L07"() {
      const L = 0.6;
      const dur = LINES.L07.dur;
      // Fynn still jogs during the line (166 bpm, 4:40); the sprint (176, 4:05) starts after it.
      at(L + dur + 0.1, () => { live.pace = 245; notify(); mark("sprintStart"); });
      for (let i = 1; i <= 10; i++) at(L + dur + 0.1 + 1.3 * (i / 10), () => { live.hr = 166 + i; notify(); });
      syncClip(liveGround(), "bruno-sprint", L + WORDS.L07["Sprint it"], 1.37);
      at(L, () => { coachSays("L07"); mark("lineStart"); });
      return L + dur + 1.9;
    },
    "B-L08"() {
      demo.onFinish = () => {
        mark("finish");
        setTimeout(() => {
          const wordMs = (LINES.L08.dur * 900) / words(LINES.L08.text).length;
          hooks.appendCoachLine(LINES.L08.text, { wordMs });
          speak(LINES.L08.dur, "L08");
          hooks.syncMode();
          mark("lineStart");
          mark("L08Start");
        }, 600); // celebrate clip is at 0.6 s when the line starts
      };
      at(0.3, () => { tap($("finish"), { hold: 120 }); });
      at(0.75, () => { tap($("finish"), { hold: 120 }); });
      return 0.9 + 0.6 + LINES.L08.dur + 2.0;
    },
    "B-L09"() {
      const ground = $("home-figure").parentElement;
      const L = 0.5;
      at(L - 0.2, () => voiceState("reply"));
      at(L, () => {
        voiceState("speaking");
        talkWithChop(ground, L, L + WORDS.L09["Seven sharp"]);
        hooks.setWords($("thread-greeting"), LINES.L09.text, (LINES.L09.dur * 900) / words(LINES.L09.text).length);
        speak(LINES.L09.dur, "L09");
        mark("lineStart");
      });
      return L + LINES.L09.dur + 0.5;
    },
  });

  function pickerSpeak(id) {
    const bubble = $("picker-bubble");
    bubble.classList.add("is-playing");
    const slide = $("picker-track").children[[...$("picker-track").children].findIndex((s) => s.classList.contains("is-current"))];
    slide?.classList.add("is-speaking");
    mark(id + "Start");
    speak(LINES[id].dur, id).then(() => {
      bubble.classList.remove("is-playing");
      slide?.classList.remove("is-speaking");
      mark(id + "Done");
    });
  }

  // S04 pieces ----------------------------------------------------------
  let photos = null;
  function openPhotos() {
    photos = document.createElement("dialog");
    photos.className = "demo-photos";
    // Most recent first; the bear is the newest photo but one.
    const roll = ["roll-01", "bear", "roll-02", "roll-03", "roll-04", "roll-05", "roll-06", "roll-07", "roll-08", "roll-09", "roll-10", "roll-11",
      "roll-03~", "roll-06~", "roll-01~", "roll-09~", "roll-05~", "roll-11~", "roll-02~", "roll-08~", "roll-04~", "roll-10~", "roll-07~", "roll-01",
      "roll-05", "roll-09", "roll-02~", "roll-06"];
    photos.innerHTML = `<header><span>Cancel</span><b>Recents</b><span></span></header><div class="seg"><i>Photos</i><i>Collections</i></div><div class="grid">${
      roll.map((r) => `<img alt="" src="${r === "bear" ? "assets/coaches/bruno-photo.jpg" : "assets/demo/" + r.replace("~", "") + ".jpg"}"${r === "bear" ? ' data-bear=""' : r.endsWith("~") ? ' class="flip"' : ""}>`).join("")}</div>`;
    document.body.append(photos);
    photos.showModal();
  }
  function pickBear() {
    const bear = photos.querySelector("[data-bear]");
    tap(bear, { click: false, hold: 140 });
    setTimeout(() => {
      photos.querySelector(".grid").classList.add("is-picking");
      bear.classList.add("is-picked");
    }, 120);
    setTimeout(() => {
      const from = bear.getBoundingClientRect();
      const fly = document.createElement("img");
      fly.className = "demo-fly";
      fly.src = bear.src;
      overlay.append(fly);
      Object.assign(fly.style, { left: from.left + "px", top: from.top + "px", width: from.width + "px", height: from.height + "px", borderRadius: "12px" });
      fly.style.scale = "1.08";
      photos.classList.add("is-leaving");
      hooks.setCreateStep("details");
      $("vibe-label").textContent = "How should he talk?";
      const thumb = $("photo-thumb");
      const to = thumb.getBoundingClientRect();
      const anim = fly.animate([
        { left: from.left + "px", top: from.top + "px", width: from.width + "px", height: from.height + "px", borderRadius: "12px", scale: 1.08 },
        { left: to.left + "px", top: to.top + "px", width: to.width + "px", height: to.height + "px", borderRadius: to.width / 2 + "px", scale: 1, boxShadow: "0 0 0 rgba(0,0,0,0)" },
      ], { duration: 460, easing: "cubic-bezier(.3,1.25,.4,1)", fill: "forwards" });
      anim.finished.then(() => {
        $("photo-preview").src = "assets/coaches/bruno-photo.jpg";
        $("photo-preview").hidden = false;
        setTimeout(() => fly.remove(), 60);
      });
      setTimeout(() => { photos.close(); photos.remove(); }, 300);
    }, 380);
  }
  function typeName() {
    const field = $("custom-name");
    tap(field, { click: false, hold: 100 });
    field.classList.add("demo-focus");
    [..."Bruno"].forEach((ch, i) => setTimeout(() => { field.value += ch; }, 140 + i * 60));
    setTimeout(() => field.classList.remove("demo-focus"), 140 + 5 * 60 + 250);
  }
  function dictate() {
    const area = $("custom-vibe");
    const field = area.closest(".field");
    field.classList.add("has-mic");
    let mic = field.querySelector(".demo-mic");
    if (!mic) {
      mic = document.createElement("span");
      mic.className = "demo-mic";
      mic.innerHTML = '<svg><use href="#i-mic"/></svg>';
      field.append(mic);
    }
    tap(mic, { click: false, hold: 100 });
    setTimeout(() => { mic.classList.add("is-on"); area.classList.add("demo-focus"); }, 120);
    const list = words("Gruff Berlin bear. Short sentences. Zero excuses.");
    list.forEach((w, i) => setTimeout(() => { area.value += (i ? " " : "") + w; }, 280 + i * 150));
    setTimeout(() => { mic.classList.remove("is-on"); area.classList.remove("demo-focus"); mark("dictateDone"); }, 280 + list.length * 150 + 200);
  }
  function startSculpt() {
    $("sculpt-title").textContent = "Sculpting Bruno…";
    $("sculpt-photo").src = "assets/coaches/bruno-photo.jpg";
    $("sculpt-photo").hidden = false;
    hooks.setCreateStep("sculpting");
    const ring = document.querySelector(".sculpt-ring");
    ring.style.setProperty("--sculpt", "8%");
    tween(2.9, (v) => ring.style.setProperty("--sculpt", v.toFixed(2) + "%"), { from: 8, to: 100, ease: "inOut" });
  }
  function reveal() {
    hooks.showReveal(BRUNO);
    hooks.playClip($("reveal-figure").parentElement, "bruno-reveal");
    hooks.coaches = [...hooks.coaches.filter((c) => c.id !== "bruno"), BRUNO];
  }
  function revealSpeak() {
    const line = $("reveal-line");
    if (!line.querySelector(".bubble-wave")) {
      const text = document.createElement("span");
      text.textContent = LINES.L03.text;
      const wave = document.createElement("span");
      wave.className = "bubble-wave";
      wave.innerHTML = "<i></i><i></i><i></i><i></i>";
      line.replaceChildren(text, wave);
    }
    line.classList.add("is-playing");
    mark("L03Start");
    speak(LINES.L03.dur, "L03").then(() => {
      line.classList.remove("is-playing");
      mark("L03Done");
    });
  }

  // ------------------------------------------------------------ attach (called by coach.js)
  const demo = {
    attach(h) {
      hooks = h;
      // Smooth thread scrolling (the app jumps; a recording glides).
      const thread = h.thread;
      Object.defineProperty(thread, "scrollTop", {
        configurable: true,
        get() { return scrollTopDesc.get.call(thread); },
        set(v) {
          const max = thread.scrollHeight - thread.clientHeight;
          springTo(thread, "scrollTop", Math.max(0, Math.min(max, v)), 170, 26);
        },
      });
      const track = $("picker-track");
      track.scrollTo = (opts) => springTo(track, "scrollLeft", opts.left, 260, 30);
    },
    onPost: null,
    onFinish: null,
  };
  window.davidDemo = demo;

  // ------------------------------------------------------------ boot
  async function prepare() {
    document.body.append(overlay);
    raiseOverlay();
    await new Promise((r) => setTimeout(r, 0));
    espressoSvg = await fetch("assets/demo/pushups-espresso.svg").then((r) => r.text()).catch(() => "");
    // Scene-specific starting state.
    if (["S01", "S02", "S03", "S04"].includes(SCENE)) $("thread-greeting").textContent = "Hey Fynn.";
    if (SCENE === "S04") hooks.openCreate();
    if (SCENE === "S03" || SCENE === "S04") { live.hr = 72; notify(); }
    if (["S05", "S06", "S07", "S09"].includes(BASE)) {
      // Elapsed per the data sheet: S05 12:40, S06 14:05, S07 16:10, sprint ~17:12, finish 17:40.
      const run = SCENE === "B-L07" ? [1032, 280, 166, 0]
        : { S05: [760, 312, 158, -8], S06: [845, 0, 142, 0], S07: [970, 318, 151, 0], S09: [1056, 245, 176, 0] }[BASE];
      startRun({ elapsed: run[0], pace: run[1], hr: run[2], delta: run[3] });
      notify();
    }
    // During the run, voice Q&A stays in the white chat (run banner on top).
    if (BASE === "S06" || BASE === "S07") {
      $("live-collapse").click();
      const past = SCENE === "S06" ? [["F1", "L04"]] : SCENE === "B-L05" ? [["F1", "L04"], ["F2", null]]
        : SCENE === "B-L06" ? [["F1", "L04"], ["F2", "L05"], ["F3", null], ["F4", null]] : [["F1", "L04"], ["F2", "L05"], ["F3", null]];
      for (const [u, c] of past) {
        hooks.appendUser(LINES[u].text)?.classList.remove("is-new");
        if (c) hooks.appendCoachLine(LINES[c].text, { restoring: true });
      }
      if (BASE === "S07") {
        hooks.appendChartCard(pushupChart(), true);
        const card = [...document.querySelectorAll(".chart-card")].at(-1);
        prepareChart(card, false);
        const figure = document.createElement("div");
        figure.className = "chart-figure";
        figure.innerHTML = "<strong>380</strong><span>/ 400</span><em>20 to go</em>";
        card.querySelector(".card-head").after(figure);
        card.querySelector(".card-foot span").textContent = "F13 Espresso";
        const answer = [...hooks.thread.querySelectorAll(".msg-coach")].find((el) => el.textContent === LINES.L05.text);
        answer?.after(card);
      }
    }
    if (BASE === "S10") {
      $("thread-greeting").textContent = "";
      state.data.workoutHistory = []; // today's run is the one that just ended
      notify();
      hooks.app.dataset.home = "on";
    }
    // Voice is already on during the run and for the last line: start listening.
    if (["S06", "S07", "S10"].includes(BASE)) {
      voiceState(["B-L05", "B-L06"].includes(SCENE) ? "reply" : "listen");
      hooks.renderLiveFigure();
      if (BASE === "S06" || BASE === "S07") { void hooks.thread.offsetHeight; realScroll(hooks.thread, "scrollTop", hooks.thread.scrollHeight); }
      if (BASE === "S10") hooks.playClip($("home-figure").parentElement, "bruno-listen", { loop: true });
    }
    if (["B-COLD", "B-L04"].includes(SCENE)) {
      if (SCENE === "B-L04") {
        const heard = $("live-heard");
        heard.hidden = false;
        heard.textContent = LINES.F1.text;
        voiceState("reply");
      }
    }
    if (BASE !== "S01" && BASE !== "S10" && hooks.app.dataset.home !== "off") {
      // Home already settled: the figure stands still (the welcome clip played earlier).
      hooks.stopClip($("home-figure").parentElement);
    }
    // Preload every image the scene can show, then fonts.
    const imgs = ["assets/coaches/bruno-photo.jpg", "assets/coaches/bruno-talk-cutout.png", "assets/coaches/david-cutout.png", "assets/coaches/gavid-cutout.png", "assets/coaches/nia-cutout.png",
      ...Array.from({ length: 11 }, (_, i) => "assets/demo/roll-" + String(i + 1).padStart(2, "0") + ".jpg")];
    await Promise.all(imgs.map((src) => { const im = new Image(); im.src = src; return im.decode().catch(() => {}); }));
    await Promise.all([...document.images].filter((im) => im.loading !== "lazy" && im.getAttribute("src")).map((im) => (im.complete ? null : im.decode().catch(() => {}))));
    await document.fonts.ready;
    // Nothing pops in on the first frame: finish entrance animations of what is already there.
    for (const el of document.querySelectorAll(".is-new")) el.classList.remove("is-new");
    await Promise.all([...document.querySelectorAll("video")].map((v) => (v.readyState >= 2 ? null : new Promise((r) => v.addEventListener("loadeddata", r, { once: true })))));
    await Promise.resolve();
    void document.body.offsetHeight; // create pending transitions before finishing them
    // Clips already on screen are simply there at frame 0, no fade.
    for (const el of document.querySelectorAll(".figure-clip")) {
      el.style.transition = "none";
      el.classList.add("is-ready");
      el.parentElement.classList.add("has-clip");
      for (const c of el.parentElement.querySelectorAll(".cutout")) c.style.transition = "none";
      void getComputedStyle(el).opacity;
    }
    for (const a of document.getAnimations()) {
      try { if (Number.isFinite(a.effect?.getComputedTiming().endTime)) a.finish(); } catch { /* infinite */ }
    }
    syncTheme();
  }

  function settleAnimations() {
    void document.body.offsetHeight;
    for (const a of document.getAnimations()) {
      try { if (Number.isFinite(a.effect?.getComputedTiming().endTime)) a.finish(); } catch { /* infinite */ }
    }
  }

  function start() {
    settleAnimations(); // frame 0 shows the settled screen; only the script animates
    sceneStart = nowMs();
    // The run clock reads exactly the data sheet's time at the first frame.
    const w = state.data.workout;
    if (w && w.status === "active") {
      w.changed = sceneStart;
      w.elapsedMs = runElapsed * 1000;
      notify();
    }
    lastFrame = sceneStart;
    const duration = scenes[SCENE]();
    for (const [s, fn] of timeline) setTimeout(fn, s * 1000);
    window.__demoDuration = duration;
    window.__demoEvents = events;
    requestAnimationFrame(frame);
    return duration;
  }

  window.__demoPrepare = prepare;
  window.__demoStart = start;
  // Opened by hand (no recorder): prepare and run in real time.
  if (!params.has("record")) {
    addEventListener("load", () => setTimeout(() => prepare().then(start), 300));
  }
})();
