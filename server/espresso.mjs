// F13 Espresso Text-to-SVG client (zero dependencies, Node 24 native fetch).
// Endpoint: OpenAI Chat Completions-compatible F13 Espresso API
// Base URL: https://ls-espresso-openai-yezmxbhcwq-ew.a.run.app/v1/chat/completions
// Model: "espresso"

import { assertSafeHttpsUrl } from "./security.mjs";
import { interpolateBaselineAtMinute } from "./telemetry.mjs";

const DEFAULT_ESPRESSO_BASE_URL =
  "https://ls-espresso-openai-yezmxbhcwq-ew.a.run.app/v1";
const MAX_RAW_SVG_LENGTH = 200_000;

function getEspressoEndpoint() {
  const base = (
    process.env.F13_BASE_URL ||
    process.env.ESPRESSO_BASE_URL ||
    DEFAULT_ESPRESSO_BASE_URL
  ).replace(/\/+$/, "");
  const safeBase = assertSafeHttpsUrl(base).replace(/\/+$/, "");
  return `${safeBase}/chat/completions`;
}

function getEspressoApiKey() {
  return process.env.F13_API_KEY || process.env.ESPRESSO_API_KEY || "";
}

export function escapeXml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Strict static-chart tag allowlist (lowercase key -> canonical SVG tag name).
const ALLOWED_TAGS = new Map([
  ["svg", "svg"],
  ["g", "g"],
  ["defs", "defs"],
  ["lineargradient", "linearGradient"],
  ["radialgradient", "radialGradient"],
  ["stop", "stop"],
  ["clippath", "clipPath"],
  ["path", "path"],
  ["line", "line"],
  ["polyline", "polyline"],
  ["polygon", "polygon"],
  ["rect", "rect"],
  ["circle", "circle"],
  ["ellipse", "ellipse"],
  ["text", "text"],
  ["tspan", "tspan"],
  ["title", "title"],
  ["desc", "desc"],
]);

// Elements whose opening tag, inner subtree, and closing tag must be dropped entirely.
const DROP_BODY_TAGS = new Set([
  "script",
  "style",
  "foreignobject",
  "iframe",
  "object",
  "embed",
  "animate",
  "set",
  "animatetransform",
  "animatemotion",
  "use",
  "a",
  "image",
  "feimage",
  "audio",
  "video",
  "handler",
  "listener",
]);

// Strict presentation & geometry attribute allowlist (NO on*, href, xlink:href, src, style).
const ALLOWED_ATTRS = new Map([
  ["xmlns", "xmlns"],
  ["viewbox", "viewBox"],
  ["width", "width"],
  ["height", "height"],
  ["x", "x"],
  ["y", "y"],
  ["x1", "x1"],
  ["y1", "y1"],
  ["x2", "x2"],
  ["y2", "y2"],
  ["cx", "cx"],
  ["cy", "cy"],
  ["r", "r"],
  ["rx", "rx"],
  ["ry", "ry"],
  ["d", "d"],
  ["points", "points"],
  ["fill", "fill"],
  ["fill-opacity", "fill-opacity"],
  ["fill-rule", "fill-rule"],
  ["stroke", "stroke"],
  ["stroke-width", "stroke-width"],
  ["stroke-opacity", "stroke-opacity"],
  ["stroke-dasharray", "stroke-dasharray"],
  ["stroke-dashoffset", "stroke-dashoffset"],
  ["stroke-linecap", "stroke-linecap"],
  ["stroke-linejoin", "stroke-linejoin"],
  ["opacity", "opacity"],
  ["transform", "transform"],
  ["id", "id"],
  ["class", "class"],
  ["role", "role"],
  ["aria-label", "aria-label"],
  ["aria-labelledby", "aria-labelledby"],
  ["aria-hidden", "aria-hidden"],
  ["font-family", "font-family"],
  ["font-size", "font-size"],
  ["font-weight", "font-weight"],
  ["font-style", "font-style"],
  ["text-anchor", "text-anchor"],
  ["dominant-baseline", "dominant-baseline"],
  ["alignment-baseline", "alignment-baseline"],
  ["letter-spacing", "letter-spacing"],
  ["dx", "dx"],
  ["dy", "dy"],
  ["offset", "offset"],
  ["stop-color", "stop-color"],
  ["stop-opacity", "stop-opacity"],
  ["gradientunits", "gradientUnits"],
  ["gradienttransform", "gradientTransform"],
  ["clip-path", "clip-path"],
  ["clip-rule", "clip-rule"],
  ["preserveaspectratio", "preserveAspectRatio"],
  ["vector-effect", "vector-effect"],
  ["shape-rendering", "shape-rendering"],
  ["data-role", "data-role"],
]);

const SAFE_FRAGMENT_URL_RE = /^url\(\s*#[-A-Za-z0-9_]+\s*\)$/i;

function decodeEntitiesForCheck(val) {
  return String(val || "")
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    })
    .replace(/&#(\d+);?/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    })
    .replace(/&colon;/gi, ":")
    .replace(/&tab;|&newline;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'");
}

function isSafeAttrValue(attrName, rawValue) {
  const decoded = decodeEntitiesForCheck(rawValue);
  // Strip ASCII control chars & whitespace when checking URI schemes
  const compact = decoded.replace(/[\u0000-\u0020]+/g, "").toLowerCase();
  if (
    compact.includes("javascript:") ||
    compact.includes("vbscript:") ||
    compact.includes("data:") ||
    compact.includes("expression(") ||
    compact.includes("@import")
  ) {
    return false;
  }
  if (/url\s*\(/i.test(decoded)) {
    // Only allow internal fragment references like url(#grad-1)
    if (!SAFE_FRAGMENT_URL_RE.test(decoded.trim())) {
      return false;
    }
  }
  if (attrName === "xmlns") {
    return decoded.trim() === "http://www.w3.org/2000/svg";
  }
  if (attrName === "id") {
    return /^[-A-Za-z0-9_:.]{1,80}$/.test(decoded.trim());
  }
  return decoded.length <= 8000;
}

function parseAttributes(attrSource) {
  const attrs = [];
  let i = 0;
  const len = attrSource.length;

  while (i < len) {
    // Skip whitespace and stray slashes
    while (i < len && /[\s/]/.test(attrSource[i])) i++;
    if (i >= len) break;

    const nameStart = i;
    while (i < len && !/[\s=/>]/.test(attrSource[i])) i++;
    const rawName = attrSource.slice(nameStart, i);
    if (!rawName) {
      i++;
      continue;
    }

    while (i < len && /\s/.test(attrSource[i])) i++;
    let rawVal = "";
    if (i < len && attrSource[i] === "=") {
      i++;
      while (i < len && /\s/.test(attrSource[i])) i++;
      if (i < len && (attrSource[i] === '"' || attrSource[i] === "'")) {
        const quote = attrSource[i++];
        const valStart = i;
        while (i < len && attrSource[i] !== quote) i++;
        rawVal = attrSource.slice(valStart, i);
        if (i < len && attrSource[i] === quote) i++;
      } else {
        const valStart = i;
        while (i < len && !/[\s/>]/.test(attrSource[i])) i++;
        rawVal = attrSource.slice(valStart, i);
      }
    }

    const lowerName = rawName.toLowerCase();
    // Explicitly block event handlers, links, styles, and unknown attributes
    if (
      lowerName.startsWith("on") ||
      lowerName === "href" ||
      lowerName === "xlink:href" ||
      lowerName === "src" ||
      lowerName === "style"
    ) {
      continue;
    }
    const canonicalName = ALLOWED_ATTRS.get(lowerName);
    if (!canonicalName) continue;
    if (!isSafeAttrValue(canonicalName, rawVal)) continue;

    // Decode then re-escape cleanly so entities cannot sneak past downstream parsers
    const cleanVal = decodeEntitiesForCheck(rawVal);
    attrs.push([canonicalName, cleanVal]);
  }
  return attrs;
}

/**
 * Strict allowlist SVG sanitizer (zero dependencies):
 * - Enforces <= 200KB raw length cap
 * - Strips DOCTYPE, ENTITY, XML PIs, comments, and CDATA
 * - Drops dangerous elements and their entire subtrees
 * - Allows only static vector chart tags and safe presentation/geometry attributes
 * - Blocks all event handlers, href/xlink:href/src/style, script/data URIs, and external url(...)
 */
export function sanitizeSvg(raw) {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > MAX_RAW_SVG_LENGTH) {
    return "";
  }

  // Strip XML declarations, DOCTYPE/ENTITY, comments, and CDATA sections first
  let input = raw
    .replace(/<!DOCTYPE[\s\S]*?(?:\]>|>)/gi, "")
    .replace(/<!ENTITY[\s\S]*?>/gi, "")
    .replace(/<\?[\s\S]*?\?>/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<!\[CDATA\[[\s\S]*?\]\]>/gi, "");

  // Extract outermost <svg ...>...</svg> block (handling <svg/attr=...> too)
  const startMatch = /<svg(?=[\s/>])/i.exec(input);
  if (!startMatch) return "";
  const endIdx = input.toLowerCase().lastIndexOf("</svg>");
  if (endIdx < startMatch.index) return "";
  input = input.slice(startMatch.index, endIdx + 6);

  let out = "";
  let i = 0;
  const len = input.length;
  const dropStack = [];
  const openStack = [];
  let hasRootSvg = false;
  let hasGeometry = false;

  while (i < len) {
    const lt = input.indexOf("<", i);
    if (lt === -1) {
      if (dropStack.length === 0) {
        out += escapeXml(decodeEntitiesForCheck(input.slice(i)));
      }
      break;
    }

    if (lt > i && dropStack.length === 0) {
      out += escapeXml(decodeEntitiesForCheck(input.slice(i, lt)));
    }

    // Find matching '>' respecting quotes inside attributes
    let j = lt + 1;
    let inQuote = "";
    while (j < len) {
      const ch = input[j];
      if (inQuote) {
        if (ch === inQuote) inQuote = "";
      } else if (ch === '"' || ch === "'") {
        inQuote = ch;
      } else if (ch === ">") {
        break;
      }
      j++;
    }
    if (j >= len) break;

    const tagContent = input.slice(lt + 1, j).trim();
    i = j + 1;

    if (!tagContent || tagContent.startsWith("!") || tagContent.startsWith("?")) {
      continue;
    }

    // Closing tag
    if (tagContent.startsWith("/")) {
      const closeName = tagContent.slice(1).trim().split(/[\s/]/)[0].toLowerCase();
      if (dropStack.length > 0) {
        if (dropStack[dropStack.length - 1] === closeName) {
          dropStack.pop();
        }
        continue;
      }
      const canonical = ALLOWED_TAGS.get(closeName);
      if (canonical && openStack.length > 0) {
        const idx = openStack.lastIndexOf(canonical);
        if (idx !== -1) {
          while (openStack.length > idx) {
            const popped = openStack.pop();
            out += `</${popped}>`;
          }
        }
      }
      continue;
    }

    // Opening or self-closing tag (handles `<svg/onload=1>` via `[\s/]` delimiter)
    const selfClosing = tagContent.endsWith("/");
    const inner = selfClosing ? tagContent.slice(0, -1) : tagContent;
    const nameMatch = /^([A-Za-z][A-Za-z0-9:_-]*)/.exec(inner);
    if (!nameMatch) continue;

    const rawTagName = nameMatch[1];
    const lowerTag = rawTagName.toLowerCase();
    const attrSource = inner.slice(rawTagName.length);

    if (dropStack.length > 0) {
      if (!selfClosing && DROP_BODY_TAGS.has(lowerTag)) {
        dropStack.push(lowerTag);
      }
      continue;
    }

    if (DROP_BODY_TAGS.has(lowerTag)) {
      if (!selfClosing) dropStack.push(lowerTag);
      continue;
    }

    const canonical = ALLOWED_TAGS.get(lowerTag);
    if (!canonical) {
      // Disallowed unknown element: drop its opening tag (keep safe text only if non-dangerous)
      continue;
    }

    // Prevent nested <svg> elements
    if (canonical === "svg") {
      if (hasRootSvg) continue;
      hasRootSvg = true;
    }

    if (
      ["path", "line", "polyline", "polygon", "rect", "circle", "ellipse"].includes(canonical)
    ) {
      hasGeometry = true;
    }

    const attrs = parseAttributes(attrSource);
    if (canonical === "svg" && !attrs.some(([k]) => k === "xmlns")) {
      attrs.unshift(["xmlns", "http://www.w3.org/2000/svg"]);
    }

    const attrStr = attrs.map(([k, v]) => ` ${k}="${escapeXml(v)}"`).join("");
    if (selfClosing) {
      out += `<${canonical}${attrStr}/>`;
    } else {
      out += `<${canonical}${attrStr}>`;
      openStack.push(canonical);
    }
  }

  // Close any unclosed allowed elements cleanly
  while (openStack.length > 0) {
    out += `</${openStack.pop()}>`;
  }

  const trimmed = out.trim();
  if (!hasRootSvg || !hasGeometry || !trimmed.startsWith("<svg") || !trimmed.endsWith("</svg>")) {
    return "";
  }
  return trimmed;
}

/**
 * Build an Espresso-optimized natural-language chart request carrying exact values,
 * units, and labels so Espresso lays out accurate SVG graphics.
 */
function buildEspressoPrompt({
  title,
  prompt,
  metric = "hr_comparison",
  liveSeries = [],
  baselineSeries = [],
  weeklyDistanceKm = [],
  recoveryHistory = [],
  summaryStats = {},
}) {
  if (metric === "weekly_distance" && weeklyDistanceKm.length > 0) {
    const items = weeklyDistanceKm
      .map((d) => `${d.day} ${Number(d.km).toFixed(1)}`)
      .join(", ");
    return `bar chart of ${title || "Weekly Running Distance"} (km): ${items}`;
  }

  if (metric === "recovery" && recoveryHistory.length > 0) {
    const items = recoveryHistory
      .map((d) => `${d.label} RestingHR ${d.restingHr} HRV ${d.hrvMs}`)
      .join(", ");
    return `line chart of ${title || "7-Day Recovery Trend"} (Resting HR bpm and HRV ms): ${items}`;
  }

  if (metric === "pace_trend" && liveSeries.length > 0) {
    const pairs = liveSeries
      .slice(0, 8)
      .map((p) => {
        const base = interpolateBaselineAtMinute(p.minute);
        const todayMin = (p.paceSecPerKm / 60).toFixed(2);
        const normalMin = (base.paceSecPerKm / 60).toFixed(2);
        return `${Math.round(p.minute)}m Today ${todayMin} Normal ${normalMin}`;
      })
      .join(", ");
    return `line chart of ${title || "Running Pace (min/km)"} vs minutes comparing Today vs Normal Strava Baseline: ${pairs}`;
  }

  // Default: hr_comparison (live HR curve vs Strava normal baseline)
  if (liveSeries.length > 0) {
    const baselineRef =
      baselineSeries.length > 0 ? { curve: baselineSeries } : undefined;
    const pairs = liveSeries
      .slice(0, 8)
      .map((p) => {
        const base = interpolateBaselineAtMinute(p.minute, baselineRef);
        return `${Math.round(p.minute)}m Today ${Math.round(p.hr)} Normal ${Math.round(base.hr)}`;
      })
      .join(", ");
    return `line chart of ${title || "Heart Rate (bpm)"} vs minutes comparing Today Run vs Normal Strava Baseline: ${pairs}`;
  }

  if (prompt && typeof prompt === "string" && prompt.trim().length > 8) {
    return prompt.trim().slice(0, 1200);
  }

  const cur = summaryStats.currentHr ?? 158;
  const norm = summaryStats.baselineHrAtMinute ?? 144;
  return `bar chart of Heart Rate (bpm): Today ${cur}, Normal Baseline ${norm}`;
}

/**
 * Deterministic fallback SVG rendered ONLY when the remote F13 Espresso API fails.
 */
function buildFallbackSvg({
  title = "Heart Rate vs Normal",
  metric = "hr_comparison",
  liveSeries = [],
  baselineSeries = [],
  weeklyDistanceKm = [],
  summaryStats = {},
}) {
  const W = 600;
  const H = 340;
  const padL = 56;
  const padR = 28;
  const padT = 58;
  const padB = 46;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  if (metric === "weekly_distance" && weeklyDistanceKm.length > 0) {
    const maxKm = Math.max(12, ...weeklyDistanceKm.map((d) => d.km));
    const slotW = plotW / weeklyDistanceKm.length;
    const bars = weeklyDistanceKm
      .map((d, i) => {
        const h = Math.max(2, (d.km / maxKm) * plotH);
        const x = padL + i * slotW + slotW * 0.22;
        const y = padT + plotH - h;
        const bw = slotW * 0.56;
        return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="6" fill="${d.km > 0 ? "#EA4B0A" : "#E5DFD5"}"/>
<text x="${(x + bw / 2).toFixed(1)}" y="${(y - 7).toFixed(1)}" font-size="11" font-weight="600" fill="#222" text-anchor="middle">${d.km > 0 ? d.km.toFixed(1) : "0"}</text>
<text x="${(x + bw / 2).toFixed(1)}" y="${H - 18}" font-size="11" fill="#6E665C" text-anchor="middle">${escapeXml(d.day)}</text>`;
      })
      .join("\n");

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" font-family="-apple-system, BlinkMacSystemFont, 'Helvetica Neue', sans-serif">
<rect width="${W}" height="${H}" rx="16" fill="#FCFBF7"/>
<text x="${padL}" y="32" font-size="16" font-weight="600" fill="#1A1918">${escapeXml(title)}</text>
<text x="${W - padR}" y="32" font-size="12" fill="#6E665C" text-anchor="end">Total ${escapeXml(summaryStats.weeklyTotalKm ?? 36.1)} km</text>
<line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="#E5DFD5" stroke-width="1"/>
${bars}
</svg>`;
  }

  // Line comparison (HR or Pace)
  const live = liveSeries.length
    ? liveSeries
    : [
        { minute: 0, hr: 98 },
        { minute: 6, hr: 145 },
        { minute: 12, hr: 158 },
      ];
  const maxMin = Math.max(10, ...live.map((p) => p.minute));
  const baseRef = baselineSeries.length ? { curve: baselineSeries } : undefined;
  const basePts = live.map((p) => ({
    minute: p.minute,
    hr: interpolateBaselineAtMinute(p.minute, baseRef).hr,
  }));

  const allHrs = [...live.map((p) => p.hr), ...basePts.map((p) => p.hr)];
  const minY = Math.floor((Math.min(...allHrs) - 10) / 10) * 10;
  const maxY = Math.ceil((Math.max(...allHrs) + 10) / 10) * 10;

  const sx = (m) => padL + (m / Math.max(1, maxMin)) * plotW;
  const sy = (v) => padT + plotH - ((v - minY) / Math.max(1, maxY - minY)) * plotH;

  const livePath = live
    .map((p, i) => `${i === 0 ? "M" : "L"}${sx(p.minute).toFixed(1)},${sy(p.hr).toFixed(1)}`)
    .join(" ");
  const basePath = basePts
    .map((p, i) => `${i === 0 ? "M" : "L"}${sx(p.minute).toFixed(1)},${sy(p.hr).toFixed(1)}`)
    .join(" ");

  const lastLive = live[live.length - 1];
  const lastBase = basePts[basePts.length - 1];
  const delta = lastLive.hr - lastBase.hr;
  const deltaStr = `${delta >= 0 ? "+" : ""}${delta} bpm`;

  const gridLines = [0, 0.25, 0.5, 0.75, 1]
    .map((t) => {
      const val = Math.round(minY + (maxY - minY) * t);
      const y = sy(val).toFixed(1);
      return `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#EAE4DA" stroke-width="1"/>
<text x="${padL - 8}" y="${(Number(y) + 4).toFixed(1)}" font-size="11" fill="#7D756B" text-anchor="end">${val}</text>`;
    })
    .join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" font-family="-apple-system, BlinkMacSystemFont, 'Helvetica Neue', sans-serif">
<rect width="${W}" height="${H}" rx="16" fill="#FCFBF7"/>
<text x="${padL}" y="30" font-size="15" font-weight="600" fill="#1A1918">${escapeXml(title)}</text>
<circle cx="${W - 195}" cy="26" r="4" fill="#EA4B0A"/><text x="${W - 186}" y="30" font-size="11" fill="#1A1918">Today (${lastLive.hr})</text>
<circle cx="${W - 102}" cy="26" r="4" fill="#8C857B"/><text x="${W - 93}" y="30" font-size="11" fill="#6E665C">Normal (${lastBase.hr})</text>
${gridLines}
<path d="${basePath}" fill="none" stroke="#9B9489" stroke-width="2.5" stroke-dasharray="6 4" stroke-linecap="round"/>
<path d="${livePath}" fill="none" stroke="#EA4B0A" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
<circle cx="${sx(lastLive.minute).toFixed(1)}" cy="${sy(lastLive.hr).toFixed(1)}" r="5" fill="#EA4B0A" stroke="#FCFBF7" stroke-width="2"/>
<text x="${(sx(lastLive.minute) - 8).toFixed(1)}" y="${(sy(lastLive.hr) - 10).toFixed(1)}" font-size="12" font-weight="700" fill="#EA4B0A" text-anchor="end">${escapeXml(deltaStr)}</text>
<text x="${padL}" y="${H - 16}" font-size="11" fill="#7D756B">0m</text>
<text x="${W - padR}" y="${H - 16}" font-size="11" fill="#7D756B" text-anchor="end">${Math.round(maxMin)} min</text>
</svg>`;
}

/**
 * Generate a sanitized inline SVG visualization via F13 Espresso,
 * falling back to a clean deterministic SVG only on remote API failure.
 */
export async function generateEspressoSvg({
  measuredPrompt, referenceImage,
  question = "",
  title = "Heart Rate vs Normal",
  prompt = "",
  metric = "hr_comparison",
  liveSeries = [],
  baselineSeries = [],
  weeklyDistanceKm = [],
  recoveryHistory = [],
  summaryStats = {},
} = {}) {
  const startedAt = Date.now();
  const espressoPrompt = measuredPrompt || buildEspressoPrompt({
    title,
    prompt,
    metric,
    liveSeries,
    baselineSeries,
    weeklyDistanceKm,
    recoveryHistory,
    summaryStats,
  });

  const apiKey = getEspressoApiKey();
  if (apiKey) {
    try {
      const endpoint = getEspressoEndpoint();
      const response = await fetch(endpoint, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(25000),
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "espresso",
          messages: [{ role: "user", content: referenceImage ? [
            {type:"text", text:espressoPrompt},
            {type:"image_url", image_url:{url:"data:image/webp;base64," + referenceImage.toString("base64")}},
          ] : espressoPrompt }],
        }),
      });
      if (response.ok) {
        const data = await response.json();
        const rawSvg = data?.choices?.[0]?.message?.content || "";
        const cleanSvg = sanitizeSvg(rawSvg);
        if (cleanSvg) {
          return {
            title,
            metric,
            svg: cleanSvg,
            source: "espresso",
            promptUsed: espressoPrompt,
            latencyMs: Date.now() - startedAt,
          };
        }
      }
    } catch {
      // Fall through to deterministic SVG fallback so conversation never breaks
    }
  }

  return {
    title,
    metric,
    svg: measuredPrompt ? "" : buildFallbackSvg({
      title,
      metric,
      liveSeries,
      baselineSeries,
      weeklyDistanceKm,
      summaryStats,
    }),
    source: "fallback",
    promptUsed: espressoPrompt,
    latencyMs: Date.now() - startedAt,
  };
}
