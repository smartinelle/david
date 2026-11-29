// The phone and browser share one workout API. Sensor samples remain queued until acknowledged.

// Pages should load api.js first. If one does not, load it on first use
// (the same loader is defined in voice.js; whichever runs first wins).
window.davidApiReady ||= () => {
  if (window.davidApi) return Promise.resolve(window.davidApi);
  window.davidApiLoading ||= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "/api.js";
    script.onload = () =>
      window.davidApi ? resolve(window.davidApi) : reject(new Error("David couldn't start. Reload the page."));
    script.onerror = () => {
      window.davidApiLoading = null;
      reject(new Error("You're offline. Check your connection and try again."));
    };
    document.head.append(script);
  });
  return window.davidApiLoading;
};

function workoutClient({ onChange, onError }) {
  let data = null,
    watch = null,
    busy = false,
    owner = null,
    segment = null,
    nativeReady = false;
  let deviceStatus = "",
    motion = null,
    latestHr = null,
    monitorConnected = false,
    route = [],
    hrExpiry = null,
    lastFix = null,
    gpsStatus = "",
    syncing = null;
  const native = window.webkit?.messageHandlers?.sensors;
  // window.davidApi (public/api.js) parses errors into short messages and
  // sends signed-out runners back to sign-in.
  const call = async (body) => {
    const api = await window.davidApiReady();
    return api.request("/api/workout", body ? { json: body } : {});
  };
  const key = () => "david-samples:" + owner;
  const queue = () => {
    try {
      const q = JSON.parse(localStorage.getItem(key()) || "[]");
      return Array.isArray(q) ? q.filter((e) => e && e.p && typeof e.p.id === "string") : [];
    } catch {
      return [];
    }
  };
  const store = (q) => localStorage.setItem(key(), JSON.stringify(q));
  // The same checks the server applies, so a reading it would refuse is never queued for upload.
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  function uploadable(p, now = Date.now()) {
    if (!p || typeof p !== "object" || !UUID_RE.test(p.id) || !UUID_RE.test(p.segment)) return null;
    if (!Number.isFinite(p.at) || p.at < 0 || p.at > now + 60_000) return null;
    const fix = Number.isFinite(p.lat) && Math.abs(p.lat) <= 90 &&
      Number.isFinite(p.lon) && Math.abs(p.lon) <= 180 &&
      Number.isFinite(p.accuracy) && p.accuracy >= 0 && p.accuracy <= 65;
    const hr = Number.isInteger(p.hr) && p.hr >= 25 && p.hr <= 245;
    if (!fix && !hr) return null;
    const clean = { ...p };
    if (!hr) delete clean.hr;
    return clean;
  }
  // Retrying cannot fix these: the batch itself was refused.
  const refused = (err) =>
    Number.isInteger(err?.status) && err.status >= 400 && err.status < 500 &&
    ![401, 408, 429].includes(err.status);
  const notify = () =>
    onChange(data, {
      deviceStatus,
      motion,
      latestHr, monitorConnected, lastFix, gpsStatus, route,
      native: Boolean(native),
      busy,
    });
  function setRoute(points) {
    if (!Array.isArray(points) || points.length > 600 || points.some(p =>
      !Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite) ||
      Math.abs(p[0]) > 90 || Math.abs(p[1]) > 180)) return;
    route = points;
    if (owner) sessionStorage.setItem("david-route:" + owner, JSON.stringify(points));
  }
  function append(points, id) {
    if (!owner || !points.length) return;
    const q = queue(),
      ids = new Set(q.map((e) => e.p.id));
    for (const p of points) if (p && !ids.has(p.id)) q.push({ id, p });
    store(q);
  }
  function noteFix(p, id) {
    if (id !== data?.workout?.id || !Number.isFinite(p?.lat) || !Number.isFinite(p.lon) || (lastFix && p.at <= lastFix.at)) return;
    let speed = Number.isFinite(p.speed) && p.speed >= 0 && p.speed < 35 ? p.speed : null;
    if (speed == null && lastFix) {
      const dt = (p.at - lastFix.at) / 1000;
      const meters = 111195 * Math.hypot(p.lat - lastFix.lat, (p.lon - lastFix.lon) * Math.cos(p.lat * Math.PI / 180));
      if (dt >= 1 && dt <= 30 && meters / dt < 35) speed = meters <= 2 ? 0 : meters / dt;
    }
    lastFix = { ...p, speed };
    gpsStatus = "";
  }
  async function drain() {
    if (!owner) return;
    if (syncing) return syncing;
    syncing = (async () => {
      while (queue().length) {
        const all = queue(),
          id = all[0].id,
          batch = all.filter((e) => e.id === id).slice(0, 200);
        const points = batch.map((e) => uploadable(e.p)).filter(Boolean);
        try {
          if (points.length) await call({ action: "samples", id, points });
        } catch (err) {
          // Network, sign-in and server errors keep the batch for the next try.
          if (!refused(err)) throw err;
          console.warn("Dropped " + batch.length + " sensor readings the server refused:", err.message);
        }
        // Uploaded, invalid or refused: either way this batch is done.
        const done = new Set(batch.map((e) => e.p.id));
        store(queue().filter((e) => !done.has(e.p.id)));
      }
    })().finally(() => {
      syncing = null;
    });
    return syncing;
  }
  const post = (action, extra = {}) =>
    native?.postMessage({ action, owner, ...extra });
  function capture() {
    if (watch !== null) {
      navigator.geolocation?.clearWatch(watch);
      watch = null;
    }
    const w = data?.workout;
    lastFix = null;
    gpsStatus = "";
    if (w?.status !== "active") {
      post("stop");
      return;
    }
    segment =
      w.id.slice(0, 24) + w.changed.toString(16).padStart(12, "0").slice(-12);
    if (native) {
      post("start", { id: w.id, segment });
      return;
    }
    if (!navigator.geolocation) {
      gpsStatus = "GPS unavailable on this device.";
      notify();
      return;
    }
    watch = navigator.geolocation.watchPosition(
      (pos) => {
        if (
          !data ||
          data.workout?.status !== "active" ||
          data.workout.id !== w.id
        )
          return;
        const c = pos.coords;
        if (c.accuracy > 65) return;
        const point = {
          id: crypto.randomUUID(),
          segment,
          at: Math.round(pos.timestamp),
          lat: c.latitude,
          lon: c.longitude,
          accuracy: c.accuracy,
          speed: c.speed,
        };
        noteFix(point, w.id);
        append([point], w.id);
        notify();
      },
      (err) => {
        gpsStatus = err.code === 1 ? "Turn on location to record your route." : "Waiting for a GPS signal…";
        notify();
      },
      { enableHighAccuracy: true, maximumAge: 0 },
    );
  }
  function heartRate(value, at) {
    if (!Number.isInteger(value) || value < 25 || value > 245 || !Number.isFinite(at)) return;
    if (Date.now() - at >= 15000 || (latestHr && latestHr.at > at)) return;
    monitorConnected = true;
    latestHr = { value, at };
    clearTimeout(hrExpiry);
    hrExpiry = setTimeout(() => { latestHr = null; notify(); }, Math.max(0, at + 15000 - Date.now()));
  }

  window.addEventListener("david-sensors", (e) => {
    const m = e.detail;
    if (!owner || m.owner !== owner) return;
    if (m.type === "status") {
      if (/location|gps/i.test(m.message)) gpsStatus = m.message;
      else {
        deviceStatus = m.message;
        // Installed iPhone builds also report the live reading in their status event.
        const reading = /^Connected · (\d+) bpm$/.exec(m.message);
        if (reading) heartRate(Number(reading[1]), Date.now());
        else if (m.message === "Monitor connected") monitorConnected = true;
        else if (/disconnect|connection failed|turn on bluetooth|allow david to use bluetooth/i.test(m.message)) {
          monitorConnected = false;
          latestHr = null;
          clearTimeout(hrExpiry);
        }
      }
    }
    if (m.type === "route") setRoute(m.points);
    if (m.type === "fix") noteFix(m.point, m.id);
    if (m.type === "heartRate") heartRate(m.value, m.at);
    if (m.type === "activity") motion = m.sport;
    if (m.type === "samples" && m.points.length) {
      try {
        for (const p of m.points) noteFix(p, m.id);
        append(m.points, m.id);
        post("ack", { ids: m.points.map((p) => p.id) });
      } catch {
        onError("Sensor storage is full. Open David online to sync.");
      }
    }
    notify();
  });
  let refreshVersion = 0;
  async function refresh() {
    const version = ++refreshVersion;
    const fresh = await call();
    if (version !== refreshVersion) return data;
    const last = data?.workout;
    data = fresh;
    if (owner !== data.owner) {
      owner = data.owner;
      try { setRoute(JSON.parse(sessionStorage.getItem("david-route:" + owner) || "[]")); }
      catch { setRoute([]); }
    }
    const w = data.workout;
    if (last?.status !== "finished" && last && w?.status === "finished") setRoute([]);
    if (native && !nativeReady) {
      post("bind");
      nativeReady = true;
    }
    if (last?.id !== w?.id || last?.status !== w?.status || (!last && w))
      capture();
    notify();
    return data;
  }
  async function action(name, sport) {
    if (name === "reset_chat") {
      try {
        await call({ action: "reset_chat" });
        await refresh();
      } catch {
        // Older server without reset_chat: client-side chatStartedAt still resets the view.
      }
      return;
    }
    if (busy) return;
    busy = true;
    notify();
    try {
      if (!owner) await refresh();
      const target = { pause: "paused", resume: "active", finish: "finished" }[name];
      for (let attempt = 0; ; attempt++) {
        const w = data?.workout;
        if (name !== "start" && !w) return;
        // Another tab or the phone already got there (or ended the workout).
        if (name !== "start" && (w.status === target || w.status === "finished")) break;
        try {
          await call({
            action: name,
            id: name === "start" ? crypto.randomUUID() : w.id,
            sport,
            expectedChanged: w?.changed,
          });
          break;
        } catch (err) {
          // 409: the workout changed elsewhere. Act once more on the latest state
          // instead of asking the runner to refresh.
          if (err?.status !== 409 || attempt) throw err;
          await refresh();
          if (name === "start" && data?.workout && data.workout.status !== "finished") break;
        }
      }
      await refresh();
      // The durable sensor queue can retry independently of pause and finish.
      if (name !== "start") flushSamples().catch(() => {});
    } catch (err) {
      onError(err.message);
      await refresh().catch(() => {});
      capture();
    } finally {
      busy = false;
      notify();
    }
  }
  async function flushSamples() {
    post("flush");
    await drain();
  }
  async function sync() {
    if (!owner) return refresh();
    await flushSamples();
    return refresh();
  }
  let polling = false;
  setInterval(async () => {
    if (polling || busy || document.hidden || !owner) return;
    if (data?.workout?.status !== "active" && !queue().length) return;
    polling = true;
    try {
      await sync();
    } catch {
      // The next poll retries. Network sync does not change Bluetooth status.
    } finally {
      polling = false;
    }
  }, 5000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) sync().catch((e) => onError(e.message));
  });
  return {
    refresh,
    render: notify,
    sync,
    setRoute,
    flushSamples,
    async selectScene(scene, id) {
      await call({ action: "scene", id, scene });
      await refresh();
    },
    liveReadings() {
      return {hr: monitorConnected ? latestHr : null, workoutId: data?.workout?.id,
        speed: lastFix?.speed != null ? {at: lastFix.at, value: lastFix.speed} : null};
    },
    action,
    post,
    get data() {
      return data;
    },
  };
}
