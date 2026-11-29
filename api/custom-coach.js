import { owner } from "./workout.js";
import { customCoachRequest, startCustomCoach } from "../server/coaches.mjs";
import { requireAuth } from "../server/beta-auth.mjs";
import {
  applySecurityHeaders,
  enforceLimit,
  validatePlainJsonBody,
} from "../server/security.mjs";

export default async function customCoach(req, res) {
  applySecurityHeaders(res, { isHttps: true, isApi: true });
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });
  if (!requireAuth(req, res)) return;
  const ct = req.headers["content-type"]?.split(";")[0]?.trim().toLowerCase();
  if (ct !== "application/json") {
    return res.status(415).json({ error: "Use JSON." });
  }

  // Photos travel as base64 (up to 6 MB of text), so this route allows 8 MB.
  const check = validatePlainJsonBody(req, 8_000_000);
  if (!check.ok) return res.status(check.status).json({ error: check.error });
  // A form mistake (no name, an unreadable photo) is answered before the
  // limit, so fixing it never uses up one of the runner's sculpts.
  try {
    customCoachRequest(check.body);
  } catch (error) {
    return res.status(error?.status === 400 ? 400 : 502).json({
      error: error?.status === 400 ? error.message : "Couldn't start sculpting that coach. Try again.",
    });
  }

  const limit = enforceLimit(req, res, "customCoach");
  if (!limit.ok) return res.status(limit.status).json({ error: limit.error });

  try {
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
