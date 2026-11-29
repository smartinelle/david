// Shared zero-dependency security primitives for local dev (dev.mjs) and the beta server (serve.mjs, api/*.js).

import { createHash, timingSafeEqual } from "node:crypto";

const PAGE_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://tile.openstreetmap.org; media-src 'self' blob:; connect-src 'self' wss://api.gradium.ai; font-src 'self'; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";

const API_CSP = "default-src 'none'; frame-ancestors 'none'";

const PERMISSIONS_POLICY =
  "microphone=(self), camera=(), geolocation=(self), payment=(), usb=()";

// Limits are keyed per athlete when signed in, per client IP otherwise, so a
// room full of people on one Wi-Fi does not share a bucket. The global caps
// protect the single machine and the upstream providers.
// - perKeyConcurrent: requests one athlete (or IP) may have in flight
// - globalConcurrent: requests the whole server may have in flight
// - maxRequests / windowMs: sliding window per athlete (or IP)
// - failuresOnly: only recordFailure() counts toward the window (sign-in)
export const RATE_LIMITS = Object.freeze({
  turn: { perKeyConcurrent: 2, globalConcurrent: 12, maxRequests: 20, windowMs: 60_000 },
  // Chart artwork is drawn after the reply and can take a while. It has its own
  // bucket so it never holds the slot the runner's next message needs.
  illustrate: { perKeyConcurrent: 2, globalConcurrent: 6, maxRequests: 20, windowMs: 60_000 },
  // The voice service itself only synthesises two requests at a time per key
  // (a third fails at once), so more than two per athlete would only turn our
  // 429 into an upstream failure and starve other runners.
  tts: { perKeyConcurrent: 2, globalConcurrent: 12, maxRequests: 40, windowMs: 60_000 },
  voiceToken: { perKeyConcurrent: 2, globalConcurrent: 12, maxRequests: 12, windowMs: 60_000 },
  customCoach: { perKeyConcurrent: 2, globalConcurrent: 6, maxRequests: 5, windowMs: 10 * 60_000 },
  access: { maxRequests: 10, windowMs: 15 * 60_000, failuresOnly: true },
});

export function getSecurityHeaders({ isHttps = false, isApi = false } = {}) {
  const headers = {
    "Content-Security-Policy": isApi ? API_CSP : PAGE_CSP,
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "same-origin",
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
  // Under a strict referrer policy browsers send `Origin: null` on form posts.
  // Sec-Fetch-Site is set by the browser and can't be forged by a page, so a
  // same-origin form post is recognised by it instead.
  if (origin === "null") return secFetchSite === "same-origin";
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

// The verified athlete behind a request. requireAuth (server/beta-auth.mjs)
// sets it once the beta cookie checks out, so an unverified cookie can never
// pick its own bucket.
const limitIdentities = new WeakMap();

export function setLimitIdentity(req, athlete) {
  if (req && typeof athlete === "string" && athlete) limitIdentities.set(req, athlete);
}

export function getLimitKey(req) {
  const athlete = limitIdentities.get(req);
  return athlete ? "athlete:" + athlete : "ip:" + getClientKey(req);
}

// Bounded sliding-window rate limiter + concurrency guard (zero external dependencies)
const MAX_RATE_KEYS = 5000;
const rateBuckets = new Map();
const activeConcurrency = new Map();
const noop = () => {};

function liveTimestamps(compositeKey, windowMs, now) {
  const timestamps = rateBuckets.get(compositeKey);
  return timestamps ? timestamps.filter((t) => now - t < windowMs) : [];
}

function storeTimestamps(compositeKey, timestamps) {
  // Refresh LRU position
  rateBuckets.delete(compositeKey);
  if (!timestamps.length) return;
  rateBuckets.set(compositeKey, timestamps);
  if (rateBuckets.size > MAX_RATE_KEYS) {
    const oldestKey = rateBuckets.keys().next().value;
    if (oldestKey !== undefined) rateBuckets.delete(oldestKey);
  }
}

function retryAfter(timestamps, windowMs, now) {
  const oldest = timestamps[0] || now;
  return Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
}

/** Check the window without recording anything. */
export function peekRateLimit(bucket, clientKey, { maxRequests, windowMs }) {
  const now = Date.now();
  const compositeKey = `${bucket}:${clientKey}`;
  const timestamps = liveTimestamps(compositeKey, windowMs, now);
  storeTimestamps(compositeKey, timestamps);
  if (timestamps.length >= maxRequests) {
    return { allowed: false, retryAfterSec: retryAfter(timestamps, windowMs, now), remaining: 0 };
  }
  return { allowed: true, retryAfterSec: 0, remaining: maxRequests - timestamps.length };
}

/** Check the window and record this request if it is allowed. */
export function checkRateLimit(bucket, clientKey, { maxRequests, windowMs }) {
  const now = Date.now();
  const compositeKey = `${bucket}:${clientKey}`;
  const timestamps = liveTimestamps(compositeKey, windowMs, now);
  if (timestamps.length >= maxRequests) {
    storeTimestamps(compositeKey, timestamps);
    return { allowed: false, retryAfterSec: retryAfter(timestamps, windowMs, now), remaining: 0 };
  }
  timestamps.push(now);
  storeTimestamps(compositeKey, timestamps);
  return { allowed: true, retryAfterSec: 0, remaining: Math.max(0, maxRequests - timestamps.length) };
}

export function acquireConcurrency(key, maxConcurrent) {
  const current = activeConcurrency.get(key) || 0;
  if (current >= maxConcurrent) {
    return { acquired: false, release: noop };
  }
  activeConcurrency.set(key, current + 1);
  let released = false;
  return {
    acquired: true,
    release() {
      if (released) return;
      released = true;
      const next = (activeConcurrency.get(key) || 1) - 1;
      if (next <= 0) activeConcurrency.delete(key);
      else activeConcurrency.set(key, next);
    },
  };
}

function rejected(res, error, retryAfterSec) {
  res.setHeader("Retry-After", String(retryAfterSec));
  return { ok: false, status: 429, error, code: "rate_limited", retryAfterSec, release: noop };
}

/**
 * Concurrency first (per athlete or IP, then server-wide), then the sliding
 * window. A request turned away because too much is in flight does not use up
 * any quota. Call release() when the request finishes.
 */
export function enforceLimit(req, res, bucketName) {
  const cfg = RATE_LIMITS[bucketName];
  if (!cfg) return { ok: true, release: noop };
  if (cfg.failuresOnly) return checkFailedAttempts(req, res, bucketName);

  const key = getLimitKey(req);
  const own = acquireConcurrency(`${bucketName}:${key}`, cfg.perKeyConcurrent);
  if (!own.acquired) {
    return rejected(res, "David is still on your last request. Try again in a moment.", 2);
  }
  const shared = acquireConcurrency(`${bucketName}:*`, cfg.globalConcurrent);
  if (!shared.acquired) {
    own.release();
    return rejected(res, "David is busy right now. Try again in a few seconds.", 3);
  }
  const rl = checkRateLimit(bucketName, key, cfg);
  if (!rl.allowed) {
    shared.release();
    own.release();
    return rejected(res, "Too many requests. Try again shortly.", rl.retryAfterSec);
  }
  const release = () => {
    shared.release();
    own.release();
  };
  // When the browser gives up on a request (the page cancels a reply's audio
  // because the next reply arrived), its slot frees at once instead of when
  // the abandoned work finishes. Both releases are idempotent.
  if (typeof res?.once === "function") res.once("close", release);
  return { ok: true, release };
}

/**
 * For buckets where only failures count (sign-in): checks the window without
 * recording. Call recordFailure() after an attempt fails.
 */
export function checkFailedAttempts(req, res, bucketName) {
  const cfg = RATE_LIMITS[bucketName];
  const key = getLimitKey(req);
  const recordFailure = () => {
    if (cfg) checkRateLimit(bucketName, key, cfg);
  };
  if (!cfg) return { ok: true, release: noop, recordFailure };
  const rl = peekRateLimit(bucketName, key, cfg);
  if (!rl.allowed) {
    return { ...rejected(res, "Too many attempts. Try again later.", rl.retryAfterSec), recordFailure };
  }
  return { ok: true, release: noop, recordFailure };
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
