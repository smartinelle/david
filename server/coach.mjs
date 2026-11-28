import { getCoach, listCoaches } from "./coaches.mjs";
import { generateEspressoSvg } from "./espresso.mjs";
import { resolveVoice } from "./gradium.mjs";
import { buildComparisonContext, normalizeSessionId } from "./telemetry.mjs";

const LEGACY_COACH_MAP = {
  steady: "luca",
  spark: "nia",
  sarge: "david",
  lab: "mei",
};

const VALID_REACTIONS = new Set(["none", "listen", "callout", "celebrate", "thinking"]);
const VALID_METRICS = new Set(["hr_comparison", "pace_trend", "weekly_distance", "recovery"]);
const VALID_PHASES = new Set(["planning", "running", "paused", "debrief"]);
const MODEL_NAME_RE = /^[a-zA-Z0-9._-]{1,80}$/;

const audioTypes = new Set([
  "audio/mp4",
  "audio/webm",
  "audio/wav",
  "audio/ogg",
]);

const schema = {
  type: "OBJECT",
  required: ["reply", "transcript", "planMinutes", "reaction", "visual"],
  properties: {
    reply: {
      type: "STRING",
      description:
        "Natural 1 to 3 sentence spoken coaching reply grounded in the live telemetry and Strava baseline.",
    },
    transcript: {
      type: "STRING",
      description:
        "Verbatim runner speech for audio input, empty string for typed input.",
    },
    planMinutes: {
      type: "INTEGER",
      description:
        "Updated total plan duration (1–180) only when the runner agrees to change workout duration, otherwise 0.",
    },
    reaction: {
      type: "STRING",
      enum: ["none", "listen", "callout", "celebrate", "thinking"],
      description:
        "Visual reaction pose for the corner coach character: celebrate for milestones/PRs/finished runs, callout for high HR alerts or pushing effort, thinking for analyzing charts/splits/plans, listen for open check-ins, none for neutral.",
    },
    visual: {
      type: "OBJECT",
      required: ["needed", "title", "prompt", "metric"],
      properties: {
        needed: {
          type: "BOOLEAN",
          description:
            "True ONLY when the runner explicitly asks for a chart/graph OR asks a question about their heart rate, pace, weekly distance, or recovery vs normal/baseline. Must be FALSE for greetings, casual check-ins, or simple workout duration/planning requests.",
        },
        title: {
          type: "STRING",
          description: "Short crisp chart card title (3–6 words), e.g. 'Heart Rate vs Normal'.",
        },
        prompt: {
          type: "STRING",
          description: "Concise description of what the SVG chart should compare.",
        },
        metric: {
          type: "STRING",
          enum: ["hr_comparison", "pace_trend", "weekly_distance", "recovery"],
          description: "Which telemetry dataset to visualize.",
        },
      },
    },
  },
};

export class CoachError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function lookupCoach(coachInput) {
  if (typeof coachInput !== "string" || !coachInput.trim()) return null;
  const direct = getCoach(coachInput);
  if (direct) return direct;
  const mappedId = LEGACY_COACH_MAP[coachInput.trim().toLowerCase()];
  if (mappedId) return getCoach(mappedId);
  return null;
}

/**
 * Pick only bounded numeric & enum fields from client workout payload so untrusted strings
 * cannot inject prompt instructions into the system prompt.
 */
function sanitizeWorkoutSnapshot(workout) {
  if (!workout || typeof workout !== "object" || Array.isArray(workout)) return {};
  const out = {};
  if (typeof workout.phase === "string" && VALID_PHASES.has(workout.phase)) {
    out.phase = workout.phase;
  }
  const boundInt = (val, min, max) => {
    const n = Number(val);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : undefined;
  };
  const planMinutes = boundInt(workout.planMinutes, 1, 360);
  if (planMinutes !== undefined) out.planMinutes = planMinutes;

  const elapsedSeconds = boundInt(workout.elapsedSeconds ?? workout.elapsedSec, 0, 28800);
  if (elapsedSeconds !== undefined) out.elapsedSeconds = elapsedSeconds;

  const paceSecondsPerKm = boundInt(workout.paceSecondsPerKm ?? workout.paceSecPerKm, 150, 900);
  if (paceSecondsPerKm !== undefined) out.paceSecondsPerKm = paceSecondsPerKm;

  const sampleHeartRate = boundInt(
    workout.liveHeartRate ?? workout.sampleHeartRate ?? workout.hr,
    35,
    230,
  );
  if (sampleHeartRate !== undefined) out.sampleHeartRate = sampleHeartRate;

  const distRaw = Number(workout.distanceKm);
  if (Number.isFinite(distRaw) && distRaw >= 0 && distRaw <= 500) {
    out.distanceKm = Number(distRaw.toFixed(2));
  }

  if (workout.lastRun && typeof workout.lastRun === "object" && !Array.isArray(workout.lastRun)) {
    const lrSec = boundInt(workout.lastRun.elapsedSeconds, 0, 28800);
    const lrDist = Number(workout.lastRun.distanceKm);
    const lastRun = {};
    if (lrSec !== undefined) lastRun.elapsedSeconds = lrSec;
    if (Number.isFinite(lrDist) && lrDist >= 0 && lrDist <= 500) {
      lastRun.distanceKm = Number(lrDist.toFixed(2));
    }
    if (Object.keys(lastRun).length > 0) out.lastRun = lastRun;
  }
  return out;
}

/**
 * Detect explicit or implicit data-comparison questions so charts reliably trigger
 * even when the runner asks conversationally ("Is my HR higher than normal?").
 */
function inferVisualFallback(userMessage) {
  const q = String(userMessage || "").toLowerCase();
  if (!q) return null;
  if (
    /(heart\s*rate|\bhr\b|\bbpm\b|pulse).*(high|low|normal|usual|baseline|compar|trend|spike|elevat|chart|graph|plot|normally)/i.test(q) ||
    /(higher|lower|elevated).*(heart\s*rate|\bhr\b|\bbpm\b|normal|usual|normally)/i.test(q)
  ) {
    return {
      needed: true,
      metric: "hr_comparison",
      title: "Heart Rate vs Normal",
      prompt: "Compare today's live heart rate curve against the normal Strava baseline.",
    };
  }
  if (/(pace|split|speed|min\/km|tempo).*(trend|compar|normal|usual|fast|slow|chart|graph|how'?s)/i.test(q)) {
    return {
      needed: true,
      metric: "pace_trend",
      title: "Pace Trend vs Baseline",
      prompt: "Compare today's live running pace against the normal Strava baseline.",
    };
  }
  if (/(weekly|week|mileage|distance|total\s*km|volume).*(km|mile|run|chart|graph|how|this\s*week|last\s*7)/i.test(q)) {
    return {
      needed: true,
      metric: "weekly_distance",
      title: "Weekly Distance (km)",
      prompt: "Show this week's daily running distance in kilometers.",
    };
  }
  if (/(recovery|hrv|resting\s*hr|sleep|readiness|fatigue).*(trend|normal|chart|graph|how|score|ready)/i.test(q)) {
    return {
      needed: true,
      metric: "recovery",
      title: "7-Day Recovery Trend",
      prompt: "Show resting heart rate and HRV over the last 7 days.",
    };
  }
  return null;
}

function buildChartSubtitle(metric, stats) {
  if (metric === "weekly_distance") {
    return `${stats.weeklyTotalKm} km this week · Strava sync`;
  }
  if (metric === "recovery") {
    return `Resting HR ${stats.restingHrToday} bpm (avg ${stats.restingHrBaseline}) · HRV ${stats.hrvTodayMs} ms`;
  }
  if (metric === "pace_trend") {
    return `Now ${stats.livePaceFormatted} vs normal ${stats.baselinePaceFormatted} at ${stats.elapsedMin}m`;
  }
  const sign = stats.deltaBpm >= 0 ? "+" : "";
  return `${stats.currentHr} bpm now vs ${stats.baselineHrAtMinute} bpm normal (${sign}${stats.deltaBpm} bpm at ${stats.elapsedMin}m)`;
}

export async function coachTurn(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new CoachError(400, "Malformed turn request.");
  }

  const requestedCoach = input.coach || input.coachId || "david";
  const coach = lookupCoach(requestedCoach) || listCoaches()[0];
  if (!coach) {
    throw new CoachError(400, "Choose a coach.");
  }

  const { text, audio, history = [], workout, sessionId } = input;
  const safeSessionId = normalizeSessionId(sessionId);
  const safeWorkout = sanitizeWorkoutSnapshot(workout);

  const hasText =
    typeof text === "string" && text.trim().length > 0 && text.length <= 1500;
  const hasAudio =
    audioTypes.has(audio?.mimeType) &&
    typeof audio?.data === "string" &&
    audio.data.length > 0 &&
    audio.data.length <= 4_000_000 &&
    /^[A-Za-z0-9+/]+=*$/.test(audio.data);

  if (
    hasText === hasAudio ||
    !Array.isArray(history) ||
    history.length > 12 ||
    history.some(
      (m) =>
        !m ||
        !["user", "model"].includes(m.role) ||
        typeof m.text !== "string" ||
        m.text.length > 3000,
    )
  ) {
    throw new CoachError(400, "Send one message or a short voice recording.");
  }

  if (!process.env.GEMINI_API_KEY) {
    throw new CoachError(503, "Coach service is not configured.");
  }

  const comparison = await buildComparisonContext({
    sessionId: safeSessionId,
    workout: safeWorkout,
  });
  const stats = comparison.summaryStats;
  const resolvedVoice = resolveVoice({ coach });

  const envModel = String(process.env.GEMINI_COACH_MODEL || "").trim();
  const model = MODEL_NAME_RE.test(envModel) ? envModel : "gemini-3.1-flash-lite";
  const deltaSign = stats.deltaBpm >= 0 ? "+" : "";

  const instructions = `${coach.personaPrompt}
Answer in the runner's language in 1 to 3 concise, natural sentences suitable for voice playback (no markdown bullets, no asterisks).
You have LIVE watch heart-rate telemetry and Strava historical baseline data connected for this demo session:
- Route: ${stats.route} (${stats.periodLabel})
- Elapsed time: ${stats.elapsedMin} min | Distance: ${stats.distanceKm} km
- Live Heart Rate right now: ${stats.currentHr} bpm vs Normal Strava baseline at ${stats.elapsedMin}m: ${stats.baselineHrAtMinute} bpm (difference: ${deltaSign}${stats.deltaBpm} bpm / ${deltaSign}${stats.deltaPct}%, status: ${stats.status})
- Live Pace: ${stats.livePaceFormatted} vs Normal Pace: ${stats.baselinePaceFormatted}
- Weekly distance (last 7 days): ${stats.weeklyTotalKm} km
- Recovery today: Resting HR ${stats.restingHrToday} bpm (baseline ${stats.restingHrBaseline}), HRV ${stats.hrvTodayMs} ms
- Workout state: ${JSON.stringify(safeWorkout)}

Rules:
- Only cite the telemetry numbers when relevant to the runner's question (e.g. heart rate, pace, weekly distance, recovery, effort). Do NOT bring up heart rate when the runner is simply setting a workout duration or saying hello.
- Set visual.needed = true ONLY when the runner asks for a chart/visual OR asks about heart rate, pace trends, weekly mileage, or recovery (e.g., "Is my heart rate higher now than normally at this time?", "How's my pace trend?", "How many km did I run this week?", "How is my recovery looking?").
- Set visual.needed = false for greetings, encouragement, or workout planning/duration changes ("I only have 20 minutes").
- Pick reaction carefully: "callout" when HR is elevated or pushing cadence, "celebrate" for finished runs/wins/PRs, "thinking" when analyzing data/charts or adapting a workout plan, "listen" for open check-ins, or "none" for neutral quick replies.
- For an unintelligible audio recording, ask for a repeat and do not invent speech.`;

  const response = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/" +
      encodeURIComponent(model) +
      ":generateContent",
    {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(30000),
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": process.env.GEMINI_API_KEY,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: instructions }] },
        contents: [
          ...history.map((m) => ({ role: m.role, parts: [{ text: m.text }] })),
          {
            role: "user",
            parts: hasAudio
              ? [
                  {
                    text: "Listen to the attached recording. First transcribe the spoken words faithfully into the transcript field (including if they are a question). Then answer those words as the coach in reply, setting reaction and visual appropriately.",
                  },
                  { inlineData: audio },
                ]
              : [{ text: text.trim() }],
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: schema,
        },
      }),
    },
  );

  if (!response.ok) {
    throw new CoachError(
      response.status === 429 ? 429 : 502,
      response.status === 429
        ? "Coach quota reached. Try again shortly."
        : "Gemini could not answer this turn.",
    );
  }

  const result = await response.json();
  const raw = result.candidates?.[0]?.content?.parts
    ?.filter((p) => p.text && !p.thought)
    .map((p) => p.text)
    .join("");
  if (!raw) throw new CoachError(502, "No reply received. Please try again.");

  let turn;
  try {
    turn = JSON.parse(raw);
  } catch {
    throw new CoachError(502, "Could not parse the coach reply.");
  }

  if (
    typeof turn.reply !== "string" ||
    !turn.reply.trim() ||
    typeof turn.transcript !== "string"
  ) {
    throw new CoachError(502, "Could not read the coach reply.");
  }

  const effectiveUserMessage = hasText ? text.trim() : turn.transcript.trim();
  const fallbackVisual = inferVisualFallback(effectiveUserMessage);

  const rawVisual = turn.visual && typeof turn.visual === "object" ? turn.visual : {};
  const visualNeeded = Boolean(rawVisual.needed || fallbackVisual?.needed);
  const visualMetric = VALID_METRICS.has(rawVisual.metric)
    ? rawVisual.metric
    : fallbackVisual?.metric || "hr_comparison";
  const visualTitle =
    (typeof rawVisual.title === "string" && rawVisual.title.trim()) ||
    fallbackVisual?.title ||
    "Heart Rate vs Normal";
  const visualPrompt =
    (typeof rawVisual.prompt === "string" && rawVisual.prompt.trim()) ||
    fallbackVisual?.prompt ||
    effectiveUserMessage;

  let reaction = VALID_REACTIONS.has(turn.reaction) ? turn.reaction : "none";
  if (reaction === "none" && visualNeeded) {
    reaction = stats.status === "elevated" ? "callout" : "thinking";
  }

  let chart = null;
  if (visualNeeded) {
    const metricComparison =
      visualMetric === comparison.metric
        ? comparison
        : await buildComparisonContext({
            sessionId: safeSessionId,
            workout: safeWorkout,
            metric: visualMetric,
          });

    const generated = await generateEspressoSvg({
      question: effectiveUserMessage,
      title: visualTitle,
      prompt: visualPrompt,
      metric: visualMetric,
      liveSeries: metricComparison.liveSeries,
      baselineSeries: metricComparison.baselineSeries,
      weeklyDistanceKm: metricComparison.weeklyDistanceKm,
      recoveryHistory: metricComparison.recoveryHistory,
      summaryStats: metricComparison.summaryStats,
    });

    chart = {
      title: generated.title,
      subtitle: buildChartSubtitle(visualMetric, metricComparison.summaryStats),
      metric: visualMetric,
      svg: generated.svg,
      source: generated.source,
      latencyMs: generated.latencyMs,
      summary: {
        currentHr: metricComparison.summaryStats.currentHr,
        baselineHrAtMinute: metricComparison.summaryStats.baselineHrAtMinute,
        deltaBpm: metricComparison.summaryStats.deltaBpm,
        elapsedMin: metricComparison.summaryStats.elapsedMin,
        status: metricComparison.summaryStats.status,
      },
    };
  }

  const reactionClip =
    reaction !== "none" && coach.reactions?.[reaction]
      ? coach.reactions[reaction]
      : null;

  return {
    reply: turn.reply.trim().slice(0, 3000),
    transcript: turn.transcript.trim().slice(0, 1500),
    planMinutes:
      Number.isInteger(turn.planMinutes) &&
      turn.planMinutes >= 1 &&
      turn.planMinutes <= 180
        ? turn.planMinutes
        : 0,
    reaction,
    reactionClip,
    coachId: coach.id,
    coachName: coach.name,
    voiceId: resolvedVoice.voiceId,
    voiceStyle: resolvedVoice.styleId,
    visual: {
      needed: visualNeeded,
      title: visualTitle,
      prompt: visualPrompt,
      metric: visualMetric,
    },
    chart,
    telemetrySummary: stats,
  };
}
