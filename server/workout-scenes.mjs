import { randomInt } from "node:crypto";

export const sceneCatalog = [
  { id: "kebab", title: "Extra scharf", caption: "Berlin’s TV tower, fresh off the spit.", aliases: ["kebab", "kebabs", "doner", "doner kebab"] },
  { id: "yoga", title: "Downward dachshund", caption: "Tempelhofer Feld. The dog knows the pose.", aliases: ["yoga", "dachshund", "tempelhof"] },
  { id: "club", title: "On the list?", caption: "Everyone wore black. You wore running shorts.", aliases: ["berghain", "club", "club queue", "the queue"] },
  { id: "rail", title: "Last train", caption: "One more stop on the U-Bahn.", aliases: ["train", "u-bahn"] },
  { id: "rhythm", title: "Drum machine", caption: "One pad for the kick. One for the clap.", aliases: ["drums"] },
  { id: "tide", title: "Three swells", caption: "A paper boat on the open water.", aliases: ["waves", "ocean"] },
];

export const sceneTitles = Object.fromEntries(sceneCatalog.map(scene => [scene.id, scene.title]));
const scenes = Object.keys(sceneTitles);

export function chooseScene(current) {
  const options = scenes.filter(id => id !== current);
  return options[randomInt(options.length)];
}

export function workoutScene(workout) {
  const id = workout.scene ?? scenes[parseInt(workout.id.slice(0, 8), 16) % scenes.length];
  return { id, title: sceneTitles[id], workoutId: workout.id };
}

function normalize(text) {
  return text.toLowerCase().trim().normalize("NFD").replace(/\p{M}/gu, "").replace(/[.!?]+$/, "");
}

export function sceneCommand(text) {
  if (typeof text !== "string") return null;
  const words = normalize(text).replace(/^(?:please |can you |could you )/, "").replace(/ please$/, "");
  const object = "(?:workout )?(?:image|picture|background|scene)";
  if (new RegExp("^(?:(?:show me |give me |try |use )?(?:a different|another|a new|a random) " + object
    + "|(?:change|shuffle|swap|switch) (?:the |this |my )?" + object + ")$").test(words)) return "shuffle";
  const named = words.match(/^(?:make it|switch to|use|show me|change (?:the |my )?(?:image|scene|background) to) (?:the )?(.+?)(?: scene| image)?$/);
  if (!named) return null;
  return sceneCatalog.find(scene => normalize(scene.title) === named[1] || scene.aliases.includes(named[1]))?.id || null;
}
