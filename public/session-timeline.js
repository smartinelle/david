// A plan chart gets a playhead that follows the workout clock. Single-effort
// easy plans are also elevated into a richer soft-accent bar with an inline
// effort + duration label so they never look like a thin gray strip.
(() => {
  function plotFor(chart) {
    const p = chart?.plot;
    const ok = p && [p.left, p.right, p.top, p.bottom].every(Number.isFinite) && p.right > p.left && p.bottom > p.top;
    return ok ? p : { left: 8, right: 312, top: 5, bottom: 65 };
  }

  function formatDuration(seconds, german) {
    if (seconds % 60 === 0) {
      const m = Math.round(seconds / 60);
      return german ? `${m} Min.` : `${m} min`;
    }
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  }

  function enhanceSingleEasy(svg, chart, german) {
    const phases = Array.isArray(chart?.phases) ? chart.phases : null;
    if (!phases || phases.length !== 1 || phases[0]?.effort !== "easy") return;
    const rects = svg.querySelectorAll("rect");
    if (rects.length !== 1) return;
    const rect = rects[0];
    const plot = plotFor(chart);
    const barH = 36;
    const barY = plot.bottom - barH;
    rect.setAttribute("y", String(barY));
    rect.setAttribute("height", String(barH));
    rect.setAttribute("rx", "8");
    rect.setAttribute("fill", "#ffefe8");
    rect.setAttribute("stroke", "#ff5a1f");
    rect.setAttribute("stroke-opacity", "0.35");
    rect.setAttribute("stroke-width", "1");
    const cx = ((plot.left + plot.right) / 2).toFixed(1);
    const cy = (barY + barH / 2 + 4.5).toFixed(1);
    const label = document.createElementNS(svg.namespaceURI, "text");
    label.setAttribute("class", "plan-single-label");
    label.setAttribute("x", cx);
    label.setAttribute("y", cy);
    label.setAttribute("text-anchor", "middle");
    const effortWord = german ? "Locker" : "Easy";
    label.textContent = `${effortWord} · ${formatDuration(chart.totalSeconds, german)}`;
    svg.append(label);
  }

  function addPlayhead(svg, chart, { german = false } = {}) {
    if (!svg || !(chart.totalSeconds > 0)) return;
    enhanceSingleEasy(svg, chart, german);
    const plot = plotFor(chart);
    const cursor = document.createElementNS(svg.namespaceURI, "path");
    cursor.setAttribute("d", "M0 " + plot.top + "V" + plot.bottom);
    cursor.setAttribute("stroke", "#0A0A0A");
    cursor.setAttribute("stroke-width", "1.5");
    cursor.setAttribute("visibility", "hidden");
    cursor.dataset.planDuration = chart.totalSeconds;
    cursor.dataset.plotLeft = plot.left;
    cursor.dataset.plotRight = plot.right;
    svg.append(cursor);
  }

  window.decorateSessionTimeline = addPlayhead;
})();
