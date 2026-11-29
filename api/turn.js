import {owner} from "./workout.js";
import { CoachError, coachTurn } from "../server/coach.mjs";
import { requireAuth } from "../server/beta-auth.mjs";
import {
  applySecurityHeaders,
  enforceLimit,
  validatePlainJsonBody,
} from "../server/security.mjs";

export default async function turn(req, res) {
  applySecurityHeaders(res, { isHttps: true, isApi: true });
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });
  if (!requireAuth(req, res)) return;
  const ct = req.headers["content-type"]?.split(";")[0]?.trim().toLowerCase();
  if (ct !== "application/json") return res.status(415).json({ error: "Use JSON." });

  const limit = enforceLimit(req, res, "turn");
  if (!limit.ok) return res.status(limit.status).json({ error: limit.error });

  try {
    const check = validatePlainJsonBody(req, 4_100_000);
    if (!check.ok) return res.status(check.status).json({ error: check.error });
    return res.status(200).json(await coachTurn(check.body,owner(req)));
  } catch (error) {
    return res
      .status(error instanceof CoachError ? error.status : 502)
      .json({
        error:
          error instanceof CoachError
            ? error.message
            : "Could not reach the coach. Try again.",
      });
  } finally {
    limit.release();
  }
}
