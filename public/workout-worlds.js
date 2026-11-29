(() => {
  const asset = "assets/workout-scenes/live/";
  const svgNS = "http://www.w3.org/2000/svg";
  const effortHeights = {16: "easy", 33: "steady", 50: "hard"};

  function svgNode(name, attrs) {
    const element = document.createElementNS(svgNS, name);
    for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, value);
    return element;
  }

  function image(file, className) {
    const img = new Image();
    img.src = asset + file;
    img.alt = "";
    if (className) img.className = className;
    return img;
  }

  function phasesFor(chart) {
    if (chart?.metric !== "session_plan" || !(chart.totalSeconds > 0)) return [];
    let phases = chart.phases;
    if (!phases) {
      // Saved charts from before timed phases were included in the response.
      const svg = new DOMParser().parseFromString(chart.svg, "image/svg+xml");
      const bars = [...svg.querySelectorAll("svg > rect")];
      phases = bars.map((bar, i) => {
        const left = Number.isFinite(chart.plot?.left) ? chart.plot.left : 8;
        const width = Number.isFinite(chart.plot?.right) ? chart.plot.right - left : 304;
        const timeAt = x => Math.round((x - left) / width * chart.totalSeconds);
        const start = timeAt(Number(bar.getAttribute("x")));
        const end = i === bars.length - 1 ? chart.totalSeconds : timeAt(Number(bars[i + 1].getAttribute("x")));
        return {seconds: end - start, effort: effortHeights[bar.getAttribute("height")]};
      });
    }
    let end = 0;
    return phases.filter(phase => phase.seconds > 0 && phase.effort).map((phase, index) => {
      const start = end;
      end += phase.seconds;
      return {...phase, index, start, end};
    });
  }

  function phaseIsActive(active, index) {
    return active?.index === index;
  }

  function createGrill(stage, phases, total, mountSafeSvg) {
    const grill = document.createElement("div");
    grill.className = "world-grill";
    const machine = image("rotisserie.webp");
    const spit = document.createElement("div");
    spit.className = "world-spit";
    grill.append(machine, spit);
    const plate = document.createElement("div");
    plate.className = "world-plate";
    stage.append(grill, plate);
    const meatBands = [];
    let meat;
    let marker;
    let served = 0;
    let lastState;
    const slots = [[-30,0],[-10,0],[10,0],[30,0],[-20,1],[0,1],[20,1],[-10,2],[10,2],[0,3]];
    const update = state => {
      lastState = state;
      const {elapsed, active, completed, running} = state;
      if (meat) {
        const y = 919 - 804 * elapsed / total;
        const scale = 1 - .24 * elapsed / total;
        meat.setAttribute("transform", `translate(${288 * (1 - scale)} 0) scale(${scale} 1)`);
        for (const [index, band] of meatBands.entries()) {
          band.classList.toggle("active", phaseIsActive(active, index));
          band.classList.toggle("carved", phases[index].end <= elapsed);
        }
        marker.setAttribute("transform", `translate(${288 + (195 - (y - 115) * .155) * scale} ${y})`);
        marker.setAttribute("visibility", running ? "visible" : "hidden");
      }
      if (completed === served) return;
      const wraps = slots.slice(0, Math.min(completed, slots.length)).map(([x, row], i) => {
        const wrap = image("chicken-doener.webp", running && completed === served + 1 && i === completed - 1 ? "world-wrap fresh" : "world-wrap");
        wrap.style.left = 50 + x + "%";
        wrap.style.bottom = 18 + row * 24 + "%";
        return wrap;
      });
      plate.replaceChildren(...wraps);
      served = completed;
    };
    loadSpit().then(raw => {
      if (!stage.isConnected || !mountSafeSvg(spit, raw)) return;
      const svg = spit.firstElementChild;
      svg.setAttribute("viewBox", "91 34 396 934");
      svg.setAttribute("preserveAspectRatio", "xMidYMax meet");
      svg.setAttribute("aria-hidden", "true");
      const components = [...svg.children];
      const hardware = components.slice(-2);
      // Use the source path's control-point bounds. getBBox() is zero
      // when Coach loads before the session view is shown.
      const samples = {
        hard: {path:components[2].querySelector("path"), centerX:289.8, bottom:528.4, width:256, height:31.6},
        easy: {path:components[1].querySelector("path"), centerX:289.25, bottom:483, width:267.7, height:30.1},
      };
      const defs = svgNode("defs", {});
      const taper = svgNode("clipPath", {id: "world-spit-taper"});
      taper.append(svgNode("path", {d: "M104 111 Q288 103 472 111 L358 922 Q288 913 218 922 Z"}));
      defs.append(taper);
      for (const [effort, texture] of Object.entries({easy: "roasted-texture.webp", hard: "chicken-texture.webp", steady: "roasted-texture.webp"})) {
        const pattern = svgNode("pattern", {id: "world-roast-" + effort, width:480, height:840, y:95, patternUnits:"userSpaceOnUse"});
        pattern.append(svgNode("image", {href:asset + texture, width:480, height:840, preserveAspectRatio:"xMidYMid slice"}));
        defs.append(pattern);
      }
      meat = svgNode("g", {"clip-path":"url(#world-spit-taper)"});
      // Phase boundaries follow elapsed time from the bottom up. Each uses a
      // rescaled contour from the original image-guided F13 vector.
      for (const phase of phases) {
        const source = samples[phase.effort === "hard" ? "hard" : "easy"];
        const top = 919 - 804 * phase.end / total;
        const height = 804 * phase.seconds / total;
        const band = svgNode("g", {class:"world-meat " + phase.effort, "data-effort":phase.effort});
        const stencil = svgNode("clipPath", {id:"world-band-" + phase.index});
        const shape = source.path.cloneNode();
        const sy = -(height + 1) / source.height;
        const sx = 610 / source.width;
        shape.setAttribute("transform", `translate(${288 - sx * source.centerX} ${top - sy * source.bottom}) scale(${sx} ${sy})`);
        stencil.append(shape);
        defs.append(stencil);
        const clip = svgNode("clipPath", {id:"world-slot-" + phase.index});
        clip.append(svgNode("rect", {x:70, y:top, width:440, height}));
        defs.append(clip);
        band.setAttribute("clip-path", `url(#world-slot-${phase.index})`);
        band.append(svgNode("rect", {x:70, y:top, width:440, height, fill:`url(#world-roast-${phase.effort})`, "clip-path":`url(#world-band-${phase.index})`}));
        band.append(svgNode("path", {d:`M70 ${top + .5} Q288 ${top + Math.min(10,height*.2)} 510 ${top+.5}`, class:"world-carving-line", fill:"none"}));
        meatBands.push(band);
        meat.append(band);
      }
      marker = svgNode("path", {d:"M0 0 L21 -9 V9 Z", fill:"#ffe3ae", stroke:"#61320e", "stroke-width":3});
      svg.replaceChildren(defs, ...hardware.reverse(), meat, marker);
      if (lastState) update(lastState);
    }).catch(() => { stage.dataset.artUnavailable = "true"; });
    return update;
  }

  let spitRequest;
  function loadSpit() {
    return spitRequest ??= fetch(asset + "spit.svg").then(response => {
      if (!response.ok) throw new Error("Could not load the spit");
      return response.text();
    }).catch(error => {
      spitRequest = null;
      throw error;
    });
  }

  function createClub(stage, goals, total) {
    const pathStart = 5, pathWidth = 90;
    const x = time => pathStart + pathWidth * time / total;
    const track = document.createElement("div");
    track.className = "world-corridor";
    const queue = image("club-queue-cut.webp", "world-queue");
    const runner = image("pink-runner-cut.webp", "world-runner");
    queue.style.width = Math.min(45, Math.max(12, x(goals[0].start) - 2)) + "%";
    const doors = goals.map(phase => {
      const door = document.createElement("div");
      door.className = "world-door " + phase.effort;
      door.dataset.effort = phase.effort;
      const left = x(phase.start);
      const right = x(phase.end);
      const width = Math.min(8, (right - left) * .93);
      door.style.left = (phase.effort === "easy" && goals.length === 1 ? x(phase.end) - width / 2 : (left + right - width) / 2) + "%";
      door.style.width = width + "%";
      track.append(door);
      return door;
    });
    stage.append(track, queue, runner);
    return ({elapsed, active, completed, running}) => {
      runner.style.left = x(elapsed) + "%";
      runner.classList.toggle("moving", running && Boolean(active));
      doors.forEach((door, i) => {
        door.classList.toggle("active", running && phaseIsActive(active, goals[i].index));
        door.classList.toggle("cleared", i < completed);
      });
    };
  }

  // The live screen's phase line ("Easy · 4:12") from the plan alone, without a scene.
  window.workoutPhase = (chart, seconds, clock) => {
    const phases = phasesFor(chart);
    if (!phases.length) return "";
    const elapsed = Math.min(seconds, chart.totalSeconds);
    const active = phases.find(phase => elapsed < phase.end);
    return active ? `${{easy:"Easy", steady:"Steady", hard:"Hard"}[active.effort]} · ${clock(active.end - elapsed)}` : "Plan complete";
  };

  window.createWorkoutWorlds = (host, mountSafeSvg) => {
    let key, update, stage, caption;
    return (id, chart, seconds, running, recording, clock) => {
      const phases = phasesFor(chart);
      if (!id || !phases.length) {
        key = null;
        host.replaceChildren();
        return null;
      }
      const total = chart.totalSeconds;
      const nextKey = JSON.stringify([id, total, phases]);
      const effortGoals = phases.filter(phase => phase.effort !== "easy");
      const goals = effortGoals.length ? effortGoals : phases;
      if (nextKey !== key) {
        key = nextKey;
        stage = document.createElement("div");
        stage.className = "world-stage world-" + id;
        stage.setAttribute("aria-hidden", "true");
        caption = document.createElement("p");
        caption.className = "world-caption";
        host.replaceChildren(stage, caption);
        update = id === "kebab" ? createGrill(stage, phases, total, mountSafeSvg) : createClub(stage, goals, total);
      }
      const elapsed = Math.min(seconds, total);
      const active = phases.find(phase => elapsed < phase.end);
      const completed = goals.filter(phase => elapsed >= phase.end).length;
      update({elapsed, active, completed, running});
      const label = id === "kebab" ? "döner served" : "doors cleared";
      const count = `${completed} / ${goals.length} ${label}`;
      if (caption.textContent !== count) caption.textContent = count;
      stage.dataset.effort = active?.effort || "";
      if (!recording) return "";
      return active ? `${{easy:"Easy", steady:"Steady", hard:"Hard"}[active.effort]} · ${clock(active.end - elapsed)}` : "Plan complete";
    };
  };
})();
