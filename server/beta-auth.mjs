import { createHash, timingSafeEqual } from "node:crypto";
import { athleteId } from "./workouts.mjs";
import { isSameOriginRequest, setLimitIdentity } from "./security.mjs";

// Shared error bodies so every route answers the same way.
export const AUTH_REQUIRED = Object.freeze({
  error: "Sign in again to keep coaching.",
  code: "auth_required",
});
export const ORIGIN_MISMATCH = Object.freeze({
  error: "Open David from its own address to continue.",
  code: "origin_mismatch",
});

const COOKIE_RE = /(?:^|;\s*)__Host-david=([a-f0-9]{32})(?:;|$)/;

export function allowed(code) {
  if (!code || !/^[a-f0-9]{32}$/.test(code)) return false;
  const actual = createHash("sha256").update(code).digest();
  return (process.env.BETA_CODE_HASHES || "").split(",").some((hex) =>
    /^[a-f0-9]{64}$/.test(hex) && timingSafeEqual(Buffer.from(hex, "hex"), actual),
  );
}

/** The beta invitation code from the cookie, only when it is a valid one. */
export function betaCode(req) {
  const code = String(req.headers?.cookie || "").match(COOKIE_RE)?.[1];
  return allowed(code) ? code : null;
}

export function authenticated(req) {
  return betaCode(req) !== null;
}

/** The athlete id (sha256 of the code, see server/workouts.mjs) or null. */
export function athleteFor(req) {
  const code = betaCode(req);
  return code ? athleteId(code) : null;
}

export function sameOrigin(req) {
  return isSameOriginRequest(req, { expectedScheme: "https" });
}

/**
 * Gate for every signed-in API route. Answers 401 (not signed in) or 403
 * (another origin) with a JSON body and returns null, or returns the athlete
 * id. It also keys this request's rate limits to the athlete.
 */
export function requireAuth(req, res, { checkOrigin = true } = {}) {
  const athlete = athleteFor(req);
  if (!athlete) {
    res.status(401).json(AUTH_REQUIRED);
    return null;
  }
  if (checkOrigin && !sameOrigin(req)) {
    res.status(403).json(ORIGIN_MISMATCH);
    return null;
  }
  setLimitIdentity(req, athlete);
  return athlete;
}
