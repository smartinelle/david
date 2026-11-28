import { getCoach, listCoaches, rosterFor } from "./coaches.mjs";
import { rideChart, illustrateChart } from "./ride-chart.mjs";
import { stateFor, chartCatalog, saveTurn, saveChart, cachedTurn, thin } from "./workouts.mjs";
import {chartColors, planTimeline, reviseChart} from "./chart-library.mjs";
import { randomUUID } from "node:crypto";
import { resolveVoice } from "./gradium.mjs";

const LEGACY_COACH_MAP = {
  steady: "luca",
  spark: "nia",
  sarge: "david",
  lab: "mei",
};

const VALID_REACTIONS = new Set([
  "none",
  "listen",
  "callout",
  "celebrate",
  "thinking",
]);
const VALID_METRICS = new Set([
  "hr_comparison",
  "pace_trend",
  "weekly_distance",
  "recovery",
]);

const MODEL_NAME_RE = /^[a-zA-Z0-9._-]{1,80}$/;

const audioTypes = new Set([
  "audio/mp4",
  "audio/webm",
  "audio/wav",
  "audio/ogg",
]);

const schema = {
  type: "OBJECT",
  required: ["reply", "transcript", "planMinutes", "reaction", "visual", "workoutIntent"],
  properties: {
    reply: {
      type: "STRING",
      description:
        "A concise spoken answer based on the supplied measured data.",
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
    workoutIntent: {
      type: "STRING", enum: ["none","offer_run","offer_ride","start_run","start_ride","confirm_start"],
      description: "Use start_run or start_ride only for an explicit instruction to start recording now. Use confirm_start for an affirmative answer to the immediately preceding start offer. For a planned workout ask when they want to start and invite them to say start; use offer_run or offer_ride. Future plans, questions about starting, refusals, and negated commands never start recording.",
    },
    routeRequested: {
      type: "BOOLEAN",
      description:
        "True when the athlete asks to find a route, destination, map or directions.",
    },
    planSteps: {
      type: "ARRAY",
      items: { type: "STRING" },
      description:
        "Ordered workout steps with timing when agreeing a new plan, otherwise empty.",
    },
    reaction: {
      type: "STRING",
      enum: ["none", "listen", "callout", "celebrate", "thinking"],
      description:
        "Visual reaction pose for the corner coach character: celebrate for milestones/PRs/finished runs, callout for high HR alerts or pushing effort, thinking for analyzing charts/splits/plans, listen for open check-ins, none for neutral.",
    },
    visual: {
      type: "OBJECT",
      required: ["needed"],
      properties: {
        windowSeconds: {
          type: "INTEGER",
          description:
            "Trailing window requested by the athlete, 0 for entire session.",
        },
        needed: {
          type: "BOOLEAN",
          description:
            "True when asked to show the plan, visualize intervals, recall or edit a saved chart. Otherwise true when the runner explicitly asks for a chart/graph OR asks a question about their heart rate, pace, weekly distance, or recovery vs normal/baseline. Must be FALSE for greetings, casual check-ins, or casual planning without a visual request.",
        },
        savedChartId: {type:"STRING", description:"For a request to reopen or restyle a saved graph, copy its exact id from savedCharts. Omit for a newly measured or planned graph."},
        color: {type:"STRING", enum:chartColors, description:"Series color, only when requested."},
        title: {type:"STRING", description:"Replacement chart title, only for explicit rename requests."},
        metric: {
          type: "STRING",
          enum: ["hr_comparison", "pace_trend", "weekly_distance", "recovery", "session_plan"],
          description: "Required when needed is true. Choose the dataset for this graph.",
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

export async function coachTurn(input, athlete) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new CoachError(400, "Malformed turn request.");
  }

  if (input.action === "illustrate") {
    const existing = await cachedTurn(athlete, input.turnId);
    if (!existing?.chart) throw new CoachError(404, "Chart unavailable.");
    if (!existing.chart.illustrationTurnId) return existing.chart;
    const chart = await illustrateChart(existing.chart);
    return saveChart(athlete, input.turnId, chart);
  }

  const requestedCoach = input.coach || input.coachId || "david";
  const coach = lookupCoach(requestedCoach) || (await rosterFor(athlete)).find(c => c.id === requestedCoach) || listCoaches()[0];
  if (!coach) {
    throw new CoachError(400, "Choose a coach.");
  }

  const { text, audio } = input;
  const id = input.turnId || randomUUID();
  const existing = await cachedTurn(athlete, id);
  if (existing) return existing;
  const [state, savedCharts] = await Promise.all([
    stateFor(athlete, { forCoach: true }),
    chartCatalog(athlete),
  ]);
  const sessionTurns = Number.isFinite(input.chatStartedAt)
    ? state.turns.filter(turn => new Date(turn.at).getTime() >= input.chatStartedAt)
    : state.turns;
  const history = sessionTurns.slice(-6).flatMap((t) => [
    { role: "user", text: t.message },
    { role: "model", text: t.answer.reply },
  ]);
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

  const w = state.workout;
  const context = {
    selectedSport: input.selectedSport === "ride" ? "ride" : "run",
    lastStartOffer: sessionTurns.at(-1)?.answer.offeredSport || null,
    plan: state.plan,
    savedCharts,
    recent: state.recent,
    weeklyKm: state.weekly,
    workout: w && {
      sport: w.sport,
      status: w.status,
      elapsedSeconds: Math.round(
        (w.elapsedMs +
          (w.status === "active" ? Math.max(0, Date.now() - w.changed) : 0)) /
          1000,
      ),
      distanceM: w.distanceM,
      avgHr: w.avgHr,
      peakHr: w.peakHr,
      latestHr:
        w.latestHr &&
        (w.status === "finished" || Date.now() - w.latestHr.at < 15000)
          ? w.latestHr.value
          : null,
      hrByMinute: thin(w.hr, 25).map(([t, v]) => [
        Number(((t - w.started) / 60000).toFixed(2)),
        v,
      ]),
      speedKmhByMinute: thin(w.speed, 25).map(([t, v]) => [
        Number(((t - w.started) / 60000).toFixed(2)),
        Math.round(v * 3.6),
      ]),
    },
  };
  const resolvedVoice = resolveVoice({ coach });
  const override = process.env.GEMINI_COACH_MODEL || "";
  const model = MODEL_NAME_RE.test(override)
    ? override
    : "gemini-3.1-flash-lite";
  const instructions =
    coach.personaPrompt +
    " Reply in the athlete’s language in one to three sentences. Use only measured facts supplied here. Strava and Apple Watch are disconnected. Unknown or missing data must stay unknown, never assume a baseline, route or elevation. No route search results or elevation are supplied; for navigation direct the athlete to pick a destination on the map. Offer a plan using sport and timed steps; change it only when agreed. You can start workout recording. When settling a plan ask when to begin, inviting the athlete to say start. Start immediately only on their explicit instruction or confirmation of your last start offer. Use the discussed sport, otherwise the selected sport. For an open workout report its actual status. For voice faithfully transcribe the words. Use session_plan for a visual of planned efforts, including a graph of the whole session after discussing intervals. For chart restyling set visual.needed and use the referenced savedCharts id. Its data is a historical snapshot. When asked which graphs are saved, list their titles. Do not claim that an image was displayed in your spoken reply. Request a visual when it helps, and set its time window from the question. Athlete data: " +
    JSON.stringify(context);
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

  const rawVisual = turn.visual || {};
  const visualMetric = VALID_METRICS.has(rawVisual.metric)
    ? rawVisual.metric
    : "hr_comparison";
  let chart = null;
  if (rawVisual.needed && rawVisual.savedChartId) {
    if (context.savedCharts.some(c => c.id === rawVisual.savedChartId)) {
      const original = await cachedTurn(athlete, rawVisual.savedChartId);
      if (original?.chart) chart = reviseChart(original.chart, rawVisual.savedChartId, rawVisual);
    }
  } else if (rawVisual.needed && rawVisual.metric === "session_plan") {
    const plan = turn.planMinutes && turn.planSteps?.length
      ? {minutes:turn.planMinutes, steps:turn.planSteps} : state.plan;
    chart = planTimeline(plan);
    if (chart && (process.env.F13_API_KEY || process.env.ESPRESSO_API_KEY)) {
      chart.artPrompt = "A small editorial running shoe illustration in burnt orange for a planned intervals chart. No text or numbers.";
      if (input.deferIllustration === true) chart.illustrationTurnId = id;
      else chart = await illustrateChart(chart);
    }
  } else if (rawVisual.needed) {
    chart = await rideChart(
        visualMetric,
        w,
        state.weekly,
        Math.min(86400, Math.max(0, Number(rawVisual.windowSeconds) || 0)),
        input.deferIllustration === true ? id : null,
      );
  }
  const reaction = VALID_REACTIONS.has(turn.reaction) ? turn.reaction : "none";
  const reactionClip =
    reaction !== "none" && coach.reactions?.[reaction]
      ? coach.reactions[reaction]
      : null;

  const answer = {
    turnId: id,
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
    planSteps: Array.isArray(turn.planSteps)
      ? turn.planSteps
          .filter((x) => typeof x === "string")
          .slice(0, 20)
          .map((x) => x.slice(0, 250))
      : [],
    routeRequested: turn.routeRequested === true,
    chart,
  };
  const utterance = (hasText ? text : turn.transcript).trim();
  const canStart = !w || w.status === "finished";
  const offer = sessionTurns.at(-1)?.answer.offeredSport;
  const intent = turn.workoutIntent;
  let startSport = null;
  if (canStart) {
    if (/^start[.!]?$/i.test(utterance)) startSport = offer || (intent === "start_ride" ? "ride" : intent === "start_run" ? "run" : context.selectedSport);
    else if (intent === "confirm_start") startSport = offer;
    else if (intent === "start_run" || intent === "start_ride") startSport = intent.slice(6);
    if (!startSport && (intent === "offer_run" || intent === "offer_ride")) answer.offeredSport = intent.slice(6);
  }
  return saveTurn(
    athlete,
    id,
    hasText ? text.trim() : answer.transcript,
    answer,
    w?.id || null,
    startSport,
  );
}
