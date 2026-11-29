// DAVID Running Coach — V2 Editorial Minimal Frontend Controller (zero dependencies)
// Aligns strictly with @backend API contract (#12), @characters welcome entrance (#20),
// and @designer Paper Pro V2 spec (#21, #22).

(() => {
  const $ = (id) => document.getElementById(id);

  function coachSubtitle(coach) {
    return coach.custom ? coach.tagline || coach.role || "Custom coach" : coach.role;
  }

  // Fallback defaults in case /api/coaches is still loading
  const FALLBACK_COACHES = [
    {
      id: "david",
      name: "David",
      role: "The straight talker",
      tagline: "Drop your shoulders. Yep, both of them.",
      cue: "An easy run sounds good today.",
      hue: 18,
      accent: "#EA4B0A",
      voiceStyle: "warm-direct",
      voiceId: "POBHtemksfWQbng0",
      face: "assets/coaches/david-face.png",
      figure: "assets/coaches/david-figure.png",
      reactions: {
        welcome: "assets/coaches/david-welcome.mp4",
        welcomePoster: "assets/coaches/david-welcome-end.png",
        celebrate: "assets/coaches/david-celebrate.mp4",
        listen: "assets/coaches/david-listen.mp4",
        callout: "assets/coaches/david-callout.mp4",
        thinking: "assets/coaches/david-thinking.mp4",
      },
      custom: false,
    },
    {
      id: "gavid",
      name: "Gavid Doggins",
      role: "Stay hard",
      tagline: "Stay hard. Zero excuses.",
      cue: "Who's gonna carry the boats? You are. Shoes on.",
      hue: 24,
      accent: "#0A0A0A",
      voiceStyle: "hype-sarge",
      voiceId: "_6Aslh2DxfmnRLmP",
      face: "assets/coaches/gavid-face.png",
      figure: "assets/coaches/gavid-figure.png",
      reactions: {},
      custom: false,
    },
    {
      id: "nia",
      name: "Nia",
      role: "Your competitive friend",
      tagline: "Race you to the next lamppost. Loser picks the playlist.",
      cue: "Lace up—let’s build some rhythm today.",
      hue: 221,
      accent: "#2563EB",
      voiceStyle: "energetic-upbeat",
      voiceId: "NbpkqMVS3CJeq2j8",
      face: "assets/coaches/nia-face.png",
      figure: "assets/coaches/nia-figure.png",
      reactions: {},
      custom: false,
    },
    {
      id: "luca",
      name: "Luca",
      role: "The laid-back trail guide",
      tagline: "Still got enough breath to gossip? Perfect pace.",
      cue: "Breathe easy and let the miles come to you.",
      hue: 118,
      accent: "#4F774B",
      voiceStyle: "calm-steady",
      voiceId: "dME3IWyZBvmh1n1q",
      face: "assets/coaches/luca-face.png",
      figure: "assets/coaches/luca-figure.png",
      reactions: {},
      custom: false,
    },
    {
      id: "mei",
      name: "Mei",
      role: "The splits nerd",
      tagline: "Five seconds fast. Yes, I counted.",
      cue: "Let’s check the numbers and dial in your effort.",
      hue: 6,
      accent: "#D93829",
      voiceStyle: "crisp-analytical",
      voiceId: "MsHBgVs7A2gIyIaY",
      face: "assets/coaches/mei-face.png",
      figure: "assets/coaches/mei-figure.png",
      reactions: {},
      custom: false,
    },
  ];

  const FALLBACK_VOICE_STYLES = [
    {
      id: "warm-direct",
      label: "Warm & direct",
      description: "Natural cadence · Grounded tone",
      voiceId: "POBHtemksfWQbng0",
      voiceName: "Garrett",
      defaultSample:
        "Easy rhythm today. Let your shoulders drop and settle in.",
    },
    {
      id: "energetic-upbeat",
      label: "Energetic & bright",
      description: "Upbeat momentum · Crisp cues",
      voiceId: "NbpkqMVS3CJeq2j8",
      voiceName: "Zoey",
      defaultSample:
        "You've got great legs today! Let's build into a smooth negative split.",
    },
    {
      id: "calm-steady",
      label: "Calm & grounded",
      description: "Steady breathing · Trail pace",
      voiceId: "dME3IWyZBvmh1n1q",
      voiceName: "Toby",
      defaultSample:
        "Breathe easy. Keep the effort conversational and enjoy the miles.",
    },
    {
      id: "crisp-analytical",
      label: "Crisp & analytical",
      description: "Clear pacing · Heart-rate insight",
      voiceId: "MsHBgVs7A2gIyIaY",
      voiceName: "Tamsin",
      defaultSample:
        "Your heart rate is running eight beats above baseline. Trim ten seconds per kilometer.",
    },
    {
      id: "hype-sarge",
      label: "High-energy motivator",
      description: "Punchy · Locked-in race-day drive",
      voiceId: "_6Aslh2DxfmnRLmP",
      voiceName: "Russell",
      defaultSample: "Eyes up, drive the arms! You are stronger than the last kilometer.",
    },
  ];

  // App state

  let coaches = [...FALLBACK_COACHES];
  let voiceStyles = [...FALLBACK_VOICE_STYLES];
  let preferredCoach = localStorage.getItem("david-selected-coach");
  let selectedIndex = Math.max(0, coaches.findIndex(c => c.id === preferredCoach));
  let voiceState = "off"; // off | connecting | listen | reply
  let openingVoice = null;
  let runnerSpeaking = false;
  let sending = false;
  let muted = localStorage.getItem("david-spoken-replies") === "off";
  let chatGeneration = 0;
  let chatStartedAt = Date.now();
  let minutes = 30;
  let workout = null;

  let liveHr = null;
  let activePreviewKey = null;
  let selectedVibe = "Warm & direct";
  let selectedStyleId = "warm-direct";
  let createReturnTarget = "picker"; // "profile" | "picker"
  let welcomeState = { coachId: null, status: "idle" }; // "idle" | "playing" | "ended"

  // DOM references
  const appEl = $("app");
  const viewHome = $("view-home");
  const viewSession = $("view-session");
  const homeWelcomeVideo = $("home-welcome-video");
  const homeFigure = $("home-figure");
  const voiceButton = $("voice-button");
  let sessionHasPlanUpdate = false;
  let pinnedChartKey = null;
  let pinnedChart = null;
  const figureSlot = $("figure-slot");
  const figureButton = $("name-picker");
  const intro = $("chat-intro");
  const cornerFigure = $("corner-figure");
  const cornerVideo = $("corner-video");
  const profileSheet = $("sheet-profile");
  const pickerSheet = $("sheet-picker");
  const createSheet = $("sheet-create");
  const hrTrigger = $("hr-trigger");
  const hrPopover = $("hr-popover");

  const prefersReducedMotion = () =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Bundled David clips ship with true alpha (see design/matting/matte-videos.sh):
  // HEVC-with-alpha .mov for Safari / iOS WebKit, VP9-with-alpha .webm elsewhere.
  // Runtime-generated custom clips have no alpha variant and keep their .mp4.
  const isAppleWebKit =
    /AppleWebKit/.test(navigator.userAgent) &&
    !/Chrome|Chromium|CriOS|Edg|Android/.test(navigator.userAgent);
  function alphaClip(path) {
    if (!path || !/^assets\/coaches\/david-[a-z]+\.mp4$/.test(path))
      return path;
    const base = path.slice(0, -4);
    const probe = document.createElement("video");
    if (isAppleWebKit && probe.canPlayType('video/mp4; codecs="hvc1"'))
      return `${base}.mov`;
    if (!isAppleWebKit && probe.canPlayType('video/webm; codecs="vp9"'))
      return `${base}.webm`;
    return path;
  }

  const SAFE_ASSET_RE =
    /^assets\/[a-zA-Z0-9/_-]+\.(?:png|jpe?g|webp|mp4|webm|mov)$/i;
  const SAFE_DATA_IMAGE_RE =
    /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
  const SAFE_HEX_COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;

  function safeMediaUrl(url, fallback = "assets/coaches/david-figure.png") {
    if (typeof url !== "string") return fallback;
    const trimmed = url.trim();
    if (!trimmed || trimmed.includes("..")) return fallback;
    if (/^\/api\/coaches\?portrait=[a-z0-9-]+$/.test(trimmed) || SAFE_ASSET_RE.test(trimmed) || SAFE_DATA_IMAGE_RE.test(trimmed)) {
      return trimmed;
    }
    return fallback;
  }

  function safeHexAccent(color, fallback = "#EA4B0A") {
    return typeof color === "string" && SAFE_HEX_COLOR_RE.test(color.trim())
      ? color.trim()
      : fallback;
  }

  function currentCoach() {
    return coaches[selectedIndex] || coaches[0];
  }

  function showError(message) {
    $("coach-error").textContent = message || "";
    const dialog = document.querySelector("dialog[open]");
    if (dialog && message) {
      let alert = dialog.querySelector(".playback-error");
      if (!alert) {
        alert = document.createElement("p");
        alert.className = "coach-error playback-error";
        alert.setAttribute("role", "alert");
        dialog.querySelector("header")?.after(alert);
      }
      alert.textContent = message;
    } else if (!message) {
      document.querySelectorAll(".playback-error").forEach(el => el.remove());
    }
  }

  function setAmplitude(level) {
    const clamped = Math.max(0, Math.min(1, Number(level) || 0));
    const val = clamped.toFixed(3);
    figureButton.style.setProperty("--voice-level", val);
  }

  // The figure and the light beneath it share the voice level.
  const player = createVoicePlayer({
    onAmplitude: setAmplitude,
    onError: showError,
    onSpeakingChange(isSpeaking) {
      figureButton.classList.toggle("is-speaking", isSpeaking);
      syncConversationMotion();
      if (!isSpeaking) {
        clearPreviewPlayingState();
      }
    },
  });

  const nativeVoice = window.webkit?.messageHandlers?.liveVoice;
  const displayedTurns = new Set();
  const voiceOptions = {
    coach: () => currentCoach().id,
    sport: () => workout?.sport || "run",
    chatStartedAt: () => chatStartedAt,
    onSavedTurn: showSavedTurn,
    player,
    onTurn: sendTurn,
    onError: showError,
    onAmplitude: setAmplitude,
    onUserSpeech() {
      runnerSpeaking = true;
      syncConversationMotion();
    },
    onState(nextState) {
      if (nextState !== voiceState || nextState === "off") runnerSpeaking = false;
      voiceState = nextState;
      const isLive = voiceState !== "off";
      const label = isLive ? "End live voice session" : "Start live voice session";
      voiceButton.setAttribute("aria-pressed", String(isLive));
      voiceButton.setAttribute("aria-label", label);
      figureButton.classList.toggle("is-live", isLive);
      voiceButton.title = label;
      if (nativeVoice) {
        if (nextState === "reply" && !$("thinking-indicator")) showThinkingIndicator();
        else if (nextState !== "reply") $("thinking-indicator")?.remove();
      }
      figureButton.dataset.voice = nextState;
      syncConversationMotion();
      $("status").textContent =
        {
          off: "Voice off",
          connecting: "Connecting microphone",
          listen: "Listening",
          reply: "Preparing reply",
          speaking: "Speaking",
        }[voiceState] || "";
      syncControls();
    },
  };
  const voice = nativeVoice ? nativeVoiceSession(nativeVoice, voiceOptions) : voiceSession(voiceOptions);

  function showSavedTurn(message, turn, id = turn.turnId) {
    if (id && displayedTurns.has(id)) return;
    if (id) displayedTurns.add(id);
    appendUserBubble(message);
    appendCoachTurn(turn);
    if (turn.startedWorkout) openStartedWorkout();
    if (turn.planMinutes && !workout) {
      minutes = turn.planMinutes;
      updatePlanCopy();
    }
    if (turn.reactionClip && turn.coachId === currentCoach().id) playReactionClip(turn.reactionClip, turn.reaction);
  }

  function syncControls() {
    const isLive = voiceState !== "off";
    $("send-btn").disabled = sending || isLive;
    $("message").disabled = isLive;
    $("message").hidden = isLive;
    const caption = $("voice-caption");
    caption.hidden = !isLive;
    caption.textContent = {connecting: "Connecting…", listen: "Listening", reply: "Preparing reply…", speaking: currentCoach().name + " is speaking"}[voiceState] || "";
    voiceButton.disabled = sending && !isLive;
    $("send-btn").hidden = isLive || !$("message").value.trim();
    $("composer").classList.toggle("has-draft", !isLive && !!$("message").value.trim());
    document.querySelectorAll(".prompt-pill").forEach((btn) => {
      btn.disabled = sending || isLive;
    });
  }

  // =========================================================================
  // HOME WELCOME ENTRANCE MEDIA (SEAMLESS UNBOXED VIDEO -> SETTLED STILL)
  // =========================================================================
  function syncHomeHeroMedia(coach, { replay = false } = {}) {
    if (coachMotion.has(coach.id)) {
      welcomeState = { coachId: coach.id, status: "idle" };
      homeWelcomeVideo.pause();
      homeWelcomeVideo.hidden = true;
      homeFigure.hidden = false;
      homeFigure.src = "assets/coaches/motion/" + coach.id + "/poster.webp";
      homeFigure.alt = coach.name + " running coach";
      return;
    }
    const welcomeClip = safeMediaUrl(coach.reactions?.welcome, "");
    const welcomePoster = safeMediaUrl(
      coach.reactions?.welcomePoster || coach.figure || coach.face,
      "assets/coaches/david-figure.png",
    );

    if (welcomeClip && !prefersReducedMotion()) {
      // Do not interrupt an actively playing welcome entrance (e.g. when /api/coaches hydrates right after init)
      if (
        !replay &&
        welcomeState.coachId === coach.id &&
        welcomeState.status === "playing"
      ) {
        return;
      }

      if (
        !replay &&
        welcomeState.coachId === coach.id &&
        welcomeState.status === "ended"
      ) {
        homeWelcomeVideo.pause();
        homeWelcomeVideo.hidden = true;
        homeFigure.src = welcomePoster;
        homeFigure.classList.remove("home-hero-still");
        homeFigure.alt = `${coach.name} running coach`;
        homeFigure.hidden = false;
        return;
      }

      homeFigure.hidden = true;
      homeWelcomeVideo.hidden = false;
      homeWelcomeVideo.poster = welcomePoster;
      const welcomeSrc = safeMediaUrl(alphaClip(welcomeClip), "");
      if (welcomeSrc && homeWelcomeVideo.getAttribute("src") !== welcomeSrc) {
        homeWelcomeVideo.src = welcomeSrc;
      }
      homeWelcomeVideo.currentTime = 0;
      welcomeState = { coachId: coach.id, status: "playing" };

      const showSettledStill = () => {
        if (welcomeState.coachId !== coach.id) return;
        welcomeState = { coachId: coach.id, status: "ended" };
        homeWelcomeVideo.hidden = true;
        homeFigure.src = welcomePoster;
        homeFigure.classList.remove("home-hero-still");
        homeFigure.alt = `${coach.name} running coach`;
        homeFigure.hidden = false;
      };

      homeWelcomeVideo.onended = showSettledStill;
      homeWelcomeVideo.onerror = showSettledStill;
      homeWelcomeVideo.play().catch(showSettledStill);
    } else {
      welcomeState = { coachId: coach.id, status: "idle" };
      homeWelcomeVideo.pause();
      homeWelcomeVideo.hidden = true;
      homeFigure.src = welcomeClip
        ? welcomePoster
        : safeMediaUrl(coach.figure || coach.face);
      homeFigure.classList.toggle("home-hero-still", !welcomeClip);
      homeFigure.alt = `${coach.name} running coach`;
      homeFigure.hidden = false;
    }
  }

  // =========================================================================
  // VIEW SWITCHING (HOME <-> LIVE SESSION & CHAT <-> MAP)
  // =========================================================================
  function showView(view) {
    const isHome = view === "home";
    appEl.dataset.view = view;
    viewHome.hidden = !isHome;
    viewSession.hidden = isHome;
    syncConversationMotion();
    if (isHome) {
      cancelOpeningVoice();
      voice.stop();
      player.stop();
      setMonitorMenu(false);
    }
  }

  function showTab(tab) {
    if (tab === "map") {
      clearReactionVideo();
      setMonitorMenu(false);
    }
    const isChat = tab === "chat";
    const isMap = tab === "map";
    $("chat").hidden = !isChat;
    $("map").hidden = !isMap;
    $("history-panel").hidden = tab !== "history";
    const composer = $("composer");
    if (isMap) $("map-coach").append(composer);
    else $("coach-error").after(composer);
    composer.hidden = tab === "history";
    composer.classList.toggle("map-mode", isMap);
    const figureHost = isMap ? composer : figureSlot;
    if (figureButton.parentElement !== figureHost) figureHost.prepend(figureButton);
    syncConversationMotion();
    for (const [id, selected] of [["tab-chat", isChat], ["tab-map", isMap], ["history-open", tab === "history"]]) {
      if (selected) $(id).setAttribute("aria-current", "page");
      else $(id).removeAttribute("aria-current");
    }
    if (isMap) {
      previewLocation();
      records.render();
    }
  }

  // =========================================================================
  // TELEMETRY & LIVE HR DEMO SLIDER
  // =========================================================================
  function setMonitorMenu(open) {
    hrPopover.hidden = !open;
    hrTrigger.setAttribute("aria-expanded", String(open));
  }
  hrTrigger.onclick = () => setMonitorMenu(hrPopover.hidden);
  const sensorBuildHint = "On your iPhone, open TestFlight → David Run Coach. Install build 2 or later, then tap Open to pair your monitor.";
  const hasSensors = Boolean(window.webkit?.messageHandlers?.sensors);
  if (!hasSensors) {
    $("pair-hr").hidden = true;
    $("sensor-status").textContent = sensorBuildHint;
  }
  $("pair-hr").onclick = () => pairMonitor();
  async function pairMonitor() {
    const status = $("sensor-status");
    if (!window.webkit?.messageHandlers?.sensors) {
      status.textContent = sensorBuildHint;
      return;
    }
    try {
      if (!records.data) await records.refresh();
      status.textContent = "Searching for heart rate monitors…";
      records.post("pair");
    } catch {
      status.textContent = "Could not load your session. Check your connection and try again.";
    }
  }

  // =========================================================================
  // COACH SELECTION, PROFILE SYNC & ROSTER RENDERING
  // =========================================================================
  function syncConversationMotion() {
    const home = !viewHome.hidden;
    const visible = !document.hidden && (home || $("history-panel").hidden);
    const id = currentCoach().id;
    const host = home ? $("home-character") : $("corner-coach");
    const idle = home ? $("home-motion") : $("conversation-motion");
    if (coachMotion.has(id)) host.dataset.coachMotion = id;
    else delete host.dataset.coachMotion;
    coachMotion.show(id, visible ? host : null, visible ? idle : null, prefersReducedMotion());
    coachMotion.engage(visible && !home && (runnerSpeaking || voiceState === "reply" || figureButton.classList.contains("is-speaking")));
  }
  document.addEventListener("visibilitychange", syncConversationMotion);
  matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", syncConversationMotion);

  function clearReactionVideo() {
    cornerVideo.pause();
    cornerVideo.hidden = true;
    cornerVideo.removeAttribute("src");
  }

  function playReactionClip(clipPath, reactionName) {
    if (coachMotion.has(currentCoach().id)) {
      coachMotion.cue(reactionName);
      return;
    }
    const safeClip = safeMediaUrl(alphaClip(clipPath), "");
    if (!safeClip || prefersReducedMotion()) return;
    cornerVideo.src = safeClip;
    cornerVideo.currentTime = 0;
    cornerVideo.hidden = false;
    cornerVideo.setAttribute(
      "aria-label",
      `${currentCoach().name} ${reactionName || "reaction"} animation`,
    );
    cornerVideo.play().catch(clearReactionVideo);
  }

  cornerVideo.onended = clearReactionVideo;
  cornerVideo.onerror = clearReactionVideo;

  function updatePlanCopy() {
    $("home-subcopy").textContent = `Easy ${minutes} min when you’re ready.`;
    $("map-plan-minutes").textContent = `${minutes} min planned`;
  }

  function selectCoach(
    index,
    { previewReveal = false, replayWelcome = false } = {},
  ) {
    clearReactionVideo();
    selectedIndex = Math.max(0, Math.min(index, coaches.length - 1));
    const c = currentCoach();
    if (previewReveal) {
      preferredCoach = c.id;
      localStorage.setItem("david-selected-coach", c.id);
    }
    showError("");

    const hue = Number.isFinite(c.hue)
      ? Math.max(0, Math.min(360, Math.round(c.hue)))
      : 18;
    const accent = safeHexAccent(c.accent, "#EA4B0A");
    appEl.style.setProperty("--coach-h", String(hue));
    appEl.style.setProperty("--coach-accent", accent);

    // Home open canvas hero sync
    syncHomeHeroMedia(c, { replay: replayWelcome });

    const faceUrl = safeMediaUrl(
      c.face || c.figure,
      "assets/coaches/david-face.png",
    );

    // Profile sheet sync
    $("profile-coach-avatar").src = faceUrl;
    $("profile-coach-name").textContent = c.name;
    $("profile-coach-role").textContent = coachSubtitle(c);
    // Live session sync
    $("name").textContent = c.name;
    for (const button of [figureButton, $("home-character")]) button.setAttribute("aria-label", "Greet " + c.name);
    $("message").placeholder = `Message ${c.name}...`;
    cornerFigure.src = coachMotion.has(c.id) ? "assets/coaches/motion/" + c.id + "/poster.webp" : safeMediaUrl(c.figure || c.face, "assets/coaches/david-figure.png");
    cornerFigure.classList.toggle("bundled-figure", /^assets\/coaches\/(?:david|nia|luca|mei)-figure\.png$/.test(c.figure));
    syncConversationMotion();
    cornerFigure.alt = `${c.name} coach character`;

    [...$("roster").children].forEach((card, k) => {
      card.querySelector(".choose-character").setAttribute("aria-pressed", String(k === selectedIndex));
    });

    if (previewReveal) {
      $("status").textContent = `${c.name} selected`;
    }
  }

  // =========================================================================
  // GRADIUM VOICE PREVIEW BUTTONS (DOM-ONLY)
  // =========================================================================
  function createEqBars() {
    const wrap = document.createElement("span");
    wrap.className = "eq-bars";
    wrap.setAttribute("aria-hidden", "true");
    wrap.append(
      document.createElement("span"),
      document.createElement("span"),
      document.createElement("span"),
    );
    return wrap;
  }

  function setPreviewButtonIdle(btn, label = "Preview") {
    const icon = document.createElement("span");
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = "▶";
    btn.replaceChildren(icon, document.createTextNode(` ${label}`));
  }

  function setPreviewButtonPlaying(btn, label = "Playing") {
    const text = document.createElement("span");
    text.textContent = label;
    btn.replaceChildren(createEqBars(), text);
  }

  function createCheckIcon() {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 14 14");
    svg.setAttribute("fill", "none");
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", "M3 7.25L5.75 10L11 4.5");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "2");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    svg.append(path);
    return svg;
  }

  function clearPreviewPlayingState() {
    activePreviewKey = null;
    $("picker-preview-status").textContent = "";
    for (const video of $("roster").querySelectorAll("video")) { video.pause(); video.hidden = true; }
    document
      .querySelectorAll(".voice-preview-btn.is-playing")
      .forEach((btn) => {
        btn.classList.remove("is-playing");
        setPreviewButtonIdle(btn, "Hear voice");
      });
    document
      .querySelectorAll(".style-preview-btn.is-playing")
      .forEach((btn) => {
        btn.classList.remove("is-playing");
        setPreviewButtonIdle(btn, "Preview");
      });

  }

  async function toggleVoicePreview({
    video,
    key,
    button,
    playingLabel,
    idleLabel = "Preview",
    payload,
  }) {
    player.unlock();
    if (activePreviewKey === key) {
      player.stop();
      clearPreviewPlayingState();
      return;
    }
    player.stop();
    clearPreviewPlayingState();
    activePreviewKey = key;
    button.classList.add("is-playing");
    if (video && !prefersReducedMotion()) {
      video.hidden = false;
      video.currentTime = 0;
      video.play().catch(() => { video.hidden = true; });
    }
    setPreviewButtonPlaying(button, playingLabel);
    showError("");
    const result = await player.speak(payload);
    if (result?.source === "unavailable" && pickerSheet.open) {
      $("picker-preview-status").textContent = "Voice preview unavailable. Tap to retry.";
    }
    if (activePreviewKey === key) {
      if (video) { video.pause(); video.hidden = true; }
      button.classList.remove("is-playing");
      setPreviewButtonIdle(button, idleLabel);
      activePreviewKey = null;
    }
  }

  function renderRoster() {
    const rosterEl = $("roster");
    rosterEl.replaceChildren();

    coaches.forEach((c, idx) => {
      const card = document.createElement("div");
      card.className = "coach-card";
      const choose = document.createElement("button");
      choose.type = "button";
      choose.className = "choose-character";
      choose.setAttribute("aria-label", "Choose " + c.name);
      choose.setAttribute("aria-pressed", String(idx === selectedIndex));

      const check = document.createElement("span");
      check.className = "coach-card-check";
      check.setAttribute("aria-hidden", "true");
      check.append(createCheckIcon());

      const portraitWrap = document.createElement("div");
      portraitWrap.className = "coach-card-portrait";
      const img = document.createElement("img");
      img.src = safeMediaUrl(
        c.figure || c.face,
        "assets/coaches/david-figure.png",
      );
      img.alt = `${c.name} vinyl figure`;
      img.loading = "lazy";
      portraitWrap.append(img);
      let video;
      if (coachMotion.has(c.id)) {
        img.dataset.motionCoach = c.id;
        img.src = "assets/coaches/motion/" + c.id + "/poster.webp";
      } else if (c.reactions?.welcome) {
        video = document.createElement("video");
        video.src = safeMediaUrl(alphaClip(c.reactions.welcome), "");
        video.preload = "none";
        video.playsInline = true;
        video.muted = true;
        video.hidden = true;
        video.onended = video.onerror = () => { video.hidden = true; };
        portraitWrap.append(video);
      }

      const body = document.createElement("div");
      body.className = "coach-card-body";

      const meta = document.createElement("div");
      meta.className = "coach-card-meta";

      const nameEl = document.createElement("h3");
      nameEl.className = "coach-card-name";
      nameEl.textContent = c.name;

      const tagEl = document.createElement("p");
      tagEl.className = "coach-card-tagline";
      tagEl.textContent = coachSubtitle(c);

      meta.append(nameEl, tagEl);
      if (!c.custom && c.tagline) {
        const quote = document.createElement("p");
        quote.className = "coach-card-quote";
        quote.textContent = "“" + c.tagline + "”";
        meta.append(quote);
      }

      const previewBtn = document.createElement("button");
      previewBtn.type = "button";
      previewBtn.className = "voice-preview-btn";
      setPreviewButtonIdle(previewBtn, "Hear voice");
      previewBtn.setAttribute(
        "aria-label",
        `Preview ${c.name}'s voice`,
      );
      previewBtn.onclick = (e) => {
        e.stopPropagation();
        toggleVoicePreview({
          key: `coach:${c.id}`,
          video,
          button: previewBtn,
          playingLabel: "Playing",
          idleLabel: "Hear voice",
          payload: {
            previewAsset: FALLBACK_COACHES.some(preset => preset.id === c.id) ? "assets/coaches/" + c.id + "-preview.mp3?v=2" : undefined,
            coach: c.id,
            voiceId: c.voiceId,
            style: c.voiceStyle,
            text:
              c.cue || `Hey, I'm ${c.name}. Let's get a great run in today.`,
          },
        });
      };

      const activateCard = () => {
        player.stop();
        clearPreviewPlayingState();
        pickerSheet.close();
        selectCoach(idx, { previewReveal: true });
      };

      choose.onclick = activateCard;
      choose.append(check, portraitWrap, meta);
      body.append(previewBtn);
      card.append(choose, body);
      rosterEl.append(card);
    });
    syncPickerMotion();
  }

  function renderVoiceStyles() {
    const list = $("voice-style-list");
    list.replaceChildren();

    const stylesToShow = voiceStyles.slice(0, 6);
    if (
      !stylesToShow.some((s) => s.id === selectedStyleId) &&
      stylesToShow[0]
    ) {
      selectedStyleId = stylesToShow[0].id;
    }

    stylesToShow.forEach((style) => {
      const row = document.createElement("div");
      row.className = "voice-style-row";
      row.setAttribute("role", "radio");
      row.setAttribute("tabindex", "0");
      row.setAttribute("aria-checked", String(style.id === selectedStyleId));

      const info = document.createElement("div");
      info.className = "voice-style-info";
      const label = document.createElement("span");
      label.className = "voice-style-label";
      label.textContent = style.label;
      const desc = document.createElement("span");
      desc.className = "voice-style-desc";
      desc.textContent = style.description || style.voiceName || "";
      info.append(label, desc);

      const previewBtn = document.createElement("button");
      previewBtn.type = "button";
      previewBtn.className = "style-preview-btn";
      setPreviewButtonIdle(previewBtn, "Preview");
      previewBtn.setAttribute("aria-label", `Preview ${style.label} voice`);
      previewBtn.onclick = (e) => {
        e.stopPropagation();
        toggleVoicePreview({
          key: `style:${style.id}`,
          button: previewBtn,
          playingLabel: "Playing",
          idleLabel: "Preview",
          payload: {
            voiceId: style.voiceId,
            style: style.id,
            text:
              style.defaultSample ||
              "Easy rhythm today. Let your shoulders drop and settle in.",
          },
        });
      };

      const selectStyle = () => {
        selectedStyleId = style.id;
        [...list.children].forEach((el, k) => {
          el.setAttribute(
            "aria-checked",
            String(stylesToShow[k].id === selectedStyleId),
          );
        });
      };

      row.onclick = selectStyle;
      row.onkeydown = (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          selectStyle();
        }
      };

      row.append(info, previewBtn);
      list.append(row);
    });
  }

  async function loadCoaches() {
    try {
      const res = await fetch("/api/coaches");
      if (!res.ok) throw new Error("Failed to load coaches");
      const data = await res.json();
      if (Array.isArray(data.coaches) && data.coaches.length > 0) {
        const previousId = preferredCoach || currentCoach()?.id || "david";
        coaches = data.coaches;
        const found = coaches.findIndex((c) => c.id === previousId);
        selectedIndex = found >= 0 ? found : 0;
      }
      if (Array.isArray(data.voiceStyles) && data.voiceStyles.length > 0) {
        voiceStyles = data.voiceStyles;
      }
    } catch {
      // Keep fallback roster so UI is always immediately usable
    }
    renderRoster();
    renderVoiceStyles();
    selectCoach(selectedIndex, { previewReveal: false });
  }

  // =========================================================================
  // SAFE INLINE F13 ESPRESSO SVG CHART RENDERING (STRICT ALLOWLIST)
  // =========================================================================
  const ALLOWED_SVG_TAGS = new Set([
    "svg",
    "g",
    "defs",
    "lineargradient",
    "radialgradient",
    "stop",
    "clippath",
    "path",
    "line",
    "polyline",
    "polygon",
    "rect",
    "circle",
    "ellipse",
    "text",
    "tspan",
    "title",
    "desc",
  ]);
  const BLOCKED_SVG_ATTRS = new Set([
    "style",
    "href",
    "xlink:href",
    "src",
    "xmlns:xlink",
  ]);
  const DANGEROUS_SVG_VAL_RE =
    /(?:javascript:|vbscript:|data:|expression\s*\(|@import)/i;
  const SAFE_LOCAL_URL_RE = /^url\(#[-A-Za-z0-9_]+\)$/i;

  function mountSafeSvg(container, rawSvg) {
    if (
      typeof rawSvg !== "string" ||
      rawSvg.length > 200_000 ||
      !rawSvg.includes("<svg")
    ) {
      return false;
    }
    try {
      const doc = new DOMParser().parseFromString(rawSvg, "image/svg+xml");
      const parsedSvg = doc.documentElement;
      if (
        !parsedSvg ||
        parsedSvg.tagName.toLowerCase() !== "svg" ||
        doc.querySelector("parsererror")
      ) {
        return false;
      }

      // Remove any disallowed elements before attribute scrubbing
      for (const node of [...parsedSvg.querySelectorAll("*")]) {
        if (!ALLOWED_SVG_TAGS.has(node.tagName.toLowerCase())) {
          node.remove();
        }
      }

      // Scrub attributes on root <svg> AND all surviving descendants
      for (const el of [parsedSvg, ...parsedSvg.querySelectorAll("*")]) {
        for (const attr of [...el.attributes]) {
          const name = attr.name.toLowerCase();
          const val = attr.value.trim();
          const isBlockedAttr =
            name.startsWith("on") || BLOCKED_SVG_ATTRS.has(name);
          const hasUnsafeUrl =
            /url\s*\(/i.test(val) && !SAFE_LOCAL_URL_RE.test(val);
          if (isBlockedAttr || DANGEROUS_SVG_VAL_RE.test(val) || hasUnsafeUrl) {
            el.removeAttribute(attr.name);
          }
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

  function freshChat() {
    showError("");
    clearReactionVideo();
    chatGeneration++;
    chatStartedAt = Date.now();
    sessionHasPlanUpdate = false;
    pinChart(records.data?.planChart);
    intro.hidden = false;
    $("messages").replaceChildren(intro, figureSlot);
    $("summary").hidden = true;
    $("message").value = "";
    syncControls();
    updateStarters();
  }

  function updateStarters() {
    const pills = $("prompt-pills");
    const welcome = $("initial-dialogue");
    if (intro.hidden) { pills.hidden = true; return; }
    const paused = workout?.status === "paused";
    welcome.textContent = workout
      ? (paused ? "Taking a breather. How did that feel?" : "How’s the effort feeling?")
      : "What are we doing today?";
    const prompts = workout
      ? [paused ? "Review the workout so far" : "How’s my pace?", liveHr ? "Check my heart rate" : "How far have I gone?"]
      : ["Plan a run", "Plan a ride"];
    if (!$("summary").hidden) {
      welcome.textContent = "How did that workout feel?";
      prompts.splice(0, 2, "Review my workout", "Plan my next session");
    }
    pills.hidden = false;
    [...pills.children].forEach((button, i) => {
      if (button.textContent !== prompts[i]) button.textContent = prompts[i];
    });
  }

  function showHistory(conversation) {
    $("history-workouts").setAttribute("aria-pressed", String(!conversation));
    $("history-conversation").setAttribute("aria-pressed", String(conversation));
    $("workout-history").hidden = conversation;
    const panel = $("conversation-history");
    panel.hidden = !conversation;
    if (conversation) panel.scrollTop = panel.scrollHeight;
  }

  function addHistory(text, speaker, isUser = false) {
    const entry = document.createElement("p");
    entry.className = isUser ? "history-user" : "history-coach";
    const name = document.createElement("strong");
    name.textContent = speaker;
    entry.append(name, document.createTextNode(text));
    const panel = $("conversation-history");
    const following = panel.scrollHeight - panel.scrollTop - panel.clientHeight < 30;
    $("history-feed").append(entry);
    $("history-empty").hidden = true;
    if (!$("history-panel").hidden && !panel.hidden && following) panel.scrollTop = panel.scrollHeight;
  }

  function appendUserBubble(text) {
    addHistory(text, "You", true);
  }

  function appendCoachTurn(turn, restoring = false) {
    $("thinking-indicator")?.remove();
    addHistory(turn.reply, turn.coachName || currentCoach().name);
    intro.hidden = true;
    $("messages").querySelector(".coach-turn")?.remove();
    const wrap = document.createElement("div");
    wrap.className = "coach-turn";

    const p = document.createElement("p");
    p.className = "coach-reply-text";
    p.textContent = turn.reply;
    wrap.append(p);

    if (turn.routeRequested && window.webkit?.messageHandlers?.sensors) {
      const route = document.createElement("button");
      route.className = "subaction";
      route.textContent = "Choose destination on map";
      route.onclick = () => $("open-map").click();
      wrap.append(route);
    }
    if (!restoring && Object.hasOwn(turn, "nextScene")) records.refresh().catch(() => {});
    if (!restoring && turn.workoutScene && workout?.id === turn.workoutScene.workoutId) {
      workout.scene = turn.workoutScene;
      renderWorkoutScene(workout);
      records.refresh().catch(() => {});
    }
    if (turn.chart || turn.planMinutes) {
      sessionHasPlanUpdate = true;
      if (!restoring && records.data && turn.planMinutes) {
        records.data.plan = {minutes:turn.planMinutes, steps:turn.planSteps, groups:turn.planGroups};
        records.data.planChart = turn.chart?.metric === "session_plan" ? turn.chart : null;
        minutes = turn.planMinutes;
        updatePlanCopy();
      }
      pinChart(turn.chart);
    }
    figureSlot.before(wrap);
  }

  function pinChart(chart) {
    pinnedChart = chart;
    const plan = chart?.metric === "session_plan";
    const host = $("critical-graph");
    const key = chart?.svg ? JSON.stringify([chart.metric, chart.title, chart.subtitle, chart.svg, chart.illustrationTurnId, chart.illustration, chart.totalSeconds]) : null;
    if (key === pinnedChartKey) return;
    pinnedChartKey = key;
    host.replaceChildren();
    if (!chart?.svg) {
      renderWorkoutScene(workout);
      return;
    }
    const card = document.createElement("figure");
    card.className = "chart-card";

    const head = document.createElement("div");
    head.className = "chart-card-head";

    const title = document.createElement("figcaption");
    title.className = "chart-card-title";
    title.textContent = chart.title || "Heart rate vs. normal";
    head.append(title);

    if (
      chart.metric === "hr_comparison" &&
      Number.isFinite(chart.summary?.deltaBpm)
    ) {
      const d = chart.summary.deltaBpm;
      const deltaText = document.createElement("span");
      deltaText.className = "delta-inline tabular";
      deltaText.classList.toggle("is-normal", Math.abs(d) <= 5);
      deltaText.textContent = `${d >= 0 ? "+" : ""}${d} bpm`;
      head.append(deltaText);
    }

    const svgWrap = document.createElement("div");
    svgWrap.className = "chart-svg-wrap";
    const mounted = mountSafeSvg(svgWrap, chart.svg);

    const foot = document.createElement("div");
    foot.className = "chart-card-foot";
    const sub = document.createElement("span");
    function updateChartArt(chart) {
      if (!plan && chart.illustration) {
        const art = document.createElement("div");
        art.style.maxWidth = "72px";
        if (mountSafeSvg(art, chart.illustration)) head.append(art);
      }
      sub.textContent = chart.subtitle || (plan ? "Planned effort" : "Recorded workout");
    }
    updateChartArt(chart);
    if (!plan && mounted && chart.illustrationTurnId) {
      fetch("/api/turn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "illustrate", turnId: chart.illustrationTurnId }),
      }).then(async response => {
        if (response.ok) updateChartArt(await response.json());
      }).catch(() => {}); // The measured graph is already visible.
    }
    foot.append(sub);

    if (mounted) {
      card.append(head, svgWrap, foot);
      host.append(card);
      if (plan) decorateSessionTimeline(svgWrap.firstElementChild, chart);
    }
    renderWorkoutScene(workout);
  }

  function openStartedWorkout() {
    showTab("map");
    records.refresh().catch(err => showError(err.message));
  }

  function showThinkingIndicator() {
    const el = document.createElement("div");
    el.className = "thinking-turn";
    el.id = "thinking-indicator";
    const label = document.createElement("span");
    label.textContent = `${currentCoach().name} is checking`;
    const dots = document.createElement("span");
    dots.className = "thinking-dots";
    dots.setAttribute("aria-hidden", "true");
    dots.append(
      document.createElement("span"),
      document.createElement("span"),
      document.createElement("span"),
    );
    el.append(label, dots);
    figureSlot.before(el);
    return el;
  }

  // =========================================================================
  // CORE CONVERSATION TURN (/api/turn)
  // =========================================================================
  async function sendTurn(input, signal) {
    if (sending) throw new Error("Wait for the current turn to finish.");
    sending = true;
    syncControls();
    showError("");
    player.unlock();
    if (!hrPopover.hidden) {
      setMonitorMenu(false);
    }

    const generation = chatGeneration;
    let optimisticShown = false;
    if (input.text) {
      appendUserBubble(input.text);
      optimisticShown = true;
    }
    const thinkingEl = showThinkingIndicator();

    try {
      const coach = currentCoach();
      if (workout) await records.flushSamples().catch(() => {});
      const response = await fetch("/api/turn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...input,
          coach: coach.id,
          deferIllustration: true,
          selectedSport: workout?.sport || "run",
          live: records.liveReadings(),
          chatStartedAt,
          turnId: crypto.randomUUID(),
        }),
        signal,
      });

      const turn = await response.json();
      if (!response.ok) {
        throw new Error(turn.error || "Could not reach the coach.");
      }

      thinkingEl.remove();

      if (generation !== chatGeneration) {
        if (turn.startedWorkout) await records.refresh();
        return turn;
      }
      const message = input.text || turn.transcript || "(Voice message)";
      if (!optimisticShown) {
        appendUserBubble(message);
      }

      if (turn.turnId) displayedTurns.add(turn.turnId);
      appendCoachTurn(turn);
      if (turn.startedWorkout) openStartedWorkout();

      if (turn.planMinutes && !workout) {
        minutes = turn.planMinutes;
        updatePlanCopy();
      }

      if (turn.reactionClip) {
        playReactionClip(turn.reactionClip, turn.reaction);
      }

      if (voiceState === "off" && !muted && turn.reply && currentCoach().id === coach.id) {
        player.speak({
          text: turn.reply,
          voiceId: turn.voiceId || coach.voiceId,
          style: turn.voiceStyle || coach.voiceStyle,
          coach: turn.coachId || coach.id,
        });
      }

      return turn;
    } catch (error) {
      thinkingEl.remove();
      throw error;
    } finally {
      sending = false;
      syncControls();
    }
  }

  // =========================================================================
  // CREATE CUSTOM FUNKO POP COACH (/api/coaches/custom)
  // =========================================================================
  document.querySelectorAll(".vibe-pill").forEach((pill) => {
    pill.onclick = () => {
      selectedVibe = pill.dataset.vibe || pill.textContent.trim();
      document.querySelectorAll(".vibe-pill").forEach((p) => {
        p.setAttribute("aria-checked", String(p === pill));
      });
    };
  });

  $("create-form").onsubmit = async (event) => {
    event.preventDefault();
    const nameInput = $("custom-name");
    const appearanceInput = $("custom-appearance");
    const errorEl = $("create-error");
    const submitBtn = $("create-submit");
    const submitLabel = $("create-submit-label");
    const spinner = submitBtn.querySelector(".cta-spinner");

    const name = nameInput.value.trim();
    const appearance = appearanceInput.value.trim();
    errorEl.textContent = "";

    if (!name) {
      errorEl.textContent = "Give your coach a name first.";
      nameInput.focus();
      return;
    }

    const chosenStyle = voiceStyles.find((s) => s.id === selectedStyleId);

    player.stop();
    clearPreviewPlayingState();
    submitBtn.disabled = true;
    nameInput.disabled = true;
    appearanceInput.disabled = true;
    spinner.hidden = false;
    submitLabel.textContent = "Sculpting vinyl coach…";

    try {
      const response = await fetch("/api/coaches/custom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          vibe: selectedVibe,
          appearance,
          voiceStyle: selectedStyleId,
          gradiumVoiceId: chosenStyle?.voiceId || null,
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.coach) {
        throw new Error(data.error || "Could not create custom coach.");
      }

      coaches.push(data.coach);
      renderRoster();
      const newIndex = coaches.length - 1;
      freshChat();
      selectCoach(newIndex, { previewReveal: true });

      nameInput.value = "";
      appearanceInput.value = "";
      createSheet.close();
      pickerSheet.close();
      profileSheet.close();

      showView("session");
      showTab("chat");

      const welcomeTurn = {
        reply: `Hey! I'm ${data.coach.name}. ${data.coach.cue || "Ready when you are—let's run together."}`,
        voiceId: data.coach.voiceId || chosenStyle?.voiceId,
        voiceStyle: data.coach.voiceStyle || selectedStyleId,
        coachId: data.coach.id,
      };
      appendCoachTurn(welcomeTurn);

      if (!muted) {
        player.speak({
          text: welcomeTurn.reply,
          voiceId: welcomeTurn.voiceId,
          style: welcomeTurn.voiceStyle,
          coach: data.coach.id,
        });
      }
    } catch (error) {
      errorEl.textContent =
        error.message || "Could not create coach. Try again.";
    } finally {
      submitBtn.disabled = false;
      nameInput.disabled = false;
      appearanceInput.disabled = false;
      spinner.hidden = true;
      submitLabel.textContent = "Create & start session";
    }
  };

  // =========================================================================
  // EVENT WIRING: NAVIGATION, SHEETS, VOICE, COMPOSER, WORKOUT
  // =========================================================================
  function cancelOpeningVoice() {
    if (!openingVoice) return;
    openingVoice.abort();
    openingVoice = null;
    voiceOptions.onState("off");
  }

  $("home-start").onclick = async () => {
    if (viewHome.hidden) return;
    if (!workout) freshChat();
    player.unlock();
    showView("session");
    showTab("chat");
    const coach = currentCoach();
    const greeting = workout?.status === "paused" ? "Welcome back. Your workout is paused. Ready to carry on?"
      : workout ? "Welcome back. Your workout is still recording. How’s it going?"
      : { mei: "Hey, it’s Mei. How much time have we got today?", nia: "Hey, it’s Nia. What are we running today?",
          luca: "Hey, it’s Luca. Fancy an easy one?", david: "Hey, it’s David. What do you feel like doing today?" }[coach.id]
        || "Hi, it’s " + coach.name + ". What would you like to do today?";
    appendCoachTurn({ reply: greeting, coachName: coach.name });
    const opening = new AbortController();
    openingVoice = opening;
    voiceOptions.onState(muted ? "connecting" : "speaking");
    try {
      if (!muted) await player.speak({ text: greeting, voiceId: coach.voiceId, style: coach.voiceStyle, coach: coach.id, signal: opening.signal });
      if (nativeVoice && !opening.signal.aborted) await player.suspend();
      if (!opening.signal.aborted) voice.start();
    } finally {
      if (openingVoice === opening) openingVoice = null;
    }
  };

  $("history-open").onclick = () => {
    showTab("history");
    showHistory(!$("conversation-history").hidden);
  };
  $("history-workouts").onclick = () => showHistory(false);
  $("history-conversation").onclick = () => showHistory(true);

  $("btn-home").onclick = () => {
    showView("home");
  };

  function openProfile() {
    player.unlock();
    profileSheet.showModal();
  }

  function openPicker() {
    cancelOpeningVoice();
    voice.stop();
    player.stop();
    profileSheet.close();
    pickerSheet.showModal();
    syncPickerMotion();
    const activeCard = $("roster").children[selectedIndex];
    activeCard?.querySelector(".choose-character")?.focus();
  }

  function syncPickerMotion() {
    const clip = pickerSheet.open && !document.hidden && !prefersReducedMotion() ? "idle" : "poster";
    for (const img of $("roster").querySelectorAll("[data-motion-coach]")) {
      const url = "assets/coaches/motion/" + img.dataset.motionCoach + "/" + clip + ".webp";
      if (img.getAttribute("src") !== url) img.src = url;
    }
  }
  pickerSheet.addEventListener("close", syncPickerMotion);
  document.addEventListener("visibilitychange", syncPickerMotion);
  matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", syncPickerMotion);
  function openCreate(returnTo = "picker") {
    player.stop();
    clearPreviewPlayingState();
    createReturnTarget = returnTo;
    profileSheet.close();
    pickerSheet.close();
    createSheet.showModal();
    $("custom-name").focus();
  }

  $("home-picker").onclick = openPicker;
  $("home-character").onclick = figureButton.onclick = () => {
    coachMotion.tap();
  };
  $("home-profile-btn").onclick = openProfile;
  $("session-profile-btn").onclick = openProfile;
  $("close-profile").onclick = () => profileSheet.close();

  $("profile-change-coach").onclick = openPicker;
  $("profile-create-coach").onclick = () => openCreate("profile");

  const stravaLink = $("strava-login");
  const stravaBrowser = window.webkit?.messageHandlers?.stravaLogin;
  if (stravaBrowser) {
    stravaLink.onclick = event => {
      event.preventDefault();
      stravaBrowser.postMessage({});
    };
  } else if (hasSensors) {
    $("strava-action").textContent = "Copy sign-in link";
    stravaLink.onclick = async event => {
      event.preventDefault();
      try {
        await navigator.clipboard.writeText(stravaLink.href);
        $("strava-note").textContent = "Link copied. Paste it into Safari to sign in.";
      } catch {
        $("strava-note").textContent = "Open www.strava.com/login in Safari.";
      }
    };
  }

  $("profile-monitor").onclick = () => {
    profileSheet.close();
    showView("session");
    showTab("chat");
    setMonitorMenu(true);
    pairMonitor();
  };

  $("back-to-profile").onclick = () => {
    player.stop();
    clearPreviewPlayingState();
    pickerSheet.close();
    openProfile();
  };

  pickerSheet.addEventListener("cancel", () => { player.stop(); clearPreviewPlayingState(); });
  $("close-picker").onclick = () => {
    player.stop();
    clearPreviewPlayingState();
    pickerSheet.close();
  };

  $("open-create").onclick = () => openCreate("picker");

  $("back-from-create").onclick = () => {
    player.stop();
    clearPreviewPlayingState();
    createSheet.close();
    if (createReturnTarget === "profile") openProfile();
    else openPicker();
  };

  $("close-create").onclick = () => {
    player.stop();
    clearPreviewPlayingState();
    createSheet.close();
  };

  // Close dialogs on backdrop click
  [profileSheet, pickerSheet, createSheet].forEach((dlg) => {
    dlg.addEventListener("click", (e) => {
      if (e.target === dlg) {
        player.stop();
        clearPreviewPlayingState();
        dlg.close();
      }
    });
  });

  $("message").oninput = syncControls;
  voiceButton.onclick = () => {
    showError("");
    if (openingVoice) {
      cancelOpeningVoice();
      player.stop();
    } else if (voiceState !== "off") {
      voice.stop();
    } else if (!sending) {
      if (nativeVoice) player.suspend().then(() => { if (voiceState === "off") voice.start(); });
      else { player.stop(); voice.start(); }
    }
  };

  const spokenReplies = $("spoken-replies");
  spokenReplies.checked = !muted;
  spokenReplies.onchange = () => {
    muted = !spokenReplies.checked;
    localStorage.setItem("david-spoken-replies", muted ? "off" : "on");
    if (muted && voiceState === "off") player.stop();
  };

  $("composer").onsubmit = async (event) => {
    event.preventDefault();
    const field = $("message");
    const text = field.value.trim();
    if (!text || sending || voiceState !== "off") return;
    field.value = "";
    try {
      await sendTurn({ text });
    } catch (error) {
      showError(error.message || "The coach is offline. Try again.");
    }
  };

  document.querySelectorAll(".prompt-pill").forEach((pill) => {
    pill.onclick = async () => {
      const prompt = pill.textContent;
      if (!prompt || sending || voiceState !== "off") return;
      try {
        await sendTurn({ text: prompt });
      } catch (error) {
        showError(error.message || "The coach is offline. Try again.");
      }
    };
  });

  $("tab-chat").onclick = () => showTab("chat");
  $("tab-map").onclick = () => showTab("map");

  // =========================================================================
  // WORKOUT TIMER & MAP TAB
  // =========================================================================
  let lastCueAt = 0;
  let restored = false, lastFinished = null;
  let previewFix = null, locating = false, previewStatus = "Locating you…";
  let plannedRoute = [];
  function previewLocation() {
    if (workout || locating || (previewFix && Date.now() - previewFix.at < 60000)) return;
    if (!navigator.geolocation) { previewStatus = "Location unavailable."; return; }
    locating = true;
    previewStatus = "Locating you…";
    navigator.geolocation.getCurrentPosition(pos => {
      locating = false;
      previewFix = { coordinates: [pos.coords.latitude, pos.coords.longitude], at: pos.timestamp };
      previewStatus = "";
      records.render();
    }, error => {
      locating = false;
      previewFix = null;
      previewStatus = error.code === 1 ? "Allow location to see your position." : "Waiting for a GPS signal…";
      records.render();
    }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 });
  }
  const records = workoutClient({
    onChange: renderRecorded,
    onError: showError,
  });
  function elapsed(w) {
    return w
      ? Math.floor(
          (w.elapsedMs +
            (w.status === "active" ? Math.max(0, Date.now() - w.changed) : 0)) /
            1000,
        )
      : 0;
  }
  function clock(s) {
    return (
      String(Math.floor(s / 60)).padStart(2, "0") +
      ":" +
      String(s % 60).padStart(2, "0")
    );
  }
  const library = $("scene-library");
  const plainScene = "plain";
  let libraryWorkoutId = null;
  async function openSceneLibrary() {
    showError("");
    try {
      if (!records.data?.sceneCatalog) await records.refresh();
      const { sceneCatalog, nextScene } = records.data;
      libraryWorkoutId = workout?.id || null;
      const selected = workout?.scene?.id || nextScene;
      $("library-context").textContent = workout ? "Choose a visual for this workout." : "Choose a visual for your next workout.";
      const cards = sceneCatalog.map(scene => {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.scene = scene.id;
        button.setAttribute("aria-pressed", String(scene.id === selected));
        if (scene.id !== plainScene) {
          const image = new Image();
          image.src = "assets/workout-scenes/" + scene.id + ".webp?v=2";
          image.alt = "";
          button.append(image);
        }
        const title = document.createElement("strong");
        title.textContent = scene.title;
        const caption = document.createElement("span");
        caption.textContent = scene.caption;
        button.append(title, caption);
        return button;
      });
      $("scene-options").replaceChildren(...cards);
      library.showModal();
    } catch (error) { showError(error.message || "Couldn’t open the visual library."); }
  }
  async function chooseLibraryScene(id) {
    if (library.dataset.busy) return;
    library.dataset.busy = "true";
    try {
      await records.selectScene(id, libraryWorkoutId);
      library.close();
    } catch (error) { $("library-context").textContent = error.message; }
    finally { delete library.dataset.busy; }
  }
  $("profile-scenes").onclick = openSceneLibrary;
  $("scene-options").onclick = event => {
    const card = event.target.closest("button[data-scene]");
    if (card) chooseLibraryScene(card.dataset.scene);
  };
  const updateWorld = createWorkoutWorlds($("scene-world"), mountSafeSvg);
  function renderWorkoutScene(w) {
    const figure = $("workout-scene");
    const data = records.data;
    const recap = data?.workout?.status === "finished" && data.workout.changed >= chatStartedAt ? data.workout : null;
    const displayedWorkout = w || recap;
    const scene = displayedWorkout?.scene
      || data?.sceneCatalog?.find(item => item.id === data.nextScene)
      || data?.sceneCatalog?.find(item => item.id !== plainScene);
    const chart = data?.planChart || pinnedChart;
    const seconds = elapsed(displayedWorkout);
    const cursor = $("critical-graph").querySelector("[data-plan-duration]");
    if (cursor) {
      const x = 8 + 304 * Math.min(1, seconds / Number(cursor.dataset.planDuration));
      cursor.setAttribute("transform", "translate(" + x.toFixed(2) + " 0)");
      cursor.setAttribute("visibility", displayedWorkout ? "visible" : "hidden");
    }
    const plain = scene?.id === plainScene || (!w && data?.nextScene === plainScene);
    const phase = updateWorld(plain ? null : scene?.id, chart, seconds, w?.status === "active", Boolean(w), clock);
    figure.hidden = phase === null;
    if (phase === null) return;
    if ($("scene-title").textContent !== scene.title) $("scene-title").textContent = scene.title;
    const status = recap ? "Finished" : w?.status === "paused" ? "Paused · " + phase : phase;
    if ($("scene-phase").textContent !== status) $("scene-phase").textContent = status;
  }

  const workoutDate = new Intl.DateTimeFormat(undefined, {dateStyle: "medium"});
  let renderedWorkoutHistory;
  function renderWorkoutHistory(entries = []) {
    if (entries === renderedWorkoutHistory) return;
    renderedWorkoutHistory = entries;
    const rows = entries.map(entry => {
      const row = document.createElement("li");
      const header = document.createElement("div");
      header.className = "workout-history-name";
      const title = document.createElement("strong");
      title.textContent = entry.sport === "ride" ? "Ride" : "Run";
      const date = document.createElement("time");
      const started = new Date(entry.started);
      date.dateTime = started.toISOString();
      date.textContent = workoutDate.format(started);
      header.append(title, date);
      const details = document.createElement("span");
      details.className = "workout-history-meta";
      const duration = clock(entry.elapsedSeconds);
      details.textContent = entry.distanceM == null
        ? duration
        : (entry.distanceM / 1000).toFixed(2) + " km · " + duration;
      row.append(header, details);
      return row;
    });
    $("workout-history-list").replaceChildren(...rows);
    $("workout-history-empty").textContent = "Your finished workouts will appear here.";
    $("workout-history-empty").hidden = rows.length > 0;
  }

  function renderRecorded(data, sensor) {
    if (!data) return;
    window.davidGradiumReady = data.gradium;
    const w = data.workout;
    workout = w && w.status !== "finished" ? w : null;
    renderWorkoutHistory(data.workoutHistory);
    renderWorkoutScene(workout);
    const scene = workout?.scene;
    $("track-map").dataset.scene = scene?.id === plainScene ? "" : scene?.id || "";
    $("scene-pin-mark").textContent = { kebab:"🥙", club:"🪩" }[scene?.id] || "";
    $("profile-scene-name").textContent = scene?.title || data.sceneCatalog?.find(item => item.id === data.nextScene)?.title || "Assigned at start";
    const hr = sensor.native ? sensor.latestHr : workout?.status === "active" && w.latestHr;
    liveHr = hr && Date.now() - hr.at < 15000 ? hr.value : null;
    const connected = sensor.monitorConnected;
    if (connected && !hrTrigger.classList.contains("is-connected")) {
      const restoreFocus = hrPopover.contains(document.activeElement);
      setMonitorMenu(false);
      if (restoreFocus) hrTrigger.focus();
    }
    hrTrigger.classList.toggle("is-connected", connected);
    const monitorStatus = connected
      ? (liveHr ? "Connected · " + liveHr + " bpm" : "Connected · waiting for a reading")
      : sensor.deviceStatus || "Disconnected";
    hrTrigger.setAttribute("aria-label", "Heart rate monitor, " + monitorStatus.replace(" bpm", " beats per minute"));
    $("bpm").textContent = liveHr ?? "—";
    $("sensor-status").textContent = hasSensors ? monitorStatus : sensorBuildHint;
    $("pair-hr").hidden = !hasSensors || connected;
    const monitorRow = $("profile-monitor");
    monitorRow.disabled = connected;
    const profileStatus = $("profile-watch-status");
    profileStatus.classList.toggle("conn-live", connected);
    profileStatus.textContent = connected ? (liveHr ? liveHr + " bpm" : "Connected") : "Connect ›";
    plannedRoute = sensor.route;
    const ride = workout?.sport === "ride";
    const sportName = ride ? "ride" : "run";
    const paused = workout?.status === "paused";
    $("map-title").textContent = workout ? (ride ? "Your ride" : "Your run") : "Ready to " + sportName;
    $("run-state").hidden = !workout;
    $("run-state").textContent = paused ? "Paused" : "Recording";
    $("open-map").hidden = !sensor.native;
    $("open-map").textContent = plannedRoute.length ? "Edit route" : "Plan a route";
    $("map-plan-minutes").hidden = !data.plan;
    $("map-start").textContent = "Start " + sportName;
    $("map-start").hidden = Boolean(workout);
    $("pause").hidden = !workout;
    $("finish").hidden = !workout;
    document.querySelector(".map-metrics").hidden = !workout;
    for (const btn of ["map-start", "pause", "finish"]) $(btn).disabled = sensor.busy;
    $("pause").textContent = (paused ? "Resume " : "Pause ") + sportName;
    $("finish").textContent = "Finish " + sportName;
    $("elapsed").textContent = clock(elapsed(w));
    $("distance").textContent = w?.track.length
      ? (w.distanceM / 1000).toFixed(2) + " km"
      : "— km";
    const fix = sensor.lastFix;
    const recordedSpeed = w?.speed.at(-1);
    const speed = fix?.speed != null && fix.at >= (recordedSpeed?.[0] || 0) ? [fix.at, fix.speed] : recordedSpeed;
    const fresh = speed && w?.status === "active" && Date.now() - speed[0] < 15000;
    const kmh = fresh ? (speed[1] * 3.6).toFixed(1) : null;
    $("pace").textContent = ride ? kmh ?? "—" : fresh && speed[1] > 0.3 ? clock(Math.round(1000 / speed[1])) : "—";
    $("pace-unit").textContent = ride ? "km/h" : "/km";
    $("session-metrics").hidden = !workout;
    $("session-pace").textContent = $("pace").textContent;
    $("session-unit").textContent = $("pace-unit").textContent;
    $("session-distance").textContent = $("distance").textContent;
    $("session-elapsed").textContent = $("elapsed").textContent;
    $("run-speed").hidden = ride || !fresh;
    $("run-speed").textContent = fresh ? " · " + kmh + " km/h" : "";
    const points = workout ? [...w.track] : [];
    if (workout && fix && (points.at(-1)?.[0] !== fix.lat || points.at(-1)?.[1] !== fix.lon)) points.push([fix.lat, fix.lon]);
    const preview = !workout && previewFix ? previewFix.coordinates : null;
    const gpsMessage = workout?.status === "active"
      ? sensor.gpsStatus || (!points.length ? "Waiting for GPS. Allow location access to see your map and speed." : !fresh ? "Waiting for a current speed reading…" : "")
      : workout ? (points.length || plannedRoute.length ? "" : "No GPS points recorded yet.") : (preview || plannedRoute.length ? "" : previewStatus);
    $("gps-status").textContent = gpsMessage;
    $("gps-status").hidden = !gpsMessage;
    if (!$("map").hidden) drawTrack(points, plannedRoute, preview);
    if (
      workout?.status === "active" &&
      !muted &&
      !sending &&
      voiceState === "off" &&
      !player.isSpeaking() &&
      Date.now() - lastCueAt > 120000
    ) {
      const recent = w.speed.filter(
        ([t, v]) => Date.now() - t < 65000 && v > 0.5,
      );
      const mid = recent.length ? recent[0][0] + 30000 : 0;
      const before = recent.filter(([t]) => t < mid),
        after = recent.filter(([t]) => t >= mid);
      if (
        before.length >= 4 &&
        after.length >= 4 &&
        recent.at(-1)[0] - recent[0][0] > 50000
      ) {
        const avg = (arr) => arr.reduce((s, p) => s + p[1], 0) / arr.length;
        const change = (avg(after) / avg(before) - 1) * 100;
        if (
          Math.abs(change) >= 20 &&
          after.every((p) =>
            change > 0 ? p[1] > avg(before) * 1.1 : p[1] < avg(before) * 0.9,
          )
        ) {
          lastCueAt = Date.now();
          const reply =
            "Your speed " +
            (change > 0 ? "increased" : "decreased") +
            " about " +
            Math.round(Math.abs(change)) +
            " percent over the last minute.";
          appendCoachTurn({ reply });
          player.speak({
            text: reply,
            coach: currentCoach().id,
            voiceId: currentCoach().voiceId,
          });
        }
      }
    }
    if (data.plan) {
      minutes = data.plan.minutes;
      updatePlanCopy();
    }
    if (!restored) {
      restored = true;
      const restorePlanChart = !sessionHasPlanUpdate;
      for (const t of data.turns) {
        if (!workout || t.workout_id !== workout.id) {
          addHistory(t.message, "You", true);
          addHistory(t.answer.reply, t.answer.coachName || "Coach");
          continue;
        }
        if (t.answer.turnId && displayedTurns.has(t.answer.turnId)) continue;
        if (t.answer.turnId) displayedTurns.add(t.answer.turnId);
        appendUserBubble(t.message);
        appendCoachTurn(t.answer, true);
      }
      if (restorePlanChart && !$("critical-graph").childElementCount && data.planChart) pinChart(data.planChart);
    }
    document.querySelector(".profile-meta").textContent =
      data.weekly.reduce((sum, d) => sum + d.km, 0).toFixed(1) +
      " km in 7 days";
    if (w?.status === "finished" && lastFinished !== w.id) {
      lastFinished = w.id;
      $("summary").textContent =
        (w.sport === "ride" ? "Ride" : "Run") +
        " recap · " +
        clock(elapsed(w)) +
        (w.track.length
          ? " · " + (w.distanceM / 1000).toFixed(2) + " km"
          : "") +
        (w.avgHr ? " · " + w.avgHr + " bpm average" : "");
      $("summary").hidden = w.changed < chatStartedAt;
    } else if (workout) $("summary").hidden = true;
    updateStarters();
  }
  const drawTrack = createTrackMap($("track-map"), $("street-tiles"), $("track-path"), $("gps-dot"));
  window.addEventListener("resize", () => records.render());
  $("map-start").onclick = () => records.action("start", "run");
  $("pause").onclick = () =>
    records.action(workout?.status === "paused" ? "resume" : "pause");
  $("finish").onclick = async () => {
    await records.action("finish");
    if (records.data?.workout?.status !== "finished") return;
    showTab("chat");
    playReactionClip(currentCoach().reactions?.celebrate, "celebrate");
    $("chat").scrollTop = 0;
  };
  $("open-map").onclick = () =>
    records.post("map", {
      track: workout?.track || [],
      route: plannedRoute,
      sport: workout?.sport || "run",
    });
  setInterval(() => {
    if (workout) {
      $("session-elapsed").textContent = $("elapsed").textContent = clock(elapsed(workout));
      renderWorkoutScene(workout);
    }
  }, 1000);
  // =========================================================================
  // INIT
  // =========================================================================
  renderRoster();
  renderVoiceStyles();
  selectCoach(selectedIndex, { previewReveal: false });
  updatePlanCopy();
  syncControls();
  loadCoaches();
  records.refresh().catch((e) => {
    if (!records.data) $("workout-history-empty").textContent = "Couldn’t load workout history.";
    showError(e.message);
  });
})();
