// What a reload brings back (GET /api/workout `turns`).
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

test("a reload restores a whole demo-length chat, oldest first", { skip: !process.env.DAVID_TEST_DATABASE_URL }, async () => {
  process.env.DATABASE_URL = process.env.DAVID_TEST_DATABASE_URL;
  const { stateFor, athleteId, saveTurn } = await import("../server/workouts.mjs");
  const athlete = athleteId(randomUUID());
  await stateFor(athlete);
  // Two coaches, as when a runner tries the picker mid-chat.
  for (let i = 0; i < 24; i++) {
    const coachId = i % 3 ? "david" : "nia";
    await saveTurn(athlete, randomUUID(), "Message " + i, { reply: "Reply " + i, coachId, planMinutes: 0 }, null);
  }
  const { turns } = await stateFor(athlete);
  assert.equal(turns.length, 24);
  assert.equal(turns[0].message, "Message 0");
  assert.equal(turns.filter((t) => t.answer.coachId === "david").length, 16);
});
