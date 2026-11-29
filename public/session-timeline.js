// A plan chart gets a playhead that follows the workout clock. The server
// reports the plot box in viewBox units (chart.plot); older charts fall back
// to the original 8..312 × 5..65 layout.
(() => {
  function plotFor(chart) {
    const p = chart?.plot;
    const ok = p && [p.left, p.right, p.top, p.bottom].every(Number.isFinite) && p.right > p.left && p.bottom > p.top;
    return ok ? p : { left: 8, right: 312, top: 5, bottom: 65 };
  }

  function addPlayhead(svg, chart) {
    if (!svg || !(chart.totalSeconds > 0)) return;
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
