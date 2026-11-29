# QA findings (V3 sync, live demo hardening)

Found by `tests/e2e/app.e2e.mjs` and manual runs against a local prod-like server (`serve.mjs` behind a TLS terminator) and `dev.mjs`, at 390×844 and 1440×900, Chromium headless. Backend findings are fixed on the QA branch; UI and VOICE findings are for their owners. Screenshot paths are on the QA machine's scratch disk and are only illustrative.

Severity: **P0** breaks the demo, **P1** visible to a jury member, **P2** rough edge, **P3** polish.

## Open: UI

_None yet._

## Open: VOICE

_None yet._

## Fixed on the QA branch (backend)

- **P2 BACKEND, fixed** `api/access.js:34` Signed-in runners who opened David from a link in chat or mail saw the sign-in form again, because the `SameSite=Strict` cookie is not sent on cross-site navigations. Now `SameSite=Lax`; every API route still checks the origin (covered in `tests/production-server.test.mjs`).
- **P3 BACKEND, fixed** `server/scene-art.mjs:25` read `public/assets/...` relative to the working directory, so the server or tests started from another directory failed with ENOENT.
- **P3 TOOLING, fixed** `scripts/security-check.mjs` expected the old referrer policy, a 413 from the retired telemetry route and zero npm dependencies.
