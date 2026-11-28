import { listCoaches } from "../server/coaches.mjs";
import { listVoiceStyles, resolveVoice } from "../server/gradium.mjs";
import { authenticated, sameOrigin } from "../server/beta-auth.mjs";
import { applySecurityHeaders } from "../server/security.mjs";

export default async function coaches(req, res) {
  applySecurityHeaders(res, { isHttps: true, isApi: true });
  if (req.method !== "GET") return res.status(405).json({ error: "Use GET." });
  if (!authenticated(req)) {
    return res.status(401).json({ error: "Reopen David and enter your beta invitation code." });
  }
  if (!sameOrigin(req)) return res.status(403).json({ error: "Origin mismatch." });
  const items = listCoaches().map((coach) => {
    const voice = resolveVoice({ coach });
    return { ...coach, voiceId: voice.voiceId, voiceStyle: voice.styleId };
  });
  return res.status(200).json({ coaches: items, voiceStyles: listVoiceStyles() });
}
