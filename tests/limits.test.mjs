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

test("quick replies can overlap their cancelled audio without a 429", () => {
  const athlete = randomUUID();
  const held = [];
  for (let i = 0; i < 4; i++) {
    const slot = enforceLimit(athleteRequest(athlete), res(), "tts");
    assert.ok(slot.ok, "tts request " + (i + 1) + " is allowed");
    held.push(slot);
  }
  const r = res();
  const fifth = enforceLimit(athleteRequest(athlete), r, "tts");
  assert.equal(fifth.ok, false);
  assert.equal(fifth.status, 429);
  assert.ok(Number(r.headers["Retry-After"]) > 0);
  for (const slot of held) slot.release();
  // Another athlete on the same Wi-Fi is unaffected.
  const other = enforceLimit(athleteRequest(randomUUID()), res(), "tts");
  assert.ok(other.ok);
  other.release();
});
