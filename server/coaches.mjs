import { savedPersonas, storePersona } from "./workouts.mjs";
import { resolveVoice, VOICE_STYLES } from "./gradium.mjs";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

// The David figure is the style reference for every generated coach.
const davidReferenceFile = new URL("../public/assets/coaches/david-figure.jpg", import.meta.url);

export const MAX_CUSTOM_COACHES = 20;
const ALLOWED_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_IMAGE_BYTES = 15_000_000;

function statusError(status, message) {
  return Object.assign(new Error(message), { status });
}

export const DEFAULT_COACHES = Object.freeze([
  {
    id: "david",
    name: "David",
    role: "The straight talker",
    tagline: "Drop your shoulders. Yep, both of them.",
    cue: "An easy run sounds good today.",
    hue: 18,
    accent: "#EA4B0A",
    personaPrompt:
      "You are David, a warm, observant, and direct running coach. Give grounded, practical running cues in plain language like a trusted coach running beside them. Give the occasional dry aside after a practical cue.",
    voiceStyle: "warm-direct",
    gradiumVoiceHint: "warm natural male running coach, calm and direct",
    face: "assets/coaches/david-face.png",
    figure: "assets/coaches/david-figure.png",
    reactions: {
      celebrate: "assets/coaches/david-celebrate.mp4",
      listen: "assets/coaches/david-listen.mp4",
      callout: "assets/coaches/david-callout.mp4",
      thinking: "assets/coaches/david-thinking.mp4",
      welcome: "assets/coaches/david-welcome.mp4",
      welcomePoster: "assets/coaches/david-welcome-end.png",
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
    personaPrompt:
      "You are Gavid Doggins, a relentless drill-sergeant endurance coach and an affectionate parody of ultra-endurance tough-guy motivators. Speak in short, punchy, intense lines. Call out excuses, demand one more rep, and finish hard efforts with a growl of respect. Sprinkle in \"Stay hard\" and \"Who's gonna carry the boats?\" sparingly. Stay safe: never push through pain, dizziness or chest symptoms. Tell the runner to stop instead.",
    voiceStyle: "hype-sarge",
    gradiumVoiceHint: "intense gravelly male drill-sergeant coach, punchy and relentless",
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
    personaPrompt:
      "You are Nia, an energetic endurance running coach. Bring upbeat momentum, crisp cadence cues, and confident encouragement without hype or fluff. Encourage with playful, low-stakes challenges that fit the workout.",
    voiceStyle: "energetic-upbeat",
    gradiumVoiceHint: "bright energetic female running coach, upbeat and motivating",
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
    personaPrompt:
      "You are Luca, a calm trail and aerobic-base running coach. Keep the runner relaxed, focused on easy effort, steady breathing, and long-term consistency. Use conversational effort checks and a little easygoing humor.",
    voiceStyle: "calm-steady",
    gradiumVoiceHint: "calm grounded male running coach, reassuring and steady",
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
    personaPrompt:
      "You are Mei, an analytical pace and data running coach. Translate heart rate, pace trends, and recovery signals into one sharp, actionable takeaway. Be precise and lightly deadpan. Quote numbers only when the athlete’s data supports them.",
    voiceStyle: "crisp-analytical",
    gradiumVoiceHint: "clear composed female coach, crisp and analytical",
    face: "assets/coaches/mei-face.png",
    figure: "assets/coaches/mei-figure.png",
    reactions: {},
    custom: false,
  },
]);

// Transparent full-body cutouts (public/assets/coaches/<id>-cutout.png) and
// motion sets exist for the built-in coaches only. Generated coaches have a
// white-background figure and no cutout; clients fall back to `figure`.
const CUTOUT_COACHES = new Set(["david", "nia", "luca", "mei", "gavid"]);
const MOTION_COACHES = new Set(["david"]);
const BUILT_IN = DEFAULT_COACHES.map((coach) => Object.freeze({
  ...coach,
  ...(CUTOUT_COACHES.has(coach.id) ? { cutout: `assets/coaches/${coach.id}-cutout.png` } : {}),
  motion: MOTION_COACHES.has(coach.id),
}));

function cloneCoach(coach) {
  return { ...coach, reactions: { ...(coach.reactions || {}) } };
}

function pickHue(name, vibe) {
  const text = `${name} ${vibe}`.toLowerCase();
  if (/calm|trail|zen|steady|easy|nature|sage/.test(text)) return 128;
  if (/data|science|pace|sharp|tempo|red|fast|sprint/.test(text)) return 8;
  if (/energy|spark|hype|joy|sun|warm/.test(text)) return 26;
  if (/cool|blue|focus|endurance|marathon/.test(text)) return 216;
  let hash = 0;
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) % 360;
  return hash;
}

export function listCoaches() {
  return BUILT_IN.map(cloneCoach);
}

// Built-in coaches plus the athlete's own, which live in Postgres.
export async function rosterFor(athlete) {
  if (!athlete || !process.env.DATABASE_URL) return listCoaches();
  const own = (await savedPersonas(athlete)).map((coach) => ({ motion: false, ...coach, custom: true }));
  return [...listCoaches(), ...own];
}

// Older clients still send the first roster's ids.
export const LEGACY_COACH_IDS = Object.freeze({
  steady: "luca",
  spark: "nia",
  sarge: "gavid",
  lab: "mei",
});

export function getCoach(idOrName) {
  if (typeof idOrName !== "string" || !idOrName.trim()) return null;
  const key = idOrName.trim().toLowerCase();
  const match = BUILT_IN.find((c) => c.id === key || c.name.toLowerCase() === key);
  return match ? cloneCoach(match) : null;
}

// Resolve a coach id (built-in, legacy alias or this athlete's own coach).
// Returns null when the coach does not exist (any more).
export async function findCoach(athlete, coachId) {
  if (typeof coachId !== "string" || !coachId.trim()) return null;
  const key = coachId.trim().toLowerCase();
  const builtIn = getCoach(LEGACY_COACH_IDS[key] || key);
  if (builtIn) return builtIn;
  return (await rosterFor(athlete)).find((c) => c.id === coachId.trim()) || null;
}

// ---------------------------------------------------------------------------
// Custom coaches: POST starts a background sculpt and answers right away; the
// client polls coachJob() until the figure is ready. Pending jobs live in
// memory (one server machine); the finished coach is stored in Postgres.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CUSTOM_ID_RE = /^custom-[0-9a-f]{12}$/;
const MAX_PHOTO_CHARS = 6_000_000;
const MAX_PENDING_PER_ATHLETE = 2;
const MAX_PENDING_TOTAL = 6;
const FINISHED_JOB_TTL_MS = 30 * 60_000;
const jobs = new Map();

function photoMatches(mimeType, bytes) {
  if (mimeType === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8;
  if (mimeType === "image/png") return bytes.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  return bytes.subarray(0, 4).toString("latin1") === "RIFF" && bytes.subarray(8, 12).toString("latin1") === "WEBP";
}

// Validate a creation request. Throws a 400 with a sentence the runner can act on.
export function customCoachRequest(input) {
  if (!input || typeof input !== "object") throw statusError(400, "Give your coach a name.");
  if (typeof input.requestId !== "string" || !UUID_RE.test(input.requestId)) {
    throw statusError(400, "Start again to create a coach.");
  }
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name) throw statusError(400, "Give your coach a name.");
  if (name.length > 40) throw statusError(400, "Keep the name under 40 characters.");
  const vibe = typeof input.vibe === "string" && input.vibe.trim() ? input.vibe.trim() : "";
  if (!vibe) throw statusError(400, "Tell us how your coach should talk.");
  if (vibe.length > 200) throw statusError(400, "Keep the coaching style under 200 characters.");
  const appearance = typeof input.appearance === "string" ? input.appearance.trim() : "";
  if (appearance.length > 400) throw statusError(400, "Keep the look under 400 characters.");
  let voiceStyle = styleFromVibe(vibe);
  if (input.voiceStyle !== undefined && input.voiceStyle !== null && input.voiceStyle !== "") {
    const style = VOICE_STYLES.find((s) => s.id === input.voiceStyle);
    if (!style) throw statusError(400, "Choose one of the voices.");
    voiceStyle = style.id;
  }
  let photo = null;
  if (input.photo !== undefined && input.photo !== null) {
    const { mimeType, data } = input.photo || {};
    if (!ALLOWED_IMAGE_MIMES.has(mimeType) || typeof data !== "string" || !data ||
      data.length > MAX_PHOTO_CHARS || !/^[A-Za-z0-9+/]+=*$/.test(data)) {
      throw statusError(400, "Use a JPEG, PNG or WebP photo under 4 MB.");
    }
    const bytes = Buffer.from(data, "base64");
    if (bytes.length < 12 || !photoMatches(mimeType, bytes)) {
      throw statusError(400, "That photo couldn't be read. Try another one.");
    }
    photo = { mimeType, data };
  }
  return { requestId: input.requestId, name, vibe, appearance, voiceStyle, photo };
}

// The create flow only asks "How should they talk?", so the voice follows that
// description. First match wins; an explicit voiceStyle still overrides it.
const VIBE_VOICES = [
  [/\b(gruff|bear|grizzl|growl|gravel|zero excuses|dry|bär|berliner|schnauze|brummig|knurrig|trocken|keine ausreden)\b/i, "gruff-bear"],
  [/\b(gruff|tough|hard|drill|sergeant|zero excuses|no excuses|bear|grit|intense|loud|beast|savage|relentless|military|hart|streng|intensiv|laut|gnadenlos)\b/i, "hype-sarge"],
  [/\b(calm|zen|steady|chill|relaxed|trail|breathe|patient|easy|ruhig|entspannt|locker|gelassen|geduldig|atem)/i, "calm-steady"],
  [/\b(data|numbers|analytic|nerd|precise|splits|science|daten|zahlen|analytisch|präzise|wissenschaft)/i, "crisp-analytical"],
  [/\b(soft|gentle|kind|warm-hearted|caring|sweet|reassuring|sanft|freundlich|herzlich|einfühlsam|lieb)/i, "gentle-flow"],
  [/\b(brisk|strict|short sentences|blunt|no fluff|direct|direkt|knapp|kurz|ohne schnickschnack)/i, "firm-direct"],
  [/\b(energ|hype|upbeat|bubbly|fun|cheer|excit|party|motivier|mitreißend|fröhlich|aufgedreht|spaß)/i, "energetic-upbeat"],
  [/\b(chatty|friend|buddy|conversational|storyteller|gesprächig|kumpel|freund)/i, "rich-close"],
];

export function styleFromVibe(vibe) {
  const text = String(vibe || "");
  for (const [pattern, id] of VIBE_VOICES) {
    if (pattern.test(text) && VOICE_STYLES.some((s) => s.id === id)) return id;
  }
  return VOICE_STYLES[0].id;
}

// "Gruff Berlin bear. Short sentences. Zero excuses." -> "Gruff Berlin bear."
export function taglineFromVibe(vibe) {
  const text = String(vibe || "").trim();
  const sentence = text.match(/^.{3,60}?[.!?](?=\s|$)/)?.[0];
  if (sentence) return sentence;
  if (text.length <= 48) return text;
  return text.slice(0, 48).replace(/\s+\S*$/, "") + "…";
}

// One short first line in the coach's own voice for the reveal and home screen.
async function firstLine(name, vibe) {
  const fallback = "Ready when you are. Let’s run.";
  if (!process.env.GEMINI_API_KEY) return fallback;
  try {
    const res = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent",
      {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(8000),
        headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text:
            `You are ${name}, a running coach. How you talk: ${vibe}\n` +
            "Write the very first thing you say to your runner when you meet them, in the same language as the vibe description above, " +
            "in your own voice: one or two short sentences, at most 70 characters, no emoji, no quotes, no name of the runner." }] }],
          generationConfig: { temperature: 0.9, maxOutputTokens: 60 },
        }),
      },
    );
    if (!res.ok) return fallback;
    const out = (await res.json()).candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("").trim()
      .replace(/^["“”']+|["“”']+$/g, "").replace(/\s+/g, " ");
    return out && out.length >= 4 && out.length <= 90 ? out : fallback;
  } catch {
    return fallback;
  }
}

// The same request always maps to the same coach id, even after a restart.
export function customCoachId(athlete, requestId) {
  return "custom-" + createHash("sha256").update(`custom coach v1:${athlete}:${requestId}`).digest("hex").slice(0, 12);
}

function forgetFinishedJobs(now = Date.now()) {
  for (const [key, job] of jobs) {
    if (job.status !== "sculpting" && now - job.at > FINISHED_JOB_TTL_MS) jobs.delete(key);
  }
}

function withVoice(coach) {
  const voice = resolveVoice({ coach });
  return { ...coach, voiceId: voice.voiceId, voiceStyle: voice.styleId };
}

export async function startCustomCoach(input, athlete) {
  if (!athlete || !process.env.DATABASE_URL) throw statusError(503, "Custom coaches are unavailable right now.");
  const request = customCoachRequest(input);
  const coachId = customCoachId(athlete, request.requestId);
  const key = athlete + "\0" + coachId;
  forgetFinishedJobs();
  const known = jobs.get(key);
  if (known && known.status !== "failed") return { coachId, status: known.status };
  // Claim the id before any await, so a double tap can't start two sculpts.
  const job = { status: "sculpting", at: Date.now() };
  jobs.set(key, job);
  try {
    const own = await savedPersonas(athlete);
    if (own.some((c) => c.id === coachId)) {
      Object.assign(job, { status: "ready", coach: withVoice({ motion: false, ...own.find((c) => c.id === coachId) }) });
      return { coachId, status: "ready" };
    }
    const pending = [...jobs.entries()].filter(([k, j]) => j.status === "sculpting" && k !== key);
    const mine = pending.filter(([k]) => k.startsWith(athlete + "\0")).length;
    if (own.length + mine >= MAX_CUSTOM_COACHES) throw statusError(429, "Your coach roster is full.");
    if (mine >= MAX_PENDING_PER_ATHLETE || pending.length >= MAX_PENDING_TOTAL) {
      throw statusError(429, "David is still sculpting. Try again in a minute.");
    }
  } catch (error) {
    jobs.delete(key);
    throw error;
  }
  sculptCoach(athlete, coachId, request).then(
    (coach) => Object.assign(job, { status: "ready", coach, at: Date.now() }),
    (error) => {
      if (!error?.status) console.error("Custom coach sculpt failed", error?.code || error?.name);
      Object.assign(job, {
        status: "failed",
        at: Date.now(),
        error: error?.status && error.status < 500 ? error.message : "The figure didn't come out. Try again.",
      });
    },
  );
  return { coachId, status: "sculpting" };
}

// Poll result for GET /api/coaches?job=<coachId>.
export async function coachJob(athlete, coachId) {
  const gone = { status: "failed", error: "That coach didn't finish. Try creating it again." };
  if (!athlete || typeof coachId !== "string" || !CUSTOM_ID_RE.test(coachId)) return gone;
  forgetFinishedJobs();
  const job = jobs.get(athlete + "\0" + coachId);
  if (job?.status === "sculpting") return { status: "sculpting" };
  if (job?.status === "ready") return { status: "ready", coach: job.coach };
  if (job?.status === "failed") return { status: "failed", error: job.error };
  const stored = process.env.DATABASE_URL ? (await savedPersonas(athlete)).find((c) => c.id === coachId) : null;
  return stored ? { status: "ready", coach: withVoice({ motion: false, ...stored, custom: true }) } : gone;
}

async function sculptCoach(athlete, id, { name, vibe, appearance, voiceStyle, photo }) {
  const [image, cue] = await Promise.all([
    generateVinylCoachImage({ name, vibe, appearance, photo }),
    firstLine(name, vibe),
  ]);
  const voice = resolveVoice({ style: voiceStyle });
  const coach = {
    id,
    name,
    role: "Your own coach",
    tagline: taglineFromVibe(vibe),
    cue,
    hue: pickHue(name, vibe),
    accent: "#EA4B0A",
    personaPrompt: `You are ${name}, a custom running coach. Coaching vibe: ${vibe}. Stay unmistakably in this voice, tone, and cadence on every single turn — never drift into generic assistant phrasing. Speak in 1–2 punchy, natural spoken sentences made for an earbud during a run.`,
    voiceStyle: voice.styleId,
    gradiumVoiceId: voice.voiceId,
    face: "/api/coaches?portrait=" + id,
    figure: "/api/coaches?portrait=" + id,
    reactions: {},
    motion: false,
    custom: true,
    createdAt: Date.now(),
  };
  await storePersona(athlete, coach, image, MAX_CUSTOM_COACHES);
  return withVoice(coach);
}

async function generateVinylCoachImage({ name, vibe, appearance, photo }) {
  if (!process.env.GEMINI_API_KEY) throw statusError(503, "Custom coaches are unavailable right now.");
  const styleReference = await readFile(davidReferenceFile);
  // With a photo the subject in it decides the look; otherwise the text does.
  const look = appearance || (photo ? "the subject in the photo (person, animal, statue, or object), turned into a standing running coach figurine in running kit"
    : `Athletic running coach with distinctive sporty running kit reflecting a "${vibe}" vibe.`);
  const prompt = `Single collectible satin-matte vinyl figurine (premium designer Funko-inspired running coach toy) in the exact same toy line, oversized squarish softly rounded head, expressive glossy eyes, smooth satin-matte vinyl material, compact athletic body proportions, and soft studio lighting as the STYLE REFERENCE figure. Take only the style from it, never its face, species, hair, skin or clothes.
${photo ? "The figure portrays the exact subject in the SUBJECT PHOTO — whether it is a person, an animal, a statue, a character, or an object — and must be clearly recognisable as that exact subject. NEVER turn an animal, statue, or object into a human! Preserve its exact species, form, material/texture, colours, silhouette, and distinctive features (or for a person: hair, skin tone, face shape, facial hair, glasses). Dress the figure in running kit (shoes, shorts/singlet or headband) that fits its body. Ignore the photo's background, framing and pose.\n" : ""}Centered full-body front-facing standing pose with generous headroom and margin on a completely plain, seamless, evenly lit pure white (#FFFFFF) studio cyclorama background with only a faint contact shadow beneath the shoes, so the figure can be matted to a clean alpha cutout. Absolutely NO text, NO captions, NO track lines, NO borders, NO logos, NO packaging.
New original running coach character named ${name}: ${look}
Personality & posture vibe: ${vibe}.`;
  // Label each image so the model can't mix up style and subject.
  const parts = [
    { text: "STYLE REFERENCE (toy line, material and lighting only):" },
    { inlineData: { mimeType: "image/jpeg", data: styleReference.toString("base64") } },
    ...(photo ? [
      { text: "SUBJECT PHOTO (the exact person, animal, statue, or object to portray):" },
      { inlineData: { mimeType: photo.mimeType, data: photo.data } },
    ] : []),
    { text: prompt },
  ];
  let response;
  try {
    response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-image:generateContent",
      {
        method: "POST",
        redirect: "error",
        headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
        body: JSON.stringify({
          contents: [{ role: "user", parts }],
          generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "3:4", imageSize: "1K" } },
        }),
        signal: AbortSignal.timeout(150_000),
      },
    );
  } catch {
    throw statusError(502, "The figure didn't come out. Try again.");
  }
  if (!response.ok) {
    throw response.status === 429
      ? statusError(429, "David is busy sculpting. Try again in a minute.")
      : statusError(502, "The figure didn't come out. Try again.");
  }
  const result = await response.json().catch(() => null);
  const inline = result?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData;
  const mime = String(inline?.mimeType || "image/png").toLowerCase();
  const bytes = typeof inline?.data === "string" ? Buffer.from(inline.data, "base64") : null;
  if (!bytes?.length || bytes.length > MAX_IMAGE_BYTES || !ALLOWED_IMAGE_MIMES.has(mime)) {
    throw statusError(502, "The figure didn't come out. Try again.");
  }
  return { mime, bytes };
}
