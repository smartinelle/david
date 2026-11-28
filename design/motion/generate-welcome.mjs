import { execFile } from "node:child_process";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

if (!process.env.GEMINI_API_KEY) {
  throw new Error("Set GEMINI_API_KEY in your environment.");
}

const motionDir = new URL("./", import.meta.url);
const outDir = new URL("../../public/assets/coaches/", motionDir);
await mkdir(outDir, { recursive: true });

const mode = process.argv[2] || "all"; // "start" | "video" | "all"
const startKeyframeUrl = new URL("david-welcome-start.jpg", motionDir);

async function saveAsJpeg(targetUrl, mimeType, buffer) {
  const targetPath = fileURLToPath(targetUrl);
  if (mimeType === "image/jpeg") {
    await writeFile(targetUrl, buffer);
    return;
  }
  const ext = mimeType === "image/webp" ? "webp" : "png";
  const tmpPath = `${targetPath}.tmp.${ext}`;
  await writeFile(tmpPath, buffer);
  try {
    await execFileAsync("sips", [
      "-s",
      "format",
      "jpeg",
      "-s",
      "formatOptions",
      "92",
      tmpPath,
      "--out",
      targetPath,
    ]);
  } finally {
    await unlink(tmpPath).catch(() => {});
  }
}

async function generateStartKeyframe() {
  console.log("[welcome-start] Generating opening pose keyframe...");
  const davidFigure = await readFile(new URL("david-figure.jpg", outDir));
  const prompt = `Single collectible satin-matte vinyl figurine of the EXACT same character shown in the attached reference image (David: adult male runner, sculpted dark brown curly hair, warm tan-brown skin, expressive brown eyes, vibrant orange athletic singlet, forest green running shorts, crisp white running shoes with black soles).
Composition: Full-body view, positioned relaxed off to the LEFT third of the 3:4 frame in a natural, fit athletic runner's resting crouch/squat (knees bent, elbows resting casually on knees, relaxed friendly half-smile, looking slightly off-angle as if taking a breather before noticing you). Leave generous clean empty space in the center and right side of the frame and plenty of headroom above him.
Background: COMPLETELY FLAT, UNIFORM, SOLID warm-ivory (#FCFBF7) studio background from edge to edge — ZERO vignette, ZERO corner shading, ZERO horizon line, ZERO wall-floor seam, ZERO track lines, ZERO props, ZERO text, ZERO borders. Only a very faint, tiny soft contact shadow directly under his white shoes.`;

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
                  data: davidFigure.toString("base64"),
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
      signal: AbortSignal.timeout(180000),
    },
  );
  if (!response.ok) {
    const err = (await response.text().catch(() => ""))
      .replace(/(?:AQ\.|AIza|gd_)[\w-]+/g, "[redacted]");
    throw new Error(`Start keyframe HTTP ${response.status}: ${err.slice(0, 300)}`);
  }
  const result = await response.json();
  const inline = result.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData;
  if (!inline?.data) throw new Error("No start keyframe image returned.");
  await saveAsJpeg(startKeyframeUrl, inline.mimeType || "image/png", Buffer.from(inline.data, "base64"));
  console.log("[welcome-start] Saved design/motion/david-welcome-start.jpg");
}

async function callOmniVideo(imageBytes, prompt, aspectRatio) {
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
          { type: "image", mime_type: "image/jpeg", data: imageBytes.toString("base64") },
          { type: "text", text: prompt },
        ],
        response_format: { type: "video", duration: "4s", aspect_ratio: aspectRatio },
      }),
      signal: AbortSignal.timeout(480000),
    },
  );
  const result = await response.json();
  if (!response.ok) {
    const msg = (result.error?.message || "")
      .replace(/(?:AQ\.|AIza|gd_)[\w-]+/g, "[redacted]")
      .slice(0, 350);
    const err = new Error(`Gemini HTTP ${response.status} (${aspectRatio}): ${msg}`);
    err.status = response.status;
    throw err;
  }
  const content = (result.steps || result.outputs || []).flatMap((s) => s.content || s);
  const video = content.find((p) => p.type === "video") || result.output_video;
  if (!video?.data) {
    throw new Error(`No inline video received (${aspectRatio}): ${result.status}`);
  }
  return Buffer.from(video.data, "base64");
}

async function generateWelcomeVideo() {
  const startBytes = await readFile(startKeyframeUrl);
  const prompt = (await readFile(new URL("welcome-prompt.md", motionDir), "utf8")).trim();
  const t0 = Date.now();
  let buf;
  let usedRatio = "3:4";
  try {
    console.log("[welcome-video] Generating 4s welcome clip (3:4)...");
    buf = await callOmniVideo(startBytes, prompt, "3:4");
  } catch (err) {
    if (err.status === 400) {
      console.log(`[welcome-video] 3:4 unsupported (${err.message}), retrying with 9:16...`);
      usedRatio = "9:16";
      buf = await callOmniVideo(startBytes, prompt, "9:16");
    } else {
      throw err;
    }
  }
  await writeFile(new URL("david-welcome.mp4", outDir), buf);
  await writeFile(new URL("welcome.mp4", motionDir), buf);
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`[welcome-video] Saved david-welcome.mp4 (${usedRatio}, ${buf.length} bytes in ${secs}s)`);
}

if (mode === "start" || mode === "all") {
  await generateStartKeyframe();
}
if (mode === "video" || mode === "all") {
  await generateWelcomeVideo();
}
