// Live telemetry time-series buffer + Strava historical baseline adapter.
// Designed with clean adapter boundaries so real BLE HR monitors and Strava OAuth
// can replace the simulated/pre-loaded data without touching coach or chart orchestration.

const MAX_SESSION_POINTS = 7200; // 2 hours at 1 Hz
const MAX_SESSIONS = 200;
const SESSION_TTL_MS = 60 * 60 * 1000; // 1 hour
const SESSION_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

// Pre-loaded Strava historical baseline (average of last 12 easy 30-min Berlin Canal runs).
export const DEFAULT_STRAVA_BASELINE = {
  source: "strava_baseline",
  athlete: "Fynn",
  route: "Canal loop",
  sampleCount: 12,
  periodLabel: "Last 30 days · 12 Canal loop runs",
  avgHr: 141,
  avgPaceSecPerKm: 345, // 5:45 /km
  restingHr: 54,
  maxHr: 190,
  weeklyDistanceKm: [
    { day: "Mon", km: 6.2 },
    { day: "Tue", km: 0.0 },
    { day: "Wed", km: 8.4 },
    { day: "Thu", km: 5.5 },
    { day: "Fri", km: 0.0 },
    { day: "Sat", km: 11.2 },
    { day: "Sun", km: 4.8 },
  ],
  recoveryHistory: [
    { label: "6d ago", restingHr: 55, hrvMs: 68, sleepHrs: 7.4 },
    { label: "5d ago", restingHr: 54, hrvMs: 71, sleepHrs: 7.8 },
    { label: "4d ago", restingHr: 53, hrvMs: 73, sleepHrs: 7.6 },
    { label: "3d ago", restingHr: 56, hrvMs: 64, sleepHrs: 6.8 },
    { label: "2d ago", restingHr: 55, hrvMs: 67, sleepHrs: 7.2 },
    { label: "Yesterday", restingHr: 54, hrvMs: 70, sleepHrs: 7.5 },
    { label: "Today", restingHr: 57, hrvMs: 61, sleepHrs: 6.6 },
  ],
  // Minute-by-minute typical HR (bpm) and pace (sec/km) curve from 0 to 30 min.
  curve: [
    { minute: 0, elapsedSec: 0, hr: 96, paceSecPerKm: 372 },
    { minute: 2, elapsedSec: 120, hr: 122, paceSecPerKm: 356 },
    { minute: 4, elapsedSec: 240, hr: 132, paceSecPerKm: 350 },
    { minute: 6, elapsedSec: 360, hr: 137, paceSecPerKm: 347 },
    { minute: 8, elapsedSec: 480, hr: 140, paceSecPerKm: 346 },
    { minute: 10, elapsedSec: 600, hr: 142, paceSecPerKm: 345 },
    { minute: 12, elapsedSec: 720, hr: 143, paceSecPerKm: 344 },
    { minute: 14, elapsedSec: 840, hr: 144, paceSecPerKm: 344 },
    { minute: 16, elapsedSec: 960, hr: 145, paceSecPerKm: 343 },
    { minute: 18, elapsedSec: 1080, hr: 146, paceSecPerKm: 343 },
    { minute: 20, elapsedSec: 1200, hr: 147, paceSecPerKm: 344 },
    { minute: 22, elapsedSec: 1320, hr: 148, paceSecPerKm: 345 },
    { minute: 24, elapsedSec: 1440, hr: 149, paceSecPerKm: 346 },
    { minute: 26, elapsedSec: 1560, hr: 150, paceSecPerKm: 346 },
    { minute: 28, elapsedSec: 1680, hr: 151, paceSecPerKm: 347 },
    { minute: 30, elapsedSec: 1800, hr: 152, paceSecPerKm: 348 },
  ],
};

const sessions = new Map();

let customStravaAdapter = null;

/**
 * Swap in a real Strava OAuth / historical run provider later.
 * Expected signature: (options) => Promise<BaselineObject> | BaselineObject
 */
export function setStravaAdapter(adapterFn) {
  customStravaAdapter = typeof adapterFn === "function" ? adapterFn : null;
}

export function normalizeSessionId(sessionId, { strict = false } = {}) {
  if (sessionId === undefined || sessionId === null || sessionId === "") {
    return "default";
  }
  const key = String(sessionId).trim();
  if (!SESSION_ID_RE.test(key)) {
    if (strict) {
      throw Object.assign(new Error("Invalid sessionId format."), { status: 400 });
    }
    return "default";
  }
  return key;
}

function pruneSessions(now = Date.now()) {
  for (const [key, state] of sessions) {
    if (now - state.updatedAt > SESSION_TTL_MS) {
      sessions.delete(key);
    }
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (oldestKey === undefined) break;
    sessions.delete(oldestKey);
  }
}

function getSessionReadOnly(sessionId = "default") {
  const key = normalizeSessionId(sessionId);
  const existing = sessions.get(key);
  if (existing && Date.now() - existing.updatedAt <= SESSION_TTL_MS) {
    return existing;
  }
  if (existing) {
    sessions.delete(key);
  }
  return {
    sessionId: key,
    startedAt: Date.now(),
    updatedAt: Date.now(),
    watchConnected: true,
    stravaConnected: true,
    points: [],
  };
}

function getOrCreateSessionForWrite(sessionId = "default") {
  const key = normalizeSessionId(sessionId, { strict: true });
  const now = Date.now();
  let state = sessions.get(key);
  if (state && now - state.updatedAt <= SESSION_TTL_MS) {
    // Refresh insertion order for LRU eviction
    sessions.delete(key);
    sessions.set(key, state);
    return state;
  }
  if (state) {
    sessions.delete(key);
  }
  pruneSessions(now);
  state = {
    sessionId: key,
    startedAt: now,
    updatedAt: now,
    watchConnected: true,
    stravaConnected: true,
    points: [],
  };
  sessions.set(key, state);
  return state;
}

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

export function formatPace(secPerKm) {
  if (!Number.isFinite(secPerKm) || secPerKm <= 0) return "--:--/km";
  const rounded = Math.round(secPerKm);
  const m = Math.floor(rounded / 60);
  const s = rounded % 60;
  return `${m}:${String(s).padStart(2, "0")}/km`;
}

export function interpolateBaselineAtMinute(minute, baseline = DEFAULT_STRAVA_BASELINE) {
  const curve = baseline.curve;
  if (!curve?.length) return { minute, hr: 142, paceSecPerKm: 345 };
  if (minute <= curve[0].minute) return { ...curve[0], minute };
  const last = curve[curve.length - 1];
  if (minute >= last.minute) return { ...last, minute };
  for (let i = 0; i < curve.length - 1; i++) {
    const a = curve[i];
    const b = curve[i + 1];
    if (minute >= a.minute && minute <= b.minute) {
      const t = (minute - a.minute) / Math.max(0.0001, b.minute - a.minute);
      return {
        minute,
        elapsedSec: Math.round(minute * 60),
        hr: Math.round(a.hr + (b.hr - a.hr) * t),
        paceSecPerKm: Math.round(a.paceSecPerKm + (b.paceSecPerKm - a.paceSecPerKm) * t),
      };
    }
  }
  return { ...last, minute };
}

/**
 * Record one live telemetry point (1 Hz BLE stream or UI Live HR Demo slider).
 */
export function recordTelemetry(input = {}) {
  const session = getOrCreateSessionForWrite(input.sessionId);
  const hrRaw = Number(input.hr ?? input.heartRate ?? input.bpm);
  if (!Number.isFinite(hrRaw) || hrRaw < 35 || hrRaw > 230) {
    throw Object.assign(new Error("Heart rate must be between 35 and 230 bpm."), { status: 400 });
  }
  const hr = Math.round(hrRaw);
  const prev = session.points[session.points.length - 1];
  const elapsedSecRaw =
    input.elapsedSec !== undefined
      ? Number(input.elapsedSec)
      : input.elapsedSeconds !== undefined
        ? Number(input.elapsedSeconds)
        : input.minute !== undefined
          ? Number(input.minute) * 60
          : prev
            ? prev.elapsedSec + 1
            : 720; // default demo anchor at 12:00 into the run if unspecified

  const elapsedSec = clamp(Math.round(Number.isFinite(elapsedSecRaw) ? elapsedSecRaw : 720), 0, 14400);
  const paceRaw = Number(input.paceSecPerKm ?? input.paceSecondsPerKm);
  const paceSecPerKm =
    Number.isFinite(paceRaw) && paceRaw >= 150 && paceRaw <= 900
      ? Math.round(paceRaw)
      : prev?.paceSecPerKm ?? 342;
  const distanceRaw = Number(input.distanceKm);
  const distanceKm =
    Number.isFinite(distanceRaw) && distanceRaw >= 0
      ? Number(clamp(distanceRaw, 0, 500).toFixed(2))
      : Number(clamp(elapsedSec / Math.max(180, paceSecPerKm), 0, 500).toFixed(2));

  const point = {
    ts: Date.now(),
    elapsedSec,
    minute: Number((elapsedSec / 60).toFixed(2)),
    hr,
    paceSecPerKm,
    distanceKm,
    source:
      typeof input.source === "string" && /^[a-zA-Z0-9_-]{1,32}$/.test(input.source)
        ? input.source
        : "live",
  };

  if (prev && prev.elapsedSec === point.elapsedSec) {
    session.points[session.points.length - 1] = point;
  } else {
    session.points.push(point);
    if (session.points.length > MAX_SESSION_POINTS) {
      session.points.splice(0, session.points.length - MAX_SESSION_POINTS);
    }
  }
  if (typeof input.watchConnected === "boolean") {
    session.watchConnected = input.watchConnected;
  }
  session.updatedAt = Date.now();
  return point;
}

export function resetSession(sessionId = "default") {
  const key = normalizeSessionId(sessionId, { strict: true });
  sessions.delete(key);
  return { sessionId: key, reset: true };
}

export async function getStravaBaseline(options = {}) {
  if (customStravaAdapter) {
    return await customStravaAdapter(options);
  }
  return DEFAULT_STRAVA_BASELINE;
}

/**
 * Return the live time series for a session without creating empty entries in RAM.
 */
export function getLiveSeries(sessionId = "default", workout = null) {
  const session = getSessionReadOnly(sessionId);
  const baseline = DEFAULT_STRAVA_BASELINE;

  const snapshotHr = Number(workout?.liveHeartRate ?? workout?.sampleHeartRate ?? workout?.hr);
  const snapshotElapsed = Number(workout?.elapsedSeconds ?? workout?.elapsedSec);
  const snapshotPace = Number(workout?.paceSecondsPerKm ?? workout?.paceSecPerKm);

  const latestRecorded = session.points[session.points.length - 1];
  const hasRealSeries = session.points.length >= 4;

  if (hasRealSeries) {
    const sorted = [...session.points].sort((a, b) => a.elapsedSec - b.elapsedSec);
    return {
      sessionId: session.sessionId,
      mode: "recorded",
      watchConnected: session.watchConnected,
      stravaConnected: session.stravaConnected,
      current: sorted[sorted.length - 1],
      points: sorted,
    };
  }

  const anchorHr = Number.isFinite(latestRecorded?.hr)
    ? latestRecorded.hr
    : Number.isFinite(snapshotHr) && snapshotHr >= 80 && snapshotHr <= 230
      ? Math.round(snapshotHr)
      : 158;

  const anchorMinute = latestRecorded
    ? Math.max(4, Math.min(30, Math.round(latestRecorded.elapsedSec / 60) || 14))
    : Number.isFinite(snapshotElapsed) && snapshotElapsed >= 60
      ? Math.max(2, Math.min(30, Math.round(snapshotElapsed / 60)))
      : 14;

  const anchorPace = Number.isFinite(latestRecorded?.paceSecPerKm)
    ? latestRecorded.paceSecPerKm
    : Number.isFinite(snapshotPace) && snapshotPace >= 180 && snapshotPace <= 900
      ? Math.round(snapshotPace)
      : 338;

  const baselineAtAnchor = interpolateBaselineAtMinute(anchorMinute, baseline);
  const targetOffset = anchorHr - baselineAtAnchor.hr;

  const points = [];
  const stepMin = anchorMinute <= 10 ? 1 : 2;
  for (let m = 0; m <= anchorMinute; m += stepMin) {
    const base = interpolateBaselineAtMinute(m, baseline);
    const ramp = m === 0 ? 0.15 : Math.min(1, m / Math.max(4, anchorMinute * 0.7));
    const microWave = m === anchorMinute ? 0 : Math.round(Math.sin(m * 0.9) * 1.6);
    const hr = clamp(Math.round(base.hr + targetOffset * ramp + microWave), 55, 210);
    const paceDelta = Math.round((anchorPace - base.paceSecPerKm) * ramp);
    const paceSecPerKm = clamp(base.paceSecPerKm + paceDelta, 210, 540);
    points.push({
      ts: Date.now() - (anchorMinute - m) * 60_000,
      elapsedSec: m * 60,
      minute: m,
      hr,
      paceSecPerKm,
      distanceKm: Number(clamp((m * 60) / paceSecPerKm, 0, 500).toFixed(2)),
      source: latestRecorded ? latestRecorded.source : "demo_live",
    });
  }
  if (points[points.length - 1]?.minute !== anchorMinute) {
    points.push({
      ts: Date.now(),
      elapsedSec: anchorMinute * 60,
      minute: anchorMinute,
      hr: anchorHr,
      paceSecPerKm: anchorPace,
      distanceKm: Number(clamp((anchorMinute * 60) / anchorPace, 0, 500).toFixed(2)),
      source: latestRecorded ? latestRecorded.source : "demo_live",
    });
  } else {
    points[points.length - 1].hr = anchorHr;
    points[points.length - 1].paceSecPerKm = anchorPace;
  }

  return {
    sessionId: session.sessionId,
    mode: latestRecorded ? "live_slider" : "demo_live",
    watchConnected: session.watchConnected,
    stravaConnected: session.stravaConnected,
    current: points[points.length - 1],
    points,
  };
}

/**
 * Downsample a time series to <= maxPoints evenly spaced points (preserving first & last).
 */
export function downsampleSeries(points, maxPoints = 12) {
  if (!Array.isArray(points) || points.length <= maxPoints) return points || [];
  const out = [];
  const step = (points.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i++) {
    out.push(points[Math.round(i * step)]);
  }
  return out;
}

/**
 * Merge live telemetry + Strava baseline into a single structured summary for Gemini & F13 Espresso.
 */
export async function buildComparisonContext({
  sessionId = "default",
  workout = null,
  metric = "hr_comparison",
} = {}) {
  const safeSessionId = normalizeSessionId(sessionId);
  const [baseline, live] = await Promise.all([
    getStravaBaseline(),
    Promise.resolve(getLiveSeries(safeSessionId, workout)),
  ]);

  const current = live.current;
  const elapsedMin = Math.max(1, Math.round(current.elapsedSec / 60));
  const baselineNow = interpolateBaselineAtMinute(elapsedMin, baseline);
  const deltaBpm = current.hr - baselineNow.hr;
  const deltaPct = Math.round((deltaBpm / Math.max(1, baselineNow.hr)) * 100);

  const liveSampled = downsampleSeries(live.points, 10);
  const baselineWindow = baseline.curve.filter((p) => p.minute <= Math.max(elapsedMin + 4, 20));

  const avgLiveHr = Math.round(
    liveSampled.reduce((acc, p) => acc + p.hr, 0) / Math.max(1, liveSampled.length),
  );
  const comparableBaseline = liveSampled.map((p) => interpolateBaselineAtMinute(p.minute, baseline));
  const avgBaselineHr = Math.round(
    comparableBaseline.reduce((acc, p) => acc + p.hr, 0) / Math.max(1, comparableBaseline.length),
  );

  const status =
    deltaBpm >= 5 ? "elevated" : deltaBpm <= -5 ? "lower" : "on_target";

  const weeklyTotalKm = Number(
    baseline.weeklyDistanceKm.reduce((sum, d) => sum + d.km, 0).toFixed(1),
  );

  return {
    metric,
    sessionId: live.sessionId,
    watchConnected: live.watchConnected,
    stravaConnected: live.stravaConnected,
    mode: live.mode,
    liveSeries: liveSampled,
    baselineSeries: baselineWindow,
    weeklyDistanceKm: baseline.weeklyDistanceKm,
    recoveryHistory: baseline.recoveryHistory,
    summaryStats: {
      elapsedMin,
      currentHr: current.hr,
      baselineHrAtMinute: baselineNow.hr,
      deltaBpm,
      deltaPct,
      status,
      avgLiveHr,
      avgBaselineHr,
      livePaceSecPerKm: current.paceSecPerKm,
      livePaceFormatted: formatPace(current.paceSecPerKm),
      baselinePaceSecPerKm: baselineNow.paceSecPerKm,
      baselinePaceFormatted: formatPace(baselineNow.paceSecPerKm),
      distanceKm: current.distanceKm,
      route: baseline.route,
      periodLabel: baseline.periodLabel,
      weeklyTotalKm,
      restingHrToday: baseline.recoveryHistory.at(-1)?.restingHr ?? baseline.restingHr,
      restingHrBaseline: baseline.restingHr,
      hrvTodayMs: baseline.recoveryHistory.at(-1)?.hrvMs ?? 65,
    },
  };
}
