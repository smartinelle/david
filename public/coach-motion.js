// Keep the looping figure mounted while a fresh, one-shot gesture plays over it.
(() => {
  const roster = new Set(["david", "nia", "luca", "mei"]);
  const nextTap = new Map();
  const clipDuration = 3984;
  const cueClips = { welcome: "tap-1", celebrate: "tap-2", callout: "tap-4", thinking: "tap-3", listen: "tap-3" };
  let current = null;

  function asset(id, clip) {
    return "assets/coaches/motion/" + id + "/" + clip + ".webp";
  }

  function stopGesture(state) {
    const shot = state.shot;
    if (!shot) return;
    state.shot = null;
    clearTimeout(shot.timer);
    shot.animation?.cancel();
    shot.image?.remove();
    if (shot.url) URL.revokeObjectURL(shot.url);
  }

  // Custom coaches have one user-provided illustration. Move that same illustration
  // around its resting position without substituting a bundled coach's gesture.
  function animateCustom(state, clip) {
    const figure = state.host.querySelector("#home-figure, #corner-figure, [data-custom-figure]");
    if (!figure?.animate) return null;
    const motions = {
      idle: [{ rotate: "-0.6deg" }, { rotate: "0.6deg" }, { rotate: "-0.6deg" }],
      "tap-1": [{ rotate: "0deg" }, { rotate: "-4deg" }, { rotate: "2deg" }, { rotate: "0deg" }],
      "tap-2": [{ translate: "0 0" }, { translate: "0 -5%" }, { translate: "0 0" }],
      "tap-3": [{ rotate: "0deg" }, { rotate: "4deg" }, { rotate: "0deg" }],
      "tap-4": [{ translate: "0 0" }, { translate: "-4% 0" }, { translate: "3% 0" }, { translate: "0 0" }],
    };
    const idle = clip === "idle";
    return figure.animate(motions[clip], {
      duration: idle ? 5600 : 900,
      iterations: idle ? Infinity : 1,
      easing: "ease-in-out",
    });
  }

  function loadBlob(state, clip, priority = "auto") {
    let result = state.blobs.get(clip);
    if (!result) {
      result = fetch(asset(state.id, clip), { signal: state.requests.signal, priority }).then(response => {
        if (!response.ok) throw new Error("Coach clip unavailable");
        return response.blob();
      }).catch(error => {
        state.blobs.delete(clip);
        throw error;
      });
      state.blobs.set(clip, result);
    }
    return result;
  }

  function preloadNextTap(state) {
    if (current !== state || state.reduced || !roster.has(state.id) || window.navigator?.connection?.saveData) return;
    const clip = "tap-" + ((nextTap.get(state.id) ?? 0) + 1);
    loadBlob(state, clip, "low").catch(() => {});
  }

  async function play(clip, priority) {
    const state = current;
    if (!state?.host || state.reduced || (state.shot && state.shot.priority > priority)) return;
    stopGesture(state);
    const shot = { priority };
    state.shot = shot;
    try {
      if (roster.has(state.id)) {
        const bytes = await loadBlob(state, clip);
        if (state.shot !== shot) return;
        const image = new Image();
        // A unique URL resets animated WebP playback even if this clip just played.
        shot.url = URL.createObjectURL(bytes);
        shot.image = image;
        image.className = "coach-gesture";
        image.dataset.clip = clip;
        image.alt = "";
        image.draggable = false;
        image.src = shot.url;
        await image.decode();
        if (state.shot !== shot) return;
        state.host.appendChild(image);
        shot.timer = setTimeout(() => stopGesture(state), clipDuration);
      } else {
        shot.animation = animateCustom(state, clip);
        shot.timer = setTimeout(() => stopGesture(state), 900);
      }
    } catch {
      // The base animation remains visible through failed or cancelled requests.
      if (state.shot === shot) stopGesture(state);
    }
  }

  function show(id, host, idleImage, reduced = false) {
    if (current?.id === id && current.host === host && current.idle === idleImage && current.reduced === reduced) return;
    if (current) {
      stopGesture(current);
      current.requests.abort();
      current.sway?.cancel();
      if (current.idle) {
        current.idle.onload = null;
        current.idle.onerror = null;
        current.idle.hidden = true;
        current.idle.removeAttribute("src");
      }
    }
    current = null;
    if (!host || !id) return;
    const state = { id, host, idle: idleImage, reduced, engaged: false, shot: null, requests: new AbortController(), blobs: new Map() };
    current = state;
    if (roster.has(id) && idleImage) {
      idleImage.hidden = true;
      idleImage.onload = () => {
        if (current !== state) return;
        idleImage.hidden = false;
        preloadNextTap(state);
      };
      idleImage.onerror = () => { if (current === state) idleImage.hidden = true; };
      idleImage.src = asset(id, reduced ? "poster" : "idle");
    } else if (!roster.has(id) && !reduced) {
      state.sway = animateCustom(state, "idle");
    }
  }

  function tap() {
    if (!current || current.reduced) return;
    const index = nextTap.get(current.id) ?? 0;
    nextTap.set(current.id, (index + 1) % 4);
    play("tap-" + (index + 1), 3);
    preloadNextTap(current);
  }

  function listeningClip(id) {
    if (id === "mei") return "attend";
    if (id === "david") return "tap-1";
    return "tap-3";
  }

  function cue(name) {
    if (!current || !Object.hasOwn(cueClips, name)) return;
    let clip = cueClips[name];
    if (name === "listen") clip = listeningClip(current.id);
    if (name === "welcome" && current.id === "david") clip = "tap-4";
    play(clip, 2);
  }

  function engage(active) {
    if (!current || current.engaged === Boolean(active)) return;
    current.engaged = Boolean(active);
    if (active) play(listeningClip(current.id), 1);
  }

  window.coachMotion = { has: id => roster.has(id), show, tap, engage, cue };
})();
