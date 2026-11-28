// Project the live GPS track into the same Web Mercator coordinates as the street tiles.
function createTrackMap(frame, tiles, path, dot) {
  const zoom = 16;
  const tileCount = 2 ** zoom;
  function project([lat, lon]) {
    const radians = Math.max(-85, Math.min(85, lat)) * Math.PI / 180;
    return [(lon + 180) / 360 * tileCount * 256, (1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2 * tileCount * 256];
  }
  return function draw(points) {
    frame.hidden = !points.length;
    const width = frame.clientWidth, height = frame.clientHeight;
    if (!width || !height || !points.length || document.hidden) return;
    const coords = points.map(project);
    const [x, y] = coords.at(-1);
    const left = x - width / 2, top = y - height / 2;
    const visible = new Set();
    for (let col = Math.floor(left / 256); col <= Math.floor((left + width - 1) / 256); col++) {
      for (let row = Math.max(0, Math.floor(top / 256)); row <= Math.min(tileCount - 1, Math.floor((top + height - 1) / 256)); row++) {
        const key = col + "_" + row;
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
    path.setAttribute("d", coords.map(([px, py], i) => (i ? "L" : "M") + (px - left).toFixed(1) + " " + (py - top).toFixed(1)).join(" "));
    dot.setAttribute("cx", width / 2);
    dot.setAttribute("cy", height / 2);
  };
}
