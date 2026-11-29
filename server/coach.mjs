import {sceneArt} from "./scene-art.mjs";
import { findCoach } from "./coaches.mjs";
import { generateEspressoSvg } from "./espresso.mjs";
import { rideChart, illustrateChart, RECORDED_METRICS } from "./ride-chart.mjs";
import { stateFor, chartCatalog, chatHistory, saveTurn, saveChart, cachedTurn, thin } from "./workouts.mjs";
import {chartColors, planTimeline, publicChart, samePlan, updatedPlan, reviseChart} from "./chart-library.mjs";
import { plainScene, sceneCommand, sceneTitles } from "./workout-scenes.mjs";
import { randomUUID } from "node:crypto";
import { resolveVoice } from "./gradium.mjs";

// Spoken replies stay below the speech cap (1200 characters in gradium.mjs),
// so text-to-speech never cuts a reply off.
export const MAX_REPLY_CHARS = 600;

const VALID_REACTIONS = new Set([
  "none",
  "listen",
  "callout",
  "celebrate",
  "thinking",
]);
const VALID_METRICS = new Set(Object.keys(RECORDED_METRICS));

const MODEL_NAME_RE = /^[a-zA-Z0-9._-]{1,80}$/;

const audioTypes = new Set([
  "audio/mp4",
  "audio/webm",
  "audio/wav",
  "audio/ogg",
]);

const UNAVAILABLE = "David couldn't answer that. Try again.";

const schema = {
  type: "OBJECT",
  required: ["reply", "transcript", "planMinutes", "planSteps", "planGroups", "reaction", "visual", "workoutIntent"],
  properties: {
    reply: {
      type: "STRING",
      description:
        "A concise spoken answer based on the supplied measured data, at most " + MAX_REPLY_CHARS + " characters.",
    },
    transcript: {
      type: "STRING",
      description:
        "Verbatim runner speech for audio input, empty string for typed input.",
    },
    planMinutes: {
      type: "INTEGER",
      description:
        "Full updated total minutes ONLY when the athlete explicitly asks to plan, build, or revise a timed workout session. MUST be 0 for general advice, warm-up tips, motivation, greetings, or questions.",
    },
    workoutIntent: {
      type: "STRING", enum: ["none","offer_run","offer_ride","start_run","start_ride","confirm_start"],
      description: "Use start_run or start_ride only for an explicit instruction to start recording now. Use confirm_start for an affirmative answer to the immediately preceding start offer. For a planned workout ask when they want to start and invite them to say start; use offer_run or offer_ride. Future plans, questions about starting, refusals, and negated commands never start recording.",
    },
    sceneRequest: {
      type: "STRING", enum: ["none","shuffle", ...Object.keys(sceneTitles)],
      description: "Change the current workout scene only if the athlete asks. Another/random image means shuffle. Asking to turn off the scene or see only the workout chart means plain. The scene catalog is in athlete data. Kebab/döner means kebab, Berghain/club queue means club. Choose for the next workout if none is open. For an unavailable scene, offer the available choices. Requests about graph data, color, routes or workout changes alone leave the scene alone.",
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
        "Complete ordered steps matching your spoken proposal or revision, including unchanged warmup and all repeats and recoveries. Empty for an unchanged plan.",
    },
    planGroups: {
      type: "ARRAY",
      description: "Complete timeline whenever you propose or change a timed plan, even if only the repeat count changes. For 15 minutes easy then ten 30s sprints with 30s jogs: one group repeated once with 900 easy seconds; one group repeated ten times with 30 hard seconds then 30 easy seconds. For an unchanged plan or untimed steps return [].",
      items: { type: "OBJECT", required: ["repeat", "phases"], properties: {
        repeat: {type: "INTEGER"},
        phases: {type: "ARRAY", items: {type: "OBJECT", required: ["seconds","effort"], properties: {
          seconds: {type: "INTEGER"}, effort: {type: "STRING", enum: ["easy","steady","hard"]},
        }}},
      }},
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
            "True whenever the runner asks (in any language) for a chart/graph/visual (including custom or themed graphs like a Döner graph), asks to recall or edit a saved chart, asks to show or visualize the session plan/intervals, or asks about a heart rate, speed/pace, or weekly distance trend. Must be FALSE for greetings, casual check-ins, simple live-value questions, or incomplete/garbled fragments.",
        },
        savedChartId: {type:"STRING", description:"For a request to reopen or restyle a saved graph, copy its exact id from savedCharts. Omit for a newly measured or planned graph."},
        color: {type:"STRING", enum:chartColors, description:"Series color, only when requested."},
        title: {type:"STRING", description:"Short chart title (in the athlete's language) for custom charts or explicit rename requests."},
        prompt: {type:"STRING", description:"Required when metric is custom. Crisp English chart spec for F13 Espresso (<= 350 chars): chart type, exact data/labels in the athlete's language, vibrant #FF5A1F orange accent, #0A0A0A dark ink, no title inside SVG, using ONLY real supplied measured numbers."},
        metric: {
          type: "STRING",
          enum: [...VALID_METRICS, "session_plan", "custom"],
          description: "Required when needed is true. hr_comparison: recorded heart rate over the workout. pace_trend: recorded speed in km/h over the workout. weekly_distance: recorded km per day for the last 7 days. session_plan: the planned efforts. custom: any other requested visual or creative/themed graph (e.g. Döner-Graph, calories, push-ups) drawn with F13 Espresso.",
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

export function liveReadings(snapshot, workout, now = Date.now()) {
  const active = workout?.status === "active";
  function latest(candidates, min, max) {
    return candidates.filter(s => Number.isFinite(s?.at) && now - s.at >= -2000 && now - s.at < 15000
      && Number.isFinite(s.value) && s.value >= min && s.value <= max).sort((a,b) => b.at - a.at)[0]?.value ?? null;
  }
  const hr = latest([snapshot?.hr, active && workout.latestHr], 25, 245);
  const lastSpeed = active && workout.speed?.at(-1);
  const speed = active ? latest([snapshot?.workoutId === workout.id && snapshot.speed,
    lastSpeed && {at: lastSpeed[0], value: lastSpeed[1]}], 0, 35) : null;
  return {heartRateBpm: hr, speedKmh: speed === null ? null : Number((speed * 3.6).toFixed(1)),
    paceSecondsPerKm: speed > 0.3 ? Math.round(1000 / speed) : null};
}

// Direct readouts use the same fresh samples as the coaching prompt. Broader
// questions (trends, effort, advice) still go through the selected coach.
export function quickReadout(text, live, coach = null) {
  if (typeof text !== "string") return null;
  const question = text.toLowerCase().replace(/[’']/g, "").replace(/[?.,!]/g, "").trim();
  const enMatch = /^(?:(?:hey (?:coach|david) )?(?:(?:what(?:s| is| are)|tell me|read(?: out)?|can you (?:tell me|read(?: out)?)) )?(?:my |the )?(?:current |live )?)(heart rate|hr|speed|pace)(?: and (?:my )?(heart rate|hr|speed|pace))?(?: (?:right now|now|please))?$/.exec(question);
  const deMatch = !enMatch && coach
    ? /^(?:(?:hey (?:coach|david) )?(?:(?:wie|was) ist |sag mir |nenne? )?(?:mein(?:e)? |der |das )?(?:aktuelle[rs]? )?)(puls|herzfrequenz|tempo|pace|geschwindigkeit)(?: und (?:mein(?:e)? )?(puls|herzfrequenz|tempo|pace|geschwindigkeit))?(?: (?:gerade|jetzt|bitte))?$/.exec(question)
    : null;
  const match = enMatch || deMatch;
  if (!match) return null;
  const { heartRateBpm, speedKmh, paceSecondsPerKm } = live;
  const keys = [...new Set(match.slice(1).filter(Boolean).map((k) =>
    k === "heart rate" || k === "puls" || k === "herzfrequenz" ? "hr"
      : k === "geschwindigkeit" ? "speed"
        : k === "tempo" ? "pace"
          : k))];
  if (!coach) {
    const values = {
      hr: heartRateBpm === null ? "I don’t have a fresh heart-rate reading." : "Your heart rate is " + heartRateBpm + " beats per minute.",
      speed: speedKmh === null ? "I don’t have a fresh GPS speed." : "Your speed is " + speedKmh.toFixed(1) + " kilometres per hour.",
      pace: paceSecondsPerKm === null ? "I don’t have a current moving pace." : "Your pace is " + Math.floor(paceSecondsPerKm / 60) + " minutes " + paceSecondsPerKm % 60 + " seconds per kilometre.",
    };
    return keys.map((k) => values[k]).join(" ");
  }
  const de = Boolean(deMatch);
  const tag = {
    gavid: de ? " Dranbleiben." : " Stay locked in.",
    nia: de ? " Starkes Tempo!" : " Keep that rhythm!",
    luca: de ? " Schön locker bleiben." : " Stay relaxed.",
    mei: "",
  }[coach.id] ?? "";
  const values = de ? {
    hr: heartRateBpm === null ? "Noch kein Puls-Signal vom Gurt." : `Dein Puls liegt bei ${heartRateBpm}.${tag}`,
    speed: speedKmh === null ? "Drinnen kein GPS-Tempo — lauf nach Gefühl." : `Du läufst ${speedKmh.toFixed(1)} km/h.${tag}`,
    pace: paceSecondsPerKm === null ? "Drinnen kein GPS-Tempo — lauf nach Gefühl." : `Deine Pace ist ${Math.floor(paceSecondsPerKm / 60)}:${String(paceSecondsPerKm % 60).padStart(2, "0")} pro Kilometer.${tag}`,
  } : {
    hr: heartRateBpm === null ? "No heart-rate belt signal yet." : `Heart rate is ${heartRateBpm} bpm.${tag}`,
    speed: speedKmh === null ? "No GPS speed indoors — go by feel." : `Speed is ${speedKmh.toFixed(1)} km/h.${tag}`,
    pace: paceSecondsPerKm === null ? "No GPS pace indoors — go by feel." : `Pace is ${Math.floor(paceSecondsPerKm / 60)}:${String(paceSecondsPerKm % 60).padStart(2, "0")} per km.${tag}`,
  };
  return keys.map((k) => values[k]).join(" ");
}

// Keep a spoken reply under the cap, ending on a sentence where possible.
export function capReply(text, max = MAX_REPLY_CHARS) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const sentence = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  if (sentence >= max / 2) return cut.slice(0, sentence + 1);
  const space = cut.lastIndexOf(" ", max - 1);
  return (space > 0 ? cut.slice(0, space) : cut.slice(0, max - 1)).replace(/[\s,;:–-]+$/, "") + "…";
}

// When no chart is attached, drop sentences that point at one, so the runner
// is never told to look at a graph that isn't there.
export function withoutChartClaims(reply, isGerman = false) {
  const sentences = reply.match(/[^.!?]+(?:[.!?]+|$)\s*/g) || [reply];
  const kept = sentences.filter(s => !(/(?:chart|graph|graf|plot|visual|diagramm?|grafik|kurve|übersicht|bild|darstellung|auswertung)/i.test(s)
    && /(?:here|show|showing|shown|display|displaying|pull(?:ed|ing)? up|see|look|below|above|screen|hier|zeig|anzeig|sieh|unten|oben|bildschirm|erstellt|angepasst)/i.test(s)));
  return kept.join("").trim() || (isGerman ? "Dafür habe ich noch keine aufgezeichneten Daten." : "I don’t have recorded data for that graph yet.");
}

// Every answer leaves the server in one shape, including readouts, scene
// commands and replays of turns stored by older builds.
export function publicAnswer(answer) {
  if (!answer || typeof answer !== "object") return answer;
  return {
    ...answer,
    reply: typeof answer.reply === "string" ? answer.reply : "",
    transcript: typeof answer.transcript === "string" ? answer.transcript : "",
    planMinutes: Number.isInteger(answer.planMinutes) ? answer.planMinutes : 0,
    planSteps: Array.isArray(answer.planSteps) ? answer.planSteps : [],
    planGroups: Array.isArray(answer.planGroups) ? answer.planGroups : null,
    reaction: VALID_REACTIONS.has(answer.reaction) ? answer.reaction : "none",
    reactionClip: typeof answer.reactionClip === "string" ? answer.reactionClip : null,
    routeRequested: answer.routeRequested === true,
    chart: publicChart(answer.chart),
  };
}

function baseAnswer(id, coach, voice) {
  return {
    turnId: id, reply: "", transcript: "", planMinutes: 0, planSteps: [], planGroups: null,
    reaction: "none", reactionClip: null, coachId: coach.id, coachName: coach.name,
    voiceId: voice.voiceId, voiceStyle: voice.styleId, routeRequested: false, chart: null,
  };
}

export async function coachTurn(input, athlete) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new CoachError(400, "Malformed turn request.");
  }

  if (input.action === "scene_art") {
    if (typeof input.scene !== "string" || input.scene === plainScene || !Object.hasOwn(sceneTitles, input.scene)) throw new CoachError(400, "Unknown workout theme.");
    const svg = await sceneArt(input.scene);
    return {scene:input.scene, svg, source:svg ? "espresso" : "template"};
  }

  if (input.action === "illustrate") {
    const existing = await cachedTurn(athlete, input.turnId);
    if (!existing?.chart) throw new CoachError(404, "Chart unavailable.");
    if (!existing.chart.illustrationTurnId) return publicChart(existing.chart);
    const chart = await illustrateChart(existing.chart);
    return publicChart(await saveChart(athlete, input.turnId, chart));
  }

  const coach = await findCoach(athlete, input.coach ?? input.coachId ?? "david");
  if (!coach) throw new CoachError(400, "That coach isn't available any more.");

  const { text, audio } = input;
  const id = input.turnId || randomUUID();
  const existing = await cachedTurn(athlete, id);
  if (existing) return publicAnswer(existing);
  const hasText =
    typeof text === "string" && text.trim().length > 0 && text.length <= 1500;
  const hasAudio =
    audioTypes.has(audio?.mimeType) &&
    typeof audio?.data === "string" &&
    audio.data.length > 0 &&
    audio.data.length <= 4_000_000 &&
    /^[A-Za-z0-9+/]+=*$/.test(audio.data);
  if (hasText === hasAudio) {
    throw new CoachError(400, "Send one message or a short voice recording.");
  }

  const chatStartedAt = Number.isFinite(input.chatStartedAt) ? input.chatStartedAt : null;
  const [state, savedCharts, sessionTurns] = await Promise.all([
    stateFor(athlete, { forCoach: true, chatStartedAt }),
    chartCatalog(athlete),
    chatHistory(athlete, coach.id, chatStartedAt),
  ]);
  const history = sessionTurns.flatMap((t) => [
    { role: "user", text: String(t.message).slice(0, 3000) },
    { role: "model", text: String(t.answer.reply || "").slice(0, 3000) },
  ]);
  const lastStartOffer = sessionTurns.at(-1)?.answer.offeredSport || null;

  const w = state.workout;
  const planChart = planTimeline(state.plan);
  const rawLive = liveReadings(input.live, w);
  const liveContext = {
    ...(rawLive.heartRateBpm !== null ? { heartRateBpm: rawLive.heartRateBpm } : {}),
    ...(rawLive.speedKmh !== null ? { speedKmh: rawLive.speedKmh } : {}),
    ...(rawLive.paceSecondsPerKm !== null ? { paceSecondsPerKm: rawLive.paceSecondsPerKm } : {}),
    ...(w?.status === "active" && rawLive.speedKmh === null && (w.distanceM || 0) < 10 ? { stationaryOrIndoors: true } : {}),
  };
  const context = {
    live: liveContext,
    scenes: sceneTitles,
    selectedSport: input.selectedSport === "ride" ? "ride" : "run",
    lastStartOffer,
    plan: state.plan && { minutes: state.plan.minutes, steps: state.plan.steps, groups: state.plan.groups },
    chartsWithData: {
      hr_comparison: Boolean(w?.hr.length),
      pace_trend: Boolean(w?.speed.length),
      weekly_distance: true,
      session_plan: Boolean(planChart),
    },
    savedCharts,
    recent: state.recent,
    weeklyKm: state.weekly,
    workout: w && {
      scene: w.scene?.title,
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
      hrByMinute: thin(w.hr, 25).map(([t, v]) => [
        Number(((t - w.started) / 60000).toFixed(2)),
        v,
      ]),
      speedKmhByMinute: thin(w.speed, 25).map(([t, v]) => [
        Number(((t - w.started) / 60000).toFixed(2)),
        Number((v * 3.6).toFixed(1)),
      ]),
    },
  };
  const resolvedVoice = resolveVoice({ coach });
  const answer = baseAnswer(id, coach, resolvedVoice);
  const openWorkout = w && w.status !== "finished";

  const requestedScene = sceneCommand(text);
  const readout = requestedScene === "shuffle" ? (openWorkout ? "Here’s a different scene." : "I’ll surprise you when you start.")
    : requestedScene === plainScene ? "I’ll show the standard workout chart."
    : requestedScene ? (openWorkout ? "Here’s " : "Your next workout gets ") + sceneTitles[requestedScene]
    : quickReadout(text, rawLive, coach);
  if (readout) {
    answer.reply = readout;
    // A readout doesn't answer a start offer, so "start" still works after it.
    if (lastStartOffer && !openWorkout) answer.offeredSport = lastStartOffer;
    return publicAnswer(await saveTurn(athlete, id, text.trim(), answer, openWorkout ? w.id : null, null, requestedScene));
  }
  if (!process.env.GEMINI_API_KEY) {
    throw new CoachError(503, "Coaching is unavailable right now.");
  }

  const coachUnavailable = `${coach.name} couldn't answer that. Try again.`;
  const override = process.env.GEMINI_COACH_MODEL || "";
  const model = MODEL_NAME_RE.test(override)
    ? override
    : "gemini-3.1-flash-lite";
  const instructions =
    coach.personaPrompt +
    " ALWAYS reply in the exact same language as the athlete’s LATEST message (English for English, German for German — never stay in an earlier turn’s language if the athlete switched languages). Keep replies to one or two punchy spoken sentences, at most " + MAX_REPLY_CHARS + " characters. Use only measured facts supplied here. NEVER volunteer missing sensors, NEVER sound like a sensor log, and NEVER say 'currently unavailable' or 'my records show'. For a question about current heart rate, speed or pace, read the requested live value aloud with units (a belt can report heart rate before recording starts). If asked for pace or speed while stationaryOrIndoors is true or speed is absent, answer naturally like a human coach (e.g. 'No GPS pace indoors — go by feel' or 'Drinnen kein GPS-Tempo — lauf nach Gefühl'). Never substitute an average or historical sample for a live reading. Speeds are in km/h with one decimal. Unknown or missing data stays unknown — never invent a baseline, route, or elevation. No route search results are supplied; for navigation direct the athlete to pick a destination on the map. Offer a timed plan ONLY when the athlete explicitly asks to plan, build, or revise a workout session — for general advice, warm-up tips, or motivation questions keep planMinutes 0, planSteps [], planGroups [], and visual.needed false. You can start workout recording. When settling a plan ask when to begin, inviting the athlete to say start. Start immediately only on their explicit instruction or confirmation of your last start offer. Use the discussed sport, otherwise the selected sport. For an open workout report its actual status. While workout.status is active or paused, NEVER ask if they want to start a workout and keep workoutIntent none. If the message is an incomplete or garbled voice fragment with no clear request, briefly ask the athlete to repeat themselves in one short sentence without volunteering heart rate, speed, or plans, with visual.needed false, planMinutes 0, and workoutIntent none. For voice faithfully transcribe the words. Use session_plan ONLY when revising/creating a requested timed plan or when the athlete explicitly asks to view their session plan. For a request to change the workout image, set sceneRequest. Use a catalog scene or shuffle. For a scene-only request keep visual.needed false and planMinutes zero. For chart restyling (in English or German, e.g. changing colour or title) set visual.needed true and use the referenced savedCharts id. Its data is a historical snapshot. When asked which graphs are saved, list their titles. chartsWithData says which graphs have recorded data; if the requested one has none, say it hasn’t been recorded yet. Never say in your reply that a chart, graph or image is shown, displayed or below; the app adds a graph beside your reply only when there is data for it. When the athlete asks (in German or English) for a custom, fun, themed, or live visual graph (such as a Döner-Graph, pizza slices, calories, push-ups, or any visualization outside the 3 standard recorded metrics), ALWAYS set visual.needed true, visual.metric 'custom', visual.title to a short title in the athlete’s language, and visual.prompt to a crisp English F13 Espresso chart spec with axis labels in the athlete’s language, no title inside the SVG, and ONLY real supplied measured workout durations/values (never invent a 25-minute axis for a short workout). Only set visual.needed true when the athlete asks (in any language) for a chart/graph/visual or asks about a trend, splits, weekly distance, or session plan, and set its time window from the question. Stay unmistakably in character as " + coach.name + " (" + coach.personaPrompt + ") in 1–2 punchy spoken sentences made for an earbud while running. Athlete data: " +
    JSON.stringify(context);

  let response;
  try {
    response = await fetch(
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
            ...(model === "gemini-3.1-flash-lite" ? {thinkingConfig:{thinkingLevel:"MINIMAL"}} : {}),
            responseMimeType: "application/json",
            responseSchema: schema,
          },
        }),
      },
    );
  } catch {
    throw new CoachError(502, coachUnavailable);
  }

  if (!response.ok) {
    throw response.status === 429
      ? new CoachError(429, `${coach.name} needs a moment. Try again shortly.`)
      : new CoachError(502, coachUnavailable);
  }

  let turn;
  try {
    const result = await response.json();
    const raw = result.candidates?.[0]?.content?.parts
      ?.filter((p) => p.text && !p.thought)
      .map((p) => p.text)
      .join("");
    turn = JSON.parse(raw);
  } catch {
    throw new CoachError(502, coachUnavailable);
  }

  if (
    typeof turn?.reply !== "string" ||
    !turn.reply.trim() ||
    typeof turn.transcript !== "string"
  ) {
    throw new CoachError(502, coachUnavailable);
  }

  const rawVisual = turn.visual && typeof turn.visual === "object" ? turn.visual : {};
  const askedText = (hasText ? text : turn.transcript || "").toLowerCase();
  const isGermanAsk = /[äöüß]|\b(ich|mein|meine|mir|mich|zeig|anzeig|mach|bitte|für|heute|woche|lauf|puls|vorherig|letzte|blau|grün|rot|döner|wie)\b/i.test(askedText);
  const planSport = turn.workoutIntent === "offer_ride" || turn.workoutIntent === "start_ride"
    || /\b(ride|bike|bicycle|cycling|rad|radtour|fahrrad)\b/i.test(askedText)
    ? "ride"
    : context.selectedSport;
  const proposed = updatedPlan(turn, planSport);
  const revision = samePlan(proposed, state.plan) ? null : proposed;
  let chart = null;
  // A saved chart is a snapshot. Reopen it only when the runner points back at
  // it or asks to restyle it; a fresh question ("how far this week?") always
  // gets freshly measured data, even if the model offered an old chart id.
  const pointsBack = /(again|previous|earlier|last (chart|graph)|that (chart|graph|one)|same (chart|graph)|reopen|re-open|colou?r|restyle|rename|bigger|smaller|title|vorherig|letzte[rnms]?|eben|nochmal|noch mal|wieder|farbe|umfärb|färb|blau|rot|grün|orange|gelb|lila|violett|änder|anpass|umbenenn)/i.test(askedText);
  if (!pointsBack) delete rawVisual.savedChartId;
  const askedWords = askedText.trim().split(/\s+/).filter(Boolean);
  const hasVisualStem = /(chart|graph|graf|plot|visual|diagram|show|zeig|anzeig|bild|mal|zeichn|kurv|plan|interval|split|heart|hr\b|bpm|puls|herz|pace|speed|tempo|dist|km|mile|week|woch|streck|trend|recap|kebab|döner|doner|pizza|calori|kalori|pushup|liegestütz)/i.test(askedText);
  const allowVisual = Boolean(rawVisual.needed) && !(askedWords.length <= 2 && !hasVisualStem);
  if (!revision && allowVisual && rawVisual.savedChartId) {
    // An unknown id never falls back to a different chart.
    if (savedCharts.some(c => c.id === rawVisual.savedChartId)) {
      const original = await cachedTurn(athlete, rawVisual.savedChartId);
      if (original?.chart) chart = reviseChart(original.chart, rawVisual.savedChartId, rawVisual);
    }
  } else if (revision || (allowVisual && rawVisual.metric === "session_plan")) {
    const saved = !revision && state.plan?.chartTurnId ? await cachedTurn(athlete, state.plan.chartTurnId) : null;
    const savedLooksEnglish = /\b(minutes|repetitions|seconds|easy run|jog)\b/i.test(saved?.chart?.subtitle || "");
    chart = (saved?.chart && !(isGermanAsk && savedLooksEnglish)) ? saved.chart : planTimeline(revision || state.plan);
  } else if (allowVisual && rawVisual.metric === "custom") {
    const labelLang = isGermanAsk ? "German" : "English";
    const measuredFacts = w
      ? `Actual workout: ${Math.round(w.elapsedMs / 1000)}s, ${w.distanceM || 0}m, avg HR ${w.avgHr || "n/a"} bpm. Weekly km: ${state.weekly.map(d => d.km).join(",")}.`
      : `Weekly km (last 7 days): ${state.weekly.map(d => d.km).join(",")}.`;
    const spec = (typeof rawVisual.prompt === "string" && rawVisual.prompt.trim())
      ? rawVisual.prompt.trim().slice(0, 500)
      : `Chart for "${(hasText ? text : turn.transcript || "").trim().slice(0, 140)}". ${measuredFacts}`;
    const measuredPrompt = `Minimal editorial SVG chart, 640x320, white background, vibrant #FF5A1F orange accent, crisp #0A0A0A dark ink labels, light dotted gridlines. No title inside SVG, no subtitle, no footnote. Use ${labelLang} axis labels, max 5 well-spaced X-axis labels, and clear legible Y-axis numbers. ${spec}`;
    const art = await generateEspressoSvg({ measuredPrompt });
    if (art.source === "espresso" && art.svg) {
      const title = typeof rawVisual.title === "string" && rawVisual.title.trim() ? rawVisual.title.trim().slice(0, 80) : (isGermanAsk ? "Grafik" : "Visual");
      chart = {
        metric: "custom",
        title,
        subtitle: "",
        svg: art.svg,
        illustration: art.svg,
        source: "espresso",
      };
    }
  } else if (allowVisual && VALID_METRICS.has(rawVisual.metric)) {
    // An unknown metric gets no chart rather than a substitute one.
    chart = await rideChart(
        rawVisual.metric,
        w,
        state.weekly,
        Math.min(86400, Math.max(0, Number(rawVisual.windowSeconds) || 0)),
        input.deferIllustration === true ? id : null,
      );
  }
  const reaction = VALID_REACTIONS.has(turn.reaction) ? turn.reaction : "none";
  const reply = capReply(rawVisual.needed && !chart ? withoutChartClaims(turn.reply, isGermanAsk) : turn.reply);

  Object.assign(answer, {
    reply,
    transcript: turn.transcript.trim().slice(0, 1500),
    planMinutes: revision?.minutes || 0,
    planSteps: revision?.steps || [],
    planGroups: revision?.groups || null,
    ...(revision?.sport ? { planSport: revision.sport } : {}),
    reaction,
    reactionClip: reaction !== "none" && coach.reactions?.[reaction] ? coach.reactions[reaction] : null,
    routeRequested: turn.routeRequested === true,
    chart: publicChart(chart),
  });
  const utterance = (hasText ? text : turn.transcript).trim();
  const canStart = !w || w.status === "finished";
  const intent = turn.workoutIntent;
  let startSport = null;
  if (canStart) {
    if (/^start[.!]?$/i.test(utterance)) startSport = lastStartOffer || (intent === "start_ride" ? "ride" : intent === "start_run" ? "run" : context.selectedSport);
    else if (intent === "confirm_start") startSport = lastStartOffer;
    else if (intent === "start_run" || intent === "start_ride") startSport = intent.slice(6);
    if (!startSport && (intent === "offer_run" || intent === "offer_ride")) answer.offeredSport = intent.slice(6);
  }
  return publicAnswer(await saveTurn(
    athlete,
    id,
    hasText ? text.trim() : answer.transcript,
    answer,
    openWorkout ? w.id : null,
    startSport,
    (turn.sceneRequest === "shuffle" || Object.hasOwn(sceneTitles, turn.sceneRequest)) ? turn.sceneRequest : null,
    chatStartedAt,
  ));
}
