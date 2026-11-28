import { thin } from "./workouts.mjs";
import { generateEspressoSvg } from "./espresso.mjs";

export async function rideChart(metric, workout, weekly, windowSeconds = 0, illustrationTurnId = null) {
  const isHr = metric === "hr_comparison",
    isWeek = metric === "weekly_distance";
  const unit = isWeek ? "km" : isHr ? "bpm" : "km/h";
  const title = isWeek
    ? "Recorded distance · last 7 days"
    : isHr
      ? "Heart rate"
      : "Speed";
  let values;
  if (isWeek) values = weekly.map((d, i) => [i + 1, d.km]);
  else {
    if (!workout || !["hr_comparison", "pace_trend"].includes(metric))
      return null;
    const series = isHr ? workout.hr : workout.speed;
    const end = workout.status === "active" ? Date.now() : workout.changed;
    values = series
      .filter(([ts]) => !windowSeconds || ts >= end - windowSeconds * 1000)
      .map(([ts, y]) => [
        (ts - workout.started) / 60000,
        isHr ? y : Number((y * 3.6).toFixed(1)),
      ]);
  }
  if (!values.length) return null;
  const reduced = thin(values, 80);
  const ys = values.map((p) => p[1]),
    min = Math.min(...ys),
    max = Math.max(...ys);
  const x0 = values[0][0],
    x1 = values.at(-1)[0];
  const x = (n) => 42 + ((n - x0) / Math.max(0.001, x1 - x0)) * 245;
  const y = (n) => (max === min ? 57 : 94 - ((n - min) / (max - min)) * 73);
  const marks = reduced
    .map(([t, v], i) => {
      const point =
        '<circle cx="' +
        x(t).toFixed(1) +
        '" cy="' +
        y(v).toFixed(1) +
        '" r="2" fill="#ff5a1f"/>';
      if (
        !i ||
        (!isWeek && t - reduced[i - 1][0] > Math.max(0.5, (x1 - x0) / 35))
      )
        return point;
      const [a, b] = reduced[i - 1];
      return (
        '<line x1="' +
        x(a).toFixed(1) +
        '" y1="' +
        y(b).toFixed(1) +
        '" x2="' +
        x(t).toFixed(1) +
        '" y2="' +
        y(v).toFixed(1) +
        '" stroke="#ff5a1f" stroke-width="2"/>' +
        point
      );
    })
    .join("");
  const label = isWeek ? "day" : "min";
  const exact =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 126"><text x="2" y="24">' +
    max +
    ' </text><text x="2" y="97">' +
    min +
    "</text>" +
    marks +
    '<text x="40" y="119">' +
    x0.toFixed(isWeek ? 0 : 1) +
    '</text><text x="228" y="119">' +
    x1.toFixed(isWeek ? 0 : 1) +
    " " +
    label +
    "</text></svg>";
  const subtitle =
    min +
    "–" +
    max +
    " " +
    unit +
    " · " +
    (isWeek ? "Recorded workouts" : "Recorded samples");
  const chart = { metric, title, subtitle, svg: exact, illustration: null, source: "recorded" };
  if (!process.env.F13_API_KEY && !process.env.ESPRESSO_API_KEY) return chart;
  chart.artPrompt = `A compact orange illustrated sparkline of ${title} in ${unit} using these measured (time,value) samples: ${JSON.stringify(thin(reduced, 12))}. Use a tiny sports illustration integrated into the sparkline. No words, axes or labels.`;
  if (illustrationTurnId) return { ...chart, illustrationTurnId };
  return illustrateChart(chart);
}

export async function illustrateChart({ artPrompt, illustrationTurnId, ...chart }) {
  const art = await generateEspressoSvg({ measuredPrompt: artPrompt, title: chart.title, metric: chart.metric });
  if (art.source === "espresso") return { ...chart, illustration: art.svg, source: "espresso" };
  return chart;
}
