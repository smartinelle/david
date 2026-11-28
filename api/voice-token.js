import { authenticated, sameOrigin } from "../server/beta-auth.mjs";
import { createGradiumToken } from "../server/gradium.mjs";
import { applySecurityHeaders, enforceLimit } from "../server/security.mjs";
export default async function token(req, res) {
  applySecurityHeaders(res, { isHttps: true, isApi: true });
  if (req.method !== "POST") return res.status(405).end();
  if (!authenticated(req) || !sameOrigin(req)) return res.status(403).end();
  const limit = enforceLimit(req, res, "tts");
  if (!limit.ok) return res.status(limit.status).end();
  try {
    const { token } = await createGradiumToken();
    return res.json({ token });
  } catch (err) {
    return res
      .status(err.status || 502)
      .json({ error: "Streaming voice unavailable." });
  } finally {
    limit.release();
  }
}
