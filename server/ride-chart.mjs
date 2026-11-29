import { thin } from "./workouts.mjs";
import { generateEspressoSvg } from "./espresso.mjs";
import { LINE_PLOT } from "./chart-library.mjs";

// Metrics that a recorded chart can show. `pace_trend` keeps its stored name
// but plots speed in km/h (one decimal), the same unit every readout uses.
export const RECORDED_METRICS = Object.freeze({
  hr_comparison: { title: "Heart rate", unit: "bpm", axis: "min" },
  pace_trend: { title: "Speed", unit: "km/h", axis: "min" },
  weekly_distance: { title: "Distance · last 7 days", unit: "km", axis: "day" },
});

// The series a chart would plot, in display units, or [] when nothing is recorded.
export function chartSeries(metric, workout, weekly, windowSeconds = 0) {
  if (metric === "weekly_distance") return (weekly || []).map((d, i) => [i + 1, d.km]);
  if (!workout || !["hr_comparison", "pace_trend"].includes(metric)) return [];
  const isHr = metric === "hr_comparison";
  const end = workout.status === "active" ? Date.now() : workout.changed;
  return (isHr ? workout.hr : workout.speed)
    .filter(([ts]) => !windowSeconds || ts >= end - windowSeconds * 1000)
    .map(([ts, y]) => [(ts - workout.started) / 60000, isHr ? y : Number((y * 3.6).toFixed(1))]);
}

// "Mon" for "2026-11-23" (a calendar day, so read at noon UTC to stay on it).
function weekdayLabel(day) {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" }).format(new Date(day + "T12:00:00Z"));
}

export async function rideChart(metric, workout, weekly, windowSeconds = 0, illustrationTurnId = null) {
  const meta = RECORDED_METRICS[metric];
  if (!meta) return null;
  const isWeek = metric === "weekly_distance";
  const values = chartSeries(metric, workout, weekly, windowSeconds);
  if (!values.length) return null;
  const reduced = thin(values, 80);
  const ys = values.map((p) => p[1]),
    min = Math.min(...ys),
    max = Math.max(...ys);
  const x0 = values[0][0],
    x1 = values.at(-1)[0];
  const { left, right, top, bottom } = LINE_PLOT;
  const x = (n) => left + ((n - x0) / Math.max(0.001, x1 - x0)) * (right - left);
  const y = (n) => (max === min ? (top + bottom) / 2 : bottom - ((n - min) / (max - min)) * (bottom - top));
  const marks = reduced
    .map(([t, v], i) => {
      const point = '<circle cx="' + x(t).toFixed(1) + '" cy="' + y(v).toFixed(1) + '" r="2" fill="#ff5a1f"/>';
      if (!i || (!isWeek && t - reduced[i - 1][0] > Math.max(0.5, (x1 - x0) / 35))) return point;
      const [a, b] = reduced[i - 1];
      return '<line x1="' + x(a).toFixed(1) + '" y1="' + y(b).toFixed(1) + '" x2="' + x(t).toFixed(1) + '" y2="' +
        y(v).toFixed(1) + '" stroke="#ff5a1f" stroke-width="2"/>' + point;
    })
    .join("");
  // The week axis names its first day and ends on today, never "1 … 7 day".
  const [firstLabel, lastLabel] = isWeek
    ? [weekdayLabel(weekly?.[0]?.day) || "", "Today"]
    : [x0.toFixed(1), x1.toFixed(1) + " " + meta.axis];
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 126"><text x="2" y="24">' + max +
    ' </text><text x="2" y="97">' + min + "</text>" + marks +
    '<text x="40" y="119">' + firstLabel + '</text><text x="' + (isWeek ? 260 : 228) + '" y="119">' +
    lastLabel + "</text></svg>";
  const total = Number(ys.reduce((sum, v) => sum + v, 0).toFixed(2));
  const chart = {
    metric,
    title: meta.title,
    // The card footer already names the source, so the subtitle carries the numbers only.
    subtitle: isWeek ? total + " km in total" : min + "–" + max + " " + meta.unit,
    unit: meta.unit,
    svg,
    plot: { ...LINE_PLOT },
    illustration: null,
    source: "recorded",
  };
  if (!process.env.F13_API_KEY && !process.env.ESPRESSO_API_KEY) return chart;
  // A dozen measured points are kept with the chart so a deferred
  // illustration can be drawn from the same data later.
  chart.series = thin(reduced, 12);
  if (illustrationTurnId) return { ...chart, illustrationTurnId };
  return illustrateChart(chart);
}

function artPrompt({ title, unit, series }) {
  return `A compact orange illustrated sparkline of ${title} in ${unit} using these measured (time,value) samples: ${JSON.stringify(series)}. Use a tiny sports illustration integrated into the sparkline. No words, axes or labels.`;
}

export async function illustrateChart({ illustrationTurnId, ...chart }) {
  if (!Array.isArray(chart.series) || !chart.series.length || !chart.unit) return chart;
  const art = await generateEspressoSvg({ measuredPrompt: artPrompt(chart) });
  if (art.source === "espresso") return { ...chart, illustration: art.svg, source: "espresso" };
  return chart;
}
