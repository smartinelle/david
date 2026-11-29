import { athleteFor, requireAuth } from "../server/beta-auth.mjs";
import { stateFor, changeWorkout } from "../server/workouts.mjs";
import {
  applySecurityHeaders,
  validatePlainJsonBody,
} from "../server/security.mjs";

// The signed-in athlete id, or null. Kept for handlers that already checked auth.
export function owner(req) {
  return athleteFor(req);
}

export default async function workout(req, res) {
  applySecurityHeaders(res, { isHttps: true, isApi: true });
  const athlete = requireAuth(req, res);
  if (!athlete) return;
  try {
    if (req.method === "GET") return res.json(await stateFor(athlete));
    if (req.method !== "POST")
      return res.status(405).json({ error: "Use GET or POST." });
    if (!req.headers["content-type"]?.startsWith("application/json"))
      return res.status(415).json({ error: "Use JSON." });
    const check = validatePlainJsonBody(req, 100000);
    if (!check.ok) return res.status(check.status).json({ error: check.error });
    const result = await changeWorkout(athlete, check.body);
    return res.json(
      result && typeof result === "object" && !Array.isArray(result)
        ? { saved: true, ...result }
        : { saved: true },
    );
  } catch (err) {
    const status = Number.isInteger(err?.status) ? err.status : 503;
    return res.status(status).json({
      error:
        status < 500 && err.message
          ? err.message
          : "Your workout couldn't be saved just now. Try again.",
    });
  }
}
