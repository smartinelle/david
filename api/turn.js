import {owner} from "./workout.js";
import { coachTurn } from "../server/coach.mjs";
import { authenticated, sameOrigin } from "../server/beta-auth.mjs";
import {
  applySecurityHeaders,
  enforceLimit,
  validatePlainJsonBody,
} from "../server/security.mjs";

export default async function turn(req, res) {
  applySecurityHeaders(res, { isHttps: true, isApi: true });
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });
  if (!authenticated(req)) {
    return res.status(401).json({ error: "Reopen David and enter your beta invitation code." });
  }
  if (!sameOrigin(req)) return res.status(403).json({ error: "Origin mismatch." });
  const ct = req.headers["content-type"]?.split(";")[0]?.trim().toLowerCase();
  if (ct !== "application/json") return res.status(415).json({ error: "Use JSON." });

  const limit = enforceLimit(req, res, "turn");
  if (!limit.ok) return res.status(limit.status).json({ error: limit.error });

  try {
    const check = validatePlainJsonBody(req, 4_100_000);
    if (!check.ok) return res.status(check.status).json({ error: check.error });
    return res.status(200).json(await coachTurn(check.body,owner(req)));
  } catch (error) {
    // Client errors (bad coach, bad record id, conflicts) keep their status and
    // message; anything else gets one generic sentence.
    const status = Number.isInteger(error?.status) && error.status >= 400 && error.status < 600 ? error.status : 502;
    return res.status(status).json({
      error: status < 500 ? error.message : "David couldn't answer that. Try again.",
    });
  } finally {
    limit.release();
  }
}
