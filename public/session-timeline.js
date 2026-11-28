// The saved SVG owns the time axis. Themes paint its phase marks in place.
(() => {
  const ns = "http://www.w3.org/2000/svg";
  const themes = {
    kebab: {ink:"#a94225", paper:"#f4c16c", lines:"M0 4Q3 1 6 4T12 4 M0 9Q3 6 6 9T12 9"},
    rail: {ink:"#97532a", paper:"#ffd369", lines:"M2 3H5V6H2Z M8 3H11V6H8Z M0 10H12"},
    yoga: {ink:"#35634b", paper:"#bfd5a3", lines:"M-3 8Q0 1 3 8T9 8T15 8"},
    club: {ink:"#644980", paper:"#dac8ee", lines:"M0 0L12 12 M-6 6L0 12 M6 0L12 6 M0 12L12 0"},
    rhythm: {ink:"#a73d54", paper:"#fab4ab", lines:"M2 3H6V7H2Z M8 9H11"},
    tide: {ink:"#21666e", paper:"#a2ddd4", lines:"M-3 6Q0 0 3 6T9 6T15 6"},
  };
  const requests = new Map();

  function node(name, attrs) {
    const el = document.createElementNS(ns, name);
    for (const [key,value] of Object.entries(attrs)) el.setAttribute(key, String(value));
    return el;
  }

  async function artwork(scene) {
    if (!requests.has(scene)) {
      const result = fetch("/api/turn", {method:"POST", headers:{"Content-Type":"application/json"},
        body: JSON.stringify({action:"scene_art", scene})})
        .then(async r => r.ok ? (await r.json()).svg : null)
        .catch(() => null);
      requests.set(scene, result);
      result.then(svg => { if (!svg) setTimeout(() => { if (requests.get(scene) === result) requests.delete(scene); }, 60000); });
    }
    return requests.get(scene);
  }

  function decorate(svg, scene, chart, mountSafeSvg) {
    const theme = themes[scene];
    if (!theme) return;
    // Older saved plans also contain these top-level marks, one per timed phase.
    const bars = [...svg.children].filter(el => el.localName === "rect");
    if (!bars.length) return;
    const defs = node("defs", {});
    const ink = chart.color ? bars.find(bar => Number(bar.getAttribute("height")) > 16)?.getAttribute("fill") || theme.ink : theme.ink;
    const pattern = node("pattern", {id:"interval-texture", width:12, height:12, patternUnits:"userSpaceOnUse"});
    pattern.append(node("rect",{width:12,height:12,fill:ink}),
      node("path",{d:theme.lines, fill:"none",stroke:theme.paper,"stroke-width":1.6}));
    defs.append(pattern);
    svg.prepend(defs);
    svg.setAttribute("viewBox","0 -32 320 116");
    svg.setAttribute("role","img");
    svg.setAttribute("aria-label", (chart.title || "Session plan") + ". " + (chart.subtitle || ""));
    svg.dataset.theme = scene;
    for (const bar of bars) {
      const easy = Number(bar.getAttribute("height")) <= 16;
      bar.setAttribute("fill", easy ? theme.paper : "url(#interval-texture)");
      if (easy) bar.setAttribute("opacity", ".8");
    }
    // Pin a vector motif over each effort peak. Reuse one definition even in long plans.
    const peaks = bars.filter(bar => Number(bar.getAttribute("height")) > 16);
    const targets = peaks.length ? peaks : [bars[0]];
    const symbol = node("symbol", {id:"interval-object", viewBox:"0 0 32 32"});
    symbol.append(node("image",{href:"assets/interval-art/" + scene + ".svg?v=2", width:32, height:32}));
    defs.append(symbol);
    const centers = targets.map(bar => Number(bar.getAttribute("x")) + Number(bar.getAttribute("width")) / 2);
    targets.forEach((bar, i) => {
      const x = centers[i];
      const spacing = Math.min(x - (centers[i-1] ?? -100), (centers[i+1] ?? 420) - x);
      const size = Math.min(30, spacing * .9);
      if (size >= 7) svg.append(node("use",{href:"#interval-object", x:x-size/2, y:Number(bar.getAttribute("y"))-size, width:size, height:size}));
    });
    svg.dataset.artSource = "template";
    artwork(scene).then(raw => {
      if (!raw || !svg.isConnected) return;
      const scratch = document.createElement("div");
      if (!mountSafeSvg(scratch, raw)) return;
      const art = scratch.firstElementChild;
      // F13 can leave generous margins around an icon. Fit its paths to the interval marker.
      const drawing = node("g", {visibility:"hidden"});
      drawing.append(...art.childNodes);
      svg.append(drawing);
      const box = drawing.getBBox();
      symbol.setAttribute("viewBox", box.width > 0 && box.height > 0
        ? [box.x - box.width * .01, box.y - box.height * .01, box.width * 1.02, box.height * 1.02].join(" ")
        : art.getAttribute("viewBox"));
      symbol.replaceChildren(...drawing.childNodes);
      drawing.remove();
      svg.dataset.artSource = "espresso";
    });
    if (chart.totalSeconds > 0) {
      const cursor = node("path",{d:"M0 -6v72",stroke:"#25241f","stroke-dasharray":"2 2","stroke-width":1.25,visibility:"hidden"});
      cursor.dataset.planDuration = chart.totalSeconds;
      svg.append(cursor);
    }
  }

  window.decorateSessionTimeline = decorate;
})();
