// Rate limit buckets that a live demo leans on (server/security.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { enforceLimit, setLimitIdentity } from "../server/security.mjs";

function athleteRequest(athlete) {
  const req = { headers: {}, socket: { remoteAddress: "10.0.0.1" } };
  setLimitIdentity(req, athlete);
  return req;
}
const res = () => ({ headers: {}, setHeader(k, v) { this.headers[k] = v; } });

test("chart drawings in flight never block the runner's next message", () => {
  const athlete = randomUUID();
  const drawings = [enforceLimit(athleteRequest(athlete), res(), "illustrate"), enforceLimit(athleteRequest(athlete), res(), "illustrate")];
  assert.ok(drawings.every((d) => d.ok));
  const reply = enforceLimit(athleteRequest(athlete), res(), "turn");
  assert.ok(reply.ok, "a message still gets a slot while two charts are drawn");
  for (const held of [...drawings, reply]) held.release();
});

test("voice requests are capped per athlete, not per Wi-Fi", () => {
  const athlete = randomUUID();
  const held = [enforceLimit(athleteRequest(athlete), res(), "tts"), enforceLimit(athleteRequest(athlete), res(), "tts")];
  assert.ok(held.every((slot) => slot.ok));
  const r = res();
  const third = enforceLimit(athleteRequest(athlete), r, "tts");
  assert.equal(third.ok, false);
  assert.equal(third.status, 429);
  assert.ok(Number(r.headers["Retry-After"]) > 0);
  const other = enforceLimit(athleteRequest(randomUUID()), res(), "tts");
  assert.ok(other.ok, "another athlete on the same IP is unaffected");
  for (const slot of [...held, other]) slot.release();
});

test("a request the browser abandoned frees its slot right away", async () => {
  const { EventEmitter } = await import("node:events");
  const athlete = randomUUID();
  const sockets = [0, 1].map(() => Object.assign(new EventEmitter(), res()));
  const held = sockets.map((r) => enforceLimit(athleteRequest(athlete), r, "tts"));
  assert.ok(held.every((slot) => slot.ok));
  assert.equal(enforceLimit(athleteRequest(athlete), res(), "tts").ok, false, "both slots busy");
  sockets[0].emit("close"); // the page cancelled that reply's audio
  const next = enforceLimit(athleteRequest(athlete), res(), "tts");
  assert.ok(next.ok, "the next reply gets the freed slot");
  for (const slot of [...held, next]) slot.release(); // a second release is harmless
  held[0].release();
});

test("custom coach form mistakes never use up the sculpt limit", async (t) => {
  const { createHash, randomBytes } = await import("node:crypto");
  const { athleteId } = await import("../server/workouts.mjs");
  const { default: customCoach } = await import("../api/custom-coach.js");
  const code = randomBytes(16).toString("hex");
  const previous = process.env.BETA_CODE_HASHES;
  process.env.BETA_CODE_HASHES = createHash("sha256").update(code).digest("hex");
  t.after(() => { if (previous === undefined) delete process.env.BETA_CODE_HASHES; else process.env.BETA_CODE_HASHES = previous; });
  const call = async (body) => {
    const out = { headers: {}, statusCode: 0, body: null,
      setHeader(k, v) { this.headers[k] = v; }, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
    await customCoach({ method: "POST", body, headers: { host: "david.example", origin: "https://david.example",
      cookie: "__Host-david=" + code, "content-type": "application/json" } }, out);
    return out;
  };
  for (let i = 0; i < 8; i++) {
    const r = await call({ requestId: randomUUID(), name: "", vibe: "Calm" });
    assert.equal(r.statusCode, 400);
    assert.match(r.body.error, /name/);
  }
  const slot = enforceLimit(athleteRequest(athleteId(code)), res(), "customCoach");
  assert.ok(slot.ok, "the athlete can still sculpt after fixing the form");
  slot.release();
});
