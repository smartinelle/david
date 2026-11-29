// Recorded chart labels a runner reads (server/ride-chart.mjs).
import test from "node:test";
import assert from "node:assert/strict";

test("the weekly distance chart names its days and its total", async () => {
  delete process.env.F13_API_KEY;
  delete process.env.ESPRESSO_API_KEY;
  const { rideChart } = await import("../server/ride-chart.mjs");
  const weekly = ["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29"]
    .map((day, i) => ({ day, km: i === 6 ? 5.25 : i === 2 ? 3.1 : 0 }));
  const chart = await rideChart("weekly_distance", null, weekly);
  assert.match(chart.svg, />Mon</);
  assert.match(chart.svg, />Today</);
  assert.doesNotMatch(chart.svg, /\bday</);
  assert.equal(chart.subtitle, "8.35 km in total");
  assert.ok(chart.plot && chart.plot.right > chart.plot.left);
});
