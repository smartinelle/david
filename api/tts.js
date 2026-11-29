import { owner } from "./workout.js";
import { findCoach } from "../server/coaches.mjs";
import { synthesizeSpeech } from "../server/gradium.mjs";
import { authenticated, sameOrigin } from "../server/beta-auth.mjs";
import {
  applySecurityHeaders,
  enforceLimit,
  validatePlainJsonBody,
} from "../server/security.mjs";

export default async function tts(req, res) {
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

  const limit = enforceLimit(req, res, "tts");
  if (!limit.ok) return res.status(limit.status).json({ error: limit.error });

  try {
    const check = validatePlainJsonBody(req, 50_000);
    if (!check.ok) return res.status(check.status).json({ error: check.error });
    const input = check.body;
    const result = await synthesizeSpeech({
      text: input.text,
      voiceId: input.voiceId,
      style: input.style || input.voiceStyle,
      // The client sends the coach id; a custom coach speaks with its stored voice.
      coach: (await findCoach(owner(req), input.coach)) || input.coach,
      outputFormat: input.format || input.outputFormat || "wav",
    });
    res.setHeader("Content-Type", result.contentType);
    res.setHeader("X-Gradium-Voice-Id", result.voiceId);
    res.setHeader("X-Gradium-Style-Id", result.styleId);
    res.setHeader("X-Gradium-Latency-Ms", String(result.latencyMs));
    return res.status(200).send(result.audio);
  } catch (error) {
    const status = error?.status || 502;
    return res.status(status).json({
      error: status < 500 ? error.message : "David couldn't speak that. Try again.",
    });
  } finally {
    limit.release();
  }
}
