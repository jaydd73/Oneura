import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import { createApp } from "../src/app.js";
import { createLimiter } from "../src/limit.js";
import { createMemoryMind } from "../src/memory-store.js";

const USER = "11111111-1111-4111-8111-111111111111";

async function withServer(options, fn) {
  const calls = [];
  const ai = options.ai || {
    provider: "gemini",
    available: true,
    async complete(req) {
      calls.push(req);
      if (req.system.includes("meta-agent")) {
        return JSON.stringify({ insight: "You answered too quickly.", type: "critique", strategy: "" });
      }
      if (req.system.includes("dream")) {
        return JSON.stringify({ light: "Light text", deep: "Deep text", rem: "Rem text", insight: "Keep it" });
      }
      return JSON.stringify({ outer: "Hello", inner: "They said hello." });
    },
  };
  const mind = options.mind || createMemoryMind();
  const app = createApp({
    verify: async (token) => {
      if (token !== "good") throw new Error("bad");
      return { sub: USER, email: "a@b.c" };
    },
    mind,
    ai,
    limiter: options.limiter || createLimiter({ max: 10, windowMs: 60_000 }),
    staticDir: null,
    publicConfig: { supabaseUrl: "https://example.supabase.co", supabaseAnonKey: "publishable-test", preview: false },
  });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  async function call(method, pathname, { token, body } = {}) {
    const response = await fetch(`http://127.0.0.1:${port}${pathname}`, {
      method,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    const json = response.headers.get("content-type")?.includes("json");
    return { status: response.status, body: text && json ? JSON.parse(text) : null, text };
  }
  try {
    await fn({ call, calls, mind });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test("signed-out AI calls are rejected and the model is not contacted", async () => {
  await withServer({}, async ({ call, calls }) => {
    const health = await call("GET", "/health");
    assert.equal(health.status, 200);
    assert.equal(health.body.ok, true);

    const env = await call("GET", "/env.js");
    assert.match(env.text, /example\.supabase\.co/);
    assert.doesNotMatch(env.text, /GEMINI|sk-|api[_-]?key/i);

    for (const path of ["/api/chat", "/api/reflect", "/api/dream", "/think", "/reflect", "/dream"]) {
      const denied = await call("POST", path, { body: { prompt: "hi", origin: "manual" } });
      assert.equal(denied.status, 401, path);
      assert.match(denied.body.error, /Sign in required/);
    }
    const bad = await call("POST", "/api/chat", { token: "nope", body: { prompt: "hi" } });
    assert.equal(bad.status, 401);
    assert.equal(calls.length, 0);

    const status = await call("GET", "/api/status");
    assert.equal(status.status, 401);
  });
});

test("a signed-in chat stores the outer reply and the inner thought", async () => {
  await withServer({}, async ({ call, calls, mind }) => {
    const result = await call("POST", "/api/chat", { token: "good", body: { prompt: "Hi" } });
    assert.equal(result.status, 200);
    assert.equal(result.body.ok, true);
    assert.equal(result.body.outer, "Hello");
    assert.equal(result.body.inner, "They said hello.");
    assert.equal(result.body.reflection.triggerSource, "AUTO_MONOLOGUE");
    assert.equal(calls.length, 1);

    const state = await mind.load(USER);
    assert.equal(state.messages.length, 2);
    assert.equal(state.messages[0].role, "user");
    assert.equal(state.messages[1].inner, "They said hello.");
    assert.equal(state.reflections.length, 1);

    const think = await call("POST", "/think", { token: "good", body: { prompt: "Again" } });
    assert.equal(think.status, 200);
    assert.equal(think.body.reply, "Hello");
    assert.equal(think.body.innerMonologue, "They said hello.");
  });
});

test("reflect and dream need a user message, then match the Android shapes", async () => {
  await withServer({}, async ({ call }) => {
    const early = await call("POST", "/api/reflect", { token: "good", body: {} });
    assert.equal(early.body.ok, false);
    const asleep = await call("POST", "/api/dream", { token: "good", body: {} });
    assert.equal(asleep.body.ok, false);

    await call("POST", "/api/chat", { token: "good", body: { prompt: "Hi" } });
    const reflect = await call("POST", "/reflect", { token: "good", body: { origin: "manual" } });
    assert.equal(reflect.status, 200);
    assert.equal(reflect.body.insightType, "critique");
    assert.ok(reflect.body.strategy);

    const dream = await call("POST", "/dream", { token: "good", body: { sleepStage: "DEEP" } });
    assert.equal(dream.status, 200);
    assert.equal(dream.body.sleepStage, "DEEP");
    assert.equal(dream.body.narrative, "Deep text");
    assert.equal(dream.body.memoryConsolidationSummary, "Deep text");
    assert.equal(dream.body.personalityInsightEvolved, "Keep it");
  });
});

test("the rate limit stops further model calls", async () => {
  await withServer({ limiter: createLimiter({ max: 1, windowMs: 60_000 }) }, async ({ call, calls }) => {
    const first = await call("POST", "/api/chat", { token: "good", body: { prompt: "Hi" } });
    assert.equal(first.body.ok, true);
    const second = await call("POST", "/api/chat", { token: "good", body: { prompt: "More" } });
    assert.equal(second.status, 429);
    assert.equal(calls.length, 1);
  });
});

test("clear removes only that diary and import is idempotent", async () => {
  await withServer({}, async ({ call }) => {
    const imported = await call("POST", "/api/import", {
      token: "good",
      body: {
        snapshot: {
          state: {
            messages: [{ id: "m1", role: "user", content: "from the browser", timestamp: 1_700_000_000_000 }],
            reflections: [],
            dreams: [],
            logs: [],
            persona: "A custom script",
            showInner: true,
          },
          version: 0,
        },
      },
    });
    assert.equal(imported.body.messages.length, 1);
    assert.equal(imported.body.persona, "A custom script");
    const again = await call("POST", "/api/import", {
      token: "good",
      body: {
        snapshot: {
          messages: [{ id: "m1", role: "user", content: "from the browser", timestamp: 1_700_000_000_000 }],
        },
      },
    });
    assert.equal(again.body.messages.filter((row) => row.content === "from the browser").length, 1);

    const cleared = await call("DELETE", "/api/mind", { token: "good" });
    assert.equal(cleared.body.messages.length, 0);
    assert.equal(cleared.body.persona, "A custom script");
    assert.equal(cleared.body.logs[0].message, "Memory cleared");
  });
});

test("an unconfigured model reports that it is not available", async () => {
  await withServer(
    { ai: { provider: "gemini", available: false, async complete() { throw new Error("should not run"); } } },
    async ({ call }) => {
      const status = await call("GET", "/api/status", { token: "good" });
      assert.equal(status.body.available, false);
      const chat = await call("POST", "/api/chat", { token: "good", body: { prompt: "Hi" } });
      assert.equal(chat.body.ok, false);
      assert.match(chat.body.error, /not available/);
    },
  );
});
