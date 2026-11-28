// Generates the two images the V3 custom-coach flow needs: the raw photo the runner
// takes (a bronze bear statue by the canal) and the vinyl figurine it becomes.
// Run from the repository root: node --env-file=.env design/v3/generate-custom-coach.mjs
import { readFile, writeFile } from "node:fs/promises";

if (!process.env.GEMINI_API_KEY) throw new Error("Set GEMINI_API_KEY in your environment.");
const root = new URL("../../", import.meta.url);
const out = new URL("design/v3/assets/", root);
const davidRef = await readFile(new URL("public/assets/coaches/david-figure.jpg", root));

async function generateImage(parts, aspectRatio) {
  const res = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-image:generateContent",
    {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio, imageSize: "1K" } },
      }),
      signal: AbortSignal.timeout(180000),
    },
  );
  if (!res.ok) {
    const errText = (await res.text().catch(() => ""))
      .replace(/(?:AQ\.|AIza|gd_)[\w-]+/g, "[redacted]");
    throw new Error(`Gemini HTTP ${res.status}: ${errText.slice(0, 300)}`);
  }
  const json = await res.json();
  const img = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData;
  if (!img?.data) throw new Error("Gemini did not return an image.");
  return Buffer.from(img.data, "base64");
}

const photo = await generateImage(
  [{ text: "Candid iPhone photo, portrait orientation, of a weathered bronze bear statue standing upright on a stone plinth beside a Berlin canal on an overcast morning. Natural daylight, slight green patina on the bronze, blurred canal water and bare trees behind, realistic everyday snapshot, not stylised. No people, no text, no logos." }],
  "3:4",
);
await writeFile(new URL("bruno-photo.png", out), photo);
console.log("saved bruno-photo.png");

const figure = await generateImage(
  [
    { inlineData: { mimeType: "image/jpeg", data: davidRef.toString("base64") } },
    { inlineData: { mimeType: "image/png", data: photo.toString("base64") } },
    { text: "Single collectible satin-matte vinyl figurine in the exact same toy line, head-to-body proportions, smooth vinyl material and soft studio lighting as the first reference image. Character: Bruno, a friendly but gruff bear running coach based on the bronze bear statue in the second image — warm bronze-brown vinyl fur with a hint of green patina at the ears, small confident grin, wearing a black running singlet, charcoal running shorts and white running shoes. Centered full-body standing figure facing forward with generous margin, on a completely plain seamless pure white background with only a faint contact shadow. No text, no logos, no plinth, no scenery." },
  ],
  "3:4",
);
await writeFile(new URL("bruno-figure.png", out), figure);
console.log("saved bruno-figure.png");
