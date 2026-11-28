// The phone and browser share one workout API. Sensor samples remain queued until acknowledged.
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
    lastFix = null,
    gpsStatus = "",
    syncing = null;
  const native = window.webkit?.messageHandlers?.sensors;
  const call = async (body) => {
    const response = await fetch(
      "/api/workout",
      body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : { cache: "no-store" },
    );
    const result = await response.json();
    if (!response.ok)
      throw new Error(result.error || "Could not sync workout.");
    return result;
  };
  const key = () => "david-samples:" + owner;
  const queue = () => JSON.parse(localStorage.getItem(key()) || "[]");
  const notify = () =>
    onChange(data, {
      deviceStatus,
      motion,
      latestHr, lastFix, gpsStatus,
      native: Boolean(native),
      busy,
    });
  function append(points, id) {
    if (!owner || !points.length) return;
    const q = queue(),
      ids = new Set(q.map((e) => e.p.id));
    for (const p of points) if (!ids.has(p.id)) q.push({ id, p });
    localStorage.setItem(key(), JSON.stringify(q));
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
        await call({ action: "samples", id, points: batch.map((e) => e.p) });
        const ack = new Set(batch.map((e) => e.p.id));
        localStorage.setItem(
          key(),
          JSON.stringify(queue().filter((e) => !ack.has(e.p.id))),
        );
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
      latestHr = null;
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
        gpsStatus = err.code === 1 ? "Allow location access for David or this browser to record your route." : "Waiting for a GPS signal…";
        notify();
      },
      { enableHighAccuracy: true, maximumAge: 0 },
    );
  }
  window.addEventListener("david-sensors", (e) => {
    const m = e.detail;
    if (!owner || m.owner !== owner) return;
    if (m.type === "status") {
      if (/location|gps/i.test(m.message)) gpsStatus = m.message;
      else deviceStatus = m.message;
    }
    if (m.type === "fix") noteFix(m.point, m.id);
    if (m.type === "heartRate") latestHr = { value: m.value, at: m.at };
    if (m.type === "activity") motion = m.sport;
    if (m.type === "samples" && m.points.length) {
      try {
        for (const p of m.points) noteFix(p, m.id);
        append(m.points, m.id);
        post("ack", { ids: m.points.map((p) => p.id) });
        const p = m.points.filter((p) => p.hr).at(-1);
        if (p) latestHr = { at: p.at, value: p.hr };
      } catch {
        onError("Sensor storage is full. Open David online to sync.");
      }
    }
    notify();
  });
  async function refresh() {
    const last = data?.workout,
      fresh = await call();
    data = fresh;
    owner = data.owner;
    const w = data.workout;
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
    if (busy) return;
    busy = true;
    notify();
    try {
      const w = data?.workout;
      if (!owner) await refresh();
      if (name !== "start") {
        if (native) {
          post("stop");
          await flushNative();
        }
        await drain();
      }
      await call({
        action: name,
        id: name === "start" ? crypto.randomUUID() : w.id,
        sport,
        expectedChanged: w?.changed,
      });
      await refresh();
    } catch (err) {
      onError(err.message);
      await refresh().catch(() => {});
      capture();
    } finally {
      busy = false;
      notify();
    }
  }
  async function flushNative() {
    if (!native || !owner) return;
    await new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        window.removeEventListener("david-flushed", done);
        resolve();
      };
      const timer = setTimeout(done, 2200);
      window.addEventListener("david-flushed", done);
      post("flush");
    });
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
      deviceStatus = "Waiting for sync";
      notify();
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
    flushSamples,
    action,
    post,
    get data() {
      return data;
    },
  };
}
