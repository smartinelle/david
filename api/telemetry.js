import { requireAuth } from "../server/beta-auth.mjs";
import { applySecurityHeaders } from "../server/security.mjs";

// Retired clients must not mix simulated telemetry into an athlete's record.
export default function telemetry(req, res) {
  applySecurityHeaders(res, { isHttps: true, isApi: true });
  if (!requireAuth(req, res)) return;
  res.status(410).json({ error: "Reopen David to use recorded workout sensors." });
}
