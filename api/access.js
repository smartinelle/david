import { allowed, authenticated, sameOrigin, ORIGIN_MISMATCH } from "../server/beta-auth.mjs";
import { applySecurityHeaders, checkFailedAttempts } from "../server/security.mjs";

export default function access(req, res) {
  applySecurityHeaders(res, { isHttps: true, isApi: false });
  res.setHeader("Cache-Control", "private, no-store");
  // Opening the sign-in page from a link elsewhere (chat, mail, another site) is a
  // cross-site navigation and must show the form. Only the code submission can
  // change state, so only POST needs the same-origin check.
  if (req.method === "POST" && !sameOrigin(req)) {
    return res.status(403).json(ORIGIN_MISMATCH);
  }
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
      // Lax, not Strict: a signed-in runner who opens David from a link in
      // chat or mail must land in the app, not on this form again. Every API
      // route still checks the origin, so a cross-site page can't use it.
      res.setHeader(
        "Set-Cookie",
        "__Host-david=" + code + "; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000",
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
  res.status(status).end(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="color-scheme" content="light"><meta name="theme-color" content="#FFFFFF"><title>David</title>
<style>*{box-sizing:border-box}html{background:#fff;color-scheme:light}body{margin:0;min-height:100vh;min-height:100svh;display:grid;place-items:center;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom);background:#fff;overscroll-behavior:none;color:#0a0a0a;font:400 17px/24px -apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",sans-serif;letter-spacing:-.01em;-webkit-font-smoothing:antialiased}main{width:100%;max-width:390px;padding:0 20px}.avatar{display:block;width:56px;height:56px;margin:0 0 18px;border-radius:50%;object-fit:cover;box-shadow:0 2px 10px rgba(0,0,0,.08)}h1{margin:0 0 8px;font:700 34px/40px -apple-system,BlinkMacSystemFont,"SF Pro Display",sans-serif;letter-spacing:-.02em}p{margin:0 0 32px;color:#6e6e73}label{display:block;font-size:15px;line-height:20px;color:#6e6e73}input{display:block;width:100%;height:52px;margin-top:8px;padding:0 20px;border:0;border-radius:999px;background:#f2f2f7;color:#0a0a0a;font:inherit;outline:none}input:focus-visible{box-shadow:0 0 0 2px #0a0a0a}input::placeholder{color:#aeaeb2}.error{min-height:20px;margin:12px 0 20px;color:#e04a12;font-size:15px;line-height:20px}button{display:block;width:100%;height:54px;border:0;border-radius:999px;background:#0a0a0a;color:#fff;font-family:inherit;font-size:17px;font-weight:600;line-height:22px;cursor:pointer}button:focus-visible{outline:2px solid #ff5a1f;outline-offset:3px}@media (min-width:501px) and (min-height:600px){html,body{background:#f2f2f7}main{display:flex;flex-direction:column;justify-content:center;width:min(430px,calc(100vw - 48px));max-width:none;height:min(932px,calc(100vh - 48px));padding:0 40px;border-radius:44px;background:#fff;box-shadow:0 0 0 1px rgba(0,0,0,.04),0 24px 64px rgba(0,0,0,.12),0 4px 12px rgba(0,0,0,.05)}}</style>
<main><img class="avatar" src="/assets/coaches/david-avatar.png" alt="David" width="56" height="56"><h1>Meet David.</h1><p>David coaches you by voice while you run. Enter your invitation code.</p><form method="post" action="/api/access"><label>Invitation code<input name="code" type="password" autocomplete="one-time-code" spellcheck="false" autofocus placeholder="Code" required></label><p class="error" role="alert">${error}</p><button>Continue</button></form></main></html>`);
}
