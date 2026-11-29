// Generates the "Gavid Doggins" template coach: a drill-sergeant endurance parody in
// the same vinyl toy line as David, on pure white so it mattes to a clean cutout.
// Run from the repository root: node --env-file=.env design/v3/generate-gavid.mjs
import { readFile, writeFile } from "node:fs/promises";

if (!process.env.GEMINI_API_KEY) throw new Error("Set GEMINI_API_KEY in your environment.");
const root = new URL("../../", import.meta.url);
const davidRef = await readFile(new URL("public/assets/coaches/david-figure.jpg", root));

const prompt = `Single collectible satin-matte vinyl figurine in the exact same toy line, head-to-body proportions, smooth vinyl material and soft studio lighting as the reference image. Character: Gavid Doggins, a relentless ultra-endurance drill-sergeant running coach. Clean-shaven bald head, deep dark-brown skin, very muscular broad shoulders and arms, intense locked-in stare with a furrowed brow and a hard set jaw (not smiling), wearing a plain black sleeveless compression tank top, black running shorts, black running shoes with white soles and a black GPS watch. Standing square to the camera with fists clenched at his sides. Centered full-body figure facing forward with generous margin, on a completely plain seamless pure white (#FFFFFF) background with only a faint contact shadow. No text, no logos, no scenery.`;

const res = await fetch(
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-image:generateContent",
  {
    method: "POST",
    redirect: "error",
    headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [
        { inlineData: { mimeType: "image/jpeg", data: davidRef.toString("base64") } },
        { text: prompt },
      ] }],
      generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "3:4", imageSize: "1K" } },
    }),
    signal: AbortSignal.timeout(180000),
  },
);
if (!res.ok) throw new Error(`Gemini HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
const json = await res.json();
const img = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData;
if (!img?.data) throw new Error("Gemini did not return an image.");
await writeFile(new URL("design/v3/assets/gavid-figure.png", root), Buffer.from(img.data, "base64"));
console.log("saved gavid-figure.png");
