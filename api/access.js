import { allowed, authenticated, sameOrigin } from "../server/beta-auth.mjs";
import { applySecurityHeaders, enforceLimit } from "../server/security.mjs";

export default function access(req, res) {
  applySecurityHeaders(res, { isHttps: true, isApi: false });
  res.setHeader("Cache-Control", "private, no-store");
  if (!sameOrigin(req)) return res.status(403).end();
  if (authenticated(req)) return res.redirect(303, "/coach.html");
  let error = "";
  let status = 200;
  if (req.method === "POST") {
    const declaredLen = Number(req.headers["content-length"]);
    if (Number.isFinite(declaredLen) && declaredLen > 4096) {
      return res.status(413).end("Payload too large.");
    }
    const limit = enforceLimit(req, res, "access");
    if (!limit.ok) {
      return res.status(429).end("Too many login attempts. Try again later.");
    }
    try {
      const code =
        typeof req.body?.code === "string" && req.body.code.length <= 128
          ? req.body.code.trim()
          : "";
      if (allowed(code)) {
        res.setHeader(
          "Set-Cookie",
          "__Host-david=" + code + "; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000",
        );
        return res.redirect(303, "/coach.html");
      }
      error = "Check your invitation code and try again.";
      status = 401;
    } finally {
      limit.release();
    }
  } else if (req.method !== "GET") {
    return res.status(405).end();
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.status(status).end(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>David</title>
<style>*{box-sizing:border-box}html{background:#fff}body{margin:0;min-height:100svh;display:grid;place-items:center;background:#fff;color:#0a0a0a;font:400 17px/24px -apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",sans-serif;letter-spacing:-.01em;-webkit-font-smoothing:antialiased}main{width:100%;max-width:390px;padding:0 20px}h1{margin:0 0 8px;font:700 34px/40px -apple-system,BlinkMacSystemFont,"SF Pro Display",sans-serif;letter-spacing:-.02em}p{margin:0 0 32px;color:#6e6e73}label{display:block;font-size:15px;line-height:20px;color:#6e6e73}input{display:block;width:100%;height:52px;margin-top:8px;padding:0 20px;border:0;border-radius:999px;background:#f2f2f7;color:#0a0a0a;font:inherit;outline:none}input:focus-visible{box-shadow:0 0 0 2px #0a0a0a}input::placeholder{color:#aeaeb2}.error{min-height:20px;margin:12px 0 20px;color:#e04a12;font-size:15px;line-height:20px}button{display:block;width:100%;height:54px;border:0;border-radius:999px;background:#0a0a0a;color:#fff;font-family:inherit;font-size:17px;font-weight:600;line-height:22px;cursor:pointer}button:focus-visible{outline:2px solid #ff5a1f;outline-offset:3px}</style>
<main><h1>Meet David.</h1><p>David coaches you by voice while you run. Enter your invitation code.</p><form method="post" action="/api/access"><label>Invitation code<input name="code" type="password" autocomplete="current-password" placeholder="Code" required></label><p class="error" role="alert">${error}</p><button>Continue</button></form></main></html>`);
}
