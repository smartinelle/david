import { owner } from "./workout.js";
import { startCustomCoach } from "../server/coaches.mjs";
import { authenticated, sameOrigin } from "../server/beta-auth.mjs";
import {
  applySecurityHeaders,
  enforceLimit,
  validatePlainJsonBody,
} from "../server/security.mjs";

export default async function customCoach(req, res) {
  applySecurityHeaders(res, { isHttps: true, isApi: true });
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });
  if (!authenticated(req)) {
    return res.status(401).json({ error: "Reopen David and enter your beta invitation code." });
  }
  if (!sameOrigin(req)) return res.status(403).json({ error: "Origin mismatch." });
  const ct = req.headers["content-type"]?.split(";")[0]?.trim().toLowerCase();
  if (ct !== "application/json") {
    return res.status(415).json({ error: "Use JSON." });
  }

  const limit = enforceLimit(req, res, "customCoach");
  if (!limit.ok) return res.status(limit.status).json({ error: limit.error });

  try {
    // Photos travel as base64 (up to 6 MB of text), so this route allows 8 MB.
    const check = validatePlainJsonBody(req, 8_000_000);
    if (!check.ok) return res.status(check.status).json({ error: check.error });
    // Sculpting runs in the background; the client polls GET /api/coaches?job=<coachId>.
    return res.status(202).json(await startCustomCoach(check.body, owner(req)));
  } catch (error) {
    const status = Number.isInteger(error?.status) && error.status >= 400 && error.status < 600 ? error.status : 502;
    return res.status(status).json({
      error: status < 500 ? error.message : "Couldn't start sculpting that coach. Try again.",
    });
  } finally {
    limit.release();
  }
}
