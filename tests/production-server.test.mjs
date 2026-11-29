import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";

test("standalone beta server signs in and saves a chart-only workout", {
  skip: !process.env.DAVID_TEST_DATABASE_URL,
  timeout: 20_000,
}, async t => {
  const code = randomBytes(16).toString("hex");
  const server = spawn(process.execPath, ["serve.mjs"], {
    cwd: new URL("../", import.meta.url),
    env: {
      ...process.env,
      DATABASE_URL: process.env.DAVID_TEST_DATABASE_URL,
      BETA_CODE_HASHES: createHash("sha256").update(code).digest("hex"),
      FLY_APP_NAME: "",
      PORT: "0",
    },
  });
  const closed = once(server, "exit");
  t.after(async () => {
    if (server.exitCode === null && server.signalCode === null) server.kill();
    await closed;
  });
  const port = await Promise.race([
    once(server.stdout, "data").then(([chunk]) => chunk.toString().match(/listening on port (\d+)/)?.[1]),
    closed.then(() => assert.fail("The standalone beta server exited before listening.")),
  ]);
  assert.ok(port);
  const base = "http://127.0.0.1:" + port;
  const origin = "https://127.0.0.1:" + port;
  const request = (path, options) => fetch(base + path, { redirect: "manual", ...options });

  assert.equal((await request("/healthz")).status, 200);
  assert.equal((await request("/")).headers.get("location"), "/api/access");
  const unauthorized = await request("/api/workout");
  assert.equal(unauthorized.status, 401);
  assert.equal(unauthorized.headers.get("cache-control"), "private, no-store");
  assert.match(unauthorized.headers.get("content-security-policy"), /default-src 'none'/);

  const oversizedForm = await request("/api/access", {
    method: "POST",
    headers: { origin },
    body: new URLSearchParams({ code: "a".repeat(4096) }),
  });
  assert.equal(oversizedForm.status, 413);
  const login = await request("/api/access", {
    method: "POST",
    headers: { origin },
    body: new URLSearchParams({ code }),
  });
  assert.equal(login.status, 303);
  const setCookie = login.headers.get("set-cookie");
  assert.match(setCookie, /; Secure; HttpOnly; SameSite=Lax;/);
  const headers = { origin, cookie: setCookie.split(";")[0] };
  // A signed-in runner following a link from elsewhere goes straight to the app.
  const fromLink = await request("/api/access", { headers: { cookie: headers.cookie, "sec-fetch-site": "cross-site" } });
  assert.equal(fromLink.status, 303);
  assert.equal(fromLink.headers.get("location"), "/coach.html");
  // A form post from another site never signs in, even with a valid code.
  const forged = await request("/api/access", {
    method: "POST",
    headers: { origin: "https://other.example", "sec-fetch-site": "cross-site" },
    body: new URLSearchParams({ code }),
  });
  assert.equal(forged.status, 403);
  assert.equal(forged.headers.get("set-cookie"), null);
  // A signed-in cookie can't read data for a cross-site page.
  assert.equal((await request("/api/workout", { headers: { cookie: headers.cookie, "sec-fetch-site": "cross-site" } })).status, 403);
  const app = await request("/coach.html", { headers });
  assert.equal(app.status, 200);
  assert.equal(app.headers.get("origin-agent-cluster"), "?1");
  assert.equal(app.headers.get("x-frame-options"), "DENY");
  assert.equal(app.headers.get("x-content-type-options"), "nosniff");
  assert.match(app.headers.get("strict-transport-security"), /max-age=63072000/);
  assert.match(app.headers.get("content-security-policy"), /script-src 'self'/);
  assert.match(app.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  assert.match(await app.text(), /workout-worlds\.js/);
  assert.equal((await request("/app.js", { headers })).status, 404);
  const oversizedWorkout = await request("/api/workout", {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({ notes: "a".repeat(100_000) }),
  });
  assert.equal(oversizedWorkout.status, 413);
  assert.equal((await request("/assets/workout-scenes/live/spit.svg", { headers })).status, 200);
  assert.equal((await request("/api/coaches", { headers })).status, 200);
  assert.equal((await request("/api/workout", { headers: { ...headers, origin: "https://other.example" } })).status, 403);

  for (const body of [
    { action: "scene", id: null, scene: "plain" },
    { action: "start", id: randomUUID(), sport: "run" },
  ]) {
    const response = await request("/api/workout", {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    assert.equal(response.status, 200);
  }
  const response = await request("/api/workout", { headers });
  assert.equal(response.status, 200);
  const state = await response.json();
  assert.deepEqual(state.sceneCatalog.map(scene => scene.id), ["plain", "kebab", "club"]);
  assert.equal(state.workout.scene.id, "plain");
});
