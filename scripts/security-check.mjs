#!/usr/bin/env node
// Automated zero-dependency security verification suite for DAVID Running Coach.
// Usage:
//   node scripts/security-check.mjs                     (spawns ephemeral dev.mjs on a free port)
//   node scripts/security-check.mjs --url http://127.0.0.1:4173

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { allowed, authenticated, sameOrigin } from "../server/beta-auth.mjs";
import {
  coachJob,
  customCoachRequest,
  MAX_CUSTOM_COACHES,
} from "../server/coaches.mjs";
import { sanitizeSvg } from "../server/espresso.mjs";
import { resolveVoice } from "../server/gradium.mjs";
import {
  assertSafeHttpsUrl,
  isSameOriginRequest,
  timingSafeEqualStrings,
} from "../server/security.mjs";

import apiCoaches from "../api/coaches.js";
import apiCustomCoach from "../api/custom-coach.js";
import apiTelemetry from "../api/telemetry.js";
import apiTts from "../api/tts.js";
import apiTurn from "../api/turn.js";

const repoRoot = path.resolve(fileURLToPath(new URL("../", import.meta.url)));

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (err) {
    failed++;
    console.error(`  FAIL  ${name}\n        ${err?.message || err}`);
  }
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function startTempServer() {
  const port = await getFreePort();
  const child = spawn(process.execPath, [path.join(repoRoot, "dev.mjs")], {
    cwd: repoRoot,
    env: { ...process.env, PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"],
  });

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error("Timed out waiting for dev.mjs to start"));
    }, 8000);

    let stderr = "";
    child.stdout.on("data", (chunk) => {
      if (chunk.toString("utf8").includes(`on port ${port}`)) {
        clearTimeout(timer);
        resolve();
      }
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`dev.mjs exited early (${code}): ${stderr}`));
    });
  });

  return {
    baseUrl: `http://127.0.0.1:${port}`,
    stop() {
      child.kill("SIGTERM");
    },
  };
}

function createMockRes() {
  const headers = new Map();
  const state = { statusCode: 200, body: null };
  return {
    headers,
    state,
    setHeader(k, v) {
      headers.set(k.toLowerCase(), String(v));
    },
    getHeader(k) {
      return headers.get(k.toLowerCase());
    },
    status(code) {
      state.statusCode = code;
      return this;
    },
    json(obj) {
      state.body = obj;
      return this;
    },
    send(val) {
      state.body = val;
      return this;
    },
    end(val) {
      state.body = val ?? "";
      return this;
    },
    redirect(code, url) {
      state.statusCode = code;
      headers.set("location", url);
      return this;
    },
  };
}

function rawHttpRequest({ host, port, method = "GET", rawPath, headers = {}, body = "" }) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port }, () => {
      const headerLines = [
        `${method} ${rawPath} HTTP/1.1`,
        `Host: ${headers.Host || `${host}:${port}`}`,
        `Connection: close`,
      ];
      for (const [k, v] of Object.entries(headers)) {
        if (k.toLowerCase() === "host") continue;
        headerLines.push(`${k}: ${v}`);
      }
      if (body) {
        headerLines.push(`Content-Length: ${Buffer.byteLength(body)}`);
      }
      socket.write(headerLines.join("\r\n") + "\r\n\r\n" + body);
    });
    const chunks = [];
    socket.on("data", (c) => chunks.push(c));
    socket.on("error", reject);
    socket.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      const [head = "", ...rest] = raw.split("\r\n\r\n");
      const statusLine = head.split("\r\n")[0] || "";
      const statusMatch = /^HTTP\/\d\.\d\s+(\d{3})/.exec(statusLine);
      resolve({
        status: statusMatch ? Number(statusMatch[1]) : 0,
        head,
        body: rest.join("\r\n\r\n"),
      });
    });
  });
}

async function listFilesRecursive(dir, ignoreDirs) {
  const out = [];
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (ignoreDirs.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...(await listFilesRecursive(full, ignoreDirs)));
    } else {
      out.push(full);
    }
  }
  return out;
}

// =========================================================================
// SUITE 1: SVG XSS SANITIZATION
// =========================================================================
console.log("\n[1/4] SVG XSS Sanitization (server/espresso.mjs)");

await test("Strips <script> including embedded </svg> breakout", () => {
  const payload =
    '<svg viewBox="0 0 100 100"><script>var s="</svg>";alert(1)</script><path d="M0 0 L10 10" stroke="#EA4B0A"/></svg>';
  const clean = sanitizeSvg(payload);
  assert.ok(clean.includes("<path"));
  assert.ok(!/script|alert/i.test(clean));
});

await test("Strips slash-separated root event handler <svg/onload=...>", () => {
  const payload =
    '<svg/onload=alert(1) viewBox="0 0 100 100"><rect width="50" height="50" onclick="alert(2)"/></svg>';
  const clean = sanitizeSvg(payload);
  assert.ok(clean.includes("<rect"));
  assert.ok(!/onload|onclick|alert/i.test(clean));
});

await test("Drops foreignObject, iframe, object, embed, animate, set, use, a, image, style", () => {
  const payload = [
    '<svg viewBox="0 0 200 100">',
    '<foreignObject width="100" height="100"><body xmlns="http://www.w3.org/1999/xhtml"><img src=x onerror=alert(1)/></body></foreignObject>',
    '<iframe src="https://evil.example"></iframe>',
    '<object data="javascript:alert(1)"></object>',
    '<embed src="https://evil.example/x.swf"/>',
    '<animate attributeName="href" to="javascript:alert(1)"/>',
    '<set attributeName="onbegin" to="alert(1)"/>',
    '<use href="https://evil.example/x.svg#a"/>',
    '<a xlink:href="javascript:alert(1)"><text x="10" y="10">click</text></a>',
    '<image href="data:image/svg+xml;base64,PHN2Zy8+"/>',
    '<style>@import url("https://evil.example/x.css");</style>',
    '<circle cx="50" cy="50" r="20" fill="#EA4B0A"/>',
    "</svg>",
  ].join("");
  const clean = sanitizeSvg(payload);
  assert.ok(clean.includes("<circle"));
  assert.ok(
    !/foreignObject|iframe|object|embed|animate|set\b|use\b|<a\b|image|style|evil\.example|javascript:|data:/i.test(
      clean,
    ),
  );
});

await test("Blocks entity-encoded javascript:, data:, vbscript:, expression(), and external url()", () => {
  const payload =
    '<svg viewBox="0 0 100 100">' +
    '<rect x="0" y="0" width="50" height="50" fill="&#x6a;avascript:alert(1)" stroke="url(https://evil.example/s)" style="background:url(https://evil.example/b)"/>' +
    '<path d="M0 0 L50 50" fill="url(#safe-grad-1)" stroke="expression(alert(1))"/>' +
    "</svg>";
  const clean = sanitizeSvg(payload);
  assert.ok(clean.includes('fill="url(#safe-grad-1)"'));
  assert.ok(!/javascript:|evil\.example|expression|style=/i.test(clean));
});

await test("Strips DOCTYPE / ENTITY / CDATA / XML PIs and enforces 200KB cap", () => {
  const xxe =
    '<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><svg viewBox="0 0 100 100"><![CDATA[<script>alert(1)</script>]]><line x1="0" y1="0" x2="10" y2="10" stroke="#111"/></svg>';
  const clean = sanitizeSvg(xxe);
  assert.ok(clean.includes("<line"));
  assert.ok(!/DOCTYPE|ENTITY|CDATA|script/i.test(clean));

  const huge = `<svg viewBox="0 0 100 100"><path d="M0 0${" L1 1".repeat(50_000)}"/></svg>`;
  assert.equal(sanitizeSvg(huge), "");
});

// =========================================================================
// SUITE 2: AUTH, ORIGIN, SSRF, TELEMETRY, COACHES & VERCEL ROUTES
// =========================================================================
console.log("\n[2/4] Auth, Origin/CSRF, SSRF, Input Bounds & Vercel API Guards");

await test("beta-auth allowed() & authenticated() enforce SHA-256 cookie verification", () => {
  const prev = process.env.BETA_CODE_HASHES;
  try {
    const validCode = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
    process.env.BETA_CODE_HASHES = createHash("sha256").update(validCode).digest("hex");
    assert.equal(allowed(validCode), true);
    assert.equal(allowed("00000000000000000000000000000000"), false);
    assert.equal(allowed("short"), false);
    assert.equal(authenticated({ headers: {} }), false);
    assert.equal(authenticated({ headers: { cookie: "__Host-david=bad" } }), false);
    assert.equal(
      authenticated({ headers: { cookie: `__Host-david=${validCode}` } }),
      true,
    );
  } finally {
    if (prev === undefined) delete process.env.BETA_CODE_HASHES;
    else process.env.BETA_CODE_HASHES = prev;
  }
});

await test("sameOrigin() & isSameOriginRequest() reject cross-origin, cross-site & bad Host", () => {
  assert.equal(
    sameOrigin({
      method: "POST",
      headers: { host: "david.example", origin: "https://david.example" },
    }),
    true,
  );
  assert.equal(
    sameOrigin({
      method: "POST",
      headers: { host: "david.example", origin: "https://evil.example" },
    }),
    false,
  );
  assert.equal(
    sameOrigin({
      method: "POST",
      headers: { host: "david.example", "sec-fetch-site": "cross-site" },
    }),
    false,
  );
  assert.equal(
    sameOrigin({
      method: "POST",
      headers: { host: "david.example", referer: "https://evil.example/pwn" },
    }),
    false,
  );
  assert.equal(
    isSameOriginRequest({ method: "GET", headers: { host: "evil host/bad" } }),
    false,
  );
});

await test("timingSafeEqualStrings & assertSafeHttpsUrl SSRF guards", () => {
  assert.equal(timingSafeEqualStrings("secret-token", "secret-token"), true);
  assert.equal(timingSafeEqualStrings("secret-token", "secret-toke"), false);
  assert.equal(timingSafeEqualStrings("secret-token", "wrong-tokens"), false);

  assert.equal(assertSafeHttpsUrl("https://api.gradium.ai/api"), "https://api.gradium.ai/api");
  for (const bad of [
    "http://api.gradium.ai/api",
    "https://127.0.0.1/admin",
    "https://169.254.169.254/latest/meta-data/",
    "https://10.0.0.5/secret",
    "https://192.168.1.1/",
    "https://localhost:4173/",
    "https://user:pass@api.example.com/",
    "https://metadata.google.internal/",
  ]) {
    assert.throws(() => assertSafeHttpsUrl(bad), `Expected SSRF block for ${bad}`);
  }
});

await test("Gradium resolveVoice does not reflect arbitrary style into styleId", () => {
  const res = resolveVoice({
    voiceId: "POBHtemksfWQbng0",
    style: "evil\r\nX-Injected: yes",
  });
  assert.equal(res.styleId, "warm-direct");
  const customRes = resolveVoice({
    voiceId: "custom_uid_123456",
    style: "untrusted-header-value",
  });
  assert.equal(customRes.styleId, "custom");
});

await test("Custom coach requests cap the roster and reject bad names, voices, photos and job ids", async () => {
  assert.equal(MAX_CUSTOM_COACHES, 20);
  const requestId = "0f8fad5b-d9cb-469f-a165-70867728950e";
  assert.throws(() => customCoachRequest({ requestId, name: "   ", vibe: "Calm" }), { status: 400 });
  assert.throws(() => customCoachRequest({ requestId: "../x", name: "Test", vibe: "Calm" }), { status: 400 });
  assert.throws(() => customCoachRequest({ requestId, name: "Test", vibe: "Calm", voiceStyle: "evil\r\nX: y" }), { status: 400 });
  assert.throws(
    () => customCoachRequest({ requestId, name: "Test", vibe: "Calm", photo: { mimeType: "image/svg+xml", data: "PHN2Zy8+" } }),
    { status: 400 },
  );
  assert.throws(
    () => customCoachRequest({ requestId, name: "Test", vibe: "Calm", photo: { mimeType: "image/png", data: "PHN2Zy8+PHN2Zy8+" } }),
    { status: 400 },
  );
  assert.equal((await coachJob("athlete", "../../.env")).status, "failed");
});

await test("Every Vercel api/*.js route enforces 401 auth, 403 origin, 415 CT, 413 body cap & security headers", async () => {
  const prev = process.env.BETA_CODE_HASHES;
  const validCode = "0123456789abcdef0123456789abcdef";
  process.env.BETA_CODE_HASHES = createHash("sha256").update(validCode).digest("hex");
  const authedCookie = `__Host-david=${validCode}`;

  try {
    const routes = [
      { name: "api/coaches.js", fn: apiCoaches, method: "GET" },
      { name: "api/telemetry.js", fn: apiTelemetry, method: "GET" },
      { name: "api/tts.js", fn: apiTts, method: "POST" },
      { name: "api/turn.js", fn: apiTurn, method: "POST" },
      { name: "api/custom-coach.js", fn: apiCustomCoach, method: "POST" },
    ];

    for (const r of routes) {
      // Unauthenticated -> 401 + security headers
      const res401 = createMockRes();
      await r.fn(
        {
          method: r.method,
          headers: { host: "david.example", origin: "https://david.example" },
          query: {},
          body: {},
        },
        res401,
      );
      assert.equal(res401.state.statusCode, 401, `${r.name} must return 401 without cookie`);
      assert.equal(res401.getHeader("x-content-type-options"), "nosniff");
      assert.equal(res401.getHeader("x-frame-options"), "DENY");
      assert.ok(res401.getHeader("content-security-policy")?.includes("frame-ancestors 'none'"));

      // Cross-origin with valid cookie -> 403
      const res403 = createMockRes();
      await r.fn(
        {
          method: r.method,
          headers: {
            host: "david.example",
            origin: "https://evil.example",
            cookie: authedCookie,
          },
          query: {},
          body: {},
        },
        res403,
      );
      assert.equal(res403.state.statusCode, 403, `${r.name} must return 403 on cross-origin`);

      // POST routes: wrong Content-Type -> 415, oversized body -> 413
      if (r.method === "POST") {
        const res415 = createMockRes();
        await r.fn(
          {
            method: "POST",
            headers: {
              host: "david.example",
              origin: "https://david.example",
              cookie: authedCookie,
              "content-type": "text/plain",
            },
            body: {},
          },
          res415,
        );
        assert.equal(res415.state.statusCode, 415, `${r.name} must reject non-JSON with 415`);

        const res413 = createMockRes();
        await r.fn(
          {
            method: "POST",
            headers: {
              host: "david.example",
              origin: "https://david.example",
              cookie: authedCookie,
              "content-type": "application/json",
              "content-length": "99999999",
            },
            body: { big: "x" },
          },
          res413,
        );
        assert.equal(res413.state.statusCode, 413, `${r.name} must reject oversized body with 413`);
      }
    }
  } finally {
    if (prev === undefined) delete process.env.BETA_CODE_HASHES;
    else process.env.BETA_CODE_HASHES = prev;
  }
});

// =========================================================================
// SUITE 3: LIVE HTTP SECURITY CHECKS AGAINST dev.mjs
// =========================================================================
console.log("\n[3/4] Live HTTP Security Checks (dev.mjs)");

const urlFlagIdx = process.argv.indexOf("--url");
const externalUrl = urlFlagIdx !== -1 ? process.argv[urlFlagIdx + 1] : null;
const tempServer = externalUrl ? null : await startTempServer();
const baseUrl = (externalUrl || tempServer.baseUrl).replace(/\/+$/, "");
const parsedBase = new URL(baseUrl);
const targetHost = parsedBase.hostname;
const targetPort = Number(parsedBase.port || 80);

try {
  await test("Security headers present on HTML page (/) and API (/api/coaches)", async () => {
    const pageRes = await fetch(`${baseUrl}/`);
    assert.equal(pageRes.status, 200);
    const csp = pageRes.headers.get("content-security-policy") || "";
    assert.ok(csp.includes("script-src 'self'"), "Page CSP must restrict script-src to 'self'");
    assert.ok(csp.includes("object-src 'none'"), "Page CSP must block object-src");
    assert.ok(csp.includes("frame-ancestors 'none'"), "Page CSP must block framing");
    assert.equal(pageRes.headers.get("x-content-type-options"), "nosniff");
    assert.equal(pageRes.headers.get("x-frame-options"), "DENY");
    // same-origin (not no-referrer): the sign-in form needs a real Origin header.
    assert.equal(pageRes.headers.get("referrer-policy"), "same-origin");
    assert.ok(
      (pageRes.headers.get("permissions-policy") || "").includes("microphone=(self)"),
      "Permissions-Policy must scope microphone to self",
    );
    assert.equal(pageRes.headers.get("cross-origin-opener-policy"), "same-origin");
    assert.equal(pageRes.headers.get("cross-origin-resource-policy"), "same-origin");
    assert.ok((pageRes.headers.get("cache-control") || "").includes("no-store"));

    const apiRes = await fetch(`${baseUrl}/api/coaches`);
    assert.equal(apiRes.status, 200);
    assert.equal(
      apiRes.headers.get("content-security-policy"),
      "default-src 'none'; frame-ancestors 'none'",
    );
    assert.equal(apiRes.headers.get("x-content-type-options"), "nosniff");
    assert.ok((apiRes.headers.get("cache-control") || "").includes("no-store"));
  });

  await test("Blocks path traversal, encoded dots, null bytes & malformed percent escapes", async () => {
    const probes = [
      "/../.env",
      "/%2e%2e/.env",
      "/..%2f.env",
      "/assets/../../package.json",
      "/assets/coaches/..%2f..%2f.env",
      "/coach.html%00.png",
      "/assets\\..\\package.json",
      "/%E0%A4%A",
    ];
    for (const rawPath of probes) {
      const res = await rawHttpRequest({
        host: targetHost,
        port: targetPort,
        rawPath,
      });
      assert.ok(
        res.status === 400 || res.status === 404,
        `Path ${rawPath} returned unexpected status ${res.status}`,
      );
      assert.ok(
        !res.body.includes("GEMINI_API_KEY") && !res.body.includes("david-run-coach"),
        `Path ${rawPath} leaked sensitive file content!`,
      );
    }
  });

  await test("Rejects cross-origin, cross-site Sec-Fetch-Site, cross-origin Referer & spoofed Host", async () => {
    const rOrigin = await fetch(`${baseUrl}/api/telemetry`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://evil.example",
      },
      body: JSON.stringify({ sessionId: "sec-test", hr: 145 }),
    });
    assert.equal(rOrigin.status, 403);

    const rSecFetch = await fetch(`${baseUrl}/api/telemetry`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Sec-Fetch-Site": "cross-site",
      },
      body: JSON.stringify({ sessionId: "sec-test", hr: 145 }),
    });
    assert.equal(rSecFetch.status, 403);

    const rReferer = await rawHttpRequest({
      host: targetHost,
      port: targetPort,
      method: "POST",
      rawPath: "/api/telemetry",
      headers: {
        "Content-Type": "application/json",
        Referer: "https://evil.example/attack",
      },
      body: JSON.stringify({ sessionId: "sec-test", hr: 145 }),
    });
    assert.equal(rReferer.status, 403);

    const rHost = await rawHttpRequest({
      host: targetHost,
      port: targetPort,
      method: "GET",
      rawPath: "/api/coaches",
      headers: { Host: "evil.example" },
    });
    assert.equal(rHost.status, 403);
  });

  await test("Enforces Content-Type (415), Method (405) & strict body size limits (413)", async () => {
    const rCt = await fetch(`${baseUrl}/api/tts`, {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: "hello",
    });
    assert.equal(rCt.status, 415);

    const rMethod = await fetch(`${baseUrl}/api/coaches`, { method: "DELETE" });
    assert.equal(rMethod.status, 405);

    const rTtsBig = await fetch(`${baseUrl}/api/tts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "a".repeat(60_000) }),
    });
    assert.equal(rTtsBig.status, 413);

    // The telemetry route is retired: it answers 410 with a JSON body whatever is sent.
    const rTel = await fetch(`${baseUrl}/api/telemetry`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: "sec-test", hr: 145, pad: "x".repeat(120_000) }),
    });
    assert.equal(rTel.status, 410);
    assert.ok((await rTel.json()).error, "telemetry 410 must carry a JSON error");

    const rWorkoutBig = await fetch(`${baseUrl}/api/workout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "samples", pad: "x".repeat(120_000) }),
    });
    assert.equal(rWorkoutBig.status, 413);

    // No requestId and an oversize body: refused before parsing, and even a
    // parsed copy could never start a real (paid) generation.
    const rCustomBig = await fetch(`${baseUrl}/api/coaches/custom`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Big", appearance: "x".repeat(8_100_000) }),
    });
    assert.equal(rCustomBig.status, 413);
    const rCustomInvalid = await fetch(`${baseUrl}/api/coaches/custom`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Small", vibe: "Calm" }),
    });
    assert.equal(rCustomInvalid.status, 400, "a custom coach without requestId must be refused");
  });

  await test("Serves bundled alpha video assets with proper MIME & security headers", async () => {
    const res = await fetch(`${baseUrl}/assets/coaches/david-welcome.webm`, {
      method: "HEAD",
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "video/webm");
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  });
} finally {
  if (tempServer) tempServer.stop();
}

// =========================================================================
// SUITE 4: STATIC CODE & REPO SECRET HYGIENE
// =========================================================================
console.log("\n[4/4] Static Code Hygiene, Config & Repo Secret Scan");

await test("Coach and demo rendering avoid HTML string insertion", async () => {
  for (const file of ["public/coach.js", "public/demo.js"]) {
    const source = await readFile(path.join(repoRoot, file), "utf8");
    assert.doesNotMatch(source, /\b(?:innerHTML|outerHTML|insertAdjacentHTML)\b/, file);
  }
});

await test("Zero redirect: 'follow' and every server/*.mjs fetch sets redirect: 'error'", async () => {
  const serverDir = path.join(repoRoot, "server");
  const files = (await readdir(serverDir)).filter((f) => f.endsWith(".mjs"));
  for (const file of files) {
    const src = await readFile(path.join(serverDir, file), "utf8");
    assert.equal(
      /redirect\s*:\s*["']follow["']/.test(src),
      false,
      `${file} must not use redirect: 'follow'`,
    );
    const fetchMatches = [...src.matchAll(/\bfetch\s*\(/g)];
    for (const m of fetchMatches) {
      const windowSlice = src.slice(m.index, m.index + 500);
      assert.ok(
        /redirect\s*:\s*["']error["']/.test(windowSlice),
        `${file} fetch() at offset ${m.index} must set redirect: 'error'`,
      );
    }
  }
});

await test("Only the reviewed runtime dependencies, proper .gitignore, and hardened vercel.json", async () => {
  const pkg = JSON.parse(await readFile(path.join(repoRoot, "package.json"), "utf8"));
  // serve.mjs needs Express, Helmet and pg. Review any additions here.
  assert.deepEqual(Object.keys(pkg.dependencies || {}).sort(), ["express", "helmet", "pg"]);
  assert.equal(Object.keys(pkg.devDependencies || {}).length, 0);
  const lock = JSON.parse(await readFile(path.join(repoRoot, "package-lock.json"), "utf8"));
  for (const [name, entry] of Object.entries(lock.packages || {})) {
    if (!name) continue;
    assert.ok(
      typeof entry.resolved !== "string" || entry.resolved.startsWith("https://registry.npmjs.org/"),
      `${name} must resolve from the npm registry`,
    );
    assert.equal(entry.hasInstallScript, undefined, `${name} must not run an install script`);
  }

  const gitignore = await readFile(path.join(repoRoot, ".gitignore"), "utf8");
  assert.ok(/^\.env$/m.test(gitignore));
  assert.ok(/^\.local\/$/m.test(gitignore));

  const vercel = JSON.parse(await readFile(path.join(repoRoot, "vercel.json"), "utf8"));
  assert.ok(Array.isArray(vercel.headers) && vercel.headers.length >= 3);
  const rootHeaders = vercel.headers.find((h) => h.source === "/(.*)")?.headers || [];
  const names = new Set(rootHeaders.map((h) => h.key.toLowerCase()));
  for (const required of [
    "content-security-policy",
    "x-content-type-options",
    "x-frame-options",
    "referrer-policy",
    "permissions-policy",
    "strict-transport-security",
  ]) {
    assert.ok(names.has(required), `vercel.json missing ${required}`);
  }
  const apiIdx = vercel.headers.findIndex((h) => h.source === "/api/(.*)");
  const accessIdx = vercel.headers.findIndex((h) => h.source === "/api/access");
  assert.ok(accessIdx > apiIdx && apiIdx >= 0, "/api/access CSP override must appear after /api/(.*)");
  const accessCsp =
    vercel.headers[accessIdx].headers.find((h) => h.key.toLowerCase() === "content-security-policy")
      ?.value || "";
  assert.ok(accessCsp.includes("form-action 'self'"), "/api/access CSP must allow form-action 'self'");
});

await test("Repo working tree contains zero leaked API keys or private keys", async () => {
  const ignoreDirs = new Set([".git", ".local", "node_modules", ".vercel"]);
  const textExts = new Set([
    ".js",
    ".mjs",
    ".json",
    ".html",
    ".css",
    ".md",
    ".swift",
    ".sh",
    ".plist",
    ".example",
  ]);
  const secretRe =
    /(?:AIza[0-9A-Za-z_-]{35}|sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{36}|gd_[A-Za-z0-9_-]{20,}|BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY|AQ\.[A-Za-z0-9_-]{20,})/;

  const files = await listFilesRecursive(repoRoot, ignoreDirs);
  for (const fullPath of files) {
    const base = path.basename(fullPath);
    if (base === ".env" || (base.startsWith(".env.") && base !== ".env.example")) continue;
    const ext = path.extname(fullPath).toLowerCase();
    if (!textExts.has(ext) && base !== ".gitignore" && base !== ".vercelignore") continue;
    const content = await readFile(fullPath, "utf8");
    const match = secretRe.exec(content);
    assert.equal(
      match,
      null,
      `Potential secret found in ${path.relative(repoRoot, fullPath)}`,
    );
  }
});

console.log(`\nSecurity check summary: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  process.exit(1);
}
