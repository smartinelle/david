import {
  buildComparisonContext,
  normalizeSessionId,
  recordTelemetry,
  resetSession,
} from "../server/telemetry.mjs";
import { authenticated, sameOrigin } from "../server/beta-auth.mjs";
import {
  applySecurityHeaders,
  enforceLimit,
  validatePlainJsonBody,
} from "../server/security.mjs";

export default async function telemetry(req, res) {
  applySecurityHeaders(res, { isHttps: true, isApi: true });
  if (!authenticated(req)) {
    return res.status(401).json({ error: "Reopen David and enter your beta invitation code." });
  }
  if (!sameOrigin(req)) return res.status(403).json({ error: "Origin mismatch." });

  const limit = enforceLimit(req, res, "telemetry");
  if (!limit.ok) return res.status(limit.status).json({ error: limit.error });

  try {
    if (req.method === "GET") {
      const sessionId = normalizeSessionId(req.query?.sessionId, { strict: true });
      return res.status(200).json(await buildComparisonContext({ sessionId }));
    }
    if (req.method !== "POST") return res.status(405).json({ error: "Use GET or POST." });
    const ct = req.headers["content-type"]?.split(";")[0]?.trim().toLowerCase();
    if (ct !== "application/json") {
      return res.status(415).json({ error: "Use JSON." });
    }
    const check = validatePlainJsonBody(req, 100_000);
    if (!check.ok) return res.status(check.status).json({ error: check.error });
    const input = check.body;
    const sessionId = normalizeSessionId(input.sessionId, { strict: true });
    if (input.reset) {
      resetSession(sessionId);
      return res
        .status(200)
        .json({ reset: true, ...(await buildComparisonContext({ sessionId })) });
    }
    const point = recordTelemetry({ ...input, sessionId });
    return res.status(200).json({ point, ...(await buildComparisonContext({ sessionId })) });
  } catch (error) {
    const status = error?.status || 502;
    return res.status(status).json({
      error: status < 500 ? error.message : "Telemetry update failed.",
    });
  } finally {
    limit.release();
  }
}
