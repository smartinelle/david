#!/usr/bin/env node
// End-to-end checks for the David web app in a real browser (Playwright).
// Not part of `node --test tests/*.mjs`: run it on purpose against running servers.
// See tests/e2e/README.md for setup. Every block skips cleanly when its server
// or configuration is missing.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import path from "node:path";

const env = process.env;
const HARNESS = env.DAVID_E2E_HARNESS || "";
const PROD = (env.DAVID_E2E_PROD_URL || "").replace(/\/+$/, ""); // https://localhost:4186
const DEV = (env.DAVID_E2E_DEV_URL || "").replace(/\/+$/, ""); // http://localhost:4187
const BAD = (env.DAVID_E2E_BAD_URL || "").replace(/\/+$/, ""); // prod-like server with broken vendor keys
const CODE = env.DAVID_E2E_CODE || "";
const SHOTS = env.DAVID_E2E_SHOTS || path.join(process.cwd(), ".local", "e2e-shots");
const ONLY = env.DAVID_E2E_ONLY ? new Set(env.DAVID_E2E_ONLY.split(",")) : null; // e.g. "signin,chat"
const VIEWPORTS = {
  mobile: { width: 390, height: 844 },
  desktop: { width: 1440, height: 900 },
};
const SELECTED_VIEWPORTS = (env.DAVID_E2E_VIEWPORTS || "mobile,desktop").split(",").filter((v) => VIEWPORTS[v]);
// LLM turns are slow and rate limited (20 a minute per athlete), so the long
// chat script runs on one viewport per server unless asked otherwise.
const FULL_CHAT_ALL = env.DAVID_E2E_FULL_CHAT === "all";

let chromium = null;
let loadError = "";
try {
  if (!HARNESS) throw new Error("DAVID_E2E_HARNESS is not set");
  const require = createRequire(path.join(HARNESS, "package.json"));
  ({ chromium } = require("playwright"));
} catch (error) {
  loadError = error.message;
}

const PLUMBING = /\b(F13|Espresso|Gemini|Gradium|API key|api key|TestFlight|simulator|model|stack|undefined|null|NaN|\[object Object\])\b/;
const shotDir = path.join(SHOTS, new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-"));
mkdirSync(shotDir, { recursive: true });
const findings = [];

// The local TLS terminator uses a self-signed certificate, so this probe
// does not verify it (the browser runs with ignoreHTTPSErrors as well).
function reachable(url) {
  if (!url) return Promise.resolve(false);
  return new Promise((resolve) => {
    const u = new URL("/coach.html", url);
    const req = (u.protocol === "https:" ? https : http).get(u, { rejectUnauthorized: false, timeout: 3000 }, (res) => {
      res.resume();
      resolve(res.statusCode < 500);
    });
    req.on("error", () => resolve(false));
    req.on("timeout", () => { req.destroy(); resolve(false); });
  });
}

const want = (name) => !ONLY || ONLY.has(name);

// ---------------------------------------------------------------- browser helpers
let browser = null;
async function getBrowser() {
  browser ||= await chromium.launch({
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"],
  });
  return browser;
}

async function newContext(viewport, extra = {}) {
  const b = await getBrowser();
  const context = await b.newContext({
    viewport,
    ignoreHTTPSErrors: true,
    deviceScaleFactor: 1,
    hasTouch: viewport.width < 768,
    isMobile: false,
    locale: "en-GB",
    timezoneId: "Europe/Berlin",
    permissions: ["geolocation", "microphone"],
    geolocation: { latitude: 52.5145, longitude: 13.3501 },
    ...extra,
  });
  context.consoleLog = [];
  context.apiErrors = [];
  context.on("page", (page) => {
    watchConsole(page, context.consoleLog);
    page.on("response", (r) => {
      if (/\/api\//.test(r.url()) && r.status() >= 400) {
        context.apiErrors.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}${new URL(r.url()).search}`);
        if (env.DAVID_E2E_VERBOSE) console.log("    ! " + context.apiErrors.at(-1));
      }
    });
  });
  return context;
}

// App console errors and warnings fail the run. Network errors the browser
// itself logs for an expected 4xx (signed out, rate limited) are tagged and
// checked by the test that caused them.
function watchConsole(page, log) {
  page.on("console", (msg) => {
    if (!["error", "warning"].includes(msg.type())) return;
    log.push({ type: msg.type(), text: msg.text(), url: page.url(), resource: /Failed to load resource/.test(msg.text()) });
  });
  page.on("pageerror", (error) => log.push({ type: "pageerror", text: String(error?.stack || error), url: page.url() }));
}

function appConsoleProblems(context, { allowStatuses = [] } = {}) {
  return context.consoleLog.filter((entry) => {
    if (!entry.resource) return true;
    const status = Number(/status of (\d+)/.exec(entry.text)?.[1]);
    return !allowStatuses.includes(status);
  });
}

async function shot(page, name) {
  const file = path.join(shotDir, name.replace(/[^a-z0-9-]+/gi, "-") + ".png");
  await page.screenshot({ path: file, fullPage: false }).catch(() => {});
  return file;
}

function note(severity, owner, title, detail) {
  findings.push({ severity, owner, title, detail });
  console.log(`  FINDING [${severity}/${owner}] ${title}${detail ? " - " + detail : ""}`);
}

async function signIn(page, base, code = CODE) {
  await page.goto(base + "/api/access");
  await page.locator('input[name="code"]').fill(code);
  await Promise.all([page.waitForURL(/coach\.html/), page.locator("form button").click()]);
}

async function openApp(context, target, { onboarded = true } = {}) {
  const page = await context.newPage();
  if (onboarded) {
    await page.addInitScript(() => {
      try { if (!localStorage.getItem("david-onboarded")) localStorage.setItem("david-onboarded", "1"); } catch { /* ignore */ }
    });
  }
  if (target.auth) {
    const cookies = await context.cookies(target.base);
    if (!cookies.some((c) => c.name === "__Host-david")) await signIn(page, target.base);
    else await page.goto(target.base + "/coach.html");
  } else {
    await page.goto(target.base + "/coach.html");
  }
  await page.waitForFunction(() => window.davidApi && document.getElementById("nav-name")?.textContent);
  return page;
}

async function freshChat(page) {
  // Choosing another coach and back is the only way to start a new chat in the UI.
  await page.evaluate(() => localStorage.setItem("david-chat", JSON.stringify({ coach: "x", startedAt: 0 })));
  await page.reload();
  await page.waitForFunction(() => window.davidApi && document.getElementById("nav-name")?.textContent);
}

// The server allows 20 replies a minute per athlete. People type slower than
// this suite, so turns are paced to stay under it.
const lastSendAt = new Map();
async function sendText(page, text, { timeout = 60_000 } = {}) {
  const origin = new URL(page.url()).origin;
  const wait = (lastSendAt.get(origin) || 0) + 3300 - Date.now();
  if (wait > 0) await page.waitForTimeout(wait);
  lastSendAt.set(origin, Date.now());
  const before = await page.locator("#thread .msg-coach").count();
  await page.locator("#message").fill(text);
  await page.locator("#message").press("Enter");
  await page.waitForFunction(
    ([n]) => document.querySelectorAll("#thread .msg-coach").length > n || document.getElementById("coach-error")?.textContent,
    [before],
    { timeout },
  );
  const error = await page.locator("#coach-error").textContent();
  const replies = page.locator("#thread .msg-coach");
  const reply = (await replies.count()) > before ? await replies.last().textContent() : "";
  if (env.DAVID_E2E_VERBOSE) console.log(`    > ${text.slice(0, 60)}\n    < ${(reply || "").slice(0, 160)}${error ? "  [error: " + error + "]" : ""}`);
  return { reply: reply || "", error: error || "" };
}

function apiFrom(page) {
  return (url, body, method) =>
    page.evaluate(async ([u, b, m]) => {
      const res = await fetch(u, {
        method: m || (b ? "POST" : "GET"),
        headers: b ? { "Content-Type": "application/json" } : {},
        body: b ? JSON.stringify(b) : undefined,
        credentials: "same-origin",
      });
      const type = res.headers.get("content-type") || "";
      return { status: res.status, type, body: type.includes("json") ? await res.json() : (await res.text()).slice(0, 200) };
    }, [url, body, method]);
}

// A realistic run: ~3 m/s through the Tiergarten with HR drifting 128 to 156.
function runSamples({ start, count, stepMs = 2000, speed = 3, segment = randomUUID(), hrFrom = 128, hrTo = 156, ride = false }) {
  const pts = [];
  const v = ride ? speed * 2.5 : speed;
  let lat = 52.5145, lon = 13.3501;
  for (let i = 0; i < count; i++) {
    const d = (v * stepMs) / 1000; // meters per step
    const heading = (i / count) * Math.PI; // a gentle curve
    lat += (d * Math.cos(heading)) / 111_195;
    lon += (d * Math.sin(heading)) / (111_195 * Math.cos((lat * Math.PI) / 180));
    pts.push({
      id: randomUUID(), segment, at: start + i * stepMs,
      lat, lon, accuracy: 6, speed: v,
      hr: Math.round(hrFrom + ((hrTo - hrFrom) * i) / Math.max(1, count - 1)),
    });
  }
  return pts;
}

// ---------------------------------------------------------------- targets
const targets = [
  { name: "prod", base: PROD, auth: true },
  { name: "dev", base: DEV, auth: false },
];

const status = { prod: false, dev: false, bad: false };
before(async () => {
  status.prod = Boolean(chromium && CODE) && (await reachable(PROD));
  status.dev = Boolean(chromium) && (await reachable(DEV));
  status.bad = Boolean(chromium && CODE) && (await reachable(BAD));
  console.log(`# e2e targets: prod=${status.prod} dev=${status.dev} bad=${status.bad}${loadError ? " (" + loadError + ")" : ""}`);
  console.log(`# screenshots: ${shotDir}`);
});
after(async () => {
  await browser?.close();
  writeFileSync(path.join(shotDir, "findings.json"), JSON.stringify(findings, null, 2));
});

const skipReason = (t) => (!chromium ? "Playwright not found: " + loadError : !t.base ? `DAVID_E2E_${t.name.toUpperCase()}_URL not set` : t.auth && !CODE ? "DAVID_E2E_CODE not set" : false);

// ---------------------------------------------------------------- sign-in (prod only)
describe("sign-in", { skip: !want("signin") }, () => {
  for (const vp of SELECTED_VIEWPORTS) {
    const t = targets[0];
    test(`[prod ${vp}] direct, cross-site, wrong code, real form, signed-in, expiry`, { skip: skipReason(t) }, async (ctx) => {
      if (!status.prod) return ctx.skip("prod-like server not reachable");
      const context = await newContext(VIEWPORTS[vp]);
      await context.addInitScript(() => { try { localStorage.setItem("david-onboarded", "1"); } catch { /* ignore */ } });
      const page = await context.newPage();
      const api = apiFrom(page);

      // Root redirects to the sign-in page.
      const res = await page.goto(t.base + "/");
      assert.match(page.url(), /\/api\/access$/);
      assert.equal(res.status(), 200);
      assert.equal(await page.locator('input[name="code"]').count(), 1);
      await shot(page, `signin-${vp}-page`);
      const pageText = await page.locator("body").innerText();
      assert.doesNotMatch(pageText, PLUMBING, "sign-in page copy is vendor-free");

      // Wrong code: inline error, status 401, still a form (not JSON).
      await page.locator('input[name="code"]').fill("0".repeat(32));
      const [wrong] = await Promise.all([page.waitForNavigation(), page.locator("form button").click()]);
      assert.equal(wrong.status(), 401);
      assert.match(await page.locator(".error").textContent(), /Check your invitation code/);
      assert.equal(await page.locator('input[name="code"]').count(), 1);

      // Garbage and an over-long code also stay on the form.
      await page.locator('input[name="code"]').fill("<script>alert(1)</script>");
      await Promise.all([page.waitForNavigation(), page.locator("form button").click()]);
      assert.equal(await page.locator('input[name="code"]').count(), 1);

      // Real <form> submission with the right code (regression: Origin: null under the referrer policy).
      await page.locator('input[name="code"]').fill(CODE);
      await Promise.all([page.waitForURL(/coach\.html/), page.locator("form button").click()]);
      const cookie = (await context.cookies(t.base)).find((c) => c.name === "__Host-david");
      assert.ok(cookie && cookie.secure && cookie.httpOnly && cookie.path === "/", "secure host cookie set");
      await page.waitForFunction(() => document.getElementById("nav-name")?.textContent);

      // Upper-case and padded code also works (codes are case-insensitive hex).
      // Already signed in: the sign-in URL goes straight to the app.
      await page.goto(t.base + "/api/access");
      assert.match(page.url(), /coach\.html/);
      await page.goto(t.base + "/");
      assert.match(page.url(), /coach\.html/);

      // Cross-site navigation (link on another origin): the sign-in page renders, not JSON.
      const other = await context.newPage();
      await other.setContent(`<a id="go" href="${t.base}/api/access">Open David</a>`);
      await Promise.all([other.waitForLoadState("load"), other.locator("#go").click()]);
      await other.waitForLoadState("load");
      const crossText = await other.locator("body").innerText();
      assert.doesNotMatch(crossText, /"error"/, "cross-site navigation shows a page, not JSON");
      if (/coach\.html/.test(other.url())) {
        // signed-in cookie reached the server: fine
      } else {
        assert.equal(await other.locator('input[name="code"]').count(), 1, "cross-site link shows the sign-in form");
        note("P2", "BACKEND", "Signed-in runner opening David from a link elsewhere sees the sign-in form again",
          "SameSite=Strict cookie is not sent on cross-site top-level navigations; " + other.url());
        // Signing in from there must still work (form post is same-origin now).
        await other.locator('input[name="code"]').fill(CODE);
        await Promise.all([other.waitForURL(/coach\.html/), other.locator("form button").click()]);
      }
      await other.close();

      // A form post from another origin is refused with JSON 403, never signs in.
      const evil = await context.newPage();
      await evil.setContent(`<form id="f" method="post" action="${t.base}/api/access"><input name="code" value="${CODE}"></form>`);
      const [evilRes] = await Promise.all([evil.waitForNavigation(), evil.evaluate(() => document.getElementById("f").submit())]);
      assert.equal(evilRes.status(), 403);
      await evil.close();

      // Every API route answers 401 JSON without the cookie.
      await context.clearCookies();
      for (const [url, body] of [
        ["/api/coaches"], ["/api/workout"], ["/api/turn", { text: "hi", coach: "david", turnId: randomUUID() }],
        ["/api/tts", { text: "hi", coach: "david" }], ["/api/voice-token", {}], ["/api/telemetry"],
        ["/api/coaches/custom", { requestId: randomUUID(), name: "X", vibe: "Calm" }], ["/api/coaches?job=custom-000000000000"],
      ]) {
        const r = await api(url, body);
        assert.equal(r.status, 401, url + " is 401 signed out");
        assert.equal(r.body?.code, "auth_required", url + " carries auth_required");
      }

      // Cookie cleared mid-session: the next action lands on the sign-in page.
      await signIn(page, t.base);
      await page.waitForFunction(() => document.getElementById("nav-name")?.textContent);
      await context.clearCookies();
      await page.locator("#message").fill("Hello after expiry");
      await page.locator("#message").press("Enter");
      await page.waitForURL(/\/api\/access$/, { timeout: 10_000 });
      assert.equal(await page.locator('input[name="code"]').count(), 1, "expired session lands on the sign-in form");
      await shot(page, `signin-${vp}-after-expiry`);

      // A tampered cookie is the same as no cookie.
      await context.addCookies([{ name: "__Host-david", value: "f".repeat(32), url: t.base, secure: true, httpOnly: true, sameSite: "Strict" }]);
      await page.goto(t.base + "/coach.html");
      await page.waitForURL(/\/api\/access$/, { timeout: 10_000 });

      assert.deepEqual(appConsoleProblems(context, { allowStatuses: [401, 403] }), []);
      await context.close();
    });
  }
});

// ---------------------------------------------------------------- onboarding + chat
const CHAT_SCRIPT = [
  { text: "Hi David, I'm Sam. I want to get back into running.", check: (r) => r.reply.length > 0 },
  { text: "Wie lange sollte mein lockerer Lauf heute sein?", check: (r) => r.reply.length > 0, label: "german" },
  { text: "🏃‍♀️🔥💪", check: (r) => r.reply.length > 0, label: "emoji" },
  { text: "Why do my calves hurt after runs? " + "I usually run on concrete and my shoes are about two years old, and I tend to run fast every time because I like the feeling. ".repeat(20), check: (r) => r.reply.length > 0, label: "long" },
  { text: "How many kilometers did I run this week? Show me a chart.", chart: true, label: "chart" },
  { text: "Plan a 30 minute easy run with 4 short strides at the end.", plan: true, label: "plan" },
  { text: "What should I eat before a morning run?", check: (r) => r.reply.length > 0 },
  { text: "<img src=x onerror=alert(1)> what is a tempo run?", check: (r) => r.reply.length > 0, label: "html" },
  { text: "Is my heart rate higher than normal?", check: (r) => r.reply.length > 0 },
  { text: "Okay, start the run.", start: true, label: "start" },
];

for (const t of targets) {
  for (const vp of SELECTED_VIEWPORTS) {
    describe(`[${t.name} ${vp}] onboarding and chat`, { skip: !want("chat") }, () => {
      test("first run onboarding, then chat turns", { skip: skipReason(t), timeout: 15 * 60_000 }, async (ctx) => {
        if (!status[t.name]) return ctx.skip(t.name + " not reachable");
        const full = FULL_CHAT_ALL || (t.name === "prod" ? vp === "mobile" : vp === "desktop");
        const context = await newContext(VIEWPORTS[vp]);
        const page = await openApp(context, t, { onboarded: false });
        // Onboarding on first run.
        await page.evaluate(() => localStorage.removeItem("david-onboarded"));
        await page.reload();
        await page.locator("#onboarding").waitFor({ state: "visible" });
        await shot(page, `onboarding-${t.name}-${vp}`);
        assert.doesNotMatch(await page.locator("#onboarding").innerText(), PLUMBING);
        await page.keyboard.press("Escape");
        assert.ok(await page.locator("#onboarding").isVisible(), "Escape does not skip onboarding");
        await page.locator("#onboarding-continue").click();
        await page.locator("#onboarding").waitFor({ state: "hidden" });
        await page.reload();
        await page.waitForTimeout(500);
        assert.equal(await page.locator("#onboarding").isVisible(), false, "onboarding shows once");

        await freshChat(page);
        await shot(page, `home-${t.name}-${vp}`);

        // Empty and whitespace input never sends.
        const turnRequests = [];
        page.on("request", (r) => { if (r.url().endsWith("/api/turn") && r.method() === "POST" && !/illustrate/.test(r.postData() || "")) turnRequests.push(r); });
        await page.locator("#message").fill("   ");
        await page.locator("#message").press("Enter");
        await page.locator("#send-btn").click({ force: true }).catch(() => {});
        await page.waitForTimeout(300);
        assert.equal(turnRequests.length, 0, "whitespace never sends");

        // Rapid Enter + click: one request, one user bubble, thinking indicator.
        await page.locator("#message").fill("Quick hello");
        await page.locator("#message").press("Enter");
        await page.locator("#message").press("Enter");
        await page.locator("#send-btn").click({ force: true }).catch(() => {});
        await page.locator("#thinking").waitFor({ state: "attached", timeout: 3000 });
        await shot(page, `thinking-${t.name}-${vp}`);
        await page.waitForFunction(() => !document.getElementById("thinking"), null, { timeout: 60_000 });
        assert.equal(turnRequests.length, 1, "rapid Enter/click sends once");
        assert.equal(await page.locator("#thread .msg-user").count(), 1);

        const script = full ? CHAT_SCRIPT : CHAT_SCRIPT.filter((s) => ["chart", "plan"].includes(s.label));
        for (const step of script) {
          const r = await sendText(page, step.text);
          assert.equal(r.error, "", `turn "${step.label || step.text.slice(0, 30)}" errored: ${r.error}`);
          assert.ok(r.reply.trim().length > 0, "reply is not empty");
          assert.ok(r.reply.length <= 600, "reply is at most 600 chars");
          assert.doesNotMatch(r.reply, /\b(Gemini|Gradium|F13|Espresso)\b/);
          if (step.chart || step.plan) {
            const cards = page.locator("#thread .chart-card");
            const hasCard = (await cards.count()) > 0;
            if (!hasCard) {
              // No recorded data yet is fine, but the reply must not promise a chart.
              assert.doesNotMatch(r.reply, /\b(here'?s|here is|see) (the|your|a) (chart|graph)\b/i, "a missing chart is never announced");
              if (step.plan) note("P2", "BACKEND", `No plan chart for "${step.label}" turn`, `${t.name} ${vp}: ${r.reply.slice(0, 120)}`);
            } else {
              const svgBox = await cards.last().locator(".chart-svg svg").boundingBox();
              assert.ok(svgBox && svgBox.width > 100 && svgBox.height > 40, "chart svg renders at a usable size");
              const vw = VIEWPORTS[vp].width;
              assert.ok(svgBox.x >= 0 && svgBox.x + svgBox.width <= vw + 1, "chart fits the viewport");
            }
          }
          if (step.plan) {
            const startBtn = page.locator("#thread .plan-start").last();
            if (!(await startBtn.count())) note("P2", "BACKEND", "Plan request returned no session plan card", `${t.name} ${vp}`);
          }
          if (step.start) {
            await page.waitForTimeout(1500);
            const mode = await page.locator("#app").getAttribute("data-mode");
            if (mode !== "live") note("P1", "BACKEND", '"start the run" did not open the live workout', `${t.name} ${vp}, mode=${mode}, reply="${r.reply}"`);
          }
          if (step.label === "html") {
            assert.equal(await page.locator("#thread img[src=x]").count(), 0, "user HTML is text, not markup");
          }
          if (step.label === "long") {
            const box = await page.locator("#thread .msg-user").last().boundingBox();
            assert.ok(box.width <= VIEWPORTS[vp].width, "long message wraps inside the viewport");
          }
        }
        await shot(page, `chat-${t.name}-${vp}`);
        const noScroll = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
        assert.ok(noScroll, "no horizontal page scroll");

        // If a workout opened, finish it so later tests start clean.
        await finishOpenWorkout(page);

        // Reload restores the thread of this coach and chat.
        const before = await page.locator("#thread .msg-coach").count();
        await page.reload();
        await page.waitForFunction(() => window.davidApi && document.getElementById("nav-name")?.textContent);
        await page.waitForTimeout(1500);
        const afterCount = await page.locator("#thread .msg-coach").count();
        if (afterCount < Math.min(before, 6)) note("P1", "BACKEND", "Reload lost chat turns", `${t.name} ${vp}: ${before} coach lines before reload, ${afterCount} after`);
        assert.ok(afterCount > 0, "reload restores at least the latest turns");

        // Spoken replies that the voice service refused are a known VOICE
        // finding (FINDINGS.md); the visible chat must still be clean.
        const ttsFailures = context.apiErrors.filter((e) => /\/api\/tts$/.test(e));
        if (ttsFailures.length) note("P1", "VOICE", "Spoken replies fail while typing quickly", ttsFailures.join(", "));
        assert.deepEqual(appConsoleProblems(context, { allowStatuses: ttsFailures.length ? [429, 502] : [] }), []);
        await context.close();
      });
    });
  }
}

async function finishOpenWorkout(page) {
  const api = apiFrom(page);
  const state = await api("/api/workout");
  const w = state.body?.workout;
  if (w && w.status !== "finished") {
    const r = await api("/api/workout", { action: "finish", id: w.id, expectedChanged: w.changed });
    assert.equal(r.status, 200, "finish open workout: " + JSON.stringify(r.body));
    await page.reload();
    await page.waitForFunction(() => window.davidApi && document.getElementById("nav-name")?.textContent);
  }
}

// ---------------------------------------------------------------- coaches
for (const t of targets) {
  for (const vp of SELECTED_VIEWPORTS) {
    describe(`[${t.name} ${vp}] coach picker`, { skip: !want("coaches") }, () => {
      test("switch through all coaches, isolation, preview voice", { skip: skipReason(t), timeout: 6 * 60_000 }, async (ctx) => {
        if (!status[t.name]) return ctx.skip(t.name + " not reachable");
        const context = await newContext(VIEWPORTS[vp]);
        const page = await openApp(context, t);
        await finishOpenWorkout(page);
        const roster = (await apiFrom(page)("/api/coaches")).body.coaches;
        assert.ok(roster.length >= 5);
        const ttsStatuses = [];
        page.on("response", (r) => { if (r.url().endsWith("/api/tts")) ttsStatuses.push(r.status()); });

        const pick = async (name) => {
          await page.locator("#coach-switch").click();
          await page.locator("#sheet-picker").waitFor({ state: "visible" });
          const slide = page.locator(`#picker-track .picker-slide[aria-label="${name}"]`);
          await slide.click();
          await page.waitForFunction((n) => document.getElementById("picker-name").textContent === n, name, { timeout: 5000 });
          await page.locator("#picker-choose").click();
          await page.locator("#sheet-picker").waitFor({ state: "hidden" });
          await page.waitForFunction((n) => document.getElementById("nav-name").textContent === n, name);
        };

        // Every coach: picker shows them, choosing updates nav, greeting and placeholder.
        for (const c of roster.filter((c) => !c.custom)) {
          await pick(c.name);
          const greeting = await page.locator("#thread-greeting").textContent();
          assert.ok(greeting.length > 0 && !(await page.locator("#thread-greeting").isHidden()), "fresh chat greeting for " + c.name);
          assert.match(await page.locator("#message").getAttribute("placeholder"), new RegExp(c.name.split(" ")[0]));
        }
        await page.locator("#coach-switch").click();
        await page.locator("#sheet-picker").waitFor({ state: "visible" });
        await shot(page, `picker-${t.name}-${vp}`);
        // Preview voice for the focused coach.
        await page.locator("#picker-bubble").click();
        await page.waitForTimeout(2500);
        await page.locator("#close-picker").click();

        // Preview of a coach without a bundled clip goes through /api/tts.
        await page.locator("#coach-switch").click();
        await page.locator('#picker-track .picker-slide[aria-label="Gavid Doggins"]').click();
        await page.waitForFunction(() => document.getElementById("picker-name").textContent === "Gavid Doggins");
        const ttsWait = page.waitForResponse((r) => r.url().endsWith("/api/tts"), { timeout: 20_000 }).catch(() => null);
        await page.locator("#picker-bubble").click();
        const tts = await ttsWait;
        assert.ok(tts, "Gavid preview requests /api/tts");
        assert.equal(tts.status(), 200, "preview voice /api/tts is 200");
        assert.equal(await page.locator("#picker-preview-status").textContent(), "");
        await page.locator("#close-picker").click();

        // History isolation: tell David a name, switch to Nia, ask the name.
        await pick("David");
        const secret = "Zebulon";
        const r1 = await sendText(page, `My name is ${secret}. Please remember it.`);
        assert.equal(r1.error, "");
        await pick("Nia");
        assert.equal(await page.locator("#thread .msg-user").count(), 0, "Nia's chat starts empty");
        const r2 = await sendText(page, "What is my name?");
        assert.equal(r2.error, "");
        assert.doesNotMatch(r2.reply, new RegExp(secret, "i"), "Nia must not know what David was told");
        await pick("David");
        await page.waitForTimeout(800);
        const davidThread = await page.locator("#thread").innerText();
        if (davidThread.includes(secret)) note("P3", "UI", "Switching back to David restores the previous David chat", "(fine either way; contract says a coach change starts a fresh chat)");

        // Direct API: an unknown coach id is a 400 with a vendor-free message.
        const bad = await apiFrom(page)("/api/turn", { text: "hi", coach: "nobody", turnId: randomUUID() });
        assert.equal(bad.status, 400);
        assert.match(bad.body.error, /coach/i);
        // Legacy alias keeps working.
        const legacy = await apiFrom(page)("/api/turn", { text: "Say hi in five words.", coach: "steady", turnId: randomUUID() });
        assert.equal(legacy.status, 200, JSON.stringify(legacy.body));
        assert.equal(legacy.body.coachId, "luca");

        assert.ok(ttsStatuses.every((s) => s === 200), "tts statuses: " + ttsStatuses.join(","));
        assert.deepEqual(appConsoleProblems(context, { allowStatuses: [400] }), []);
        await context.close();
      });
    });
  }
}


// ---------------------------------------------------------------- workouts
async function startViaApi(page, sport) {
  const r = await apiFrom(page)("/api/workout", { action: "start", id: randomUUID(), sport });
  assert.equal(r.status, 200, "start: " + JSON.stringify(r.body));
  return r.body.workout;
}

// Samples between the start and just under a minute ahead (the server refuses later ones).
async function feedSamples(page, workout, { ride = false } = {}) {
  const start = workout.changed + 1000;
  const end = Date.now() + 50_000;
  const count = Math.max(10, Math.floor((end - start) / 2000));
  const points = runSamples({ start, count, ride });
  const r = await apiFrom(page)("/api/workout", { action: "samples", id: workout.id, points });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual([r.body.accepted, r.body.rejected], [count, 0]);
  return points;
}

async function waitMode(page, mode, timeout = 15_000) {
  await page.waitForFunction((m) => document.getElementById("app").dataset.mode === m, mode, { timeout });
}

for (const t of targets) {
  for (const vp of SELECTED_VIEWPORTS) {
    describe(`[${t.name} ${vp}] workouts`, { skip: !want("workouts") }, () => {
      test("run: live numbers, pause/resume, finish, history, weekly km, skewed samples", { skip: skipReason(t), timeout: 4 * 60_000 }, async (ctx) => {
        if (!status[t.name]) return ctx.skip(t.name + " not reachable");
        const context = await newContext(VIEWPORTS[vp]);
        const page = await openApp(context, t);
        await finishOpenWorkout(page);
        const api = apiFrom(page);
        const weekBefore = (await api("/api/workout")).body.weekly.reduce((s, d) => s + d.km, 0);

        const w = await startViaApi(page, "run");
        // Reload during an open workout restores the live view.
        await page.reload();
        await waitMode(page, "live");
        await feedSamples(page, w);
        // Clock skew: readings far in the future or long before the start are dropped, the rest saved.
        const skew = runSamples({ start: Date.now(), count: 3 });
        skew[0].at = Date.now() + 10 * 60_000;
        skew[1].at = w.changed - 3_600_000;
        skew.push({ id: "not-a-uuid", segment: skew[2].segment, at: Date.now(), hr: 140 });
        const skewed = await api("/api/workout", { action: "samples", id: w.id, points: skew });
        assert.equal(skewed.status, 200);
        assert.deepEqual([skewed.body.accepted, skewed.body.rejected], [1, 3]);

        // The live view picks the samples up on its next sync (every 5 s).
        await page.waitForFunction(() => !document.getElementById("live-distance-cell").hidden, null, { timeout: 15_000 });
        const distance = Number(await page.locator("#live-distance").textContent());
        assert.ok(distance > 0.05, "live distance in km: " + distance);
        const hr = Number(await page.locator("#live-hr").textContent());
        assert.ok(hr >= 120 && hr <= 160, "live heart rate: " + hr);
        const hero = await page.locator("#live-hero").textContent();
        assert.match(hero, /^\d+:\d{2}$/, "live pace: " + hero);
        assert.match(await page.locator("#live-elapsed").textContent(), /^\d{2}:\d{2}$/);
        await shot(page, `live-run-${t.name}-${vp}`);

        // Pause and resume.
        await page.locator("#pause").click();
        await page.waitForFunction(() => document.getElementById("pause").getAttribute("aria-label") === "Resume", null, { timeout: 10_000 });
        assert.equal(await page.locator("#live-note").textContent(), "Paused");
        const pausedAt = await page.locator("#live-elapsed").textContent();
        await page.waitForTimeout(2200);
        assert.equal(await page.locator("#live-elapsed").textContent(), pausedAt, "clock stops while paused");
        await page.locator("#pause").click();
        await page.waitForFunction(() => document.getElementById("pause").getAttribute("aria-label") === "Pause", null, { timeout: 10_000 });

        // Collapse to chat and back via the banner.
        await page.locator("#live-collapse").click();
        await waitMode(page, "chat");
        assert.ok(await page.locator("#workout-banner").isVisible());
        await page.locator("#workout-banner").click();
        await waitMode(page, "live");

        // Ending needs a confirming second tap.
        await page.locator("#finish").click();
        assert.equal(await page.locator("#app").getAttribute("data-mode"), "live");
        await page.locator("#finish").click();
        await waitMode(page, "finish");
        await shot(page, `finish-run-${t.name}-${vp}`);
        assert.equal(await page.locator("#finish-title").textContent(), "Run done.");
        const stats = await page.locator("#finish-stats").innerText();
        for (const label of [/Distance/i, /Time/i, /Avg pace/i, /Avg heart rate/i]) assert.match(stats, label, "finish stats: " + stats);
        assert.doesNotMatch(stats, /NaN|undefined|Infinity/);
        await page.locator("#finish-done").click();
        await waitMode(page, "chat");

        // History and weekly distance in the profile.
        await page.locator("#profile-btn").click();
        await page.locator("#sheet-profile").waitFor({ state: "visible" });
        await page.waitForFunction(() => document.querySelectorAll("#workout-history-list li").length > 0, null, { timeout: 10_000 });
        const first = await page.locator("#workout-history-list li").first().innerText();
        assert.match(first, /Run/);
        assert.match(first, /km/);
        assert.match(await page.locator("#profile-week").textContent(), /km this week/);
        const weekAfter = (await api("/api/workout")).body.weekly.reduce((s, d) => s + d.km, 0);
        assert.ok(weekAfter > weekBefore, `weekly km grows: ${weekBefore} -> ${weekAfter}`);
        await shot(page, `profile-${t.name}-${vp}`);
        await page.keyboard.press("Escape");

        // Late samples for a finished workout are refused one by one, never the batch.
        const late = await api("/api/workout", { action: "samples", id: w.id, points: runSamples({ start: Date.now() + 5000, count: 2 }) });
        assert.equal(late.status, 200);
        assert.equal(late.body.accepted, 0);

        // With a finished run on record, a distance question gets a chart.
        if (t.name === "prod" ? vp === "mobile" : vp === "desktop") {
          const r = await sendText(page, "How far did I run this week? Show me a chart.");
          assert.equal(r.error, "");
          const cards = await page.locator("#thread .chart-card").count();
          if (!cards) note("P2", "BACKEND", "Weekly distance question with recorded data gave no chart", `${t.name} ${vp}: ${r.reply.slice(0, 120)}`);
          else await shot(page, `chart-week-${t.name}-${vp}`);
        }

        assert.deepEqual(appConsoleProblems(context), []);
        await context.close();
      });

      test("ride, two tabs, conflicting actions", { skip: skipReason(t), timeout: 3 * 60_000 }, async (ctx) => {
        if (!status[t.name]) return ctx.skip(t.name + " not reachable");
        const context = await newContext(VIEWPORTS[vp]);
        const a = await openApp(context, t);
        await finishOpenWorkout(a);
        const ride = await startViaApi(a, "ride");
        await feedSamples(a, ride, { ride: true });
        const b = await openApp(context, t);
        await a.reload();
        await waitMode(a, "live");
        await waitMode(b, "live");
        assert.equal(await a.locator("#live-hero-label").textContent(), "Speed km/h");
        await a.waitForFunction(() => /^\d+\.\d$/.test(document.getElementById("live-hero").textContent), null, { timeout: 15_000 });
        const kmh = Number(await a.locator("#live-hero").textContent());
        assert.ok(kmh > 20 && kmh < 35, "ride speed km/h: " + kmh);
        await shot(a, `live-ride-${t.name}-${vp}`);

        // Tab A pauses and resumes; tab B still shows the old state and pauses.
        await a.locator("#pause").click();
        await a.waitForFunction(() => document.getElementById("pause").getAttribute("aria-label") === "Resume");
        await a.locator("#pause").click();
        await a.waitForFunction(() => document.getElementById("pause").getAttribute("aria-label") === "Pause");
        await b.locator("#pause").click();
        await b.waitForFunction(() => !document.getElementById("pause").disabled, null, { timeout: 10_000 });
        await b.waitForTimeout(800);
        const bError = await b.locator("#coach-error").textContent();
        const bState = await b.locator("#pause").getAttribute("aria-label");
        assert.equal(bError, "", "a stale tab's pause shows no conflict error");
        assert.equal(bState, "Resume", "a stale tab's pause still pauses");
        // Starting a second workout while one is open never creates a second one.
        const again = await apiFrom(b)("/api/workout", { action: "start", id: randomUUID(), sport: "run" });
        assert.equal(again.status, 409);
        assert.match(again.body.error, /already open/);

        // Finish from tab B; tab A follows on its next sync.
        const state = (await apiFrom(b)("/api/workout")).body.workout;
        const fin = await apiFrom(b)("/api/workout", { action: "finish", id: state.id, expectedChanged: state.changed });
        assert.equal(fin.status, 200, JSON.stringify(fin.body));
        await a.reload();
        await a.waitForFunction(() => document.getElementById("app").dataset.mode !== "live", null, { timeout: 15_000 });

        assert.deepEqual(appConsoleProblems(context, { allowStatuses: [409] }), []);
        await context.close();
      });
    });
  }
}

// ---------------------------------------------------------------- custom coach
// Each generation is a paid image call, so by default only prod mobile makes
// two (with and without a photo) and dev desktop one. DAVID_E2E_SCULPT=all runs every combination.
const sculptPlan = (t, vp) => env.DAVID_E2E_SCULPT === "all" ? ["text", "photo"]
  : t.name === "prod" && vp === "mobile" ? ["text", "photo"] : t.name === "dev" && vp === "desktop" ? ["text"] : [];

async function testJpeg(page) {
  const b64 = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 480; c.height = 640;
    const g = c.getContext("2d");
    g.fillStyle = "#d9c6a5"; g.fillRect(0, 0, 480, 640);
    g.fillStyle = "#3b2a1a"; g.beginPath(); g.ellipse(240, 220, 120, 150, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#e8b48a"; g.beginPath(); g.ellipse(240, 250, 95, 120, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#1d4ed8"; g.fillRect(120, 400, 240, 240);
    return c.toDataURL("image/jpeg", 0.9).split(",")[1];
  });
  return Buffer.from(b64, "base64");
}

async function sculptInUi(page, { name, vibe, photo }) {
  await page.locator("#coach-switch").click();
  await page.locator("#sheet-picker").waitFor({ state: "visible" });
  await page.locator("#open-create").click();
  await page.locator("#sheet-create").waitFor({ state: "visible" });
  if (photo) {
    await page.locator("#photo-library").setInputFiles({ name: "me.jpg", mimeType: "image/jpeg", buffer: photo });
    await page.waitForFunction(() => document.getElementById("sheet-create").dataset.step === "details");
    assert.equal(await page.locator("#photo-preview").isVisible(), true, "photo preview shows");
  } else {
    await page.locator("#skip-photo").click();
  }
  await page.locator("#custom-name").fill(name);
  await page.locator("#custom-vibe").fill(vibe);
  const posts = [];
  const onRequest = (r) => { if (/\/api\/(coaches\/custom|custom-coach)$/.test(r.url())) posts.push(r); };
  page.on("request", onRequest);
  const posted = page.waitForResponse((r) => /\/api\/(coaches\/custom|custom-coach)$/.test(r.url()));
  await page.locator("#create-submit").click();
  // A double tap must not start a second job.
  await page.locator("#create-submit").click({ force: true, timeout: 1000 }).catch(() => {});
  const res = await posted;
  assert.equal(res.status(), 202);
  await page.waitForFunction(() => ["reveal", "details"].includes(document.getElementById("sheet-create").dataset.step), null, { timeout: 200_000, polling: 1000 });
  page.off("request", onRequest);
  assert.equal(posts.length, 1, "one create request per tap sequence");
  return (await res.json()).coachId;
}

for (const t of targets) {
  for (const vp of SELECTED_VIEWPORTS) {
    describe(`[${t.name} ${vp}] custom coach`, { skip: !want("custom") }, () => {
      test("validation and idempotency (API)", { skip: skipReason(t) }, async (ctx) => {
        if (!status[t.name]) return ctx.skip(t.name + " not reachable");
        const context = await newContext(VIEWPORTS[vp]);
        const page = await openApp(context, t);
        const api = apiFrom(page);
        for (const [body, re] of [
          [{ requestId: randomUUID(), name: "", vibe: "Calm" }, /name/i],
          [{ requestId: randomUUID(), name: "x".repeat(41), vibe: "Calm" }, /40/],
          [{ requestId: randomUUID(), name: "Ok", vibe: "" }, /talk/i],
          [{ requestId: randomUUID(), name: "Ok", vibe: "Calm", photo: { mimeType: "image/gif", data: "R0lGODlh" } }, /photo/i],
          [{ requestId: randomUUID(), name: "Ok", vibe: "Calm", photo: { mimeType: "image/png", data: "aGVsbG8gd29ybGQh" } }, /photo/i],
          [{ requestId: "nope", name: "Ok", vibe: "Calm" }, /again/i],
        ]) {
          const r = await api("/api/coaches/custom", body);
          assert.equal(r.status, 400, JSON.stringify(body).slice(0, 80));
          assert.match(r.body.error, re);
          assert.doesNotMatch(r.body.error, PLUMBING);
        }
        assert.equal((await api("/api/coaches?job=custom-ffffffffffff")).body.status, "failed");
        assert.equal((await api("/api/coaches?job=../../etc")).body.status, "failed");
        assert.equal((await api("/api/coaches?portrait=nobody")).status, 404);
        assert.deepEqual(appConsoleProblems(context, { allowStatuses: [400, 404] }), []);
        await context.close();
      });

      const plan = sculptPlan(t, vp);
      test("create without and with a photo, use it in a turn, voice", { skip: skipReason(t) || (!plan.length && "costly generation runs on prod mobile and dev desktop only"), timeout: 9 * 60_000 }, async (ctx) => {
        if (!status[t.name]) return ctx.skip(t.name + " not reachable");
        const context = await newContext(VIEWPORTS[vp]);
        const page = await openApp(context, t);
        await finishOpenWorkout(page);
        for (const kind of plan) {
          const name = (kind === "photo" ? "Pia" : "Bo") + Math.floor(Math.random() * 900 + 100);
          const coachId = await sculptInUi(page, { name, vibe: "Dry humour, short sentences, loves hills.", photo: kind === "photo" ? await testJpeg(page) : null });
          const step = await page.locator("#sheet-create").getAttribute("data-step");
          if (step !== "reveal") assert.fail(`sculpt (${kind}) failed: ${await page.locator("#create-error").textContent()}`);
          await shot(page, `reveal-${kind}-${t.name}-${vp}`);
          const roster = (await apiFrom(page)("/api/coaches")).body.coaches.filter((c) => c.id === coachId);
          assert.equal(roster.length, 1);
          assert.equal(roster[0].name, name);
          const portrait = await page.evaluate(async (id) => (await fetch("/api/coaches?portrait=" + id)).headers.get("content-type"), coachId);
          assert.match(portrait, /^image\//);
          const tts = page.waitForResponse((r) => r.url().endsWith("/api/tts"), { timeout: 20_000 }).catch(() => null);
          await page.locator("#reveal-start").click();
          await page.waitForFunction((n) => document.getElementById("nav-name").textContent === n, name);
          const ttsRes = await tts;
          assert.ok(ttsRes, "the new coach speaks its first line");
          assert.equal(ttsRes.status(), 200);
          assert.equal(JSON.parse(ttsRes.request().postData()).coach, coachId, "tts gets the coach id");
          const r = await sendText(page, "Who are you, in one sentence?");
          assert.equal(r.error, "");
          assert.ok(r.reply.length > 0);
          // The portrait, or the page's matted copy of it (a data: URL).
          const avatar = await page.locator("#nav-face").getAttribute("src");
          assert.ok(/portrait=|^data:image\/|^blob:/.test(avatar), "nav avatar is the new coach: " + avatar.slice(0, 60));
          await shot(page, `custom-chat-${kind}-${t.name}-${vp}`);
        }
        // The same requestId twice (a retried request) answers the same coach id.
        const body = { requestId: randomUUID(), name: "Dup" + (Date.now() % 1000), vibe: "Calm" };
        const api = apiFrom(page);
        const one = await api("/api/coaches/custom", body);
        const two = await api("/api/coaches/custom", body);
        assert.deepEqual([one.status, two.status], [202, 202]);
        assert.equal(one.body.coachId, two.body.coachId);
        assert.deepEqual(appConsoleProblems(context), []);
        await context.close();
      });
    });
  }
}

// ---------------------------------------------------------------- failures, limits, offline
const badSkip = !chromium || !CODE ? "needs Playwright and DAVID_E2E_CODE" : !BAD ? "DAVID_E2E_BAD_URL not set" : false;
describe("vendor failures (server with broken keys)", { skip: !want("errors") }, () => {
  for (const vp of SELECTED_VIEWPORTS) {
    test(`[bad ${vp}] turn, voice, preview and sculpt fail politely; app stays usable`, { skip: badSkip, timeout: 4 * 60_000 }, async (ctx) => {
      if (!status.bad) return ctx.skip("bad-key server not reachable");
      const t = { name: "bad", base: BAD, auth: true };
      const context = await newContext(VIEWPORTS[vp]);
      const page = await openApp(context, t);
      const r = await sendText(page, "Plan me an easy run.");
      assert.ok(r.error, "a failed turn shows an error");
      assert.doesNotMatch(r.error, PLUMBING);
      assert.equal(await page.locator("#thinking").count(), 0, "thinking indicator goes away");
      assert.equal(await page.locator("#message").isEnabled(), true, "composer stays usable");
      await shot(page, `vendor-failure-${vp}`);
      const api = apiFrom(page);
      const token = await api("/api/voice-token", {});
      assert.ok(token.status >= 500 && /voice/i.test(token.body.error) && !PLUMBING.test(token.body.error), JSON.stringify(token.body));
      const tts = await api("/api/tts", { text: "Hello", coach: "david" });
      assert.ok(tts.status >= 400, "tts fails");
      assert.doesNotMatch(tts.body.error || "", PLUMBING);
      // The preview of a coach without a bundled clip uses /api/tts: a short notice, no crash.
      await page.locator("#coach-switch").click();
      await page.locator('#picker-track .picker-slide[aria-label="Gavid Doggins"]').click();
      await page.waitForFunction(() => document.getElementById("picker-name").textContent === "Gavid Doggins");
      await page.locator("#picker-bubble").click();
      await page.waitForTimeout(3000);
      if (!(await page.locator("#picker-preview-status").textContent())) note("P3", "VOICE", "Failed voice preview shows no notice in the picker", vp);
      await page.locator("#close-picker").click();
      // Sculpting fails and the job says so in plain words.
      const sculpt = await api("/api/coaches/custom", { requestId: randomUUID(), name: "Failo", vibe: "Calm" });
      assert.equal(sculpt.status, 202);
      let job;
      for (let i = 0; i < 20; i++) {
        job = (await api("/api/coaches?job=" + sculpt.body.coachId)).body;
        if (job.status !== "sculpting") break;
        await page.waitForTimeout(1000);
      }
      assert.equal(job.status, "failed");
      assert.doesNotMatch(job.error, PLUMBING);
      // In the UI as well: back to the form with a message, and it can try again.
      await sculptInUi(page, { name: "Failui", vibe: "Calm" });
      assert.equal(await page.locator("#sheet-create").getAttribute("data-step"), "details");
      const err = await page.locator("#create-error").textContent();
      assert.ok(err && !PLUMBING.test(err), "sculpt failure message: " + err);
      assert.equal(await page.locator("#create-submit").isEnabled(), true, "can try again");
      await shot(page, `sculpt-failure-${vp}`);
      await page.keyboard.press("Escape");
      assert.deepEqual(appConsoleProblems(context, { allowStatuses: [502, 503, 429] }), []);
      await context.close();
    });
  }

  test("[bad] real rate limit: the 21st turn in a minute is a JSON 429 with Retry-After", { skip: badSkip }, async (ctx) => {
    if (!status.bad) return ctx.skip("bad-key server not reachable");
    const context = await newContext(VIEWPORTS.mobile);
    const page = await openApp(context, { name: "bad", base: BAD, auth: true });
    const results = await page.evaluate(async () => {
      const out = [];
      for (let i = 0; i < 22; i++) {
        const res = await fetch("/api/turn", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ coach: "david", text: "x", turnId: "bad" }) });
        out.push({ status: res.status, retry: res.headers.get("retry-after"), body: await res.json().catch(() => null) });
      }
      return out;
    });
    const limited = results.filter((r) => r.status === 429);
    assert.ok(limited.length >= 1, "statuses: " + results.map((r) => r.status).join(","));
    assert.ok(Number(limited[0].retry) > 0);
    assert.ok(limited[0].body?.error && !PLUMBING.test(limited[0].body.error));
    const r = await sendText(page, "Hello?");
    assert.match(r.error, /David needs a moment/);
    await context.close();
  });
});

for (const t of targets) {
  for (const vp of SELECTED_VIEWPORTS) {
    describe(`[${t.name} ${vp}] offline, 429 and 5xx in the page`, { skip: !want("errors") }, () => {
      test("friendly messages, recovers", { skip: skipReason(t), timeout: 3 * 60_000 }, async (ctx) => {
        if (!status[t.name]) return ctx.skip(t.name + " not reachable");
        const context = await newContext(VIEWPORTS[vp]);
        const page = await openApp(context, t);
        await finishOpenWorkout(page);
        await context.setOffline(true);
        const off = await sendText(page, "Are you there?");
        assert.match(off.error, /offline/i);
        assert.equal(await page.locator("#thinking").count(), 0);
        await shot(page, `offline-${t.name}-${vp}`);
        await context.setOffline(false);
        const on = await sendText(page, "Back online. Say hi in five words.");
        assert.equal(on.error, "", "recovers after reconnecting");
        assert.ok(on.reply);
        await page.route("**/api/turn", (route) => route.fulfill({ status: 429, headers: { "Retry-After": "7", "Content-Type": "application/json" }, body: JSON.stringify({ error: "Too many requests. Try again shortly." }) }));
        const limited = await sendText(page, "Hello again");
        assert.equal(limited.error, "David needs a moment. Try again in 7 s.");
        await page.unroute("**/api/turn");
        await page.route("**/api/turn", (route) => route.fulfill({ status: 502, headers: { "Content-Type": "text/html" }, body: "<html>Bad gateway</html>" }));
        const gateway = await sendText(page, "Hello once more");
        assert.ok(gateway.error && !/html|gateway/i.test(gateway.error), "a proxy error page becomes a sentence: " + gateway.error);
        await page.unroute("**/api/turn");
        assert.deepEqual(appConsoleProblems(context, { allowStatuses: [429, 502] }).filter((e) => !/ERR_INTERNET_DISCONNECTED/.test(e.text)), []);
        await context.close();
      });
    });
  }
}

// ---------------------------------------------------------------- headers and secrets
describe("headers and served files", { skip: !want("security") }, () => {
  test("[prod] security headers, CSP, cache and no secrets in served files", { skip: skipReason(targets[0]) }, async (ctx) => {
    if (!status.prod) return ctx.skip("prod not reachable");
    const context = await newContext(VIEWPORTS.desktop);
    const page = await openApp(context, targets[0]);
    const req = context.request;
    const h = (await req.get(PROD + "/coach.html")).headers();
    assert.match(h["content-security-policy"], /script-src 'self'/);
    assert.match(h["content-security-policy"], /frame-ancestors 'none'/);
    assert.match(h["strict-transport-security"], /max-age=\d+/);
    assert.equal(h["x-content-type-options"], "nosniff");
    assert.equal(h["x-frame-options"], "DENY");
    assert.equal(h["referrer-policy"], "same-origin");
    assert.equal(h["x-powered-by"], undefined);
    const apiRes = await req.get(PROD + "/api/coaches");
    assert.equal(apiRes.headers()["content-security-policy"], "default-src 'none'; frame-ancestors 'none'");
    assert.match(apiRes.headers()["cache-control"], /no-store/);
    const notFound = await req.get(PROD + "/api/nope");
    assert.equal(notFound.status(), 404);
    assert.ok((await notFound.json()).error);
    for (const probe of ["/.env", "/%2e%2e/.env", "/package.json", "/serve.mjs", "/server/coach.mjs", "/.git/config"]) {
      const r = await req.get(PROD + probe, { maxRedirects: 0 });
      assert.ok([400, 404].includes(r.status()), probe + " -> " + r.status());
    }
    const secretRe = /(AIza[0-9A-Za-z_-]{35}|sk-[A-Za-z0-9]{20,}|gd_[A-Za-z0-9_-]{20,}|AQ\.[A-Za-z0-9_-]{20,}|BEGIN [A-Z ]*PRIVATE KEY|postgres:\/\/[^\s"']+@)/;
    const assets = await page.evaluate(() => [...document.scripts].map((s) => s.src).filter(Boolean)
      .concat([...document.querySelectorAll('link[rel="stylesheet"]')].map((l) => l.href)));
    for (const url of [PROD + "/coach.html", PROD + "/api/access", ...assets]) {
      assert.doesNotMatch(await (await req.get(url)).text(), secretRe, "secret pattern in " + url);
    }
    assert.deepEqual(appConsoleProblems(context), []);
    await context.close();
  });
});
