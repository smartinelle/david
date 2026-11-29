import { personaPortrait } from "../server/workouts.mjs";
import { coachJob, rosterFor } from "../server/coaches.mjs";
import { listVoiceStyles, resolveVoice } from "../server/gradium.mjs";
import { requireAuth } from "../server/beta-auth.mjs";
import { applySecurityHeaders } from "../server/security.mjs";

export default async function coaches(req, res) {
  applySecurityHeaders(res, { isHttps: true, isApi: true });
  const athlete = requireAuth(req, res);
  if (!athlete) return;
  if (req.method !== "GET") return res.status(405).json({ error: "Use GET." });
  try {
    if (typeof req.query?.portrait === "string") {
      const image = await personaPortrait(athlete, req.query.portrait);
      if (!image)
        return res.status(404).json({ error: "That coach's portrait isn't available." });
      res.setHeader("Content-Type", image.mime);
      return res.status(200).send(image.portrait);
    }
    // Poll for a custom coach that is being sculpted (POST /api/coaches/custom).
    if (typeof req.query?.job === "string") {
      return res.status(200).json(await coachJob(athlete, req.query.job));
    }
    const items = (await rosterFor(athlete)).map((coach) => {
      const voice = resolveVoice({ coach });
      return { ...coach, voiceId: voice.voiceId, voiceStyle: voice.styleId };
    });
    return res.status(200).json({ coaches: items, voiceStyles: listVoiceStyles() });
  } catch (err) {
    const status = Number.isInteger(err?.status) ? err.status : 503;
    return res.status(status).json({
      error:
        status < 500 && err.message
          ? err.message
          : "Your coaches couldn't load just now. Try again.",
    });
  }
}
