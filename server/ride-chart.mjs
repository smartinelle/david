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
// Workout charts use minutes since the start (never negative: a fix may be
// recorded a moment before the start).
export function chartSeries(metric, workout, weekly, windowSeconds = 0) {
  if (metric === "weekly_distance") return (weekly || []).map((d, i) => [i + 1, d.km]);
  if (!workout || !["hr_comparison", "pace_trend"].includes(metric)) return [];
  const isHr = metric === "hr_comparison";
  const end = workout.status === "active" ? Date.now() : workout.changed;
  return (isHr ? workout.hr : workout.speed)
    .filter(([ts]) => !windowSeconds || ts >= end - windowSeconds * 1000)
    .map(([ts, y]) => [Math.max(0, (ts - workout.started) / 60000), isHr ? y : Number((y * 3.6).toFixed(1))]);
}

// "Mon" for "2026-11-23" (a Berlin calendar day, read at noon UTC to stay on it).
function weekdayLabel(day) {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return "";
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" }).format(new Date(day + "T12:00:00Z"));
}

// 1, 2, 2.5, 5, 10, 20 … : the smallest such step at or above `value`.
export function niceCeil(value) {
  if (!(value > 0)) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  for (const step of [1, 2, 2.5, 5, 10]) if (step * power >= value - 1e-9) return Number((step * power).toFixed(6));
  return 10 * power;
}

// Minutes as m:ss ("0:06", "12:30").
export function clockLabel(minutes) {
  const seconds = Math.max(0, Math.round(minutes * 60));
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

const trim = (n) => String(Number(n.toFixed(2)));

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
  // Y axis: the week runs from 0 to a round number (at least 1 km); a workout
  // spans its own readings, padded when they are all the same.
  const pad = max === min ? (metric === "hr_comparison" ? 5 : 1) : 0;
  const yMin = isWeek ? 0 : Math.max(0, min - pad);
  const yMax = isWeek ? niceCeil(Math.max(1, max)) : max + pad;
  const x0 = isWeek ? 1 : values[0][0],
    x1 = isWeek ? Math.max(2, values.length) : values.at(-1)[0];
  const { left, right, top, bottom } = LINE_PLOT;
  const x = (n) => left + ((n - x0) / Math.max(0.001, x1 - x0)) * (right - left);
  const y = (n) => bottom - ((n - yMin) / Math.max(0.001, yMax - yMin)) * (bottom - top);
  const marks = reduced
    .map(([t, v], i) => {
      const point = '<circle cx="' + x(t).toFixed(1) + '" cy="' + y(v).toFixed(1) + '" r="2" fill="#ff5a1f"/>';
      if (!i || (!isWeek && t - reduced[i - 1][0] > Math.max(0.5, (x1 - x0) / 35))) return point;
      const [a, b] = reduced[i - 1];
      return '<line x1="' + x(a).toFixed(1) + '" y1="' + y(b).toFixed(1) + '" x2="' + x(t).toFixed(1) + '" y2="' +
        y(v).toFixed(1) + '" stroke="#ff5a1f" stroke-width="2"/>' + point;
    })
    .join("");
  // X axis: the seven weekdays (today last), or elapsed time as m:ss.
  const xLabels = isWeek
    ? (weekly || []).map((d, i) => '<text x="' + x(i + 1).toFixed(1) + '" y="119" text-anchor="middle">' + weekdayLabel(d.day) + "</text>").join("")
    : '<text x="' + left + '" y="119" text-anchor="middle">' + clockLabel(x0) + '</text><text x="' + right +
      '" y="119" text-anchor="middle">' + clockLabel(x1) + "</text>";
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 126"><text x="2" y="24">' + trim(yMax) +
    '</text><text x="2" y="97">' + trim(yMin) + "</text>" + marks + xLabels + "</svg>";
  const total = Number(ys.reduce((sum, v) => sum + v, 0).toFixed(2));
  const chart = {
    metric,
    title: meta.title,
    // The card footer already names the source, so the subtitle carries the numbers only.
    subtitle: isWeek ? total + " km this week" : (min === max ? min : min + "–" + max) + " " + meta.unit,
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
  if (isWeek) chart.weekdays = (weekly || []).map((d) => weekdayLabel(d.day)).filter(Boolean);
  if (illustrationTurnId) return { ...chart, illustrationTurnId };
  return illustrateChart(chart);
}

function artPrompt({ metric, title, unit, series, weekdays }) {
  const values = series.map(([, v]) => v).join(",");
  if (metric === "weekly_distance") {
    const labels = Array.isArray(weekdays) && weekdays.length === series.length
      ? weekdays.join(", ")
      : "Mon, Tue, Wed, Thu, Fri, Sat, Sun";
    return `Minimal vertical bar chart, 640x300, white background, single series color #FF5A1F, crisp #0A0A0A dark labels, light dotted gridlines. 7 daily bars for ${title} in ${unit} labeled exactly [${labels}] with exact values [${values}]. Clear legible Y-axis numbers, no title inside SVG, no y-axis title, no footnote.`;
  }
  const start = clockLabel(series[0][0]);
  const end = clockLabel(series.at(-1)[0]);
  const mid = series.length >= 3 ? clockLabel(series[Math.floor(series.length / 2)][0]) : null;
  const xSpec = mid && mid !== start && mid !== end
    ? `X axis: ONLY 3 well-spaced tick labels ("${start}", "${mid}", "${end}") — never label every point.`
    : `X axis: ONLY 2 well-spaced tick labels ("${start}" and "${end}") — never label every point.`;
  return `Minimal line chart, 640x300, white background, single series color #FF5A1F, no outline around the line, dot on the last value, crisp #0A0A0A dark labels, light dotted gridlines. Exact ${title} values in ${unit}: ${values}. ${xSpec} Clear legible Y-axis tick numbers. No title inside SVG, no y-axis title, no footnote.`;
}

export async function illustrateChart({ illustrationTurnId, ...chart }) {
  if (!Array.isArray(chart.series) || !chart.series.length || !chart.unit) return chart;
  const art = await generateEspressoSvg({ measuredPrompt: artPrompt(chart) });
  if (art.source === "espresso") return { ...chart, illustration: art.svg, source: "espresso" };
  return chart;
}
