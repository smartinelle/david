import {readFile} from "node:fs/promises";
import {generateEspressoSvg} from "./espresso.mjs";
import {getSceneArt, storeSceneArt} from "./workouts.mjs";

const subjects = {
  kebab: "a vertical Berlin döner meat spit with stacked grilled layers",
  rail: "a yellow Berlin U-Bahn carriage viewed straight from the front",
  yoga: "a dachshund doing a downward dog stretch, side profile",
  club: "a faceted violet disco ball with a small star glint",
  rhythm: "a single red electronic drum machine pad",
  tide: "a curling turquoise wave with a cream foam crest",
};

const pending = new Map();

// The six templates are public artwork shared by every runner. Workout data stays local to the chart.
export async function sceneArt(id) {
  if (!Object.hasOwn(subjects, id)) return null;
  if (pending.has(id)) return pending.get(id);
  const request = load(id).finally(() => pending.delete(id));
  pending.set(id, request);
  return request;
}

async function load(id) {
  const cached = await getSceneArt(id);
  if (cached) return cached;
  if (!process.env.F13_API_KEY && !process.env.ESPRESSO_API_KEY) return null;
  const image = await readFile("public/assets/workout-scenes/" + id + ".webp");
  const prompt = "Draw a standalone SVG pictogram of " + subjects[id] + " for a running interval chart. Use the reference colors, one bold silhouette on a transparent square canvas, no backdrop or text. It must read at 20 pixels.";
  let art = await generateEspressoSvg({measuredPrompt:prompt, referenceImage:image});
  if (art.source !== "espresso") art = await generateEspressoSvg({measuredPrompt:prompt});
  return art.source === "espresso" ? storeSceneArt(id, art.svg) : null;
}
