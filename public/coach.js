// David V3 controller: chat is home, workouts switch to black workout mode.
// Zero dependencies. Every request goes through window.davidApi.request.
(() => {
  const $ = (id) => document.getElementById(id);
  const api = window.davidApi;
  const svgNamespace = "http://www.w3.org/2000/svg";

  function symbolIcon(id) {
    const svg = document.createElementNS(svgNamespace, "svg");
    const use = document.createElementNS(svgNamespace, "use");
    svg.setAttribute("aria-hidden", "true");
    use.setAttribute("href", "#" + id);
    svg.append(use);
    return svg;
  }
  const store = {
    get(key) { try { return localStorage.getItem(key); } catch { return null; } },
    set(key, value) { try { localStorage.setItem(key, value); } catch { /* private mode */ } },
  };
  const sessionStore = {
    get(key) { try { return sessionStorage.getItem(key); } catch { return null; } },
    set(key, value) { try { sessionStorage.setItem(key, value); } catch { /* private mode */ } },
  };

  // Custom coach figures are generated on a light studio backdrop, not as a
  // cutout. Lift the figure off it once per image: flood-fill the backdrop from
  // the border (light, unsaturated pixels), feather the edge, and swap every
  // <img> showing that portrait to the transparent PNG. No figure in a box.
  const PORTRAIT_PREFIX = "/api/coaches?portrait=";
  const matted = new Map(); // portrait url -> Promise<dataURL|null>
  function matteFigure(src, img) {
    if (!matted.has(src)) {
      matted.set(src, new Promise((resolve) => {
        try {
          const w = img.naturalWidth, h = img.naturalHeight;
          if (!w || !h) return resolve(null);
          const canvas = document.createElement("canvas");
          canvas.width = w; canvas.height = h;
          const g = canvas.getContext("2d", { willReadFrequently: true });
          g.drawImage(img, 0, 0);
          const image = g.getImageData(0, 0, w, h);
          const d = image.data;
          // Backdrop brightness from the border, so a grey or white studio both work.
          let sum = 0, n = 0;
          for (let x = 0; x < w; x += 8) for (const y of [2, h - 3]) { const i = (y * w + x) * 4; sum += (d[i] + d[i + 1] + d[i + 2]) / 3; n++; }
          const floor = Math.max(170, sum / n - 26);
          const isBackdrop = (i) => {
            const r = d[i], gr = d[i + 1], b = d[i + 2];
            const max = Math.max(r, gr, b), min = Math.min(r, gr, b);
            return (r + gr + b) / 3 >= floor && max - min <= 22;
          };
          const seen = new Uint8Array(w * h);
          const stack = [];
          for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x);
          for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1);
          while (stack.length) {
            const p = stack.pop();
            if (seen[p]) continue;
            seen[p] = 1;
            if (!isBackdrop(p * 4)) { seen[p] = 2; continue; } // figure edge
            d[p * 4 + 3] = 0;
            const x = p % w, y = (p / w) | 0;
            if (x > 0) stack.push(p - 1);
            if (x < w - 1) stack.push(p + 1);
            if (y > 0) stack.push(p - w);
            if (y < h - 1) stack.push(p + w);
          }
          // Feather: edge pixels next to removed backdrop get half alpha.
          for (let p = 0; p < w * h; p++) {
            if (seen[p] !== 2) continue;
            const x = p % w;
            const near = (x > 0 && d[(p - 1) * 4 + 3] === 0) || (x < w - 1 && d[(p + 1) * 4 + 3] === 0) ||
              (p >= w && d[(p - w) * 4 + 3] === 0) || (p < w * (h - 1) && d[(p + w) * 4 + 3] === 0);
            if (near) d[p * 4 + 3] = 140;
          }
          // Only use the matte if it removed a real backdrop and kept a real figure.
          let clear = 0;
          let minX = w, minY = h, maxX = -1, maxY = -1;
          for (let p = 0; p < w * h; p++) {
            if (d[p * 4 + 3] === 0) {
              clear++;
            } else {
              const x = p % w, y = (p / w) | 0;
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
          const share = clear / (w * h);
          if (share < 0.2 || share > 0.92 || maxX <= minX || maxY <= minY) return resolve(null);
          g.putImageData(image, 0, 0);
          // Trim transparent borders so custom figures stand flush on the shadow at preset scale.
          const cropW = maxX - minX + 1;
          const cropH = maxY - minY + 1;
          const pad = Math.round(cropH * 0.02);
          const out = document.createElement("canvas");
          out.width = cropW + pad * 2;
          out.height = cropH + pad;
          out.getContext("2d").drawImage(canvas, minX, minY, cropW, cropH, pad, pad, cropW, cropH);
          resolve(out.toDataURL("image/png"));
        } catch {
          resolve(null); // Tainted canvas or decode error: keep the original.
        }
      }));
    }
    return matted.get(src);
  }
  document.addEventListener("load", (event) => {
    const img = event.target;
    if (!(img instanceof HTMLImageElement)) return;
    const src = img.getAttribute("src") || "";
    if (!src.startsWith(PORTRAIT_PREFIX)) return;
    matteFigure(src, img).then((url) => {
      if (url && img.getAttribute("src") === src) img.src = url;
    });
  }, true);

  // Roster order for the picker: Nia, David, Gavid, Luca, Mei, then custom coaches.
  const PRESET_ORDER = ["nia", "david", "gavid", "luca", "mei"];
  const PREVIEW_CLIPS = new Set(["david", "nia", "gavid", "luca", "mei"]);
  const FALLBACK_COACHES = [
    { id: "nia", name: "Nia", role: "Your competitive friend", tagline: "Race you to the next lamppost. Loser picks the playlist.", cue: "Lace up—let’s build some rhythm today.", voiceStyle: "energetic-upbeat", voiceId: "NbpkqMVS3CJeq2j8", face: "assets/coaches/nia-face.png", figure: "assets/coaches/nia-figure.png", custom: false },
    { id: "david", name: "David", role: "The straight talker", tagline: "Drop your shoulders. Yep, both of them.", cue: "An easy run sounds good today.", voiceStyle: "warm-direct", voiceId: "POBHtemksfWQbng0", face: "assets/coaches/david-face.png", figure: "assets/coaches/david-figure.png", custom: false },
    { id: "gavid", name: "Gavid Doggins", role: "Stay hard", tagline: "Stay hard. Zero excuses.", cue: "Who's gonna carry the boats? You are. Shoes on.", voiceStyle: "hype-sarge", voiceId: "_6Aslh2DxfmnRLmP", face: "assets/coaches/gavid-face.png", figure: "assets/coaches/gavid-figure.png", custom: false },
    { id: "luca", name: "Luca", role: "The laid-back trail guide", tagline: "Still got enough breath to gossip? Perfect pace.", cue: "Breathe easy and let the miles come to you.", voiceStyle: "calm-steady", voiceId: "dME3IWyZBvmh1n1q", face: "assets/coaches/luca-face.png", figure: "assets/coaches/luca-figure.png", custom: false },
    { id: "mei", name: "Mei", role: "The splits nerd", tagline: "Five seconds fast. Yes, I counted.", cue: "Let’s check the numbers and dial in your effort.", voiceStyle: "crisp-analytical", voiceId: "MsHBgVs7A2gIyIaY", face: "assets/coaches/mei-face.png", figure: "assets/coaches/mei-figure.png", custom: false },
  ];
  const GREETINGS = {
    david: "Hey, it’s David. What do you feel like doing today?",
    nia: "Hey, it’s Nia. What are we running today?",
    luca: "Hey, it’s Luca. Fancy an easy one?",
    mei: "Hey, it’s Mei. How much time have we got today?",
    gavid: "Gavid here. What are we doing today? Don’t say nothing.",
  };
  const DAVID_POSES = {
    live: "assets/coaches/david-callout-cutout.png",
    callout: "assets/coaches/david-callout-cutout.png",
    celebrate: "assets/coaches/david-celebrate-cutout.png",
    welcome: "assets/coaches/david-wave-cutout.png",
    cheer: "assets/coaches/david-cheer-cutout.png",
  };

  const SAFE_ASSET_RE = /^assets\/[a-zA-Z0-9/_-]+\.(?:png|jpe?g|webp)$/i;
  const SAFE_DATA_IMAGE_RE = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
  function safeMediaUrl(url, fallback = "") {
    if (typeof url !== "string") return fallback;
    const trimmed = url.trim();
    if (!trimmed || trimmed.includes("..")) return fallback;
    if (/^\/api\/coaches\?portrait=[a-z0-9-]+$/.test(trimmed) || SAFE_ASSET_RE.test(trimmed) || SAFE_DATA_IMAGE_RE.test(trimmed)) return trimmed;
    return fallback;
  }
  const isPreset = (coach) => PRESET_ORDER.includes(coach?.id) && !coach.custom;
  // The static server only serves assets/coaches/, so a contract path under
  // assets/v3/ maps onto the same file name there.
  function cutoutFor(coach) {
    const given = typeof coach?.cutout === "string" ? coach.cutout.replace(/^assets\/v3\//, "assets/coaches/") : "";
    const safe = safeMediaUrl(given);
    if (safe) return safe;
    if (isPreset(coach)) return "assets/coaches/" + coach.id + "-cutout.png";
    return safeMediaUrl(coach?.figure || coach?.face, "assets/coaches/david-cutout.png");
  }
  function avatarFor(coach) {
    if (isPreset(coach)) return "assets/coaches/" + coach.id + "-avatar.png";
    return safeMediaUrl(coach?.face || coach?.figure, "assets/coaches/david-avatar.png");
  }
  function poseFor(coach, pose) {
    if (coach?.id === "david" && DAVID_POSES[pose]) return DAVID_POSES[pose];
    return cutoutFor(coach);
  }
  // Motion clips on true alpha. Each entry is the figure's standing box in the
  // 720×1280 clip canvas, so the clip lands exactly where the still cutout stands.
  const CLIP_FRAMES = {
    "david-welcome": { top: 128, bottom: 1169, cx: 350 },
    "david-callout": { top: 168, bottom: 1131, cx: 368 },
    "david-celebrate": { top: 238, bottom: 1086, cx: 357 },
    "david-listen": { top: 135, bottom: 1142, cx: 370 },
    "david-thinking": { top: 177, bottom: 1122, cx: 371 },
    "bruno-talk": { top: 153, bottom: 1109, cx: 367 },
    "bruno-urge": { top: 165, bottom: 1127, cx: 367 },
    "bruno-callout": { top: 150, bottom: 1119, cx: 368 },
    "bruno-sprint": { top: 157, bottom: 1159, cx: 366 },
    "bruno-getdown": { top: 175, bottom: 1194, cx: 368 },
    "bruno-celebrate": { top: 175, bottom: 1194, cx: 368 },
    "bruno-reveal": { top: 175, bottom: 1194, cx: 368 },
    "bruno-listen": { top: 175, bottom: 1194, cx: 368 },
  };
  const DEFAULT_CLIP_FRAME = { top: 150, bottom: 1110, cx: 360 };
  const PRESET_CLIPS = {
    david: { welcome: "david-welcome", callout: "david-callout", celebrate: "david-celebrate", listen: "david-listen" },
  };
  const CLIP_NAME_RE = /^[a-z0-9-]{1,60}$/;
  function clipFor(coach, pose) {
    const own = coach?.clips && typeof coach.clips === "object" ? coach.clips[pose] : null;
    if (typeof own === "string" && CLIP_NAME_RE.test(own)) return own;
    return (isPreset(coach) && PRESET_CLIPS[coach.id]?.[pose]) || null;
  }
  // WebKit plays HEVC with alpha (.mov); everyone else plays VP9 with alpha (.webm).
  const ua = navigator.userAgent;
  const clipExt = /AppleWebKit/.test(ua) && !/Chrome|Chromium|Edg|Firefox/.test(ua) ? "mov" : "webm";
  function stopClip(ground) {
    if (!ground) return;
    ground.querySelectorAll(".figure-clip").forEach((v) => { v.pause(); v.remove(); });
    ground.classList.remove("has-clip");
    delete ground.dataset.clip;
  }
  function playClip(ground, name, { loop = false, from = 0 } = {}) {
    if (!ground) return null;
    if (!name || prefersReducedMotion()) { stopClip(ground); return null; }
    const current = ground.querySelector(".figure-clip:not(.is-leaving)");
    if (current && ground.dataset.clip === name && loop) return current;
    // The previous clip stays until the next one has a frame: no flash of the still cutout.
    const leaving = [...ground.querySelectorAll(".figure-clip")];
    for (const v of leaving) v.classList.add("is-leaving");
    const frame = CLIP_FRAMES[name] || DEFAULT_CLIP_FRAME;
    const height = frame.bottom - frame.top;
    const video = document.createElement("video");
    video.className = "figure-clip";
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.setAttribute("playsinline", "");
    video.setAttribute("aria-hidden", "true");
    video.loop = loop;
    video.preload = "auto";
    video.style.setProperty("--clip-scale", (1280 / height).toFixed(4));
    video.style.setProperty("--clip-foot", ((1280 - frame.bottom) / height).toFixed(4));
    video.style.setProperty("--clip-cx", (frame.cx / 720).toFixed(4));
    video.addEventListener("loadeddata", () => {
      video.classList.add("is-ready");
      ground.classList.add("has-clip");
      setTimeout(() => leaving.forEach((v) => { v.pause(); v.remove(); }), 220);
    }, { once: true });
    video.addEventListener("error", () => { if (video.isConnected) stopClip(ground); }, { once: true });
    video.src = "assets/coaches/" + name + "." + clipExt;
    if (from > 0) video.currentTime = from;
    ground.dataset.clip = name;
    ground.append(video);
    video.play()?.catch?.(() => { if (video.isConnected && !video.classList.contains("is-ready")) stopClip(ground); });
    return video;
  }

  // Words fade in one after another; the text itself is complete from the start.
  function setWords(el, text, wordMs) {
    const parts = String(text || "").split(/(\s+)/);
    let i = 0;
    el.replaceChildren(...parts.filter(Boolean).map((part) => {
      if (/^\s+$/.test(part)) return document.createTextNode(part);
      const word = document.createElement("span");
      word.className = "w";
      word.style.setProperty("--i", String(i++));
      word.textContent = part;
      return word;
    }));
    if (wordMs) el.style.setProperty("--word-ms", Math.round(wordMs) + "ms");
    return i;
  }

  function orderCoaches(list) {
    const presets = PRESET_ORDER.map((id) => list.find((c) => c.id === id && !c.custom)).filter(Boolean);
    return [...presets, ...list.filter((c) => !presets.includes(c))];
  }
  const coachSubtitle = (coach) => coach.custom ? coach.tagline || coach.role || "" : coach.role || "";

  // ---------------------------------------------------------------- state
  let coaches = orderCoaches(FALLBACK_COACHES);
  let preferredCoach = store.get("david-selected-coach") || "david";
  let selectedIndex = coaches.findIndex((c) => c.id === preferredCoach);
  if (selectedIndex < 0) selectedIndex = coaches.findIndex((c) => c.id === "david");
  let voiceState = "off";
  let sending = false;
  let muted = store.get("david-spoken-replies") === "off";
  let chatGeneration = 0;
  let chatStartedAt = restoreChatStart();
  let workout = null;
  let liveHr = null;
  let latestPlanChart = null;
  let lastCoachLine = { text: "", at: 0 };
  let liveDismissed = null;
  let finishPending = null;
  let lastSeenWorkout = null;
  let restored = false;
  let reactionPose = null;
  let reactionTimer = null;

  const app = $("app");
  const thread = $("thread");
  const greeting = $("thread-greeting");
  const pickerSheet = $("sheet-picker");
  const profileSheet = $("sheet-profile");
  const createSheet = $("sheet-create");
  const mapView = $("map-view");
  const onboarding = $("onboarding");
  const hasSensors = Boolean(window.webkit?.messageHandlers?.sensors);
  const prefersReducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  function restoreChatStart() {
    try {
      const saved = JSON.parse(sessionStore.get("david-chat") || "null");
      if (saved?.coach === preferredCoach && Number.isFinite(saved.startedAt)) return saved.startedAt;
    } catch { /* fall through */ }
    const now = Date.now();
    sessionStore.set("david-chat", JSON.stringify({ coach: preferredCoach, startedAt: now }));
    return now;
  }
  const currentCoach = () => coaches[selectedIndex] || coaches[0];

  function showError(message) {
    $("coach-error").textContent = message || "";
    // The chat (and its error line) is hidden during a run: say it on the live screen too.
    $("live-error").textContent = message || "";
    $("live-error").hidden = !message;
  }

  // What the runner said, on the live screen: live while they talk, then the
  // final transcript until the coach answers. Only during a workout.
  let heardFor = null;
  let pendingSport = null;
  let liveAwaitingReply = false;
  let chatHearing = false;
  function showHeard(text, { placeholder = false } = {}) {
    const words = String(text || "").trim();
    if (!workout || !words) return;
    const heard = $("live-heard");
    heardFor = workout.id;
    if (heard.textContent !== words) heard.textContent = words;
    heard.hidden = false;
    heard.classList.toggle("is-placeholder", Boolean(placeholder));
    heard.classList.remove("is-answered");
  }

  function showChatHeard(text, { placeholder = false } = {}) {
    const words = String(text || "").trim();
    if (!words) return;
    chatHearing = true;
    if (app.dataset.mode !== "chat" && workout) {
      syncControls();
      return;
    }
    hideGreeting();
    let draft = $("chat-heard");
    if (!draft) {
      draft = document.createElement("p");
      draft.id = "chat-heard";
      draft.className = "msg-user is-draft is-new";
      const thinkingEl = $("thinking");
      if (thinkingEl) thinkingEl.before(draft);
      else thread.append(draft);
    }
    if (draft.textContent !== words) draft.textContent = words;
    draft.classList.toggle("is-placeholder", Boolean(placeholder));
    scrollThread(true);
    syncControls();
  }

  function clearChatHeard({ restoreHome = false } = {}) {
    chatHearing = false;
    const draft = $("chat-heard");
    if (draft) {
      draft.remove();
      if (restoreHome && !hasConversation() && app.dataset.mode === "chat" && app.dataset.home === "off") {
        showHome();
      }
    }
  }

  function syncLiveThinking() {
    const el = $("live-thinking");
    if (!el) return;
    el.hidden = !(workout && liveAwaitingReply);
  }

  function announce(text) {
    $("status").textContent = text;
  }

  // ---------------------------------------------------------------- voice
  const player = createVoicePlayer({
    onAmplitude: setAmplitude,
    onError: showError,
    onSpeakingChange(isSpeaking) {
      app.toggleAttribute("data-speaking", isSpeaking);
      if (!isSpeaking) clearPreviewPlaying();
      syncControls();
      renderLiveFigure();
      renderVoiceFigure();
    },
  });

  function setAmplitude(level) {
    const clamped = Math.max(0, Math.min(1, Number(level) || 0));
    app.style.setProperty("--voice-level", clamped.toFixed(3));
  }

  const nativeVoice = window.webkit?.messageHandlers?.liveVoice;
  const displayedTurns = new Set();
  const shownTranscripts = new Set();
  const voiceOptions = {
    coach: () => currentCoach().id,
    sport: () => workout?.sport || pendingSport || "run",
    chatStartedAt: () => chatStartedAt,
    isMuted: () => muted,
    onSavedTurn: showSavedTurn,
    player,
    onTurn: sendTurn,
    onError: showError,
    onAmplitude: setAmplitude,
    onUserSpeech(text) {
      showError("");
      const words = String(text || "").trim();
      if (words) {
        showHeard(words);
        showChatHeard(words);
      } else {
        showHeard("Hearing you…", { placeholder: true });
        showChatHeard("Hearing you…", { placeholder: true });
      }
    },
    // Native voice: the final transcript arrives before the coach's answer.
    onTranscript(message, id) {
      if (!message || (id && shownTranscripts.has(id))) return;
      if (id) shownTranscripts.add(id);
      appendUser(message);
      showHeard(message);
    },
    onState(nextState) {
      voiceState = nextState || "off";
      app.dataset.voice = voiceState;
      if (nativeVoice) {
        if (voiceState === "reply" && !$("thinking")) showThinking();
        else if (voiceState !== "reply") $("thinking")?.remove();
      }
      if ((voiceState === "off" || voiceState === "listen") && $("live-heard").classList.contains("is-placeholder")) {
        $("live-heard").hidden = true;
        $("live-heard").classList.remove("is-placeholder");
      }
      if (voiceState === "off" || voiceState === "listen") {
        clearChatHeard({ restoreHome: true });
      }
      liveAwaitingReply = voiceState === "reply" || sending;
      syncLiveThinking();
      renderLiveCaption();
      announce({ off: "Voice off", connecting: "Connecting microphone", listen: "Listening", reply: "Thinking", speaking: "Speaking" }[voiceState] || "");
      syncControls();
      renderLiveFigure();
      renderVoiceFigure();
    },
  };
  const voice = nativeVoice ? nativeVoiceSession(nativeVoice, voiceOptions) : voiceSession(voiceOptions);

  function speaking() {
    return voiceState === "speaking" || app.hasAttribute("data-speaking");
  }

  function voiceWord() {
    const name = currentCoach().name;
    if (speaking() && voiceState !== "off") return name + " is speaking";
    if (voiceState === "reply" && !liveAwaitingReply) return name + " is speaking";
    if (voiceState === "listen" && window.davidVoice?.micMuted) return "Mic muted";
    if (voiceState === "listen" && chatHearing) return "Hearing you…";
    return { connecting: "Connecting…", listen: "Listening", reply: name + " is thinking", speaking: name + " is speaking" }[voiceState] || "";
  }

  function startVoiceInGesture() {
    if (voiceState !== "off" || sending) return;
    player.unlock();
    try {
      if (nativeVoice) {
        player.suspend().then(() => {
          if (voiceState === "off") voice.start();
        }).catch((error) => showError(error?.message || "Could not start voice."));
      } else {
        player.stop();
        Promise.resolve(voice.start()).catch((error) => showError(error?.message || "Could not start voice."));
      }
    } catch (error) {
      showError(error?.message || "Could not start voice.");
    }
  }

  function toggleVoice() {
    showError("");
    if (voiceState !== "off") {
      voice.stop();
      return;
    }
    startVoiceInGesture();
  }

  function stopAllVoice() {
    if (voiceState !== "off") voice.stop();
    player.stop();
  }

  function syncControls() {
    const live = voiceState !== "off";
    const draft = $("message").value.trim();
    $("composer").hidden = live;
    $("voice-bar").hidden = !live;
    $("send-btn").hidden = !draft;
    $("voice-button").hidden = Boolean(draft);
    $("send-btn").disabled = sending;
    $("voice-button").disabled = sending;
    $("voice-state").textContent = voiceWord();
    const micMute = typeof window.davidVoice?.setMicMuted === "function";
    const micIsMuted = Boolean(window.davidVoice?.micMuted);
    $("voice-mute").hidden = !micMute;
    $("voice-mute").setAttribute("aria-pressed", String(micIsMuted));
    $("voice-mute").setAttribute("aria-label", micIsMuted ? "Unmute microphone" : "Mute microphone");
    $("voice-mute").querySelector("use")?.setAttribute("href", micIsMuted ? "#i-mic-off" : "#i-mic");
    $("live-voice").setAttribute("aria-pressed", String(live));
    $("live-voice").setAttribute("aria-label", live ? "Stop talking" : "Talk to your coach");
    $("live-voice").querySelector("use")?.setAttribute("href", live ? "#i-mic" : "#i-mic-off");
    $("live-voice").disabled = sending && !live;
    const confirmingEnd = $("finish").classList.contains("is-confirm");
    // The capsule is narrow: one short phrase, never "<name> is speaking".
    const shortWord = speaking() || (voiceState === "reply" && !liveAwaitingReply)
      ? "Speaking…"
      : voiceState === "listen" && micIsMuted
        ? "Mic muted"
        : voiceState === "listen" && chatHearing
          ? "Hearing you…"
          : { connecting: "Connecting…", listen: "Listening", reply: "Thinking" }[voiceState];
    $("live-state").textContent = confirmingEnd
      ? (workout?.sport === "ride" ? "End ride?" : "End run?")
      : (shortWord || "Tap mic to talk");
    $("live-mute").hidden = Boolean(nativeVoice);
    $("live-mute").setAttribute("aria-pressed", String(muted));
    $("live-mute").setAttribute("aria-label", muted ? "Unmute coach" : "Mute coach");
    $("live-mute").querySelector("use").setAttribute("href", muted ? "#i-speaker-off" : "#i-speaker");
  }

  // ---------------------------------------------------------------- thread
  function scrollThread(force = false) {
    const near = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 200;
    if (force || near) requestAnimationFrame(() => { thread.scrollTop = thread.scrollHeight; });
  }

  // ---------------------------------------------------------------- home
  // The empty chat is home: the full figure, the greeting, Start a run and the
  // composer. app[data-home] is pending (first load, invisible), on, leaving, off.
  let homeTimer = null;
  let quietHome = false;

  function hideGreeting() {
    const state = app.dataset.home;
    if (state === "off" || state === "leaving") return;
    clearTimeout(homeTimer);
    if (state !== "on" || quietHome || prefersReducedMotion() || document.hidden) {
      app.dataset.home = "off";
      renderVoiceFigure();
      return;
    }
    app.dataset.home = "leaving";
    homeTimer = setTimeout(() => { if (app.dataset.home === "leaving") app.dataset.home = "off"; }, 280);
    renderVoiceFigure();
  }

  function showHome() {
    clearTimeout(homeTimer);
    $("home-start").disabled = false;
    renderHomeSub();
    app.dataset.home = "on";
    stopClip($("home-figure").parentElement);
    renderVoiceFigure();
  }

  function settleHome() {
    if (app.dataset.home === "pending") {
      if (thread.childElementCount) app.dataset.home = "off";
      else showHome();
    }
  }

  const homeDay = new Intl.DateTimeFormat(undefined, { weekday: "long" });
  const homeDate = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
  function relativeDay(ms) {
    const then = new Date(ms);
    if (Number.isNaN(then.getTime())) return "";
    const startOf = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const days = Math.round((startOf(new Date()) - startOf(then)) / 86400000);
    if (days <= 0) return "today";
    if (days === 1) return "yesterday";
    if (days < 7) return homeDay.format(then);
    return homeDate.format(then);
  }

  // One quiet line of real history, or nothing at all.
  function renderHomeSub() {
    const data = records.data;
    const sub = $("home-sub");
    const parts = [];
    const last = data?.workoutHistory?.[0];
    if (last) {
      const day = relativeDay(typeof last.started === "string" && /^\d+$/.test(last.started) ? Number(last.started) : last.started);
      const what = last.sport === "ride" ? "Last ride" : "Last run";
      if (day) parts.push(what + " " + day);
      if (last.distanceM >= 50) parts.push(km(last.distanceM) + " km");
      else if (last.elapsedSeconds >= 60) parts.push(clock(last.elapsedSeconds));
    }
    const week = (data?.weekly || []).reduce((sum, d) => sum + (Number(d.km) || 0), 0);
    if (week > 0 && (!last || week - (last.distanceM || 0) / 1000 > 0.05)) parts.push(week.toFixed(1) + " km this week");
    sub.textContent = parts.join(" · ");
    sub.hidden = !parts.length;
  }

  $("home-start").onclick = () => {
    if (workout || $("home-start").disabled) return;
    $("home-start").disabled = true;
    startWorkout("run");
    // The live view takes over once the workout exists; re-enable if it never does.
    setTimeout(() => { $("home-start").disabled = false; }, 4000);
  };
  $("home-figure").addEventListener("load", (event) => event.target.classList.add("is-loaded"));
  $("home-figure").addEventListener("error", (event) => {
    const fallback = safeMediaUrl(currentCoach().figure, "");
    if (fallback && event.target.getAttribute("src") !== fallback) event.target.src = fallback;
  });

  function appendUser(text) {
    if (!text) return null;
    clearChatHeard();
    hideGreeting();
    const bubble = document.createElement("p");
    bubble.className = "msg-user is-new";
    bubble.textContent = text;
    thread.append(bubble);
    scrollThread(true);
    return bubble;
  }

  function noteCoachLine(text, wordMs = 0) {
    liveAwaitingReply = false;
    syncLiveThinking();
    lastCoachLine = { text, at: Date.now(), wordMs };
    renderLiveCaption();
    syncControls();
  }

  function appendCoachLine(text, { cue = false, restoring = false, wordMs = 0 } = {}) {
    if (!text) return null;
    $("thinking")?.remove();
    hideGreeting();
    const line = document.createElement("p");
    line.className = "msg-coach" + (cue ? " is-cue" : "");
    if (restoring || prefersReducedMotion()) line.textContent = text;
    else setWords(line, text, wordMs);
    thread.append(line);
    if (!restoring) noteCoachLine(text, wordMs);
    scrollThread(!restoring);
    return line;
  }

  // While a workout is live, answers stay on the live screen: the latest rich result
  // (chart, tool call) shows under the metrics; the chat keeps its own copy.
  let liveResultFor = null;
  function liveResultsOn() {
    return Boolean(workout && app.dataset.mode === "live");
  }
  function showLiveResult(el) {
    const box = $("live-rich");
    liveResultFor = workout?.id || null;
    el.classList.add("is-live", "is-new");
    if (el.classList.contains("chart-card")) {
      el.querySelectorAll(".plan-start").forEach((btn) => { btn.hidden = true; });
      const head = el.querySelector(".card-head");
      if (head && !head.querySelector(".live-rich-close")) {
        const close = document.createElement("button");
        close.type = "button";
        close.className = "live-rich-close";
        close.setAttribute("aria-label", "Dismiss chart");
        close.append(symbolIcon("i-close"));
        close.onclick = clearLiveResult;
        head.append(close);
      }
    }
    box.replaceChildren(el);
    box.hidden = false;
    $("view-live").toggleAttribute("data-rich", true);
    return el;
  }
  function clearLiveResult() {
    liveResultFor = null;
    const box = $("live-rich");
    if (box.hidden) return;
    box.replaceChildren();
    box.hidden = true;
    $("view-live").removeAttribute("data-rich");
  }

  // A tool the coach called (directions, weather…): one quiet two-line row, never a widget.
  function buildToolRow(name, detail) {
    const row = document.createElement("div");
    row.className = "msg-tool is-new";
    row.dataset.state = "working";
    const icon = document.createElement("span");
    icon.className = "tool-icon";
    icon.append(symbolIcon("i-pin"));
    const copy = document.createElement("span");
    copy.className = "tool-copy";
    const label = document.createElement("span");
    label.className = "tool-name";
    label.textContent = name.trim().slice(0, 40);
    if (typeof detail === "string" && detail.trim()) {
      const sub = document.createElement("span");
      sub.textContent = " · " + detail.trim().slice(0, 40);
      label.append(sub);
    }
    const result = document.createElement("span");
    result.className = "tool-result";
    result.textContent = "Working…";
    copy.append(label, result);
    const status = document.createElement("span");
    status.className = "tool-status";
    const spin = document.createElement("i");
    spin.className = "spinner";
    status.append(spin);
    row.append(icon, copy, status);
    const done = (text) => {
      row.dataset.state = "done";
      const check = document.createElement("span");
      check.className = "check-dot";
      check.append(symbolIcon("i-check"));
      status.replaceChildren(check);
      const value = document.createElement("span");
      value.textContent = typeof text === "string" && text.trim() ? text.trim().slice(0, 60) : "Done";
      result.replaceChildren(value);
    };
    return { row, done };
  }
  function appendToolRow({ name, detail } = {}) {
    if (typeof name !== "string" || !name.trim()) return null;
    $("thinking")?.remove();
    hideGreeting();
    const inThread = buildToolRow(name, detail);
    thread.append(inThread.row);
    scrollThread(true);
    const onLive = liveResultsOn() ? buildToolRow(name, detail) : null;
    if (onLive) showLiveResult(onLive.row);
    return {
      row: onLive ? onLive.row : inThread.row,
      done(text) { inThread.done(text); onLive?.done(text); },
    };
  }

  function showThinking() {
    $("thinking")?.remove();
    hideGreeting();
    const el = document.createElement("p");
    el.className = "msg-thinking";
    el.id = "thinking";
    el.setAttribute("aria-label", currentCoach().name + " is thinking");
    el.append(document.createElement("i"), document.createElement("i"), document.createElement("i"));
    thread.append(el);
    scrollThread(true);
    return el;
  }

  function showSavedTurn(message, turn, id = turn?.turnId) {
    if (!turn) return;
    if (id && displayedTurns.has(id)) return;
    if (id) displayedTurns.add(id);
    if (turn.coachId && turn.coachId !== currentCoach().id) return;
    if (!id || !shownTranscripts.has(id)) {
      appendUser(message);
    }
    if (message) showHeard(message);
    appendCoachTurn(turn);
    if (turn.startedWorkout) openStartedWorkout();
    if (turn.reaction) playReaction(turn.reaction);
  }

  const GERMAN_TEXT_RE = /[äöüßÄÖÜ]|\b(?:und|oder|nicht|dein|deine|deinen|deinem|puls|lauf|fahrt|kilometer|woche|heute|gestern|locker|minuten|tempo|strecke|jetzt|bitte|zeige|zeig|mach|grafik|karte|ziel|trainingsplan|belastung|aufgezeichnet)\b/i;
  const isGermanText = (text) => typeof text === "string" && GERMAN_TEXT_RE.test(text);

  function appendCoachTurn(turn, restoring = false) {
    const german = isGermanText(turn.reply) || isGermanText(turn.chart?.title) || isGermanText(turn.chart?.subtitle);
    for (const tool of Array.isArray(turn.tools) ? turn.tools.slice(0, 4) : []) {
      appendToolRow(tool || {})?.done(tool?.result);
    }
    appendCoachLine(turn.reply, { restoring });
    if (turn.routeRequested) {
      const card = document.createElement("div");
      card.className = "card";
      const foot = document.createElement("div");
      foot.className = "card-foot";
      const label = document.createElement("span");
      label.textContent = german ? "Ziel auf der Karte wählen" : "Pick a destination on the map";
      const action = document.createElement("button");
      action.type = "button";
      action.className = "card-action";
      action.textContent = german ? "Karte öffnen" : "Open map";
      action.onclick = () => openMap();
      foot.append(label, action);
      card.append(foot);
      thread.append(card);
    }
    if (!restoring && Object.hasOwn(turn, "nextScene")) records.refresh().catch(() => {});
    if (!restoring && turn.workoutScene && workout?.id === turn.workoutScene.workoutId) {
      workout.scene = turn.workoutScene;
      renderWorkoutScene(workout);
      records.refresh().catch(() => {});
    }
    if (!restoring && turn.planMinutes && records.data) {
      records.data.plan = { minutes: turn.planMinutes, steps: turn.planSteps, groups: turn.planGroups };
      records.data.planChart = turn.chart?.metric === "session_plan" ? turn.chart : null;
    }
    if (turn.chart?.metric === "session_plan") latestPlanChart = turn.chart;
    if (turn.chart) appendChartCard(turn.chart, restoring, { german });
    scrollThread(!restoring);
  }

  // ---------------------------------------------------------------- charts
  const ALLOWED_SVG_TAGS = new Set(["svg", "g", "defs", "lineargradient", "radialgradient", "stop", "clippath", "path", "line", "polyline", "polygon", "rect", "circle", "ellipse", "text", "tspan", "title", "desc"]);
  const BLOCKED_SVG_ATTRS = new Set(["style", "href", "xlink:href", "src", "xmlns:xlink"]);
  const DANGEROUS_SVG_VAL_RE = /(?:javascript:|vbscript:|data:|expression\s*\(|@import)/i;
  const SAFE_LOCAL_URL_RE = /^url\(#[-A-Za-z0-9_]+\)$/i;

  function mountSafeSvg(container, rawSvg) {
    if (typeof rawSvg !== "string" || rawSvg.length > 200_000 || !rawSvg.includes("<svg")) return false;
    try {
      const doc = new DOMParser().parseFromString(rawSvg, "image/svg+xml");
      const parsedSvg = doc.documentElement;
      if (!parsedSvg || parsedSvg.tagName.toLowerCase() !== "svg" || doc.querySelector("parsererror")) return false;
      for (const node of [...parsedSvg.querySelectorAll("*")]) {
        if (!ALLOWED_SVG_TAGS.has(node.tagName.toLowerCase())) node.remove();
      }
      for (const el of [parsedSvg, ...parsedSvg.querySelectorAll("*")]) {
        for (const attr of [...el.attributes]) {
          const name = attr.name.toLowerCase();
          const val = attr.value.trim();
          const blocked = name.startsWith("on") || BLOCKED_SVG_ATTRS.has(name);
          const unsafeUrl = /url\s*\(/i.test(val) && !SAFE_LOCAL_URL_RE.test(val);
          if (blocked || DANGEROUS_SVG_VAL_RE.test(val) || unsafeUrl) el.removeAttribute(attr.name);
        }
      }
      if (!parsedSvg.getAttribute("viewBox")) {
        const w = parseFloat(parsedSvg.getAttribute("width")) || 340;
        const h = parseFloat(parsedSvg.getAttribute("height")) || 160;
        parsedSvg.setAttribute("viewBox", `0 0 ${w} ${h}`);
      }
      parsedSvg.removeAttribute("width");
      parsedSvg.removeAttribute("height");
      parsedSvg.setAttribute("preserveAspectRatio", "xMidYMid meet");
      container.replaceChildren(document.importNode(parsedSvg, true));
      return true;
    } catch {
      return false;
    }
  }

  // The footer says what the data is, never where it was computed.
  const CHART_SOURCES = {
    hr_comparison: "Recorded heart rate",
    pace_trend: "Recorded speed",
    weekly_distance: "Your recorded workouts",
    session_plan: "Planned effort",
    custom: "Coach visual",
  };
  const CHART_SOURCES_DE = {
    hr_comparison: "Aufgezeichneter Puls",
    pace_trend: "Aufgezeichnetes Tempo",
    weekly_distance: "Deine aufgezeichneten Trainings",
    session_plan: "Geplante Belastung",
    custom: "Coach-Grafik",
  };
  const GERMAN_TITLES = {
    "session plan": "Trainingsplan",
    "heart rate": "Puls",
    "heart rate comparison": "Puls",
    "weekly distance": "Wochendistanz",
    "your workout": "Dein Training",
  };
  function localizeChartTitle(rawTitle, plan, german) {
    const fallback = plan ? (german ? "Trainingsplan" : "Session plan") : (german ? "Dein Training" : "Your workout");
    const text = typeof rawTitle === "string" && rawTitle.trim() ? rawTitle.trim() : "";
    if (!text) return fallback;
    if (!german) return text;
    return GERMAN_TITLES[text.toLowerCase()] || text;
  }

  function appendChartCard(chart, restoring, { german = false } = {}) {
    const plan = chart?.metric === "session_plan";
    const initialSvg = (!plan && chart?.illustration) || chart?.svg;
    if (!initialSvg) return;
    const isCustom = chart.metric === "custom";
    const isRecolored = Boolean(chart.color && chart.color !== "orange");
    const initialEspresso = chart.source === "espresso" || isCustom || Boolean(!plan && chart.illustration);
    const card = document.createElement("figure");
    card.className = "card chart-card";
    const head = document.createElement("div");
    head.className = "card-head";
    const title = document.createElement("figcaption");
    title.className = "card-title";
    title.textContent = localizeChartTitle(chart.title, plan, german);
    head.append(title);
    if (chart.metric === "hr_comparison" && Number.isFinite(chart.summary?.deltaBpm)) {
      const d = chart.summary.deltaBpm;
      const delta = document.createElement("span");
      delta.className = "card-delta tabular";
      delta.classList.toggle("is-normal", Math.abs(d) <= 5);
      delta.textContent = `${d >= 0 ? "+" : "−"}${Math.abs(d)} bpm`;
      head.append(delta);
    }
    const svgWrap = document.createElement("div");
    svgWrap.className = "chart-svg";
    if (initialEspresso) svgWrap.classList.add("is-espresso");
    if (isCustom) svgWrap.classList.add("is-custom");
    if (isRecolored) {
      svgWrap.classList.add("is-recolored");
      svgWrap.dataset.color = chart.color;
    }
    if (!mountSafeSvg(svgWrap, initialSvg)) return;
    card.append(head);
    if (chart.subtitle) {
      const meta = document.createElement("p");
      meta.className = "card-meta";
      meta.textContent = chart.subtitle;
      card.append(meta);
    }
    card.append(svgWrap);
    const foot = document.createElement("div");
    foot.className = "card-foot";
    const source = document.createElement("span");
    const baseSource = (german ? CHART_SOURCES_DE[chart.metric] : CHART_SOURCES[chart.metric]) || (german ? "Aufgezeichnetes Training" : "Recorded workout");
    source.textContent = baseSource;
    foot.append(source);
    if (plan) {
      decorateSessionTimeline(svgWrap.firstElementChild, chart, { german });
      card.dataset.plan = "true";
      const start = document.createElement("button");
      start.type = "button";
      start.className = "card-action plan-start";
      const sport = chart.sport === "ride" || records.data?.plan?.sport === "ride" ? "ride" : "run";
      start.textContent = sport === "ride" ? (german ? "Fahrt starten" : "Start ride") : (german ? "Lauf starten" : "Start run");
      start.hidden = Boolean(workout);
      start.onclick = () => startWorkout(sport);
      foot.append(start);
    }
    card.append(foot);
    thread.append(card);
    renderWorkoutScene(workout);
    const liveCard = !restoring && liveResultsOn() ? showLiveResult(card.cloneNode(true)) : null;

    if (!plan && !restoring && !initialEspresso && chart.illustrationTurnId) {
      const setStatus = (target, text, loading) => {
        const label = target?.querySelector(".card-foot > span");
        if (!label) return;
        label.textContent = text;
        label.classList.toggle("is-loading", Boolean(loading));
      };
      const upgrade = (target, art) => {
        const wrap = target?.querySelector(".chart-svg");
        if (!wrap || !mountSafeSvg(wrap, art)) return false;
        wrap.classList.add("is-espresso");
        if (isRecolored) {
          wrap.classList.add("is-recolored");
          wrap.dataset.color = chart.color;
        }
        setStatus(target, baseSource, false);
        return true;
      };
      const loadingText = german ? "Wird illustriert…" : "Illustrating…";
      setStatus(card, loadingText, true);
      if (liveCard) setStatus(liveCard, loadingText, true);
      api.request("/api/turn", { json: { action: "illustrate", turnId: chart.illustrationTurnId } })
        .then((result) => {
          const art = result?.illustration;
          if (art && upgrade(card, art)) {
            if (liveCard?.isConnected) upgrade(liveCard, art);
            scrollThread(true);
          } else {
            setStatus(card, baseSource, false);
            if (liveCard?.isConnected) setStatus(liveCard, baseSource, false);
          }
        })
        .catch(() => {
          setStatus(card, baseSource, false);
          if (liveCard?.isConnected) setStatus(liveCard, baseSource, false);
        });
    }
    return liveCard || card;
  }

  // ---------------------------------------------------------------- turns
  async function sendTurn(input, signal) {
    if (sending) throw new Error("Wait for the current answer to finish.");
    sending = true;
    liveAwaitingReply = true;
    syncControls();
    syncLiveThinking();
    renderLiveCaption();
    showError("");
    player.unlock();
    const generation = chatGeneration;
    const coach = currentCoach();
    let userBubble = null;
    if (input.text) {
      userBubble = appendUser(input.text);
      showHeard(input.text);
    }
    clearLiveResult(); // a new question replaces the last answer on the live screen
    const thinking = showThinking();
    try {
      if (workout) await records.flushSamples().catch(() => {});
      const turn = await api.request("/api/turn", {
        json: {
          ...input,
          coach: coach.id,
          deferIllustration: true,
          selectedSport: workout?.sport || "run",
          live: records.liveReadings(),
          chatStartedAt,
          turnId: crypto.randomUUID(),
        },
        signal,
      });
      thinking.remove();
      // A coach switch or fresh chat while waiting: never show or play the old coach's answer.
      if (generation !== chatGeneration || coach.id !== currentCoach().id) {
        if (turn?.startedWorkout) await records.refresh().catch(() => {});
        return turn;
      }
      if (!input.text) {
        appendUser(turn.transcript);
        showHeard(turn.transcript);
      }
      if (turn.turnId) displayedTurns.add(turn.turnId);
      sending = false;
      syncLiveThinking();
      appendCoachTurn(turn);
      if (turn.startedWorkout) openStartedWorkout();
      if (turn.reaction) playReaction(turn.reaction);
      if (voiceState === "off" && !muted && turn.reply) {
        player.speak({ text: turn.reply, voiceId: turn.voiceId || coach.voiceId, style: turn.voiceStyle || coach.voiceStyle, coach: coach.id });
      }
      return turn;
    } catch (error) {
      thinking.remove();
      if (userBubble && input.text) {
        userBubble.remove();
        if (!hasConversation() && app.dataset.mode === "chat" && app.dataset.home === "off") showHome();
      }
      throw error;
    } finally {
      sending = false;
      liveAwaitingReply = false;
      syncLiveThinking();
      renderLiveCaption();
      syncControls();
    }
  }

  $("message").oninput = syncControls;
  $("composer").onsubmit = async (event) => {
    event.preventDefault();
    const field = $("message");
    const text = field.value.trim();
    if (!text || sending || voiceState !== "off") return;
    field.value = "";
    syncControls();
    try {
      await sendTurn({ text });
    } catch (error) {
      if (error?.name !== "AbortError") {
        if (!field.value) field.value = text;
        syncControls();
        showError(error.message);
      }
    }
  };
  $("voice-button").onclick = toggleVoice;
  $("voice-end").onclick = () => voice.stop();
  $("voice-mute").onclick = () => {
    const next = !window.davidVoice?.micMuted;
    window.davidVoice?.setMicMuted?.(next);
    syncControls();
    renderVoiceFigure();
  };

  // ---------------------------------------------------------------- coach
  function persistChat() {
    sessionStore.set("david-chat", JSON.stringify({ coach: currentCoach().id, startedAt: chatStartedAt }));
  }

  function freshChat({ resetServer = true } = {}) {
    showError("");
    chatGeneration++;
    chatStartedAt = Date.now();
    persistChat();
    latestPlanChart = null;
    if (records.data) {
      records.data.plan = null;
      records.data.planChart = null;
    }
    displayedTurns.clear();
    shownTranscripts.clear();
    runCards.clear();
    lastCoachLine = { text: "", at: 0 };
    heardFor = null;
    liveAwaitingReply = false;
    clearChatHeard();
    clearLiveResult();
    $("live-heard").hidden = true;
    $("live-heard").classList.remove("is-placeholder", "is-answered");
    $("live-caption").hidden = true;
    $("live-thinking").hidden = true;
    thread.replaceChildren();
    showHome();
    $("message").value = "";
    syncControls();
    if (resetServer) records.action("reset_chat").catch(() => {});
  }

  function applyCoach() {
    const c = currentCoach();
    const avatar = avatarFor(c);
    $("nav-face").src = avatar;
    $("nav-name").textContent = c.name;
    $("coach-switch").setAttribute("aria-label", "Coach: " + c.name + ". Change coach");
    $("message").placeholder = "Ask " + c.name.split(" ")[0];
    greeting.textContent = (isPreset(c) && GREETINGS[c.id]) ||
      (c.custom && typeof c.cue === "string" && c.cue.trim() && !/^Ready when you are/.test(c.cue) ? c.cue.trim() : "") ||
      "Hi, it’s " + c.name.split(" ")[0] + ". What would you like to do today?";
    const homeFigure = $("home-figure");
    const homeSrc = cutoutFor(c);
    if (homeFigure.getAttribute("src") !== homeSrc) {
      homeFigure.classList.remove("is-loaded");
      homeFigure.src = homeSrc;
      if (homeFigure.complete && homeFigure.naturalWidth) homeFigure.classList.add("is-loaded");
    }
    homeFigure.alt = c.name;
    homeFigure.parentElement.classList.toggle("is-figure", !isPreset(c) && !c.cutout);
    $("profile-coach-avatar").src = avatar;
    // Custom coaches only have a full figure: zoom the round avatar onto the head.
    const headCrop = /-(?:avatar|face)\.png$/.test(avatar);
    for (const img of [$("nav-face"), $("profile-coach-avatar")]) img.parentElement.classList.toggle("is-figure", !isPreset(c) && !headCrop);
    $("profile-coach-name").textContent = c.name;
    $("onboarding-title").textContent = "Meet " + c.name + ".";
    $("onboarding-figure").src = poseFor(c, "welcome");
    $("live-figure").alt = c.name;
    $("finish-figure").alt = c.name;
    renderLiveFigure();
    syncControls();
  }

  function chooseCoach(index) {
    const previous = currentCoach().id;
    selectedIndex = Math.max(0, Math.min(index, coaches.length - 1));
    const c = currentCoach();
    preferredCoach = c.id;
    store.set("david-selected-coach", c.id);
    if (c.id !== previous) {
      stopAllVoice();
      clearReaction();
      freshChat({ resetServer: false });
      window.davidVoice?.setCoach?.(c.id);
      announce(c.name + " is your coach");
    }
    applyCoach();
  }

  async function loadCoaches() {
    try {
      const data = await api.request("/api/coaches");
      if (Array.isArray(data?.coaches) && data.coaches.length) {
        const keep = preferredCoach || currentCoach().id;
        coaches = orderCoaches(data.coaches);
        const found = coaches.findIndex((c) => c.id === keep);
        selectedIndex = found >= 0 ? found : Math.max(0, coaches.findIndex((c) => c.id === "david"));
      }
    } catch {
      // Keep the bundled roster so the picker always works.
    }
    applyCoach();
    if (pickerSheet.open) renderPicker(pickerIndex);
  }

  // ---------------------------------------------------------------- picker
  let pickerIndex = 0;
  let previewKey = null;

  function clearPreviewPlaying() {
    previewKey = null;
    $("picker-bubble").classList.remove("is-playing");
    for (const slide of $("picker-track").children) slide.classList.remove("is-speaking");
  }

  function renderPicker(focusIndex = selectedIndex) {
    const track = $("picker-track");
    const slides = coaches.map((c, i) => {
      const slide = document.createElement("button");
      slide.type = "button";
      slide.className = "picker-slide";
      slide.dataset.index = String(i);
      slide.setAttribute("aria-label", c.name);
      const ground = document.createElement("span");
      ground.className = "figure-ground on-white";
      const img = document.createElement("img");
      img.className = "cutout";
      img.src = cutoutFor(c);
      img.alt = "";
      img.loading = Math.abs(i - focusIndex) <= 1 ? "eager" : "lazy";
      ground.append(img);
      slide.append(ground);
      slide.onclick = () => scrollPickerTo(i, true);
      return slide;
    });
    track.replaceChildren(...slides);
    $("picker-dots").replaceChildren(...coaches.map((c, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "dot-btn";
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-label", c.name);
      btn.append(document.createElement("i"));
      btn.onclick = () => scrollPickerTo(i, true);
      return btn;
    }));
    updatePickerInfo(focusIndex);
    requestAnimationFrame(() => scrollPickerTo(focusIndex, false));
  }

  function scrollPickerTo(index, smooth) {
    const track = $("picker-track");
    const slide = track.children[index];
    if (!slide) return;
    const left = slide.offsetLeft - (track.clientWidth - slide.offsetWidth) / 2;
    track.scrollTo({ left, behavior: smooth && !prefersReducedMotion() && !document.hidden ? "smooth" : "auto" });
    // Keep the labels in step even when the scroll event is late or skipped.
    if (!smooth || document.hidden) updatePickerInfo(index);
  }

  function updatePickerInfo(index) {
    pickerIndex = Math.max(0, Math.min(index, coaches.length - 1));
    const c = coaches[pickerIndex];
    if (!c) return;
    $("picker-name").textContent = c.name;
    $("picker-role").textContent = coachSubtitle(c);
    $("picker-role").hidden = !coachSubtitle(c);
    const line = c.cue || c.tagline || "";
    $("picker-line").textContent = line;
    $("picker-bubble").hidden = !line;
    const isCurrent = pickerIndex === selectedIndex;
    const chooseBtn = $("picker-choose");
    chooseBtn.textContent = isCurrent ? "Selected · " + c.name.split(" ")[0] : "Coach with " + c.name.split(" ")[0];
    chooseBtn.classList.toggle("is-selected", isCurrent);
    [...$("picker-track").children].forEach((el, i) => el.classList.toggle("is-current", i === pickerIndex));
    [...$("picker-dots").children].forEach((el, i) => {
      el.classList.toggle("is-current", i === pickerIndex);
      el.setAttribute("aria-selected", String(i === pickerIndex));
    });
  }

  let pickerScrollFrame = 0;
  $("picker-track").addEventListener("scroll", () => {
    cancelAnimationFrame(pickerScrollFrame);
    pickerScrollFrame = requestAnimationFrame(() => {
      const track = $("picker-track");
      const first = track.children[0];
      if (!first) return;
      const index = Math.round(track.scrollLeft / first.offsetWidth);
      if (index !== pickerIndex) {
        if (previewKey) { player.stop(); clearPreviewPlaying(); }
        updatePickerInfo(index);
      }
    });
  }, { passive: true });

  async function playPreview() {
    const c = coaches[pickerIndex];
    if (!c) return;
    player.unlock();
    const key = "coach:" + c.id;
    if (previewKey === key) {
      player.stop();
      clearPreviewPlaying();
      return;
    }
    player.stop();
    previewKey = key;
    $("picker-bubble").classList.add("is-playing");
    $("picker-track").children[pickerIndex]?.classList.add("is-speaking");
    const result = await player.speak({
      previewAsset: PREVIEW_CLIPS.has(c.id) && !c.custom ? "assets/coaches/" + c.id + "-preview.mp3?v=2" : undefined,
      coach: c.id,
      voiceId: c.voiceId,
      style: c.voiceStyle,
      text: c.cue || c.tagline || "Hey, I’m " + c.name + ".",
    });
    if (result?.source === "unavailable" && pickerSheet.open) $("picker-preview-status").textContent = "Voice preview unavailable.";
    if (previewKey === key) clearPreviewPlaying();
  }

  function openPicker() {
    player.stop();
    clearPreviewPlaying();
    profileSheet.close();
    $("picker-preview-status").textContent = "";
    pickerSheet.showModal();
    renderPicker(selectedIndex);
  }

  function closePicker() {
    player.stop();
    clearPreviewPlaying();
    pickerSheet.close();
  }

  $("coach-switch").onclick = openPicker;
  $("close-picker").onclick = closePicker;
  $("picker-bubble").onclick = playPreview;
  $("picker-choose").onclick = () => {
    const index = pickerIndex;
    closePicker();
    chooseCoach(index);
  };
  $("open-create").onclick = () => openCreate();
  pickerSheet.addEventListener("close", () => { player.stop(); clearPreviewPlaying(); });

  // ---------------------------------------------------------------- custom coach
  let photo = null; // { mimeType, data, preview }
  let createJob = null; // { coachId, detached, done }

  function setCreateStep(step) {
    createSheet.dataset.step = step;
  }

  function syncPhotoState() {
    const label = photo ? "Change photo" : "Add photo";
    $("photo-thumb").setAttribute("aria-label", label);
    $("photo-caption").textContent = label;
  }

  function syncVibePills() {
    const current = $("custom-vibe").value.trim();
    for (const pill of $("vibe-pills").querySelectorAll(".vibe-pill")) {
      pill.setAttribute("aria-pressed", String(current === pill.dataset.vibe));
    }
  }

  function resetCreate() {
    photo = null;
    $("photo-preview").hidden = true;
    $("photo-preview").removeAttribute("src");
    $("sculpt-photo").hidden = true;
    $("create-error").textContent = "";
    $("custom-name").value = "";
    $("custom-vibe").value = "";
    syncPhotoState();
    syncVibePills();
    setCreateControls(true);
  }

  function openCreate() {
    player.stop();
    closePicker();
    profileSheet.close();
    if (createJob && !createJob.done) {
      createJob.detached = false;
      setCreateStep("sculpting");
    } else {
      resetCreate();
      setCreateStep("capture");
    }
    createSheet.showModal();
  }

  function closeCreate() {
    createSheet.close();
  }
  // Closing mid-generation keeps the job running but never switches coach later.
  createSheet.addEventListener("close", () => {
    if (createJob && !createJob.done) createJob.detached = true;
  });
  $("close-create").onclick = closeCreate;
  $("close-create-2").onclick = closeCreate;
  $("close-create-3").onclick = closeCreate;
  $("close-create-4").onclick = closeCreate;
  $("custom-name").oninput = () => {
    if ($("create-error").textContent) $("create-error").textContent = "";
  };
  $("custom-vibe").oninput = syncVibePills;
  for (const pill of $("vibe-pills").querySelectorAll(".vibe-pill")) {
    pill.onclick = () => {
      $("custom-vibe").value = pill.dataset.vibe || "";
      syncVibePills();
    };
  }
  $("skip-photo").onclick = () => {
    photo = null;
    $("photo-preview").hidden = true;
    syncPhotoState();
    setCreateStep("details");
    $("custom-name").focus();
  };
  $("photo-thumb").onclick = () => setCreateStep("capture");

  async function downscalePhoto(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const scale = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      let dataUrl = canvas.toDataURL("image/jpeg", 0.85);
      if (dataUrl.length > 6_000_000) dataUrl = canvas.toDataURL("image/jpeg", 0.6);
      return { mimeType: "image/jpeg", data: dataUrl.slice(dataUrl.indexOf(",") + 1), preview: dataUrl };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function takePhoto(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      photo = await downscalePhoto(file);
      $("photo-preview").src = photo.preview;
      $("photo-preview").hidden = false;
      $("create-error").textContent = "";
    } catch {
      photo = null;
      $("create-error").textContent = "That photo couldn’t be opened. Try another one.";
    }
    syncPhotoState();
    setCreateStep("details");
    $("custom-name").focus();
  }
  $("photo-camera").onchange = takePhoto;
  $("photo-library").onchange = takePhoto;

  function setCreateControls(enabled) {
    for (const id of ["custom-name", "custom-vibe", "create-submit", "photo-thumb", "close-create-2", "photo-camera", "photo-library", "skip-photo"]) {
      $(id).disabled = !enabled;
    }
    for (const pill of $("vibe-pills").querySelectorAll(".vibe-pill")) pill.disabled = !enabled;
  }

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  async function sculpt(body) {
    // The async contract answers 202 { coachId } and is polled; an older
    // synchronous backend answers 201 { coach } directly.
    const response = await api.request("/api/coaches/custom", { json: body, raw: true });
    const first = await response.json().catch(() => null);
    if (first?.coach) return first.coach;
    const coachId = first?.coachId;
    if (!coachId) throw new Error("Your coach couldn’t be sculpted. Try again.");
    if (createJob) createJob.coachId = coachId;
    const deadline = Date.now() + 3 * 60 * 1000;
    while (Date.now() < deadline) {
      await wait(2000);
      let job;
      try {
        job = await api.request("/api/coaches?job=" + encodeURIComponent(coachId));
      } catch (error) {
        if (error?.status === 0) continue; // offline blip: keep polling
        throw error;
      }
      if (job?.status === "ready" && job.coach) return job.coach;
      if (job?.status === "failed") throw new Error(job.error || "Your coach couldn’t be sculpted. Try again.");
    }
    throw new Error("Sculpting is taking too long. Try again.");
  }

  let sculptTimer = null;
  function sculptProgress(on) {
    clearInterval(sculptTimer);
    const ring = createSheet.querySelector(".sculpt-ring");
    if (!on) { ring.style.setProperty("--sculpt", "100%"); return; }
    const started = Date.now();
    ring.style.setProperty("--sculpt", "6%");
    sculptTimer = setInterval(() => {
      const t = (Date.now() - started) / 1000;
      ring.style.setProperty("--sculpt", Math.min(94, 6 + 88 * (1 - Math.exp(-t / 45))).toFixed(1) + "%");
    }, 400);
  }

  let revealedCoach = null;
  $("create-form").onsubmit = async (event) => {
    event.preventDefault();
    if (createJob && !createJob.done) return;
    const name = $("custom-name").value.trim();
    const vibe = $("custom-vibe").value.trim();
    $("create-error").textContent = "";
    if (!name) {
      $("create-error").textContent = "Give your coach a name first.";
      $("custom-name").focus();
      return;
    }
    setCreateControls(false);
    const job = { coachId: null, detached: false, done: false };
    createJob = job;
    $("sculpt-title").textContent = "Sculpting " + name + "…";
    $("sculpt-photo").hidden = !photo;
    if (photo) $("sculpt-photo").src = photo.preview;
    setCreateStep("sculpting");
    sculptProgress(true);
    const body = {
      requestId: crypto.randomUUID(),
      name,
      vibe: vibe || "Warm and direct.",
      ...(photo && { photo: { mimeType: photo.mimeType, data: photo.data } }),
    };
    try {
      const coach = await sculpt(body);
      job.done = true;
      sculptProgress(false);
      coaches = orderCoaches([...coaches.filter((c) => c.id !== coach.id), coach]);
      selectedIndex = Math.max(0, coaches.findIndex((c) => c.id === preferredCoach));
      if (job.detached || !createSheet.open) {
        announce(coach.name + " is ready in Choose your coach.");
        return;
      }
      showReveal(coach);
    } catch (error) {
      job.done = true;
      sculptProgress(false);
      if (createSheet.open && !job.detached) {
        setCreateStep("details");
        $("create-error").textContent = error.message;
      } else {
        showError(error.message);
      }
    } finally {
      if (createJob === job) setCreateControls(true);
    }
  };
  function showReveal(coach) {
    revealedCoach = coach;
    $("reveal-figure").src = cutoutFor(coach);
    $("reveal-figure").alt = coach.name;
    $("reveal-title").textContent = "Meet " + coach.name + ".";
    $("reveal-line").textContent = coach.cue || "";
    $("reveal-line").hidden = !coach.cue;
    $("reveal-start").textContent = "Start running with " + coach.name.split(" ")[0];
    stopClip($("reveal-figure").parentElement);
    setCreateStep("reveal");
  }
  $("reveal-start").onclick = () => {
    const coach = revealedCoach;
    closeCreate();
    if (!coach) return;
    const index = coaches.findIndex((c) => c.id === coach.id);
    if (index >= 0) chooseCoach(index);
    if (!muted && coach.cue) {
      player.unlock();
      player.speak({ text: coach.cue, voiceId: coach.voiceId, style: coach.voiceStyle, coach: coach.id });
    }
  };
  $("reveal-retry").onclick = () => {
    setCreateStep("details");
    $("custom-name").focus();
  };

  // ---------------------------------------------------------------- profile
  function openProfile() {
    player.unlock();
    $("sources-note").textContent = "";
    profileSheet.showModal();
  }
  $("profile-btn").onclick = openProfile;
  $("home-btn").onclick = () => {
    stopAllVoice();
    clearReaction();
    freshChat();
    window.davidVoice?.setCoach?.(currentCoach().id);
  };
  $("close-profile").onclick = () => profileSheet.close();
  $("profile-change-coach").onclick = openPicker;
  // Start over with the same coach (the next runner, or a clean demo).
  $("profile-new-chat").onclick = () => {
    stopAllVoice();
    clearReaction();
    $("sheet-profile").close();
    freshChat();
    window.davidVoice?.setCoach?.(currentCoach().id);
  };
  $("profile-create-coach").onclick = () => openCreate();

  const spokenReplies = $("spoken-replies");
  spokenReplies.checked = !muted;
  function setMuted(next) {
    muted = next;
    spokenReplies.checked = !muted;
    store.set("david-spoken-replies", muted ? "off" : "on");
    if (muted) player.stop();
    syncControls();
  }
  spokenReplies.onchange = () => setMuted(!spokenReplies.checked);

  async function pairMonitor(noteEl) {
    if (!hasSensors) {
      noteEl.textContent = noteEl.id === "onboarding-monitor-status"
        ? "Use iPhone app"
        : "Pair your heart-rate monitor in the David app on iPhone.";
      return;
    }
    try {
      if (!records.data) await records.refresh();
      noteEl.textContent = "Searching for heart-rate monitors…";
      records.post("pair");
    } catch (error) {
      noteEl.textContent = error.message;
    }
  }
  $("profile-monitor").onclick = () => pairMonitor($("sources-note"));

  // Dialog backdrops close their sheet.
  for (const dlg of [profileSheet, pickerSheet, createSheet]) {
    dlg.addEventListener("click", (event) => {
      if (event.target !== dlg) return;
      const box = dlg.getBoundingClientRect();
      if (event.clientY < box.top || event.clientX < box.left || event.clientX > box.right) dlg.close();
    });
  }

  // ---------------------------------------------------------------- onboarding
  $("onboarding-sources").hidden = !hasSensors;
  if (!hasSensors) {
    $("onboarding-lede").textContent = "He talks you through every run — before, during, and after.";
  }
  function maybeOnboard() {
    if (store.get("david-onboarded")) return;
    onboarding.showModal();
  }
  $("onboarding-continue").onclick = () => {
    store.set("david-onboarded", "1");
    onboarding.close();
  };
  onboarding.addEventListener("cancel", (event) => event.preventDefault());
  $("onboarding-monitor").onclick = () => pairMonitor($("onboarding-monitor-status"));

  // ---------------------------------------------------------------- workout
  const records = workoutClient({ onChange: renderRecorded, onError: showError });
  const drawTrack = createTrackMap($("track-map"), $("street-tiles"), $("track-path"), $("gps-dot"));
  const runCards = new Map();
  const plainScene = "plain";
  let plannedRoute = [];
  let lastSensor = {};
  let previewFix = null;
  let locating = false;
  let previewStatus = "Locating you…";

  function elapsedSeconds(w) {
    if (!w) return 0;
    const running = w.status === "active" ? Math.max(0, Date.now() - w.changed) : 0;
    return Math.floor((Number(w.elapsedMs) + running) / 1000);
  }
  function clock(s) {
    s = Math.max(0, Math.floor(s));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = String(s % 60).padStart(2, "0");
    return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${String(m).padStart(2, "0")}:${sec}`;
  }
  const km = (meters) => (meters / 1000).toFixed(2);
  const pace = (secondsPerKm) => Math.floor(secondsPerKm / 60) + ":" + String(Math.round(secondsPerKm % 60)).padStart(2, "0");

  function startWorkout(sport = "run") {
    showError("");
    liveDismissed = null;
    pendingSport = sport;
    records.action("start", sport).finally(() => { pendingSport = null; });
    window.davidVoice?.setMicMuted?.(false);
    startVoiceInGesture();
  }

  function openStartedWorkout() {
    liveDismissed = null;
    records.refresh().catch((error) => showError(error.message));
  }

  let mapWorkout = null;
  function planRoute(targetWorkout = null) {
    const shown = targetWorkout || mapWorkout || workout || records.data?.workout;
    records.post("map", {
      track: trackPoints(shown, lastSensor),
      route: plannedRoute,
      sport: shown?.sport || "run",
    });
  }

  function previewLocation() {
    if (locating || (previewFix && Date.now() - previewFix.at < 60000)) return;
    if (!navigator.geolocation) { previewStatus = "Location isn’t available here."; return; }
    locating = true;
    previewStatus = "Locating you…";
    navigator.geolocation.getCurrentPosition((pos) => {
      locating = false;
      previewFix = { coordinates: [pos.coords.latitude, pos.coords.longitude], at: pos.timestamp };
      previewStatus = "";
      records.render();
    }, (error) => {
      locating = false;
      previewFix = null;
      previewStatus = error.code === 1 ? "Allow location to see where you are." : "Waiting for a GPS signal…";
      records.render();
    }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 });
  }

  function openMap(targetWorkout = null) {
    const chosen = targetWorkout && typeof targetWorkout === "object" && "track" in targetWorkout ? targetWorkout : null;
    mapWorkout = chosen || workout || null;
    if (hasSensors) {
      planRoute(mapWorkout);
      return;
    }
    if (!mapView.open) mapView.showModal();
    if (!trackPoints(mapWorkout, lastSensor).length) previewLocation();
    if (records.data) records.render();
  }
  $("close-map").onclick = () => mapView.close();
  mapView.addEventListener("close", () => { mapWorkout = null; });
  $("live-map").onclick = () => openMap(workout);

  function speedReading(w, sensor) {
    const fix = sensor.lastFix;
    const recorded = w?.speed?.at(-1);
    const speed = fix?.speed != null && fix.at >= (recorded?.[0] || 0) ? [fix.at, fix.speed] : recorded;
    const fresh = speed && w?.status === "active" && Date.now() - speed[0] < 15000;
    return fresh ? speed[1] : null;
  }

  function trackPoints(w, sensor) {
    const points = w ? [...w.track] : [];
    const fix = sensor.lastFix;
    if (w && w.status !== "finished" && fix && (points.at(-1)?.[0] !== fix.lat || points.at(-1)?.[1] !== fix.lon)) points.push([fix.lat, fix.lon]);
    return points;
  }

  function hasConversation() {
    return Boolean(thread.querySelector(".msg-user:not(.is-draft), .msg-coach, .chart-card, .msg-tool"));
  }

  // The map is an inline card in the thread that opens the full-screen map.
  function renderRunCard(w, sensor) {
    const recap = w?.status === "finished" && w.changed >= chatStartedAt;
    if (!w || (w.status === "finished" && !recap)) return;
    if (!hasConversation()) {
      const existing = runCards.get(w.id);
      if (existing) {
        existing.root.remove();
        runCards.delete(w.id);
      }
      return;
    }
    let card = runCards.get(w.id);
    if (!card) {
      const root = document.createElement("div");
      root.className = "card run-card";
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.classList.add("route-mini");
      svg.setAttribute("viewBox", "0 0 350 120");
      svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
      svg.setAttribute("aria-hidden", "true");
      const path = document.createElementNS(svg.namespaceURI, "path");
      svg.append(path);
      const head = document.createElement("div");
      head.className = "card-head";
      const title = document.createElement("p");
      title.className = "card-title";
      head.append(title);
      const meta = document.createElement("p");
      meta.className = "card-meta";
      const foot = document.createElement("div");
      foot.className = "card-foot";
      const source = document.createElement("span");
      source.textContent = "Recorded workout";
      const open = document.createElement("button");
      open.type = "button";
      open.className = "card-action quiet";
      open.textContent = "Open map";
      open.onclick = () => openMap(card.workout);
      foot.append(source, open);
      root.append(svg, head, meta, foot);
      hideGreeting();
      thread.append(root);
      scrollThread(true);
      card = { root, svg, path, title, meta, source, workout: w };
      runCards.set(w.id, card);
    }
    card.workout = w;
    const ride = w.sport === "ride";
    const status = w.status === "finished" ? "" : w.status === "paused" ? " · paused" : " · recording";
    card.title.textContent = (ride ? "Ride" : "Run") + status;
    const parts = [];
    if (w.track.length && (w.distanceM || 0) >= 10) parts.push(km(w.distanceM) + " km");
    parts.push(clock(elapsedSeconds(w)));
    card.meta.textContent = parts.join(" · ");
    const points = trackPoints(w, sensor);
    const hasRoute = points.length >= 2 && (w.distanceM || 0) >= 30;
    card.source.textContent = hasRoute ? "Recorded route" : "Recorded workout";
    card.svg.toggleAttribute("hidden", !hasRoute); // SVG elements have no .hidden property
    if (hasRoute) {
      const lats = points.map((p) => p[0]);
      const lons = points.map((p) => p[1]);
      const cos = Math.cos((lats[0] * Math.PI) / 180);
      const minX = Math.min(...lons) * cos, maxX = Math.max(...lons) * cos;
      const minY = Math.min(...lats), maxY = Math.max(...lats);
      const span = Math.max(maxX - minX, (maxY - minY) * (330 / 100), 1e-5);
      const scale = 330 / span;
      const offX = 175 - ((minX + maxX) / 2) * scale;
      const offY = 60 + ((minY + maxY) / 2) * scale;
      const d = points.map(([lat, lon], i) => (i ? "L" : "M") + (lon * cos * scale + offX).toFixed(1) + " " + (offY - lat * scale).toFixed(1)).join(" ");
      card.path.setAttribute("d", d);
    }
  }

  function renderWorkoutScene(w) {
    const data = records.data;
    const recap = data?.workout?.status === "finished" && data.workout.changed >= chatStartedAt ? data.workout : null;
    const shown = w || recap;
    const chart = data?.planChart || latestPlanChart;
    const seconds = elapsedSeconds(shown);
    const cursors = thread.querySelectorAll("[data-plan-duration]");
    cursors.forEach((cursor, i) => {
      const latest = i === cursors.length - 1;
      const left = Number(cursor.dataset.plotLeft) || 8;
      const right = Number(cursor.dataset.plotRight) || 312;
      const x = left + (right - left) * Math.min(1, seconds / Number(cursor.dataset.planDuration));
      cursor.setAttribute("transform", "translate(" + x.toFixed(2) + " 0)");
      cursor.setAttribute("visibility", latest && shown ? "visible" : "hidden");
    });
    // The live screen shows the plan's phase only; the scene illustration took the
    // room the transcript and the coach's answer need.
    $("live-phase").textContent = w ? workoutPhase(chart, seconds, clock) : "";
  }

  function renderLiveFigure() {
    const c = currentCoach();
    const src = reactionPose ? poseFor(c, reactionPose) : poseFor(c, "live");
    if ($("live-figure").getAttribute("src") !== src) $("live-figure").src = src;
    const finishSrc = poseFor(c, "celebrate");
    if ($("finish-figure").getAttribute("src") !== finishSrc) $("finish-figure").src = finishSrc;
    // While the coach talks his talk clip loops; a reaction plays its own clip once.
    const liveGround = $("live-figure").parentElement;
    if (liveGround.dataset.lock) {
      // a scripted reaction is playing
    } else if (app.dataset.mode === "live") {
      const talk = speaking() && clipFor(c, "talk");
      const listen = !talk && (voiceState === "listen" || voiceState === "reply") && clipFor(c, "listen");
      const reaction = !talk && !listen && reactionPose && clipFor(c, reactionPose);
      if (talk) playClip(liveGround, talk, { loop: true });
      else if (listen) playClip(liveGround, listen, { loop: true });
      else if (reaction) { if (liveGround.dataset.clip !== reaction) playClip(liveGround, reaction); }
      else if (liveGround.dataset.clip && !reactionPose) stopClip(liveGround);
    } else if (liveGround.dataset.clip) {
      stopClip(liveGround);
    }
  }

  // Chat in voice mode: the coach's figure listens and talks above the voice bar.
  function renderVoiceFigure() {
    const ground = $("voice-coach");
    const c = currentCoach();
    const wasShown = app.hasAttribute("data-voice-figure");
    const show = voiceState !== "off" && app.dataset.mode === "chat" && app.dataset.home !== "on";
    app.toggleAttribute("data-voice-figure", show);
    if (show && !wasShown) scrollThread(true);
    const img = $("voice-figure");
    const src = cutoutFor(c);
    if (img.getAttribute("src") !== src) img.src = src;
    if (!show) { if (ground.dataset.clip) stopClip(ground); return; }
    if (ground.dataset.lock) return; // a scripted reaction is playing
    const clip = speaking() ? clipFor(c, "talk") : (!window.davidVoice?.micMuted ? clipFor(c, "listen") : null);
    if (clip) playClip(ground, clip, { loop: true });
    else if (ground.dataset.clip) stopClip(ground);
  }

  // Reactions replace the figure in place for a moment; they never add a second figure.
  function playReaction(name) {
    if (!["celebrate", "callout", "cheer", "welcome"].includes(name) || prefersReducedMotion()) return;
    reactionPose = name;
    renderLiveFigure();
    clearTimeout(reactionTimer);
    reactionTimer = setTimeout(clearReaction, 4000);
  }
  function clearReaction() {
    clearTimeout(reactionTimer);
    reactionPose = null;
    renderLiveFigure();
  }

  function renderLiveCaption() {
    const caption = $("live-caption");
    const w = workout;
    const show = Boolean(w && lastCoachLine.text && lastCoachLine.at >= (w.started || 0) && !liveAwaitingReply);
    caption.hidden = !show;
    if (show && caption.textContent !== lastCoachLine.text) {
      // The clamp box stacks child elements, so the words live one level deeper.
      const text = document.createElement("span");
      const words = document.createElement("span");
      words.className = "caption-words";
      if (prefersReducedMotion()) words.textContent = lastCoachLine.text;
      else setWords(words, lastCoachLine.text, lastCoachLine.wordMs);
      text.append(words);
      caption.replaceChildren(text);
      $("live-heard").classList.add("is-answered");
      const talk = caption.parentElement;
      if (talk) requestAnimationFrame(() => { talk.scrollTop = talk.scrollHeight; });
    }
  }

  let liveHeroShowsClock = false;
  function renderLiveClock() {
    if (!workout) return;
    const elapsed = clock(elapsedSeconds(workout));
    $("live-elapsed").textContent = elapsed;
    if (liveHeroShowsClock) $("live-hero").textContent = elapsed;
  }

  function renderLive(w, sensor) {
    if (!w) return;
    pendingSport = null;
    const ride = w.sport === "ride";
    const speed = speedReading(w, sensor);
    const reading = speed != null && speed >= (ride ? 0.5 : 0.8);
    liveHeroShowsClock = !reading;
    renderLiveClock();
    if (reading) {
      $("live-hero").textContent = ride ? (speed * 3.6).toFixed(1) : pace(Math.round(1000 / speed));
    }
    $("live-hero").classList.remove("is-empty");
    $("live-hero").parentElement.hidden = false;
    $("live-elapsed").hidden = liveHeroShowsClock;
    if (heardFor && heardFor !== w.id) {
      heardFor = null;
      $("live-heard").hidden = true;
    }
    $("live-hero-label").textContent = reading ? (ride ? "Speed km/h" : "Pace /km") : "Time";
    const delta = Number.isFinite(w.paceDeltaS) && w.paceDeltaS !== 0 && reading ? Math.round(w.paceDeltaS) : null;
    const deltaText = delta === null ? "" : (delta < 0 ? "−" : "+") + Math.abs(delta) + " s vs yesterday";
    if ($("live-delta").textContent !== deltaText) $("live-delta").textContent = deltaText;
    $("live-delta").hidden = !deltaText;
    $("live-hr-cell").hidden = !liveHr;
    $("live-hr").textContent = liveHr || "";
    const hasDistance = w.track.length > 0 && (w.distanceM || 0) >= 10;
    $("live-distance-cell").hidden = !hasDistance;
    $("live-distance").textContent = hasDistance ? km(w.distanceM) : "";
    const gpsNote = sensor.gpsStatus && !/^Waiting for/i.test(sensor.gpsStatus) ? sensor.gpsStatus : "";
    const paused = w.status === "paused";
    $("live-paused-pill").hidden = !paused;
    $("live-note").textContent = gpsNote;
    $("pause").setAttribute("aria-label", paused ? "Resume" : "Pause");
    $("pause").querySelector("use").setAttribute("href", paused ? "#i-play" : "#i-pause");
    for (const id of ["pause", "finish"]) $(id).disabled = Boolean(sensor.busy);
    $("finish").setAttribute("aria-label", ride ? "End ride" : "End run");
    renderLiveCaption();
    renderLiveFigure();
  }

  function renderFinish(w) {
    const ride = w.sport === "ride";
    $("finish-title").textContent = ride ? "Ride done." : "Run done.";
    const sub = [];
    if (w.peakHr) sub.push("Peak " + w.peakHr + " bpm");
    sub.push(new Intl.DateTimeFormat(undefined, { weekday: "long", hour: "numeric", minute: "2-digit" }).format(new Date(w.started)));
    const seconds = Math.floor(Number(w.elapsedMs) / 1000);
    const hasDistance = w.track.length > 0 && (w.distanceM || 0) >= 10;
    const stats = [];
    if (hasDistance) stats.push(["Distance", (w.distanceM / 1000).toFixed(Math.round(w.distanceM / 10) % 10 ? 2 : 1), "km"]);
    stats.push(["Time", clock(seconds), ""]);
    if (hasDistance && w.distanceM >= 50 && seconds >= 10) {
      if (ride) {
        const kph = (w.distanceM / seconds) * 3.6;
        if (kph > 0 && kph <= 80) stats.push(["Avg speed", kph.toFixed(1), "km/h"]);
      } else {
        const spk = seconds / (w.distanceM / 1000);
        if (spk >= 120 && spk <= 1800) stats.push(["Avg pace", pace(Math.round(spk)), "/km"]);
      }
    }
    if (w.avgHr) stats.push(["Avg heart rate", String(w.avgHr), "bpm"]);
    else if (w.peakHr) stats.push(["Peak heart rate", String(w.peakHr), "bpm"]);
    const key = JSON.stringify(stats);
    const grid = $("finish-stats");
    grid.dataset.count = String(stats.length);
    if (grid.dataset.key !== key) {
    grid.dataset.key = key;
    grid.replaceChildren(...stats.map(([label, value, unit], i) => {
      const cell = document.createElement("div");
      cell.style.setProperty("--i", String(i));
      const dt = document.createElement("dt");
      dt.textContent = label;
      const dd = document.createElement("dd");
      dd.textContent = value;
      if (unit) {
        const small = document.createElement("small");
        small.textContent = unit;
        dd.append(small);
      }
      cell.append(dt, dd);
      return cell;
    }));
    if (app.dataset.mode === "finish") countUpStats();
    }
    // The coach's closing line is the sub-line; without one, peak and day.
    const line = lastCoachLine.at >= w.changed ? lastCoachLine.text : "";
    const subText = line || sub.join(" · ");
    if ($("finish-sub").textContent !== subText) {
      if (line && !prefersReducedMotion()) setWords($("finish-sub"), line, lastCoachLine.wordMs);
      else $("finish-sub").textContent = subText;
    }
    $("finish-line").hidden = true;
  }

  // Finish numbers count up from zero in their own format (3.20, 17:40, 176).
  function countUpStats() {
    if (prefersReducedMotion()) return;
    const cells = [...$("finish-stats").querySelectorAll("dd")].map((dd) => {
      const node = dd.firstChild;
      const final = node?.nodeType === 3 ? node.nodeValue : "";
      const clockMatch = /^(\d+):(\d{2})$/.exec(final);
      const num = clockMatch ? Number(clockMatch[1]) * 60 + Number(clockMatch[2]) : Number(final);
      const decimals = clockMatch ? 0 : (final.split(".")[1] || "").length;
      const padMin = clockMatch ? clockMatch[1].length : 0;
      return Number.isFinite(num) && final ? { node, final, num, clock: Boolean(clockMatch), padMin, decimals } : null;
    }).filter(Boolean);
    const started = performance.now();
    const duration = 900;
    const step = (now) => {
      const t = Math.min(1, (now - started) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      for (const c of cells) {
        if (t >= 1) { c.node.nodeValue = c.final; continue; }
        const v = c.num * eased;
        c.node.nodeValue = c.clock
          ? String(Math.floor(v / 60)).padStart(c.padMin, "0") + ":" + String(Math.floor(v % 60)).padStart(2, "0")
          : v.toFixed(c.decimals);
      }
      if (t < 1) requestAnimationFrame(step);
    };
    for (const c of cells) {
      c.node.nodeValue = c.clock ? "0".repeat(Math.max(1, c.padMin)) + ":00" : (0).toFixed(c.decimals);
    }
    requestAnimationFrame(step);
  }

  function launchConfetti() {
    const hero = document.querySelector(".finish-hero");
    hero.querySelector(".confetti")?.remove();
    if (prefersReducedMotion()) return;
    const layer = document.createElement("div");
    layer.className = "confetti";
    layer.setAttribute("aria-hidden", "true");
    const colors = ["#ff5a1f", "#ff9a3d", "#ffffff", "#ffd2bd", "#ff5a1f"];
    // A fixed pattern (no randomness): the burst looks the same every time.
    for (let i = 0; i < 44; i++) {
      const piece = document.createElement("i");
      const a = (i * 0.618034) % 1, b = (i * 0.754877) % 1, c = (i * 0.569840) % 1;
      piece.style.setProperty("--x", (4 + a * 92).toFixed(1) + "%");
      piece.style.setProperty("--c", colors[i % colors.length]);
      piece.style.setProperty("--d", (b * 0.5).toFixed(2) + "s");
      piece.style.setProperty("--t", (2.1 + c * 1.2).toFixed(2) + "s");
      piece.style.setProperty("--dx", ((b - 0.5) * 120).toFixed(0) + "px");
      piece.style.setProperty("--fall", (320 + c * 200).toFixed(0) + "px");
      piece.style.setProperty("--r", ((a - 0.5) * 1400).toFixed(0) + "deg");
      layer.append(piece);
    }
    hero.prepend(layer);
  }

  function setMode(next) {
    if (app.dataset.mode === next) return;
    app.dataset.mode = next;
    $("view-chat").hidden = next !== "chat";
    $("view-live").hidden = next !== "live";
    $("view-finish").hidden = next !== "finish";
    document.querySelector('meta[name="theme-color"]').content = next === "chat" ? "#FFFFFF" : "#000000";
    if (next === "finish") {
      playReaction("celebrate");
      launchConfetti();
      countUpStats();
      const finishGround = $("finish-figure").parentElement;
      const celebrateName = clipFor(currentCoach(), "celebrate");
      const celebrateClip = playClip(finishGround, celebrateName);
      if (celebrateClip) {
        celebrateClip.addEventListener("ended", () => {
          if (finishGround.dataset.clip === celebrateName) stopClip(finishGround);
        }, { once: true });
      }
    } else {
      stopClip($("finish-figure").parentElement);
    }
    renderLiveFigure();
    renderVoiceFigure();
    if (next === "chat") scrollThread(true);
  }

  function syncMode() {
    const data = records.data;
    const w = data?.workout;
    if (finishPending && w?.id === finishPending && w.status === "finished") {
      renderFinish(w);
      setMode("finish");
    } else if (workout && liveDismissed !== workout.id) {
      setMode("live");
    } else {
      setMode("chat");
    }
    const banner = Boolean(workout) && liveDismissed === workout.id;
    $("workout-banner").hidden = !banner;
    if (banner) {
      const ride = workout.sport === "ride";
      $("workout-banner-text").textContent = (ride ? "Ride" : "Run") + (workout.status === "paused" ? " paused" : " · " + clock(elapsedSeconds(workout)));
      const action = $("workout-banner").querySelector(".workout-banner-action");
      if (action) action.textContent = ride ? "Back to ride" : "Back to run";
    }
  }

  $("live-collapse").onclick = () => {
    liveDismissed = workout?.id || null;
    syncMode();
  };
  $("workout-banner").onclick = () => {
    liveDismissed = null;
    syncMode();
  };
  $("finish-done").onclick = () => {
    finishPending = null;
    clearReaction();
    syncMode();
    chatGeneration++;
    chatStartedAt = Date.now();
    persistChat();
    latestPlanChart = null;
    if (records.data) {
      records.data.plan = null;
      records.data.planChart = null;
    }
    displayedTurns.clear();
    shownTranscripts.clear();
    for (const [id, card] of runCards) {
      card.root.remove();
      runCards.delete(id);
    }
    thread.replaceChildren();
    lastCoachLine = { text: "", at: 0 };
    heardFor = null;
    liveAwaitingReply = false;
    clearChatHeard();
    clearLiveResult();
    $("live-heard").hidden = true;
    $("live-heard").classList.remove("is-placeholder", "is-answered");
    $("live-caption").hidden = true;
    $("live-thinking").hidden = true;
    showHome();
    syncControls();
    records.action("reset_chat").catch(() => {});
  };
  $("live-voice").onclick = toggleVoice;
  $("live-mute").onclick = () => setMuted(!muted);
  $("pause").onclick = () => records.action(workout?.status === "paused" ? "resume" : "pause");

  let endConfirmTimer = null;
  $("finish").onclick = async () => {
    const button = $("finish");
    if (!button.classList.contains("is-confirm")) {
      button.classList.add("is-confirm");
      button.closest(".capsule")?.classList.add("is-confirm");
      button.textContent = "Tap to end";
      syncControls();
      clearTimeout(endConfirmTimer);
      endConfirmTimer = setTimeout(resetEnd, 3000);
      return;
    }
    resetEnd();
    const id = workout?.id;
    if (!id) return;
    stopAllVoice();
    await records.action("finish");
    const w = records.data?.workout;
    if (w?.id === id && w.status === "finished") {
      finishPending = id;
      syncMode();
    }
  };
  function resetEnd() {
    clearTimeout(endConfirmTimer);
    $("finish").classList.remove("is-confirm");
    $("finish").closest(".capsule")?.classList.remove("is-confirm");
    $("finish").textContent = "End";
    syncControls();
  }

  // Workout history in the profile sheet. Timestamps may be epoch ms or ISO.
  const workoutDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
  let renderedHistory;
  let renderedHistoryTrackKey;
  function renderWorkoutHistory(entries = []) {
    const latestW = records.data?.workout;
    const trackKey = latestW?.track?.length ? `${latestW.id}:${latestW.started}:${latestW.track.length}` : "";
    if (entries === renderedHistory && trackKey === renderedHistoryTrackKey) return;
    renderedHistory = entries;
    renderedHistoryTrackKey = trackKey;
    const rows = entries.map((entry) => {
      const row = document.createElement("li");
      const left = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = entry.sport === "ride" ? "Ride" : "Run";
      const date = document.createElement("time");
      const startedMs = typeof entry.started === "number"
        ? entry.started
        : typeof entry.started === "string" && /^\d+$/.test(entry.started)
          ? Number(entry.started)
          : Date.parse(entry.started);
      const started = new Date(startedMs);
      if (!Number.isNaN(started.getTime())) {
        date.dateTime = started.toISOString();
        const rel = relativeDay(startedMs);
        date.textContent = rel ? rel[0].toUpperCase() + rel.slice(1) : workoutDate.format(started);
      }
      left.append(title, date);
      const meta = document.createElement("span");
      meta.className = "history-meta tabular";
      const parts = [];
      if ((entry.distanceM || 0) >= 10) parts.push(km(entry.distanceM) + " km");
      if (Number.isFinite(entry.elapsedSeconds)) parts.push(clock(entry.elapsedSeconds));
      if (entry.avgHr) parts.push(entry.avgHr + " bpm");
      meta.textContent = parts.join(" · ");
      const mappedWorkout = Array.isArray(entry.track) && entry.track.length
        ? entry
        : latestW && Array.isArray(latestW.track) && latestW.track.length && Math.abs((latestW.started || 0) - startedMs) < 2000
          ? latestW
          : null;
      if (mappedWorkout) {
        row.classList.add("is-tappable");
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "history-row";
        const right = document.createElement("span");
        right.className = "history-right";
        const chev = symbolIcon("i-chevron-right");
        chev.classList.add("row-chevron");
        right.append(meta, chev);
        btn.append(left, right);
        btn.onclick = () => {
          profileSheet.close();
          openMap(mappedWorkout);
        };
        row.append(btn);
      } else {
        row.append(left, meta);
      }
      return row;
    });
    $("workout-history-list").replaceChildren(...rows);
    $("workout-history-list").hidden = !rows.length;
    $("workout-history-empty").textContent = "Your finished workouts will appear here.";
    $("workout-history-empty").hidden = rows.length > 0;
  }

  // Connect → connecting → ✓ live reading. The trail is rebuilt only when its
  // state changes, so the check and the heartbeat don't restart on every update.
  function sourceTrail(el, state, bpm) {
    const key = state + ":" + (bpm || "");
    if (el.dataset.key === key) return;
    const was = el.dataset.key || "";
    el.dataset.key = key;
    el.className = "row-trail tabular source-status" + ({ connect: " is-action", connected: " is-connected", live: " is-live" }[state] || "");
    const check = () => {
      const dot = document.createElement("span");
      dot.className = "check-dot";
      dot.append(symbolIcon("i-check"));
      return dot;
    };
    if (state === "connecting") {
      const spin = document.createElement("i");
      spin.className = "spinner";
      el.replaceChildren(spin, document.createTextNode("Connecting…"));
    } else if (state === "live") {
      const heart = symbolIcon("i-heart");
      heart.classList.add("heart");
      heart.style.setProperty("--beat", (60 / bpm).toFixed(3) + "s");
      const value = document.createElement("span");
      value.className = "bpm";
      value.textContent = bpm + " bpm";
      el.replaceChildren(heart, value);
      if (!was.startsWith("live")) el.closest(".row")?.classList.add("is-flash");
    } else if (state === "connected") {
      el.replaceChildren(check(), document.createTextNode("Connected"));
    } else {
      el.textContent = state === "phone" ? "On iPhone" : "Connect";
    }
  }

  function renderSources(sensor) {
    const connected = sensor.monitorConnected;
    const connecting = !connected && hasSensors && /searching|connecting/i.test(sensor.deviceStatus || "");
    const state = !hasSensors ? "phone" : connected ? (liveHr ? "live" : "connected") : connecting ? "connecting" : "connect";
    const name = typeof sensor.deviceName === "string" && sensor.deviceName.trim() ? sensor.deviceName.trim().slice(0, 40) : "Heart-rate monitor";
    for (const id of ["profile-monitor-name", "onboarding-monitor-name"]) $(id).textContent = name;
    for (const id of ["profile-watch-status", "onboarding-monitor-status"]) sourceTrail($(id), state, liveHr);
    $("onboarding-monitor").disabled = Boolean(connected);
    if (connected && /Searching/.test($("sources-note").textContent)) $("sources-note").textContent = "";
    else if (!connected && sensor.deviceStatus && hasSensors && profileSheet.open) $("sources-note").textContent = sensor.deviceStatus;
  }

  function restoreTurns(data) {
    if (restored) return;
    restored = true;
    const coachId = preferredCoach || currentCoach().id;
    quietHome = true; // restored history replaces home without the exit animation
    for (const t of data.turns || []) {
      const answer = t.answer || {};
      if (answer.coachId && answer.coachId !== coachId) continue;
      if (t.at != null) {
        const at = typeof t.at === "number" ? t.at : Date.parse(t.at);
        if (Number.isFinite(at) && at < chatStartedAt) continue;
      }
      if (answer.turnId && displayedTurns.has(answer.turnId)) continue;
      if (answer.turnId) displayedTurns.add(answer.turnId);
      appendUser(t.message);
      appendCoachTurn(answer, true);
    }
    quietHome = false;
    scrollThread(true);
  }

  function renderRecorded(data, sensor) {
    if (!data) return;
    lastSensor = sensor;
    window.davidGradiumReady = data.gradium;
    const w = data.workout;
    if (w && lastSeenWorkout?.id === w.id && lastSeenWorkout.status !== "finished" && w.status === "finished") finishPending = w.id;
    lastSeenWorkout = w ? { id: w.id, status: w.status } : null;
    workout = w && w.status !== "finished" ? w : null;
    if (!workout || (liveResultFor && liveResultFor !== workout.id)) clearLiveResult();
    if (!latestPlanChart && data.planChart) latestPlanChart = data.planChart;
    restoreTurns(data);
    renderWorkoutHistory(data.workoutHistory);

    const hr = sensor.native ? sensor.latestHr : workout?.status === "active" && w.latestHr;
    liveHr = hr && Date.now() - hr.at < 15000 ? hr.value : null;
    if (liveHr && $("hr-chip").hidden) $("hr-chip").classList.add("is-new");
    $("hr-chip").hidden = !liveHr;
    $("bpm").textContent = liveHr || "";
    if (liveHr) $("hr-chip").style.setProperty("--beat", (60 / liveHr).toFixed(3) + "s");
    renderSources(sensor);

    plannedRoute = sensor.route || [];
    renderRunCard(w, sensor);
    renderLive(workout, sensor);
    renderWorkoutScene(workout);
    for (const button of thread.querySelectorAll(".plan-start")) button.hidden = Boolean(workout);

    // Full-screen map
    const shownMap = mapWorkout || workout;
    const ride = (shownMap || w)?.sport === "ride";
    $("map-title").textContent = shownMap ? (ride ? "Your ride" : "Your run") : "Where you are";
    const points = trackPoints(shownMap, sensor);
    const preview = !points.length && previewFix ? previewFix.coordinates : null;
    const gpsMessage = points.length || plannedRoute.length
      ? ""
      : preview
        ? ""
        : shownMap?.status === "active"
          ? (sensor.gpsStatus || previewStatus)
          : previewStatus;
    $("gps-status").textContent = gpsMessage;
    if (mapView.open) drawTrack(points, plannedRoute, preview);

    $("home-start").hidden = Boolean(workout);
    if (app.dataset.home !== "off") renderHomeSub();
    const week = (data.weekly || []).reduce((sum, d) => sum + (Number(d.km) || 0), 0);
    const weekAgo = Date.now() - 7 * 86400000;
    const weekCount = (data.workoutHistory || []).filter((entry) => {
      const ts = typeof entry.started === "number"
        ? entry.started
        : typeof entry.started === "string" && /^\d+$/.test(entry.started)
          ? Number(entry.started)
          : Date.parse(entry.started);
      return Number.isFinite(ts) && ts >= weekAgo;
    }).length;
    $("profile-week").textContent = week > 0
      ? week.toFixed(1) + " km this week"
      : weekCount > 0
        ? `${weekCount} ${weekCount === 1 ? "workout" : "workouts"} this week`
        : "No workouts this week";
    syncMode();
    syncControls();
  }

  window.addEventListener("resize", () => { if (mapView.open) records.render(); });
  setInterval(() => {
    if (!workout) return;
    renderLiveClock();
    renderWorkoutScene(workout);
    const card = runCards.get(workout.id);
    if (card && lastSensor) renderRunCard(workout, lastSensor);
    if (!$("workout-banner").hidden) syncMode();
  }, 1000);

  // ---------------------------------------------------------------- keyboard
  // iOS keeps the layout viewport when the keyboard opens and shrinks only the
  // visual one, so fit the full-bleed app to what is visible: the composer stays
  // above the keyboard and the chrome never scrolls away.
  const visual = window.visualViewport;
  const framed = matchMedia("(min-width: 501px) and (min-height: 600px)");
  if (visual) {
    const root = document.documentElement.style;
    const fitKeyboard = () => {
      const keyboard = !framed.matches && Math.abs(visual.scale - 1) < 0.01 && innerHeight - visual.height > 120;
      if (keyboard) {
        root.setProperty("--kb-h", Math.round(visual.height) + "px");
        root.setProperty("--kb-y", Math.round(visual.offsetTop) + "px");
      } else {
        root.removeProperty("--kb-h");
        root.removeProperty("--kb-y");
      }
    };
    visual.addEventListener("resize", fitKeyboard);
    visual.addEventListener("scroll", fitKeyboard);
  }

  // ---------------------------------------------------------------- init
  // The launch-video recording mode (public/demo.js, inert without ?demo=)
  // drives these same functions with a script instead of a microphone.
  window.davidDemo?.attach?.({
    app, thread, records, player, voiceOptions,
    appendUser, appendCoachLine, appendToolRow, appendChartCard, showThinking, setWords,
    setMode, syncMode, renderFinish, applyCoach, chooseCoach, openPicker, closePicker,
    scrollPickerTo, updatePickerInfo, openCreate, setCreateStep, showReveal, openProfile,
    playClip, stopClip, clipFor, playReaction, setAmplitude, showHome, countUpStats, renderVoiceFigure, renderLiveFigure,
    showLiveResult, clearLiveResult,
    get coaches() { return coaches; },
    set coaches(list) { coaches = orderCoaches(list); },
    currentCoach,
  });
  applyCoach();
  syncControls();
  loadCoaches();
  maybeOnboard();
  records.refresh().catch((error) => {
    if (!records.data) $("workout-history-empty").textContent = "Couldn’t load your workouts.";
    showError(error.message);
  }).finally(settleHome);
  // A slow network never leaves the screen blank: home appears after a beat.
  setTimeout(settleHome, 1200);
})();
