// Project the live GPS track into the same Web Mercator coordinates as the street tiles.
function createTrackMap(frame, tiles, path, dot) {
  function project([lat, lon]) {
    const radians = Math.max(-85, Math.min(85, lat)) * Math.PI / 180;
    return [(lon + 180) / 360, (1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2];
  }
  const plannedPath = frame.querySelector("#planned-path");
  return function draw(points, route = [], preview = null) {
    const position = points.at(-1) || preview;
    const center = position || route[0];
    frame.hidden = !center;
    const width = frame.clientWidth, height = frame.clientHeight;
    if (!width || !height || !center || document.hidden) return;
    const planned = route.map(project);
    let [x, y] = project(center);
    let zoom = 16;
    if (!points.length && planned.length > 1) {
      const xs = planned.map(p => p[0]), ys = planned.map(p => p[1]);
      const west = Math.min(...xs), east = Math.max(...xs);
      const north = Math.min(...ys), south = Math.max(...ys);
      const fit = Math.min((width - 32) / (east - west), (height - 32) / (south - north));
      zoom = Math.max(1, Math.min(16, Math.floor(Math.log2(fit / 256))));
      x = (west + east) / 2;
      y = (north + south) / 2;
    }
    const tileCount = 2 ** zoom;
    const scale = tileCount * 256;
    x *= scale;
    y *= scale;
    const left = x - width / 2, top = y - height / 2;
    const visible = new Set();
    for (let col = Math.floor(left / 256); col <= Math.floor((left + width - 1) / 256); col++) {
      for (let row = Math.max(0, Math.floor(top / 256)); row <= Math.min(tileCount - 1, Math.floor((top + height - 1) / 256)); row++) {
        const key = zoom + "_" + col + "_" + row;
        visible.add(key);
        let tile = tiles.querySelector('[data-tile="' + key + '"]');
        if (!tile) {
          tile = new Image(256, 256);
          tile.alt = "";
          tile.dataset.tile = key;
          tile.referrerPolicy = "origin";
          tile.src = "https://tile.openstreetmap.org/" + zoom + "/" + ((col % tileCount + tileCount) % tileCount) + "/" + row + ".png";
          tiles.append(tile);
        }
        tile.style.transform = "translate(" + (col * 256 - left) + "px," + (row * 256 - top) + "px)";
      }
    }
    for (const tile of [...tiles.children]) if (!visible.has(tile.dataset.tile)) tile.remove();
    const line = vertices => vertices.map(([px, py], i) => (i ? "L" : "M") + (px * scale - left).toFixed(1) + " " + (py * scale - top).toFixed(1)).join(" ");
    const track = line(points.map(project));
    path.setAttribute("d", track);
    frame.querySelector("#track-casing").setAttribute("d", track);
    plannedPath.setAttribute("d", line(planned));
    dot.style.display = position ? "" : "none";
    const pin = frame.querySelector("#scene-pin");
    pin.setAttribute("display", position && frame.dataset.scene ? "inline" : "none");
    if (position) {
      const [px, py] = project(position);
      dot.setAttribute("cx", px * scale - left);
      dot.setAttribute("cy", py * scale - top);
      pin.setAttribute("transform", "translate(" + (px * scale - left) + " " + (py * scale - top) + ")");
    }
  };
}
