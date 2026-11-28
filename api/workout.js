import { authenticated, sameOrigin } from "../server/beta-auth.mjs";
import { athleteId, stateFor, changeWorkout } from "../server/workouts.mjs";
import {
  applySecurityHeaders,
  validatePlainJsonBody,
} from "../server/security.mjs";

export function owner(req) {
  if (!authenticated(req)) return null;
  return athleteId(
    req.headers.cookie.match(/(?:^|;\s*)__Host-david=([a-f0-9]{32})(?:;|$)/)[1],
  );
}
export default async function workout(req, res) {
  applySecurityHeaders(res, { isHttps: true, isApi: true });
  const athlete = owner(req);
  if (!athlete)
    return res
      .status(401)
      .json({ error: "Open David with your invitation code." });
  if (!sameOrigin(req)) return res.status(403).end();
  try {
    if (req.method === "GET") return res.json(await stateFor(athlete));
    if (req.method !== "POST") return res.status(405).end();
    if (!req.headers["content-type"]?.startsWith("application/json"))
      return res.status(415).end();
    const check = validatePlainJsonBody(req, 100000);
    if (!check.ok) return res.status(check.status).json({ error: check.error });
    await changeWorkout(athlete, check.body);
    return res.json({ saved: true });
  } catch (err) {
    return res
      .status(err.status || 503)
      .json({
        error: err.status ? err.message : "Workout storage is unavailable.",
      });
  }
}
