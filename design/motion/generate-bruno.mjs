// Generates Bruno's animated coach clips with the Gemini video model, all from one
// reference still (bruno-reference.jpg) so he looks identical in every clip.
// Every run writes a numbered take; pick the best and promote it with --promote.
//
//   node --env-file=.env design/motion/generate-bruno.mjs talk callout        # one take each
//   node --env-file=.env design/motion/generate-bruno.mjs --takes 2 talk      # two takes
//   node --env-file=.env design/motion/generate-bruno.mjs --duration 8s talk  # longer clip
//   node --env-file=.env design/motion/generate-bruno.mjs --promote talk 3    # take 3 -> public
//
// Prompts: design/motion/bruno-<pose>-prompt.md. Takes go to
// launch-video/edit/media/bruno/takes/ (git-ignored). Promoted takes land at
// public/assets/coaches/bruno-<pose>.mp4; then run design/matting/matte-videos.sh bruno-<pose>.
import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";

const motionDir = new URL("./", import.meta.url);
const root = new URL("../../", motionDir);
const coachesDir = new URL("public/assets/coaches/", root);
const takesDir = new URL("launch-video/edit/media/bruno/takes/", root);
await mkdir(takesDir, { recursive: true });

// Line-fitted variants: urge = talk then point+shout (L04), sprint = L07, getdown = L05.
const POSES = ["talk", "callout", "celebrate", "reveal", "listen", "urge", "sprint", "getdown"];

const args = process.argv.slice(2);
let takes = 1;
let duration = "4s";
let promote = false;
const poses = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--takes") takes = Number(args[++i]);
  else if (args[i] === "--duration") duration = args[++i];
  else if (args[i] === "--promote") promote = true;
  else poses.push(args[i]);
}

async function nextTakeNumber(pose) {
  const files = await readdir(takesDir);
  const used = files
    .map((f) => f.match(new RegExp(`^${pose}-(\\d+)\\.mp4$`)))
    .filter(Boolean)
    .map((m) => Number(m[1]));
  return used.length ? Math.max(...used) + 1 : 1;
}

if (promote) {
  const [pose, take] = poses;
  await copyFile(new URL(`${pose}-${take}.mp4`, takesDir), new URL(`bruno-${pose}.mp4`, coachesDir));
  console.log(`[bruno] promoted ${pose}-${take} -> public/assets/coaches/bruno-${pose}.mp4`);
  process.exit(0);
}

if (!process.env.GEMINI_API_KEY) throw new Error("Set GEMINI_API_KEY (node --env-file=.env).");
const refB64 = (await readFile(new URL("bruno-reference.jpg", motionDir))).toString("base64");

// --face: square headshot like the other coaches' *-face images (matte it afterwards).
if (poses[0] === "face") {
  const prompt = (await readFile(new URL("bruno-face-prompt.md", motionDir), "utf8")).trim();
  const n = takes;
  await Promise.all(
    Array.from({ length: n }, async (_, i) => {
      const response = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-image:generateContent",
        {
          method: "POST",
          redirect: "error",
          headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ inlineData: { mimeType: "image/jpeg", data: refB64 } }, { text: prompt }] }],
            generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "1:1", imageSize: "1K" } },
          }),
          signal: AbortSignal.timeout(180000),
        },
      );
      if (!response.ok) throw new Error(`Gemini HTTP ${response.status}`);
      const result = await response.json();
      const image = result.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData;
      if (!image?.data) throw new Error("No face image returned.");
      const ext = image.mimeType === "image/jpeg" ? "jpg" : "png";
      await writeFile(new URL(`face-${i + 1}.${ext}`, takesDir), Buffer.from(image.data, "base64"));
      console.log(`[bruno] face-${i + 1}.${ext} saved`);
    }),
  );
  process.exit(0);
}

async function generate(pose, takeNo) {
  const prompt = (await readFile(new URL(`bruno-${pose}-prompt.md`, motionDir), "utf8")).trim();
  const t0 = Date.now();
  console.log(`[bruno] ${pose}-${takeNo} (${duration}) started`);
  const response = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
    method: "POST",
    redirect: "error",
    headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
    body: JSON.stringify({
      model: "gemini-omni-1.2-flash",
      input: [
        { type: "image", mime_type: "image/jpeg", data: refB64 },
        { type: "text", text: prompt },
      ],
      response_format: { type: "video", duration, aspect_ratio: "9:16" },
    }),
    signal: AbortSignal.timeout(600000),
  });
  const result = await response.json();
  if (!response.ok) {
    const msg = (result.error?.message || "").replace(/(?:AQ\.|AIza|gd_)[\w-]+/g, "[redacted]").slice(0, 350);
    throw new Error(`[${pose}-${takeNo}] Gemini HTTP ${response.status}: ${msg}`);
  }
  const content = (result.steps || result.outputs || []).flatMap((step) => step.content || step);
  const video = content.find((part) => part.type === "video") || result.output_video;
  if (!video?.data) throw new Error(`[${pose}-${takeNo}] No inline video received: ${result.status}`);
  const buf = Buffer.from(video.data, "base64");
  await writeFile(new URL(`${pose}-${takeNo}.mp4`, takesDir), buf);
  console.log(`[bruno] ${pose}-${takeNo} saved (${buf.length} bytes, ${((Date.now() - t0) / 1000).toFixed(0)}s)`);
}

const jobs = [];
for (const pose of poses.length ? poses : POSES) {
  if (!POSES.includes(pose)) throw new Error(`Unknown pose ${pose}`);
  const first = await nextTakeNumber(pose);
  for (let t = 0; t < takes; t++) jobs.push(generate(pose, first + t));
}
const results = await Promise.allSettled(jobs);
const failed = results.filter((r) => r.status === "rejected");
for (const r of failed) console.error(r.reason?.message || r.reason);
process.exit(failed.length ? 1 : 0);
