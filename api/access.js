import { allowed, authenticated, sameOrigin } from "../server/beta-auth.mjs";

export default function access(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  if (!sameOrigin(req)) return res.status(403).end();
  if (authenticated(req)) return res.redirect(303, "/coach.html");
  let error = "";
  if (req.method === "POST") {
    const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
    if (allowed(code)) {
      res.setHeader("Set-Cookie", "__Host-david=" + code + "; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000");
      return res.redirect(303, "/coach.html");
    }
    error = "Check your invitation code and try again.";
  } else if (req.method !== "GET") return res.status(405).end();
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.status(error ? 401 : 200).end(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>David beta</title>
<style>*{box-sizing:border-box}body{background:#fffcf7;color:#222;font:17px system-ui;min-height:90svh;margin:0;display:grid;place-content:center}main{width:min(88vw,360px)}h1{letter-spacing:-.05em}label,input,button{display:block;width:100%}input,button{padding:13px;font:inherit;border-radius:12px;margin-top:8px}input{border:1px solid #bbb}button{background:#202020;color:white;border:0}p{color:#984421}</style>
<main><h1>David</h1><div>David sends your messages and spoken turns to Google Gemini for coaching. Workout metrics in this beta are simulated.</div><form method="post" action="/api/access"><label>Beta invitation code<input name="code" type="password" autocomplete="current-password" required></label><p role="alert">${error}</p><button>Open coach</button></form></main></html>`);
}
