const coaches = [
  {
    name: "Steady",
    hue: 31,
    cue: "Let’s keep it easy today.",
    figure: "assets/steady-figure.jpg",
    face: "assets/steady-face.jpg",
  },
  {
    name: "Spark",
    hue: 16,
    cue: "An easy thirty? I’m in.",
    figure: "assets/spark-figure.jpg",
    face: "assets/spark-face.jpg",
  },
  {
    name: "Sarge",
    hue: 160,
    cue: "Thirty easy. Keep it steady.",
    figure: "assets/sarge-figure.jpg",
    face: "assets/sarge-face.jpg",
  },
  {
    name: "Lab",
    hue: 214,
    cue: "Let’s use today as a recovery run.",
    figure: "assets/lab-figure.jpg",
    face: "assets/lab-face.jpg",
  },
  {
    name: "David",
    hue: 25,
    cue: "An easy run sounds good today.",
    figure: "assets/david.jpg",
    face: "assets/david.jpg",
  },
];
const $ = (id) => document.getElementById(id);
const orb = $("orb"),
  sheet = $("sheet");
let selected = 0,
  active = false,
  timers = [];
function end() {
  timers.forEach(clearTimeout);
  timers = [];
  active = false;
  orb.classList.remove("reply");
  orb.setAttribute("aria-pressed", "false");
  orb.setAttribute("aria-label", "Start voice preview");
  $("status").textContent = "Voice off";
}
function select(i, preview) {
  clearReaction();
  selected = i;
  const c = coaches[i];
  $("name").textContent = c.name;
  $("picker").setAttribute("aria-label", "Change coach, " + c.name);
  $("message").placeholder = "Message " + c.name;
  $("portrait").src = c.face;
  orb.style.setProperty("--h", c.hue);
  $("cue").textContent = c.cue;
  [...$("roster").children].forEach((b, k) =>
    b.setAttribute("aria-pressed", String(k === i)),
  );
  if (preview) {
    orb.classList.remove("reveal");
    void orb.offsetWidth;
    orb.classList.add("reveal");
    $("status").textContent = c.name + " selected";
  }
}
coaches.forEach((c, i) => {
  const b = document.createElement("button");
  b.className = "figure";
  const img = new Image();
  img.src = c.figure;
  img.alt = "";
  const name = document.createElement("b");
  name.textContent = c.name;
  b.append(img, name);
  b.onclick = () => {
    sheet.close();
    select(i, true);
  };
  $("roster").append(b);
});
$("picker").onclick = () => {
  sheet.showModal();
  $("roster").children[selected].focus();
};
$("close").onclick = () => sheet.close();
orb.onclick = () => {
  if (active) {
    end();
    return;
  }
  active = true;
  orb.setAttribute("aria-pressed", "true");
  orb.setAttribute("aria-label", "End voice preview");
  $("status").textContent = "Voice on";
  timers = [
    setTimeout(() => {
      orb.classList.add("reply");
      $("status").textContent = "Coach responding";
    }, 1800),
    setTimeout(() => {
      orb.classList.remove("reply");
      $("status").textContent = "Ready for your turn";
    }, 4000),
  ];
};
let minutes = 30;
let workout = null;
function showPage(page) {
  if (page === "map") clearReaction();
  for (const key of ["chat", "map"]) {
    $(key).hidden = key !== page;
    const tab = $("tab-" + key);
    if (key === page) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  }
  $("composer").hidden = page !== "chat";
}
$("tab-chat").onclick = () => showPage("chat");
$("tab-map").onclick = () => showPage("map");
function appendMessage(text, style) {
  const line = document.createElement("p");
  line.className = style;
  line.textContent = text;
  $("messages").append(line);
}
$("composer").onsubmit = (event) => {
  event.preventDefault();
  const text = $("message").value.trim();
  if (!text) return;
  appendMessage(text, "answer");
  const duration = text.match(/\b(\d{1,3})\s*(?:min(?:ute)?s?|m)\b/i);
  let reply;
  if (duration && !workout) {
    minutes = Math.max(1, Math.min(180, Number(duration[1])));
    $("minutes").textContent = minutes + " min · Canal loop";
    reply =
      [
        "We’ll keep it easy for ",
        "Let’s go for ",
        "Easy effort for ",
        "I’ve adjusted the plan to ",
        "Let’s run easy for ",
      ][selected] +
      minutes +
      " minutes.";
  } else if (workout) {
    reply =
      "You’re " +
      $("elapsed").textContent +
      " into the demo run. " +
      (workout.paused
        ? "Take your time on the break."
        : "Stay relaxed through the next bend.");
  } else if (/pace|speed/i.test(text)) {
    reply =
      "The sample route is set for 5:45 per kilometer. Keep the effort conversational.";
  } else {
    reply = coaches[selected].cue + " How many minutes do you have?";
  }
  appendMessage(reply, "reply");
  $("message").value = "";
  $("chat").scrollTop = $("chat").scrollHeight;
};
function seconds() {
  if (!workout) return 0;
  return Math.floor(
    (workout.elapsedMs +
      (workout.paused ? 0 : Date.now() - workout.startedAt)) /
      1000,
  );
}
function clock(s) {
  return (
    String(Math.floor(s / 60)).padStart(2, "0") +
    ":" +
    String(s % 60).padStart(2, "0")
  );
}
function refreshRun() {
  const s = seconds();
  $("elapsed").textContent = clock(s);
  $("distance").textContent = (s / 345).toFixed(2) + " km";
  $("bpm").textContent = workout
    ? String(125 + Math.min(20, Math.floor(s / 6)))
    : "68";
  $("run-state").textContent = workout
    ? workout.paused
      ? "Paused"
      : "Demo run"
    : "Planned route";
  $("map-start").hidden = Boolean(workout);
  $("pause").hidden = $("finish").hidden = !workout;
  $("pause").textContent = workout?.paused ? "Resume" : "Pause";
  $("start").textContent = workout ? "View run" : "Start run";
}
function startRun() {
  if (!workout) {
    workout = { startedAt: Date.now(), elapsedMs: 0, paused: false };
    $("summary").hidden = true;
  }
  refreshRun();
  showPage("map");
}
$("start").onclick = $("map-start").onclick = startRun;
$("pause").onclick = () => {
  if (!workout) return;
  if (workout.paused) workout.startedAt = Date.now();
  else workout.elapsedMs += Date.now() - workout.startedAt;
  workout.paused = !workout.paused;
  refreshRun();
};
$("finish").onclick = () => {
  if (!workout) return;
  const s = seconds();
  const title = document.createElement("h2");
  title.textContent = "Run recap";
  const details = document.createElement("p");
  details.textContent =
    "Canal loop · " + clock(s) + " · " + (s / 345).toFixed(2) + " km";
  $("summary").replaceChildren(title, details);
  $("summary").hidden = false;
  workout = null;
  refreshRun();
  showPage("chat");
  celebrateRun();
  $("chat").scrollTop = $("chat").scrollHeight;
};
setInterval(() => {
  if (workout) refreshRun();
}, 500);

const reaction = $("reaction");
const celebration = $("celebration");
function clearReaction() {
  celebration.pause();
  reaction.hidden = true;
}
function celebrateRun() {
  if (
    coaches[selected].name !== "David" ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return;
  reaction.hidden = false;
  celebration.currentTime = 0;
  celebration.play().catch(clearReaction);
}
celebration.onended = clearReaction;
select(0, false);
