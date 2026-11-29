// F13 Espresso text-to-SVG client and the strict SVG sanitizer shared by every
// chart. The endpoint is OpenAI Chat Completions compatible (model "espresso").

import { assertSafeHttpsUrl } from "./security.mjs";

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
 * Ask the vector service for a sanitized SVG drawn from a prompt that only
 * carries measured values (or a scene subject). Returns `{svg, source}` where
 * source is "espresso" on success and "fallback" (with an empty svg) otherwise,
 * so callers keep their own deterministic chart.
 */
export async function generateEspressoSvg({ measuredPrompt, referenceImage } = {}) {
  const apiKey = getEspressoApiKey();
  if (apiKey && typeof measuredPrompt === "string" && measuredPrompt.trim()) {
    try {
      const response = await fetch(getEspressoEndpoint(), {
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
            {type:"text", text:measuredPrompt},
            {type:"image_url", image_url:{url:"data:image/webp;base64," + referenceImage.toString("base64")}},
          ] : measuredPrompt }],
        }),
      });
      if (response.ok) {
        const data = await response.json();
        const cleanSvg = sanitizeSvg(data?.choices?.[0]?.message?.content || "");
        if (cleanSvg) return { svg: cleanSvg, source: "espresso" };
      }
    } catch {
      // The caller keeps its deterministic chart when the service is down.
    }
  }
  return { svg: "", source: "fallback" };
}
