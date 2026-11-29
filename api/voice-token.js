import { requireAuth } from "../server/beta-auth.mjs";
import { createGradiumToken } from "../server/gradium.mjs";
import { applySecurityHeaders, enforceLimit } from "../server/security.mjs";

export default async function token(req, res) {
  applySecurityHeaders(res, { isHttps: true, isApi: true });
  if (!requireAuth(req, res)) return;
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });
  const limit = enforceLimit(req, res, "voiceToken");
  if (!limit.ok)
    return res.status(limit.status).json({ error: limit.error, code: limit.code });
  try {
    const { token } = await createGradiumToken();
    return res.json({ token });
  } catch (err) {
    const status = Number.isInteger(err?.status) && err.status >= 500 ? err.status : 502;
    return res
      .status(status)
      .json({ error: "Live voice isn't available right now. Type your message instead." });
  } finally {
    limit.release();
  }
}
