import { CoachError, coachTurn } from "../server/coach.mjs";
import { authenticated, sameOrigin } from "../server/beta-auth.mjs";

export default async function turn(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method !== "POST") return res.status(405).json({error:"Use POST."});
  if (!authenticated(req)) return res.status(401).json({error:"Reopen David and enter your beta invitation code."});
  if (!sameOrigin(req)) return res.status(403).json({error:"Origin mismatch."});
  if (req.headers["content-type"]?.split(";")[0] !== "application/json") return res.status(415).json({error:"Use JSON."});
  try {
    return res.status(200).json(await coachTurn(req.body));
  } catch (error) {
    return res.status(error instanceof CoachError ? error.status : 502)
      .json({error:error instanceof CoachError ? error.message : "Could not reach the coach. Try again."});
  }
}
