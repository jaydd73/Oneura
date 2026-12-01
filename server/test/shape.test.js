import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_PERSONA } from "../src/persona.js";
import { LIMITS } from "../src/limits.js";
import { normalizeSnapshot } from "../src/shape.js";

test("reads a Zustand oneura-mind blob and caps it", () => {
  const messages = Array.from({ length: LIMITS.messages + 5 }, (_, index) => ({
    id: `m-${index}`,
    role: index % 2 ? "oneura" : "user",
    content: `line ${index}`,
    timestamp: 1_700_000_000_000 + index,
  }));
  const snapshot = normalizeSnapshot({
    state: {
      messages,
      reflections: [{ id: "r1", content: "noticed", triggerSource: "AUTO_MONOLOGUE", insightType: "observation", timestamp: 1_700_000_000_000 }],
      dreams: [{ id: "d1", light: "l", deep: "d", rem: "r", insight: "i", timestamp: 1_700_000_000_000 }],
      logs: [{ id: "l1", tag: "SYS", message: "boot", timestamp: 1_700_000_000_000 }],
      persona: "  custom  ",
      showInner: false,
    },
    version: 0,
  });
  assert.equal(snapshot.messages.length, LIMITS.messages);
  assert.equal(snapshot.messages[0].content, "line 5");
  assert.equal(snapshot.persona, "custom");
  assert.equal(snapshot.showThought, false);
  assert.equal(snapshot.reflections[0].triggerSource, "AUTO_MONOLOGUE");
});

test("drops junk and falls back to the default persona", () => {
  const snapshot = normalizeSnapshot({
    messages: [{ role: "stranger", content: "nope" }, { role: "user", content: "   " }, { role: "assistant", content: "kept", id: "ok" }],
    persona: "",
  });
  assert.equal(snapshot.messages.length, 1);
  assert.equal(snapshot.messages[0].role, "oneura");
  assert.equal(snapshot.persona, DEFAULT_PERSONA);
  assert.equal(snapshot.showThought, null);
});
