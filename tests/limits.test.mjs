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
