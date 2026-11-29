import { allowed, authenticated, sameOrigin, ORIGIN_MISMATCH } from "../server/beta-auth.mjs";
import { applySecurityHeaders, checkFailedAttempts } from "../server/security.mjs";

export default function access(req, res) {
  applySecurityHeaders(res, { isHttps: true, isApi: false });
  res.setHeader("Cache-Control", "private, no-store");
  if (!sameOrigin(req)) return res.status(403).json(ORIGIN_MISMATCH);
  if (authenticated(req)) return res.redirect(303, "/coach.html");
  let error = "";
  let status = 200;
  if (req.method === "POST") {
    const declaredLen = Number(req.headers["content-length"]);
    if (Number.isFinite(declaredLen) && declaredLen > 4096) {
      return res.status(413).json({ error: "That code is too long." });
    }
    const code =
      typeof req.body?.code === "string" && req.body.code.length <= 128
        ? req.body.code.trim().toLowerCase()
        : "";
    // Codes are 128-bit random, so a valid one always signs in. Only failed
    // attempts count toward the limit: on one venue Wi-Fi, other people's
    // typos must not lock out a runner with a correct code.
    if (allowed(code)) {
      res.setHeader(
        "Set-Cookie",
        "__Host-david=" + code + "; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000",
      );
      return res.redirect(303, "/coach.html");
    }
    const attempts = checkFailedAttempts(req, res, "access");
    if (attempts.ok) {
      attempts.recordFailure();
      error = "Check your invitation code and try again.";
      status = 401;
    } else {
      error = "Too many tries. Wait " + Math.ceil(attempts.retryAfterSec / 60) + " min and try again.";
      status = 429;
    }
  } else if (req.method !== "GET") {
    return res.status(405).json({ error: "Use GET or POST." });
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.status(status).end(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>David beta</title>
<style>*{box-sizing:border-box}body{background:#fffcf7;color:#222;font:17px system-ui;min-height:90svh;margin:0;display:grid;place-content:center}main{width:min(88vw,360px)}h1{letter-spacing:-.05em}label,input,button{display:block;width:100%}input,button{padding:13px;font:inherit;border-radius:12px;margin-top:8px}input{border:1px solid #bbb}button{background:#202020;color:white;border:0}p{color:#984421}</style>
<main><h1>David</h1><div>David saves your plans, conversations and recorded workouts. Coaching uses Gemini, with Gradium voice and F13 visuals when available. Starting a workout can record location and heart rate.</div><form method="post" action="/api/access"><label>Beta invitation code<input name="code" type="password" autocomplete="current-password" required></label><p role="alert">${error}</p><button>Open coach</button></form></main></html>`);
}
