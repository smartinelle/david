import { owner } from "./workout.js";
import { createCustomCoach } from "../server/coaches.mjs";
import { resolveVoice } from "../server/gradium.mjs";
import { authenticated, sameOrigin } from "../server/beta-auth.mjs";
import {
  applySecurityHeaders,
  enforceLimit,
  validatePlainJsonBody,
} from "../server/security.mjs";

export default async function customCoach(req, res) {
  applySecurityHeaders(res, { isHttps: true, isApi: true });
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });
  if (!authenticated(req)) {
    return res.status(401).json({ error: "Reopen David and enter your beta invitation code." });
  }
  if (!sameOrigin(req)) return res.status(403).json({ error: "Origin mismatch." });
  const ct = req.headers["content-type"]?.split(";")[0]?.trim().toLowerCase();
  if (ct !== "application/json") {
    return res.status(415).json({ error: "Use JSON." });
  }

  const limit = enforceLimit(req, res, "customCoach");
  if (!limit.ok) return res.status(limit.status).json({ error: limit.error });

  try {
    const check = validatePlainJsonBody(req, 250_000);
    if (!check.ok) return res.status(check.status).json({ error: check.error });
    const input = check.body;
    const voice = resolveVoice({
      voiceId: input.gradiumVoiceId || input.voiceId,
      style: input.voiceStyle,
    });
    const created = await createCustomCoach({
      name: input.name,
      vibe: input.vibe,
      appearance: input.appearance,
      voiceStyle: voice.styleId,
      gradiumVoiceId: voice.voiceId,
      role: input.role,
      tagline: input.tagline,
      hue: input.hue,
      generateClip: Boolean(input.generateClip),
    }, owner(req));
    return res.status(201).json({
      coach: { ...created, voiceId: voice.voiceId, voiceStyle: voice.styleId },
      voiceId: voice.voiceId,
    });
  } catch (error) {
    const status = error?.status || 502;
    return res.status(status).json({
      error: status < 500 ? error.message : "Could not create custom coach. Try again.",
    });
  } finally {
    limit.release();
  }
}
