// Shared zero-dependency security primitives for local dev (dev.mjs) and Vercel (api/*.js).

import { createHash, timingSafeEqual } from "node:crypto";

const PAGE_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://tile.openstreetmap.org; media-src 'self' blob:; connect-src 'self' wss://api.gradium.ai; font-src 'self'; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";

const API_CSP = "default-src 'none'; frame-ancestors 'none'";

const PERMISSIONS_POLICY =
  "microphone=(self), camera=(), geolocation=(self), payment=(), usb=()";

export const RATE_LIMITS = Object.freeze({
  turn: { maxConcurrent: 4, maxRequests: 20, windowMs: 60_000 },
  tts: { maxConcurrent: 4, maxRequests: 30, windowMs: 60_000 },
  customCoach: { maxConcurrent: 2, maxRequests: 5, windowMs: 10 * 60_000 },
  telemetry: { maxConcurrent: 16, maxRequests: 120, windowMs: 60_000 },
  access: { maxConcurrent: 8, maxRequests: 10, windowMs: 15 * 60_000 },
});

export function getSecurityHeaders({ isHttps = false, isApi = false } = {}) {
  const headers = {
    "Content-Security-Policy": isApi ? API_CSP : PAGE_CSP,
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": PERMISSIONS_POLICY,
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
  };
  if (isHttps) {
    headers["Strict-Transport-Security"] = "max-age=63072000; includeSubDomains";
  }
  if (isApi) {
    headers["Cache-Control"] = "private, no-store";
  }
  return headers;
}

export function applySecurityHeaders(res, options = {}) {
  const headers = getSecurityHeaders(options);
  for (const [name, value] of Object.entries(headers)) {
    res.setHeader(name, value);
  }
}

/**
 * Constant-time string comparison safe against variable-length timing leaks.
 */
export function timingSafeEqualStrings(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const hashA = createHash("sha256").update(a, "utf8").digest();
  const hashB = createHash("sha256").update(b, "utf8").digest();
  return timingSafeEqual(hashA, hashB) && a.length === b.length;
}

const VALID_HOST_RE = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*|localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i;

/**
 * Hardened CSRF / same-origin check:
 * - Rejects Sec-Fetch-Site: cross-site
 * - Validates Host format strictly
 * - Requires exact Origin match when Origin is present
 * - On mutating methods (POST/PUT/PATCH/DELETE), if Origin is absent and Referer is present,
 *   requires Referer origin to match expectedOrigin exactly
 */
export function isSameOriginRequest(req, { expectedScheme = "https" } = {}) {
  const secFetchSite = String(req.headers?.["sec-fetch-site"] || "")
    .trim()
    .toLowerCase();
  if (secFetchSite === "cross-site") return false;

  const host = String(req.headers?.host || "").trim();
  if (!host || !VALID_HOST_RE.test(host)) return false;

  const expectedOrigin = `${expectedScheme}://${host}`;
  const origin = req.headers?.origin;
  if (typeof origin === "string" && origin.length > 0) {
    return origin === expectedOrigin;
  }

  const method = String(req.method || "GET").toUpperCase();
  const referer = req.headers?.referer;
  if (
    ["POST", "PUT", "PATCH", "DELETE"].includes(method) &&
    typeof referer === "string" &&
    referer.length > 0
  ) {
    try {
      return new URL(referer).origin === expectedOrigin;
    } catch {
      return false;
    }
  }
  return true;
}

export function getClientKey(req) {
  const fwd = req.headers?.["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.trim()) {
    return fwd.split(",")[0].trim().slice(0, 64);
  }
  return String(req.socket?.remoteAddress || "local").slice(0, 64);
}

// Bounded sliding-window rate limiter + concurrency guard (zero external dependencies)
const MAX_RATE_KEYS = 2000;
const rateBuckets = new Map();
const activeConcurrency = new Map();

export function checkRateLimit(bucket, clientKey, { maxRequests, windowMs }) {
  const now = Date.now();
  const compositeKey = `${bucket}:${clientKey}`;
  let timestamps = rateBuckets.get(compositeKey);
  if (timestamps) {
    timestamps = timestamps.filter((t) => now - t < windowMs);
  } else {
    timestamps = [];
  }

  if (timestamps.length >= maxRequests) {
    rateBuckets.set(compositeKey, timestamps);
    const oldest = timestamps[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    return { allowed: false, retryAfterSec, remaining: 0 };
  }

  timestamps.push(now);
  // Refresh LRU position
  rateBuckets.delete(compositeKey);
  rateBuckets.set(compositeKey, timestamps);

  if (rateBuckets.size > MAX_RATE_KEYS) {
    const oldestKey = rateBuckets.keys().next().value;
    if (oldestKey !== undefined) rateBuckets.delete(oldestKey);
  }

  return {
    allowed: true,
    retryAfterSec: 0,
    remaining: Math.max(0, maxRequests - timestamps.length),
  };
}

export function acquireConcurrency(bucket, maxConcurrent) {
  const current = activeConcurrency.get(bucket) || 0;
  if (current >= maxConcurrent) {
    return { acquired: false, release: () => {} };
  }
  activeConcurrency.set(bucket, current + 1);
  let released = false;
  return {
    acquired: true,
    release() {
      if (released) return;
      released = true;
      const next = (activeConcurrency.get(bucket) || 1) - 1;
      if (next <= 0) activeConcurrency.delete(bucket);
      else activeConcurrency.set(bucket, next);
    },
  };
}

export function enforceLimit(req, res, bucketName) {
  const cfg = RATE_LIMITS[bucketName];
  if (!cfg) return { ok: true, release: () => {} };

  const rl = checkRateLimit(bucketName, getClientKey(req), cfg);
  if (!rl.allowed) {
    res.setHeader("Retry-After", String(rl.retryAfterSec));
    return { ok: false, status: 429, error: "Too many requests. Try again shortly.", release: () => {} };
  }

  const slot = acquireConcurrency(bucketName, cfg.maxConcurrent);
  if (!slot.acquired) {
    res.setHeader("Retry-After", "2");
    return { ok: false, status: 429, error: "Service is busy. Try again shortly.", release: () => {} };
  }

  return { ok: true, release: slot.release };
}

/**
 * Validate Vercel/Express pre-parsed JSON body: enforces Content-Length, serialized byte size,
 * and plain-object shape.
 */
export function validatePlainJsonBody(req, maxBytes) {
  const contentLength = Number(req.headers?.["content-length"]);
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    return { ok: false, status: 413, error: "Request payload is too large." };
  }
  const body = req.body;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, status: 400, error: "Expected a JSON object body." };
  }
  let serializedBytes = 0;
  try {
    serializedBytes = Buffer.byteLength(JSON.stringify(body), "utf8");
  } catch {
    return { ok: false, status: 400, error: "Malformed JSON payload." };
  }
  if (serializedBytes > maxBytes) {
    return { ok: false, status: 413, error: "Request payload is too large." };
  }
  return { ok: true, body };
}

/**
 * Reject private/loopback/link-local hosts and non-HTTPS schemes to prevent SSRF via env overrides.
 */
export function assertSafeHttpsUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw Object.assign(new Error("Invalid upstream service URL."), { status: 500 });
  }
  if (parsed.protocol !== "https:") {
    throw Object.assign(new Error("Upstream service URL must use HTTPS."), { status: 500 });
  }
  if (parsed.username || parsed.password) {
    throw Object.assign(new Error("Upstream service URL must not contain credentials."), { status: 500 });
  }
  const host = parsed.hostname.toLowerCase();
  const isPrivate =
    host === "localhost" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host === "[::1]" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.includes(".internal.") ||
    host.endsWith(".localhost") ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(?:1[6-9]|2\d|3[01])\./.test(host) ||
    /^\[?(?:fc|fd|fe80:)/i.test(host);

  if (isPrivate) {
    throw Object.assign(new Error("Upstream service URL cannot target a private host."), { status: 500 });
  }
  return parsed.toString();
}
