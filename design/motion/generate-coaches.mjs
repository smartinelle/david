import { execFile } from "node:child_process";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

if (!process.env.GEMINI_API_KEY) {
  throw new Error("Set GEMINI_API_KEY in your environment.");
}

const root = new URL("../../", import.meta.url);
const outDir = new URL("public/assets/coaches/", root);
await mkdir(outDir, { recursive: true });

const davidRef = await readFile(new URL("design/motion/david-reference.jpg", root));
const rosterRef = await readFile(new URL("design/concepts/roster.jpg", root));

const SHARED_STYLE = `Single collectible satin-matte vinyl figurine (premium designer Funko-inspired running coach toy) in the exact same toy line, head-to-body proportions, smooth vinyl material, expressive sculpted face, and soft studio lighting as the first reference image. Centered full-body standing figure facing forward with generous headroom and margin around the shoes on a completely plain, seamless, evenly lit warm ivory (#FCFBF7) studio cyclorama background with only a subtle soft contact shadow directly beneath the shoes. Absolutely NO text, NO labels, NO track lines, NO floor stripes, NO scenery, NO borders, NO packaging, NO logos.`;

const COACHES = [
  {
    id: "david",
    figurePrompt: `${SHARED_STYLE}
Character: David — match the exact character from the first reference image (adult male runner, warm tan-brown skin, sculpted dark brown curly hair, friendly warm smile, expressive dark brown eyes, vibrant orange athletic running singlet, forest green running shorts, crisp white running shoes with black outsoles). Standing relaxed, confident, and approachable facing the camera. Remove the gray floor track lines completely so the floor and backdrop are pure seamless warm ivory (#FCFBF7).`,
    facePrompt: `Tight square 1:1 studio headshot portrait of the exact collectible vinyl figure shown in the attached image (David: curly brown molded hair, warm smile, expressive brown eyes, hint of orange singlet collar at bottom edge). Centered face filling most of the frame cleanly with slight headroom, on a completely flat seamless warm ivory (#FCFBF7) studio background. Identical satin-matte vinyl material, colors, and lighting. NO text, NO borders.`,
  },
  {
    id: "nia",
    figurePrompt: `${SHARED_STYLE}
Character: Nia — match the character labeled "Nia" in the top-left cell of the second reference image, rendered in the exact same vinyl sculpting, proportions, and studio lighting as the first reference image (David). Energetic Black female endurance runner, rich warm brown skin, high dark braided ponytail with a cobalt hair tie, bright warm confident smile, cobalt blue athletic running singlet, dark navy fitted running shorts, and light blue-and-white running shoes. Standing facing forward in an upbeat, energetic athletic stance on seamless warm ivory (#FCFBF7).`,
    facePrompt: `Tight square 1:1 studio headshot portrait of the exact collectible vinyl figure shown in the attached image (Nia: high dark braided ponytail, warm brown skin, joyful confident smile, hint of cobalt blue singlet collar at bottom edge). Centered face filling most of the frame cleanly with slight headroom, on a completely flat seamless warm ivory (#FCFBF7) studio background. Identical satin-matte vinyl material, colors, and lighting. NO text, NO borders.`,
  },
  {
    id: "luca",
    figurePrompt: `${SHARED_STYLE}
Character: Luca — match the character labeled "Luca" in the top-center cell of the second reference image, rendered in the exact same vinyl sculpting, proportions, and studio lighting as the first reference image (David). Calm Mediterranean male trail running coach, warm olive skin, sculpted dark brown curls and light trimmed stubble, gentle reassuring smile, sage-moss technical trail running vest over athletic shoulders, cream running shorts, and muted olive-gray trail shoes. Standing facing forward in a calm, grounded stance on seamless warm ivory (#FCFBF7).`,
    facePrompt: `Tight square 1:1 studio headshot portrait of the exact collectible vinyl figure shown in the attached image (Luca: sculpted dark curls, light stubble, calm reassuring smile, hint of sage trail vest collar at bottom edge). Centered face filling most of the frame cleanly with slight headroom, on a completely flat seamless warm ivory (#FCFBF7) studio background. Identical satin-matte vinyl material, colors, and lighting. NO text, NO borders.`,
  },
  {
    id: "mei",
    figurePrompt: `${SHARED_STYLE}
Character: Mei — match the character labeled "Mei" in the top-right cell of the second reference image, rendered in the exact same vinyl sculpting, proportions, and studio lighting as the first reference image (David). Analytical East Asian female pace and data running coach, sleek straight dark bob haircut, warm composed half-smile, vermilion-red athletic running singlet, charcoal split running shorts, sleek black GPS sports watch on her left wrist, and crisp gray-and-white running shoes. Standing facing forward in a poised stance with her watch wrist slightly visible on seamless warm ivory (#FCFBF7).`,
    facePrompt: `Tight square 1:1 studio headshot portrait of the exact collectible vinyl figure shown in the attached image (Mei: sleek dark bob hair, calm composed half-smile, hint of red singlet collar at bottom edge). Centered face filling most of the frame cleanly with slight headroom, on a completely flat seamless warm ivory (#FCFBF7) studio background. Identical satin-matte vinyl material, colors, and lighting. NO text, NO borders.`,
  },
];

async function generateImage({ parts, aspectRatio, imageSize = "1K" }) {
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
        contents: [{ role: "user", parts }],
        generationConfig: {
          responseModalities: ["IMAGE"],
          imageConfig: { aspectRatio, imageSize },
        },
      }),
      signal: AbortSignal.timeout(180000),
    },
  );
  if (!response.ok) {
    const text = (await response.text().catch(() => ""))
      .replace(/(?:AQ\.|AIza|gd_)[\w-]+/g, "[redacted]");
    throw new Error(`Gemini HTTP ${response.status}: ${text.slice(0, 300)}`);
  }
  const result = await response.json();
  const image = result.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData;
  if (!image?.data) {
    throw new Error("Gemini did not return an image.");
  }
  return {
    mimeType: image.mimeType || "image/png",
    buffer: Buffer.from(image.data, "base64"),
  };
}

async function saveAsJpeg(targetUrl, { mimeType, buffer }) {
  const targetPath = targetUrl.pathname;
  if (mimeType === "image/jpeg") {
    await writeFile(targetUrl, buffer);
    return;
  }
  const ext = mimeType === "image/webp" ? "webp" : "png";
  const tmpPath = `${targetPath}.tmp.${ext}`;
  await writeFile(tmpPath, buffer);
  try {
    await execFileAsync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "90", tmpPath, "--out", targetPath]);
  } finally {
    await unlink(tmpPath).catch(() => {});
  }
}

async function generateCoach(coach) {
  console.log(`[figure] Generating ${coach.id}...`);
  const figureParts = [
    { inlineData: { mimeType: "image/jpeg", data: davidRef.toString("base64") } },
    { inlineData: { mimeType: "image/jpeg", data: rosterRef.toString("base64") } },
    { text: coach.figurePrompt },
  ];
  const figureImg = await generateImage({ parts: figureParts, aspectRatio: "3:4", imageSize: "1K" });
  const figureUrl = new URL(`${coach.id}-figure.jpg`, outDir);
  await saveAsJpeg(figureUrl, figureImg);
  const figureJpeg = await readFile(figureUrl);
  console.log(`[figure] Saved ${coach.id}-figure.jpg (${figureJpeg.length} bytes)`);

  console.log(`[face] Generating ${coach.id}...`);
  const faceParts = [
    { inlineData: { mimeType: "image/jpeg", data: figureJpeg.toString("base64") } },
    { text: coach.facePrompt },
  ];
  const faceImg = await generateImage({ parts: faceParts, aspectRatio: "1:1", imageSize: "1K" });
  const faceUrl = new URL(`${coach.id}-face.jpg`, outDir);
  await saveAsJpeg(faceUrl, faceImg);
  const faceJpeg = await readFile(faceUrl);
  console.log(`[face] Saved ${coach.id}-face.jpg (${faceJpeg.length} bytes)`);
}

const filter = process.argv.slice(2);
const targets = filter.length ? COACHES.filter((c) => filter.includes(c.id)) : COACHES;
await Promise.all(targets.map(generateCoach));
console.log("All requested coach assets generated.");
