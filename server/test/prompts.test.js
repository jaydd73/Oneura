import assert from "node:assert/strict";
import test from "node:test";
import { extractJson, parseChat, parseDream, parseReflect } from "../src/prompts.js";

test("reads fenced JSON", () => {
  const parsed = extractJson('```json\n{"outer":"hi","inner":"note"}\n```');
  assert.equal(parsed.outer, "hi");
});

test("chat keeps prose when the model skips JSON", () => {
  const parsed = parseChat("Hello from the outer voice.");
  assert.equal(parsed.outer, "Hello from the outer voice.");
  assert.match(parsed.inner, /private note/);
});

test("reflect maps critique and shift", () => {
  const critique = parseReflect('{"insight":"Too many questions.","type":"critique"}');
  assert.equal(critique.type, "critique");
  const shift = parseReflect('{"insight":"Shorter.","kind":"strategy shift","strategy":"Answer in two sentences."}');
  assert.equal(shift.type, "shift");
  assert.match(shift.strategy, /two sentences/);
});

test("dream fills missing stages", () => {
  const dream = parseDream('{"rem":"A corridor of old sentences.","insight":"Keep the quiet ones."}');
  assert.match(dream.rem, /corridor/);
  assert.ok(dream.light);
  assert.ok(dream.deep);
  assert.match(dream.insight, /quiet/);
});
