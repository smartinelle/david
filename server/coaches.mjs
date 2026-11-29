import { savedPersonas, storePersona } from "./workouts.mjs";
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const repoRoot = new URL("../", import.meta.url);
const coachesAssetDir = new URL("public/assets/coaches/", repoRoot);
const coachesAssetDirPath = path.resolve(fileURLToPath(coachesAssetDir));
const storeFile = new URL(".local/custom-coaches.json", repoRoot);
const davidReferenceFile = new URL("public/assets/coaches/david-figure.jpg", repoRoot);

export const MAX_CUSTOM_COACHES = 20;
const ALLOWED_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);
const SAFE_COACH_ID_RE = /^[a-z0-9-]+$/;
const SAFE_CUSTOM_BASENAME_RE = /^custom-[a-z0-9-]+$/;
const SAFE_COACH_IMAGE_PATH_RE = /^assets\/coaches\/[a-z0-9-]+\.(?:jpg|jpeg|png|webp)$/i;
const SAFE_DATA_IMAGE_URI_RE = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;
const SAFE_REACTION_PATH_RE = /^assets\/coaches\/[a-z0-9-]+\.(?:mp4|webm|mov|jpg|jpeg|png|webp)$/i;
const SAFE_VOICE_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const MAX_IMAGE_BYTES = 15_000_000;
const MAX_VIDEO_BYTES = 25_000_000;

function statusError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function resolveContainedAssetPath(filename) {
  if (
    typeof filename !== "string" ||
    !filename ||
    filename.includes("\0") ||
    filename.includes("/") ||
    filename.includes("\\") ||
    filename.includes("..")
  ) {
    throw statusError(400, "Invalid coach asset filename.");
  }
  const resolved = path.resolve(coachesAssetDirPath, filename);
  if (!resolved.startsWith(coachesAssetDirPath + path.sep)) {
    throw statusError(400, "Coach asset path escapes asset directory.");
  }
  return resolved;
}

function isSafeImageRef(value) {
  return (
    typeof value === "string" &&
    (SAFE_COACH_IMAGE_PATH_RE.test(value) || SAFE_DATA_IMAGE_URI_RE.test(value))
  );
}

function clampHue(value, fallback) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.max(0, Math.min(360, Math.round(value)));
  }
  return Math.max(0, Math.min(360, Math.round(fallback)));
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
    role: "Drill-Sergeant Endurance Coach",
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

let customCoaches = loadCustomCoachesSync();

function sanitizeLoadedCoach(c) {
  if (!c || typeof c !== "object") return null;
  if (typeof c.id !== "string" || !SAFE_COACH_ID_RE.test(c.id)) return null;
  if (typeof c.name !== "string" || !c.name.trim()) return null;
  if (!isSafeImageRef(c.face) || !isSafeImageRef(c.figure)) return null;
  const safeReactions = {};
  if (c.reactions && typeof c.reactions === "object" && !Array.isArray(c.reactions)) {
    for (const [k, v] of Object.entries(c.reactions)) {
      if (
        /^[a-zA-Z0-9_-]{1,32}$/.test(k) &&
        typeof v === "string" &&
        SAFE_REACTION_PATH_RE.test(v)
      ) {
        safeReactions[k] = v;
      }
    }
  }
  const cleanVoiceId =
    typeof c.gradiumVoiceId === "string" && SAFE_VOICE_ID_RE.test(c.gradiumVoiceId.trim())
      ? c.gradiumVoiceId.trim()
      : undefined;
  return {
    ...c,
    id: c.id,
    name: c.name.trim().slice(0, 40),
    hue: clampHue(c.hue, pickHue(c.name, c.tagline || "")),
    ...(cleanVoiceId ? { gradiumVoiceId: cleanVoiceId } : { gradiumVoiceId: undefined }),
    face: c.face,
    figure: c.figure,
    reactions: safeReactions,
    custom: true,
  };
}

function loadCustomCoachesSync() {
  try {
    if (!existsSync(storeFile)) return [];
    const raw = readFileSync(storeFile, "utf8");
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = [];
    for (const item of parsed) {
      const cleaned = sanitizeLoadedCoach(item);
      if (cleaned) {
        if (cleaned.gradiumVoiceId === undefined) delete cleaned.gradiumVoiceId;
        valid.push(cleaned);
        if (valid.length >= MAX_CUSTOM_COACHES) break;
      }
    }
    return valid;
  } catch {
    return [];
  }
}

async function persistCustomCoaches() {
  try {
    await mkdir(new URL(".local/", repoRoot), { recursive: true });
    await writeFile(storeFile, JSON.stringify(customCoaches, null, 2) + "\n", "utf8");
  } catch {
    // Allow read-only serverless runtimes to continue using in-memory store
  }
}

function cloneCoach(coach) {
  return {
    ...coach,
    reactions: { ...(coach.reactions || {}) },
  };
}

function slugify(text) {
  const base = String(text || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 20);
  return base || "coach";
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
  return [...DEFAULT_COACHES, ...customCoaches].map(cloneCoach);
}

export async function rosterFor(athlete) {
  if (!athlete || !process.env.DATABASE_URL) return listCoaches();
  return [...listCoaches(), ...await savedPersonas(athlete)];
}

// Older clients still send the first roster's ids.
export const LEGACY_COACH_IDS = Object.freeze({
  steady: "luca",
  spark: "nia",
  sarge: "gavid",
  lab: "mei",
});

// Resolve a coach id (built-in, legacy alias or this athlete's own coach).
// Returns null when the coach does not exist (any more).
export async function findCoach(athlete, coachId) {
  if (typeof coachId !== "string" || !coachId.trim()) return null;
  const key = coachId.trim().toLowerCase();
  const builtIn = getCoach(LEGACY_COACH_IDS[key] || key);
  if (builtIn) return builtIn;
  return (await rosterFor(athlete)).find((c) => c.id === coachId.trim()) || null;
}

export function getCoach(idOrName) {
  if (typeof idOrName !== "string" || !idOrName.trim()) return null;
  const key = idOrName.trim().toLowerCase();
  const all = [...DEFAULT_COACHES, ...customCoaches];
  const match = all.find(
    (c) => c.id.toLowerCase() === key || c.name.toLowerCase() === key,
  );
  return match ? cloneCoach(match) : null;
}

async function saveGeneratedImage(baseFilename, mimeType, buffer) {
  if (typeof baseFilename !== "string" || !SAFE_CUSTOM_BASENAME_RE.test(baseFilename)) {
    throw statusError(400, "Invalid custom coach asset filename.");
  }
  if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
    throw statusError(502, "Unsupported image type returned by generator.");
  }
  await mkdir(coachesAssetDirPath, { recursive: true });
  const targetJpgPath = resolveContainedAssetPath(`${baseFilename}.jpg`);
  if (mimeType === "image/jpeg") {
    await writeFile(targetJpgPath, buffer);
    return `assets/coaches/${baseFilename}.jpg`;
  }
  const ext = mimeType === "image/webp" ? "webp" : "png";
  const tmpPath = resolveContainedAssetPath(`${baseFilename}.tmp.${ext}`);
  await writeFile(tmpPath, buffer);
  try {
    await execFileAsync("sips", [
      "-s",
      "format",
      "jpeg",
      "-s",
      "formatOptions",
      "90",
      tmpPath,
      "--out",
      targetJpgPath,
    ]);
    await unlink(tmpPath).catch(() => {});
    return `assets/coaches/${baseFilename}.jpg`;
  } catch {
    // Fallback on non-macOS environments (e.g. Linux): keep native extension
    const fallbackPath = resolveContainedAssetPath(`${baseFilename}.${ext}`);
    await writeFile(fallbackPath, buffer);
    await unlink(tmpPath).catch(() => {});
    return `assets/coaches/${baseFilename}.${ext}`;
  }
}

async function generateVinylCoachImage({ id, name, vibe, appearance, database }) {
  if (!process.env.GEMINI_API_KEY) {
    throw statusError(503, "Set GEMINI_API_KEY to generate custom coach figures.");
  }
  if (typeof id !== "string" || !SAFE_COACH_ID_RE.test(id)) {
    throw statusError(400, "Invalid custom coach ID.");
  }
  const refBytes = await readFile(davidReferenceFile);
  const appearanceText =
    typeof appearance === "string" && appearance.trim()
      ? appearance.trim().slice(0, 400)
      : `Athletic running coach with distinctive sporty running kit reflecting a "${vibe}" vibe.`;

  const prompt = `Single collectible satin-matte vinyl figurine (premium designer Funko-inspired running coach toy) in the exact same toy line, oversized squarish softly rounded head, expressive glossy eyes, smooth satin-matte vinyl material, compact athletic body proportions, and soft studio lighting as the attached reference figure.
Centered full-body front-facing standing pose with generous headroom and margin on a completely plain, seamless, evenly lit pure white (#FFFFFF) studio cyclorama background with only a faint contact shadow beneath the shoes, so the figure can be matted to a clean alpha cutout. Absolutely NO text, NO captions, NO track lines, NO borders, NO logos, NO packaging.
New original running coach character named ${name}: ${appearanceText}
Personality & posture vibe: ${vibe}.`;

  const response = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-image:generateContent",
    {
      method: "POST",
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": process.env.GEMINI_API_KEY,
      },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              {
                inlineData: {
                  mimeType: "image/jpeg",
                  data: refBytes.toString("base64"),
                },
              },
              { text: prompt },
            ],
          },
        ],
        generationConfig: {
          responseModalities: ["IMAGE"],
          imageConfig: { aspectRatio: "3:4", imageSize: "1K" },
        },
      }),
      signal: AbortSignal.timeout(120000),
    },
  );
  if (!response.ok) {
    throw statusError(
      response.status === 429 ? 429 : 502,
      response.status === 429
        ? "Coach image quota reached. Try again shortly."
        : "Could not generate coach image.",
    );
  }
  const result = await response.json();
  const inline = result.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData;
  if (!inline?.data || typeof inline.data !== "string") {
    throw statusError(502, "Generator did not return a coach image.");
  }
  const mimeType = String(inline.mimeType || "image/png").toLowerCase();
  if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
    throw statusError(502, "Unsupported image type returned by generator.");
  }
  const buffer = Buffer.from(inline.data, "base64");
  if (!buffer.length || buffer.length > MAX_IMAGE_BYTES) {
    throw statusError(502, "Generated coach image size is invalid.");
  }
  if (database) return { mime: mimeType, bytes: buffer };
  try {
    return await saveGeneratedImage(`custom-${id}`, mimeType, buffer);
  } catch (err) {
    if (err?.status) throw err;
    // Read-only filesystem fallback (e.g. serverless): mimeType already allowlisted
    return `data:${mimeType};base64,${buffer.toString("base64")}`;
  }
}

export async function generateCoachCelebrationClip(coach) {
  if (
    !process.env.GEMINI_API_KEY ||
    !coach ||
    typeof coach.id !== "string" ||
    !SAFE_COACH_ID_RE.test(coach.id) ||
    typeof coach.figure !== "string" ||
    !SAFE_COACH_IMAGE_PATH_RE.test(coach.figure)
  ) {
    return null;
  }
  const figureBasename = coach.figure.slice("assets/coaches/".length);
  const figurePath = resolveContainedAssetPath(figureBasename);
  const imageBytes = await readFile(figurePath);
  const lowerFigure = coach.figure.toLowerCase();
  const mimeType = lowerFigure.endsWith(".png")
    ? "image/png"
    : lowerFigure.endsWith(".webp")
      ? "image/webp"
      : "image/jpeg";
  const prompt = `A silent four-second collectible figure animation for the corner of a workout chat. Match the reference figure (${String(coach.name || "coach").slice(0, 40)}) exactly. Locked full-body studio camera, evenly lit pure white (#FFFFFF) seamless cyclorama, matte white floor, no interface, text, scenery, track lines or camera motion. Keep the whole figure in frame with headroom. Begin at rest. Bend knees, make one enthusiastic celebratory jump with both arms raised, land softly, and return to the exact opening position. Hold the settled pose for the final beat.`;

  const response = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/interactions",
    {
      method: "POST",
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": process.env.GEMINI_API_KEY,
      },
      body: JSON.stringify({
        model: "gemini-omni-1.2-flash",
        input: [
          { type: "image", mime_type: mimeType, data: imageBytes.toString("base64") },
          { type: "text", text: prompt },
        ],
        response_format: { type: "video", duration: "4s", aspect_ratio: "9:16" },
      }),
      signal: AbortSignal.timeout(480000),
    },
  );
  if (!response.ok) return null;
  const result = await response.json();
  const content = (result.steps || result.outputs || []).flatMap((s) => s.content || s);
  const video = content.find((p) => p.type === "video") || result.output_video;
  if (!video?.data || typeof video.data !== "string") return null;

  const videoBuf = Buffer.from(video.data, "base64");
  if (!videoBuf.length || videoBuf.length > MAX_VIDEO_BYTES) return null;

  const clipName = `custom-${coach.id}-celebrate.mp4`;
  const clipPath = resolveContainedAssetPath(clipName);
  await mkdir(coachesAssetDirPath, { recursive: true });
  await writeFile(clipPath, videoBuf);
  const publicPath = `assets/coaches/${clipName}`;

  const stored = customCoaches.find((c) => c.id === coach.id);
  if (stored) {
    stored.reactions = { ...(stored.reactions || {}), celebrate: publicPath };
    await persistCustomCoaches();
  }
  return publicPath;
}

export async function createCustomCoach({
  name,
  vibe = "Warm and motivating",
  appearance = "",
  voiceStyle = "warm-direct",
  gradiumVoiceId = null,
  role = "Custom Running Coach",
  tagline = "",
  hue,
  generateClip = false,
} = {}, athlete = null) {
  const database = Boolean(athlete && process.env.DATABASE_URL);
  if ((database ? (await savedPersonas(athlete)).length : customCoaches.length) >= MAX_CUSTOM_COACHES) {
    throw statusError(429, "Custom coach limit reached.");
  }
  const cleanName = typeof name === "string" ? name.trim().slice(0, 40) : "";
  if (!cleanName) {
    throw statusError(400, "Coach name is required.");
  }
  let cleanVoiceId = null;
  if (gradiumVoiceId !== null && gradiumVoiceId !== undefined && gradiumVoiceId !== "") {
    if (typeof gradiumVoiceId !== "string" || !SAFE_VOICE_ID_RE.test(gradiumVoiceId.trim())) {
      throw statusError(400, "Invalid voice ID.");
    }
    cleanVoiceId = gradiumVoiceId.trim();
  }
  const cleanVibe =
    typeof vibe === "string" && vibe.trim()
      ? vibe.trim().slice(0, 200)
      : "Warm and motivating";
  const cleanAppearance =
    typeof appearance === "string" ? appearance.trim().slice(0, 400) : "";
  const cleanVoiceStyle =
    typeof voiceStyle === "string" && voiceStyle.trim()
      ? voiceStyle.trim().slice(0, 60)
      : "warm-direct";

  const suffix = randomBytes(2).toString("hex");
  const id = `${slugify(cleanName)}-${suffix}`;

  const image = await generateVinylCoachImage({
    database,
    id,
    name: cleanName,
    vibe: cleanVibe,
    appearance: cleanAppearance,
  });

  const imagePath = database ? "/api/coaches?portrait=" + id : image;
  const cleanTagline =
    typeof tagline === "string" && tagline.trim()
      ? tagline.trim().slice(0, 80)
      : cleanVibe.length <= 42
        ? cleanVibe
        : cleanVibe.slice(0, 39).trimEnd() + "...";

  const coach = {
    id,
    name: cleanName,
    role: typeof role === "string" && role.trim() ? role.trim().slice(0, 60) : "Custom Running Coach",
    tagline: cleanTagline,
    cue: `Ready when you are—let’s run together.`,
    hue: clampHue(hue, pickHue(cleanName, cleanVibe)),
    accent: "#EA4B0A",
    personaPrompt: `You are ${cleanName}, a custom running coach. Coaching vibe: ${cleanVibe}. Speak concisely and naturally in 1–3 sentences suitable for voice coaching during a run.`,
    voiceStyle: cleanVoiceStyle,
    gradiumVoiceHint: `${cleanVoiceStyle} running coach (${cleanVibe})`,
    ...(cleanVoiceId ? { gradiumVoiceId: cleanVoiceId } : {}),
    face: imagePath,
    figure: imagePath,
    reactions: {},
    custom: true,
    createdAt: new Date().toISOString(),
  };

  if (database) {
    await storePersona(athlete, coach, image, MAX_CUSTOM_COACHES);
    return cloneCoach(coach);
  }
  customCoaches.push(coach);
  await persistCustomCoaches();

  if (generateClip) {
    generateCoachCelebrationClip(coach).catch(() => {});
  }

  return cloneCoach(coach);
}
