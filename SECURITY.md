# Security Architecture & Verification — DAVID Running Coach

DAVID is built with **zero npm dependencies** on Node.js 24 (`package.json` has no `dependencies` or `devDependencies`), eliminating third-party supply-chain and SCA vulnerability risk while enforcing defense-in-depth across every untrusted boundary (LLM-generated SVG charts, user speech/text, custom coach creation, telemetry streams, and external AI APIs).

---

## Threat Model & Defenses

### 1. LLM-Generated SVG & DOM XSS Prevention
- **Threat**: F13 Espresso returns model-generated inline SVG charts; custom coach names/prompts are user-supplied. Malicious or hallucinated markup (`<script>`, `<svg/onload=...>`, `<foreignObject>`, `<animate>`, `<set>`, `<use>`, `<a>`, `<image>`, `<style>`, `javascript:`/`data:`/`vbscript:`/entity-encoded URIs, CSS `url(...)`, or `innerHTML` sinks) could execute script in the app origin.
- **Server-side defense (`server/espresso.mjs`)**:
  - Strict allowlist tokenizer/sanitizer (`sanitizeSvg`) caps raw SVG at `<= 200 KB`, strips `<!DOCTYPE>`, `<!ENTITY>`, XML PIs, comments, and `<![CDATA[...]]>`, drops dangerous elements and their entire subtrees (`script`, `style`, `foreignObject`, `iframe`, `object`, `embed`, `animate`, `set`, `animateTransform`, `animateMotion`, `use`, `a`, `image`, `feImage`, `audio`, `video`, `handler`, `listener`), allows only static chart geometry/text tags (`svg`, `g`, `defs`, `linearGradient`, `radialGradient`, `stop`, `clipPath`, `path`, `line`, `polyline`, `polygon`, `rect`, `circle`, `ellipse`, `text`, `tspan`, `title`, `desc`) and safe presentation attributes (blocking `on*`, `href`, `xlink:href`, `src`, `style`), decodes HTML entities before blocking dangerous schemes (`javascript:`, `vbscript:`, `data:`, `expression(`, `@import`), and permits `url(...)` strictly for local fragment references (`^url\(#[-A-Za-z0-9_]+\)$`).
  - XML text escaping (`escapeXml`) escapes `&`, `<`, `>`, `"`, and `'` (`&#39;`).
- **Client-side defense-in-depth (`public/coach.js`)**:
  - **Zero `innerHTML` sinks** across the entire application controller (`public/coach.js`); all dynamic UI uses `createElement` / `createElementNS` / `textContent` / `replaceChildren`.
  - `mountSafeSvg()` independently parses via `DOMParser("image/svg+xml")`, enforces the same static-chart tag allowlist, and scrubs attributes on **both** the root `<svg>` element and every descendant.
  - All API-sourced media paths (`face`, `figure`, reaction clips) pass through `safeMediaUrl()` (local `assets/...` raster/video paths without `..`, or raster `data:image/(png|jpeg|webp);base64,...`), and coach accent colors are validated against `/^#[0-9a-fA-F]{3,8}$/`.

### 2. Authentication, CSRF / Origin Isolation & Rate Limiting
- **Threat**: Unauthorized access to paid AI endpoints (`/api/turn`, `/api/tts`, `/api/coaches/custom`), cross-site request forgery, brute-force beta code guessing, or request flooding.
- **Defenses (`server/beta-auth.mjs`, `server/security.mjs`, `api/*.js`, `dev.mjs`)**:
  - **Hosted beta auth**: Every Vercel API route (`api/turn.js`, `api/tts.js`, `api/coaches.js`, `api/custom-coach.js`, `api/telemetry.js`) verifies the `__Host-david` (`Secure; HttpOnly; SameSite=Lax; Path=/`) cookie (Lax so a link from chat or mail opens the app; every route also checks the origin) against SHA-256 hashes in `BETA_CODE_HASHES` using `crypto.timingSafeEqual`.
  - **Local / paired iPhone dev auth**: `dev.mjs` restricts un-paired HTTP mode strictly to `localhost`/`127.0.0.1` `Host` headers, and uses `timingSafeEqualStrings` (SHA-256 + `crypto.timingSafeEqual`) for paired HTTPS Bearer token and cookie verification alongside SHA-256 TLS certificate pinning in `ios/David/DavidApp.swift`.
  - **Hardened CSRF / same-origin checks (`isSameOriginRequest`)**: Rejects `Sec-Fetch-Site: cross-site`, validates `Host` syntax, requires exact `Origin` match when present, and validates `Referer` origin on mutating (`POST`) requests when `Origin` is absent.
  - **Rate limits & concurrency guards (`server/security.mjs`)**: Bounded sliding-window per-client rate limiter (LRU-capped at 2,000 keys) + concurrency caps returning `429` with `Retry-After`:
    - `/api/turn`: 4 concurrent, 20 req / min
    - `/api/tts`: 4 concurrent, 30 req / min
    - `/api/coaches/custom`: 2 concurrent, 5 req / 10 min
    - `/api/telemetry`: 16 concurrent, 120 req / min
    - `/api/access` (`POST`): 8 concurrent, 10 attempts / 15 min
  - **Strict Content-Type & payload size limits**: Rejects non-`application/json` with `415`, non-object JSON with `400`, and oversized bodies with `413` (`50 KB` `/api/tts`, `100 KB` `/api/telemetry`, `250 KB` `/api/coaches/custom`, `4.1 MB` `/api/turn` for voice audio, `4 KB` `/api/access`).

### 3. HTTP Security Headers (`server/security.mjs`, `dev.mjs`, `vercel.json`)
Applied globally across all HTML, static, and API responses:
- `Content-Security-Policy`:
  - Pages: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; font-src 'self'; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`
  - JSON/Binary APIs: `default-src 'none'; frame-ancestors 'none'`
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: no-referrer`
- `Permissions-Policy: microphone=(self), camera=(), geolocation=(), payment=(), usb=()`
- `Cross-Origin-Opener-Policy: same-origin`
- `Cross-Origin-Resource-Policy: same-origin`
- `Strict-Transport-Security: max-age=63072000; includeSubDomains` (HTTPS / Vercel)
- `Cache-Control: private, no-store` (all APIs) / `no-store` (local dev)

### 4. Path Traversal, File I/O & Memory DoS Containment
- **Static file serving (`dev.mjs`)**: `decodeURIComponent` inside `try/catch` (`400` on malformed `%`), explicit rejection of `\0`, `\`, and `..`, strict filename allowlist regex, and `path.resolve(publicDirPath, file).startsWith(publicDirPath + path.sep)` containment check before `readFile`.
- **Custom coach storage (`server/coaches.mjs`)**: Capped at `MAX_CUSTOM_COACHES = 20` (`429` when full); strict filename regex (`/custom-[a-z0-9-]+/`), `resolveContainedAssetPath()` containment inside `public/assets/coaches/`, image MIME allowlist (`image/jpeg`, `image/png`, `image/webp` — never SVG), byte caps (`15 MB` image / `25 MB` video), and validated disk store hydration.
- **Telemetry store (`server/telemetry.mjs`)**: Capped at `MAX_SESSIONS = 200` with 1-hour TTL + LRU eviction; read-only `GET /api/telemetry` / `getLiveSeries()` never allocates Map entries; `sessionId` validated against `/^[a-zA-Z0-9_-]{1,64}$/`; `hr` bounded to `35–230` bpm and `distanceKm` clamped to `0–500` km.

### 5. SSRF Prevention, Error Redaction & Secret Hygiene
- **Zero-redirect outbound fetch**: Every `fetch()` across `server/*.mjs` sets `redirect: "error"` and explicit `AbortSignal.timeout(...)`, preventing redirect-based credential leakage or SSRF pivots.
- **URL & model validation**: `F13_BASE_URL`/`ESPRESSO_BASE_URL` env overrides are enforced through `assertSafeHttpsUrl()` (HTTPS-only, rejecting localhost, private RFC1918/link-local/IPv6 ULA ranges, `.local`/`.internal`, and embedded credentials). `GEMINI_COACH_MODEL` is validated against `/^[a-zA-Z0-9._-]{1,80}$/`.
- **Header & error redaction**: Upstream error bodies are never echoed to HTTP clients; `/api/tts` derives `Content-Type` strictly from allowlisted output formats (`audio/wav`, `audio/ogg`, `audio/pcm`) and allowlists `X-Gradium-Style-Id` so untrusted input is never reflected into response headers.
- **Secrets & Git hygiene**: `.env`, `.env.*`, `.local/`, `.vercel/`, and `ios/David/DevConfig.plist` are gitignored and vercelignored; full git history and working tree scans confirm **0 committed API keys or private keys**.

---

## Automated Security Verification

Run the zero-dependency security test suite anytime (spawns an ephemeral local `dev.mjs` on a free port and tears it down automatically):

```sh
node scripts/security-check.mjs
```

Verified suites:
1. **SVG XSS Sanitization** — `<script>` + `</svg>` breakout, `<svg/onload=...>`, `<foreignObject>`, `<animate>`/`<set>`/`<use>`/`<a>`/`<image>`/`<style>`/`<iframe>`/`<object>`/`<embed>`, entity-encoded `javascript:`/`data:`/`vbscript:`/`expression()`/external `url()`, `DOCTYPE`/`ENTITY`/`CDATA`, `>200 KB` cap, and benign chart preservation.
2. **Auth, Origin/CSRF, SSRF, Bounds & Vercel API Guards** — SHA-256 cookie auth, cross-origin/cross-site/Referer/Host rejection, `timingSafeEqualStrings`, SSRF private-host blocking, header reflection guard, custom coach caps & traversal checks, telemetry bounds & read-only memory safety, and all `api/*.js` handlers (`401`/`403`/`415`/`413` + security headers).
3. **Live HTTP Checks (`dev.mjs`)** — Full header verification on `/` and `/api/coaches`, 8 path traversal / encoding / null-byte probes, cross-origin / `Sec-Fetch-Site` / `Referer` / `Host` spoofing `403`s, `415`/`405`/`413` enforcement, and alpha video MIME serving.
4. **Static Code & Repo Secret Hygiene** — 0 `innerHTML` sinks in `public/coach.js`, 0 `redirect: "follow"` calls, every server `fetch()` enforcing `redirect: "error"`, 0 npm dependencies, `.gitignore` + `vercel.json` hardening, and 0 secrets in the repository.
