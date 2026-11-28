import { mkdir, readFile, writeFile } from "node:fs/promises";

if (!process.env.GEMINI_API_KEY) {
  throw new Error("Set GEMINI_API_KEY in your environment.");
}

const motionDir = new URL("./", import.meta.url);
const outDir = new URL("../../public/assets/coaches/", motionDir);
await mkdir(outDir, { recursive: true });

// Use clean track-line-free David figure on seamless warm ivory (#FCFBF7)
const refImage = await readFile(new URL("david-figure.jpg", outDir));
const refB64 = refImage.toString("base64");

const CLIPS = [
  { id: "listen", promptFile: "listen-prompt.md", outFile: "david-listen.mp4" },
  { id: "callout", promptFile: "callout-prompt.md", outFile: "david-callout.mp4" },
  { id: "thinking", promptFile: "thinking-prompt.md", outFile: "david-thinking.mp4" },
];

async function generateClip(clip) {
  const prompt = (await readFile(new URL(clip.promptFile, motionDir), "utf8")).trim();
  console.log(`[motion] Starting ${clip.outFile}...`);
  const t0 = Date.now();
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
          { type: "image", mime_type: "image/jpeg", data: refB64 },
          { type: "text", text: prompt },
        ],
        response_format: { type: "video", duration: "4s", aspect_ratio: "9:16" },
      }),
      signal: AbortSignal.timeout(480000),
    },
  );
  const result = await response.json();
  if (!response.ok) {
    const msg = (result.error?.message || "")
      .replace(/(?:AQ\.|AIza|gd_)[\w-]+/g, "[redacted]")
      .slice(0, 350);
    throw new Error(`[${clip.id}] Gemini HTTP ${response.status}: ${msg}`);
  }
  const content = (result.steps || result.outputs || []).flatMap((step) => step.content || step);
  const video = content.find((part) => part.type === "video") || result.output_video;
  if (!video?.data) {
    throw new Error(`[${clip.id}] No inline video received: ${result.status}`);
  }
  const buf = Buffer.from(video.data, "base64");
  await writeFile(new URL(clip.outFile, outDir), buf);
  // Also mirror into design/motion/ for completeness
  await writeFile(new URL(`${clip.id}.mp4`, motionDir), buf);
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`[motion] Saved ${clip.outFile} (${buf.length} bytes in ${secs}s)`);
}

const filter = process.argv.slice(2);
const targets = filter.length ? CLIPS.filter((c) => filter.includes(c.id)) : CLIPS;
const results = await Promise.allSettled(targets.map(generateClip));
let failed = 0;
for (const r of results) {
  if (r.status === "rejected") {
    console.error(r.reason?.message || r.reason);
    failed++;
  }
}
if (failed) process.exit(1);
console.log("All requested David reaction clips generated.");
