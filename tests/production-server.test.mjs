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
  assert.equal((await request("/api/workout")).status, 401);
  const login = await request("/api/access", {
    method: "POST",
    headers: { origin },
    body: new URLSearchParams({ code }),
  });
  assert.equal(login.status, 303);
  const setCookie = login.headers.get("set-cookie");
  assert.match(setCookie, /; Secure; HttpOnly; SameSite=Strict;/);
  const headers = { origin, cookie: setCookie.split(";")[0] };
  const app = await request("/coach.html", { headers });
  assert.equal(app.status, 200);
  assert.match(await app.text(), /workout-worlds\.js/);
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
