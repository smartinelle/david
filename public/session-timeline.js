(() => {
  function addPlayhead(svg, chart) {
    if (!svg || !(chart.totalSeconds > 0)) return;
    const cursor = document.createElementNS(svg.namespaceURI, "path");
    cursor.setAttribute("d", "M0 5v60");
    cursor.setAttribute("stroke", "#231e1a");
    cursor.setAttribute("stroke-width", "1.3");
    cursor.setAttribute("visibility", "hidden");
    cursor.dataset.planDuration = chart.totalSeconds;
    svg.append(cursor);
  }

  window.decorateSessionTimeline = addPlayhead;
})();
