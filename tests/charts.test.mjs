// Recorded chart labels a runner reads (server/ride-chart.mjs).
import test from "node:test";
import assert from "node:assert/strict";

delete process.env.F13_API_KEY;
delete process.env.ESPRESSO_API_KEY;
const { rideChart, niceCeil, clockLabel } = await import("../server/ride-chart.mjs");
const DAYS = ["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29"];
const texts = (svg) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);

test("the weekly distance chart names its weekdays, today last, and its total", async () => {
  const weekly = DAYS.map((day, i) => ({ day, km: i === 6 ? 5.25 : i === 2 ? 3.1 : 0 }));
  const chart = await rideChart("weekly_distance", null, weekly);
  const labels = texts(chart.svg);
  assert.deepEqual(labels.slice(2), ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
  assert.deepEqual(labels.slice(0, 2), ["10", "0"], "y axis runs from 0 to a round number");
  assert.equal(chart.subtitle, "8.35 km this week");
  assert.doesNotMatch(chart.svg, /\bday<|NaN/);
});

test("an empty week still has a readable axis", async () => {
  const chart = await rideChart("weekly_distance", null, DAYS.map((day) => ({ day, km: 0 })));
  assert.deepEqual(texts(chart.svg).slice(0, 2), ["1", "0"]);
  assert.equal(chart.subtitle, "0 km this week");
});

test("a six-second run labels time as m:ss, never negative", async () => {
  const started = Date.UTC(2026, 10, 29, 9, 0, 0);
  const workout = {
    started, changed: started + 6000, status: "finished",
    hr: [[started - 2000, 140], [started + 3000, 141], [started + 6000, 143]],
    speed: [[started + 2000, 3], [started + 6000, 3]],
  };
  const hr = await rideChart("hr_comparison", workout, []);
  assert.deepEqual(texts(hr.svg).slice(2), ["0:00", "0:06"]);
  assert.equal(hr.subtitle, "140–143 bpm");
  const speed = await rideChart("pace_trend", workout, []);
  assert.deepEqual(texts(speed.svg).slice(0, 2), ["11.8", "9.8"], "a flat speed line is padded, not 0 to 0");
  assert.equal(speed.subtitle, "10.8 km/h");
  for (const svg of [hr.svg, speed.svg]) assert.doesNotMatch(svg, /-\d|NaN/);
});

test("axis helpers", () => {
  assert.deepEqual([0, 0.4, 1, 1.2, 2.2, 3, 7, 12.4, 26].map(niceCeil), [1, 0.5, 1, 2, 2.5, 5, 10, 20, 50]);
  assert.deepEqual([0, 0.1, 1, 12.5, -1].map(clockLabel), ["0:00", "0:06", "1:00", "12:30", "0:00"]);
});
