import { randomInt } from "node:crypto";

export const plainScene = "plain";

export const sceneCatalog = [
  { id: plainScene, title: "No scene", caption: "Show the standard workout chart.", aliases: [] },
  { id: "kebab", title: "Extra scharf", caption: "Slice through the spit and stack Berlin döner as you run.", aliases: ["kebab", "kebabs", "doner", "doner kebab"] },
  { id: "club", title: "On the list?", caption: "Pass the queue in pink and light up the doors.", aliases: ["berghain", "club", "club queue", "the queue"] },
];

export const sceneTitles = Object.fromEntries(sceneCatalog.map(scene => [scene.id, scene.title]));
const scenes = Object.keys(sceneTitles).filter(id => id !== plainScene);

export function availableScene(id) {
  return Object.hasOwn(sceneTitles, id) ? id : null;
}

export function chooseScene(current) {
  const options = scenes.filter(id => id !== current);
  return options[randomInt(options.length)];
}

export function workoutScene(workout) {
  const id = availableScene(workout.scene) ?? scenes[parseInt(workout.id.slice(0, 8), 16) % scenes.length];
  return { id, title: sceneTitles[id], workoutId: workout.id };
}

function normalize(text) {
  return text.toLowerCase().trim().normalize("NFD").replace(/\p{M}/gu, "").replace(/[.!?]+$/, "");
}

export function sceneCommand(text) {
  if (typeof text !== "string") return null;
  const words = normalize(text).replace(/^(?:please |can you |could you )/, "").replace(/ please$/, "");
  if (/^(?:(?:use )?no (?:workout )?scene|(?:hide|remove|turn off) (?:the )?(?:workout )?scene|show (?:me )?(?:just|only) the (?:workout |session )?chart)$/.test(words)) return plainScene;
  const object = "(?:workout )?(?:image|picture|background|scene)";
  if (new RegExp("^(?:(?:show me |give me |try |use )?(?:a different|another|a new|a random) " + object
    + "|(?:change|shuffle|swap|switch) (?:the |this |my )?" + object + ")$").test(words)) return "shuffle";
  const named = words.match(/^(?:make it|switch to|use|show me|change (?:the |my )?(?:image|scene|background) to) (?:the )?(.+?)(?: scene| image)?$/);
  if (!named) return null;
  return sceneCatalog.find(scene => normalize(scene.title) === named[1] || scene.aliases.includes(named[1]))?.id || null;
}
