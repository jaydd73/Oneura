import { readFile } from "node:fs/promises";
import path from "node:path";
import { chatRequest, dreamRequest, parseChat, parseDream, parseReflect, reflectRequest } from "./prompts.js";
import { clip, httpError } from "./shape.js";
import { LIMITS } from "./limits.js";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

function write(res, status, headers, body) {
  if (res.headersSent) return;
  res.writeHead(status, {
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "x-frame-options": "DENY",
    ...headers,
  });
  res.end(body);
}

function json(res, status, body, extra = {}) {
  write(res, status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra }, JSON.stringify(body));
}

function text(res, status, body) {
  write(res, status, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" }, body);
}

function readJson(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    const fail = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        fail(httpError(413, "Body too large."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (settled) return;
      settled = true;
      if (size === 0) return resolve({});
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          reject(httpError(400, "Expected a JSON object."));
          return;
        }
        resolve(parsed);
      } catch {
        reject(httpError(400, "Invalid JSON."));
      }
    });
    req.on("error", fail);
  });
}

function enqueueFactory() {
  const queues = new Map();
  return function enqueue(userId, fn) {
    const prev = queues.get(userId) || Promise.resolve();
    const run = prev.then(fn, fn);
    queues.set(userId, run);
    run.then(
      () => {
        if (queues.get(userId) === run) queues.delete(userId);
      },
      () => {
        if (queues.get(userId) === run) queues.delete(userId);
      },
    );
    return run;
  };
}

function friendly(err) {
  return String(err?.message || "The mind could not answer.").slice(0, 500);
}

export function createApp({ verify, mind, ai, limiter, staticDir, publicConfig }) {
  const enqueue = enqueueFactory();

  function takeSlot(userId) {
    if (!ai.available) return { ok: false, error: "AI is not available in this environment." };
    const limited = limiter.check(userId);
    if (!limited.ok) {
      const error = httpError(429, `Slow down. Try again in ${limited.retryAfter}s.`);
      error.retryAfter = limited.retryAfter;
      throw error;
    }
    return null;
  }

  async function runChat(user, prompt) {
    const text = typeof prompt === "string" ? prompt.trim() : "";
    if (!text) throw httpError(400, "Say something first.");
    if (text.length > LIMITS.prompt) throw httpError(400, "That message is too long.");
    return enqueue(user.sub, async () => {
      const blocked = takeSlot(user.sub);
      const prepared = await mind.prepareChat(user.sub, text);
      if (blocked) {
        const saved = await mind.saveFailure(user.sub, blocked.error);
        return {
          ...blocked,
          userMessage: prepared.userMessage,
          message: saved.message,
          reflection: null,
          logs: [...prepared.logs, ...saved.logs],
        };
      }
      try {
        const raw = await ai.complete(chatRequest(prepared.persona, prepared.history, text));
        const parsed = parseChat(raw);
        const saved = await mind.completeChat(user.sub, parsed);
        return {
          ok: true,
          outer: parsed.outer,
          inner: parsed.inner,
          userMessage: prepared.userMessage,
          message: saved.message,
          reflection: saved.reflection,
          logs: [...prepared.logs, ...saved.logs],
        };
      } catch (err) {
        const message = friendly(err);
        const saved = await mind.saveFailure(user.sub, message);
        return {
          ok: false,
          error: message,
          userMessage: prepared.userMessage,
          message: saved.message,
          reflection: null,
          logs: [...prepared.logs, ...saved.logs],
        };
      }
    });
  }

  async function runReflect(user, { manual = false } = {}) {
    return enqueue(user.sub, async () => {
      const input = await mind.reflectInput(user.sub);
      if (!input.history.some((row) => row.role === "user")) {
        return { ok: false, error: "The inner voice is quiet. Speak first, then listen." };
      }
      const blocked = takeSlot(user.sub);
      const started = await mind.addLog(user.sub, "MIND", "Meta-agent reflection triggered");
      if (blocked) {
        const log = await mind.addLog(user.sub, "ERR", blocked.error);
        return { ...blocked, logs: [started, log] };
      }
      try {
        const raw = await ai.complete(reflectRequest(input.persona, input.history, { manual }));
        const parsed = parseReflect(raw);
        const saved = await mind.saveReflection(user.sub, {
          content: parsed.insight,
          triggerSource: parsed.type === "critique" ? "CRITIC" : "USER",
          insightType: parsed.type,
        });
        return {
          ok: true,
          insight: parsed.insight,
          type: parsed.type,
          strategy: parsed.strategy,
          reflection: saved.reflection,
          logs: [started, ...saved.logs],
        };
      } catch (err) {
        const message = friendly(err);
        const log = await mind.addLog(user.sub, "ERR", message);
        return { ok: false, error: message, logs: [started, log] };
      }
    });
  }

  async function runDream(user) {
    return enqueue(user.sub, async () => {
      const input = await mind.dreamInput(user.sub);
      if (!input.history.some((row) => row.role === "user")) {
        return { ok: false, error: "Sleep needs a day of thought. Chat first." };
      }
      const blocked = takeSlot(user.sub);
      const started = await mind.addLog(user.sub, "MIND", "Sleep cycle started");
      if (blocked) {
        const log = await mind.addLog(user.sub, "ERR", blocked.error);
        return { ...blocked, logs: [started, log] };
      }
      try {
        const raw = await ai.complete(dreamRequest(input.persona, input.history, input.reflections));
        const parsed = parseDream(raw);
        const saved = await mind.saveDream(user.sub, parsed);
        return {
          ok: true,
          ...parsed,
          dream: saved.dream,
          logs: [started, ...saved.logs],
        };
      } catch (err) {
        const message = friendly(err);
        const log = await mind.addLog(user.sub, "ERR", message);
        return { ok: false, error: message, logs: [started, log] };
      }
    });
  }

  async function requireUser(req) {
    const header = req.headers.authorization || "";
    const match = /^Bearer\s+(\S+)/i.exec(Array.isArray(header) ? header[0] : header);
    if (!match) throw httpError(401, "Sign in required.");
    try {
      return await verify(match[1]);
    } catch (err) {
      if (err.status === 503) throw err;
      throw httpError(401, "Sign in required.");
    }
  }

  async function serveStatic(res, pathname) {
    if (!staticDir) {
      text(res, 404, "The web app has not been built yet. Run npm run build.");
      return;
    }
    let decoded = pathname;
    try {
      decoded = decodeURIComponent(pathname);
    } catch {
      text(res, 400, "Bad path.");
      return;
    }
    if (decoded.includes("\0")) {
      text(res, 400, "Bad path.");
      return;
    }
    const root = path.resolve(staticDir);
    const rel = decoded === "/" ? "/index.html" : decoded;
    const file = path.resolve(root, `.${rel}`);
    const inside = file === root || file.startsWith(`${root}${path.sep}`);
    const send = async (target, fallback) => {
      const data = await readFile(target);
      const ext = path.extname(target);
      const cache = ext && target.includes(`${path.sep}assets${path.sep}`)
        ? "public, max-age=31536000, immutable"
        : "no-cache";
      write(res, 200, { "content-type": TYPES[ext] || "application/octet-stream", "cache-control": cache }, data);
      return fallback;
    };
    if (!inside) {
      text(res, 403, "Forbidden.");
      return;
    }
    try {
      await send(file);
    } catch {
      if (path.extname(rel)) {
        text(res, 404, "Not found.");
        return;
      }
      try {
        await send(path.join(root, "index.html"));
      } catch {
        text(res, 404, "The web app has not been built yet. Run npm run build.");
      }
    }
  }

  return async function handle(req, res) {
    const url = new URL(req.url || "/", "http://localhost");
    const pathname = url.pathname;
    try {
      if (req.method === "GET" && pathname === "/health") {
        json(res, 200, { ok: true });
        return;
      }
      if (req.method === "GET" && pathname === "/env.js") {
        const payload = {
          supabaseUrl: publicConfig.supabaseUrl || "",
          supabaseAnonKey: publicConfig.supabaseAnonKey || "",
          preview: Boolean(publicConfig.preview),
        };
        const body = `window.__ONEURA__=${JSON.stringify(payload).replaceAll("<", "\\u003c")};`;
        write(res, 200, { "content-type": "application/javascript; charset=utf-8", "cache-control": "no-store" }, body);
        return;
      }

      if (pathname.startsWith("/api/") || pathname === "/think" || pathname === "/reflect" || pathname === "/dream") {
        const user = await requireUser(req);
        const limit = pathname === "/api/import" ? 1_500_000 : 64_000;
        if (req.method === "GET" && pathname === "/api/status") {
          json(res, 200, { available: Boolean(ai.available), provider: ai.provider });
          return;
        }
        if (req.method === "GET" && pathname === "/api/mind") {
          json(res, 200, await mind.load(user.sub));
          return;
        }
        if (req.method === "DELETE" && pathname === "/api/mind") {
          json(res, 200, await enqueue(user.sub, () => mind.clear(user.sub)));
          return;
        }
        if (req.method === "PATCH" && pathname === "/api/profile") {
          const body = await readJson(req, limit);
          const patch = {};
          if (body.persona !== undefined) patch.persona = body.persona;
          if (body.showThought !== undefined) patch.showThought = Boolean(body.showThought);
          if (body.showInner !== undefined) patch.showThought = Boolean(body.showInner);
          json(res, 200, await mind.updateProfile(user.sub, patch));
          return;
        }
        if (req.method === "POST" && pathname === "/api/import") {
          const body = await readJson(req, limit);
          const snapshot = body.snapshot ?? body.state ?? body;
          json(res, 200, await enqueue(user.sub, () => mind.importState(user.sub, snapshot)));
          return;
        }
        if (req.method === "POST" && pathname === "/api/logs") {
          const body = await readJson(req, limit);
          if (!["SYS", "NET", "MIND", "ERR"].includes(body.tag)) throw httpError(400, "Unknown trace tag.");
          const message = clip(body.message, LIMITS.log);
          if (!message) throw httpError(400, "Empty trace.");
          json(res, 200, await mind.addLog(user.sub, body.tag, message));
          return;
        }
        if (req.method === "POST" && pathname === "/api/chat") {
          const body = await readJson(req, limit);
          json(res, 200, await runChat(user, body.prompt));
          return;
        }
        if (req.method === "POST" && pathname === "/api/reflect") {
          json(res, 200, await runReflect(user, { manual: true }));
          return;
        }
        if (req.method === "POST" && pathname === "/api/dream") {
          json(res, 200, await runDream(user));
          return;
        }
        if (req.method === "POST" && pathname === "/think") {
          const body = await readJson(req, limit);
          const result = await runChat(user, body.prompt);
          if (!result.ok) {
            json(res, result.error.includes("not available") ? 503 : 502, { error: result.error });
            return;
          }
          json(res, 200, { reply: result.outer, innerMonologue: result.inner });
          return;
        }
        if (req.method === "POST" && pathname === "/reflect") {
          const body = await readJson(req, limit);
          const manual = body.origin === "manual";
          const result = await runReflect(user, { manual });
          if (!result.ok) {
            json(res, result.error.includes("not available") ? 503 : 400, { error: result.error });
            return;
          }
          const payload = {
            insight: result.insight,
            insightType: result.type === "shift" ? "strategy shift" : result.type,
          };
          if (manual) payload.strategy = result.strategy || result.insight;
          json(res, 200, payload);
          return;
        }
        if (req.method === "POST" && pathname === "/dream") {
          const body = await readJson(req, limit);
          const stage = ["LIGHT", "DEEP", "REM"].includes(String(body.sleepStage || "").toUpperCase())
            ? String(body.sleepStage).toUpperCase()
            : "REM";
          const result = await runDream(user);
          if (!result.ok) {
            json(res, result.error.includes("not available") ? 503 : 400, { error: result.error });
            return;
          }
          const narrative = stage === "LIGHT" ? result.light : stage === "DEEP" ? result.deep : result.rem;
          json(res, 200, {
            sleepStage: stage,
            narrative,
            memoryConsolidationSummary: narrative,
            insight: result.insight,
            personalityInsightEvolved: result.insight,
          });
          return;
        }
        json(res, 404, { ok: false, error: "Not found." });
        return;
      }

      if (req.method !== "GET" && req.method !== "HEAD") {
        text(res, 405, "Method not allowed.");
        return;
      }
      await serveStatic(res, pathname);
    } catch (err) {
      const status = err.status || 500;
      if (status >= 500 && status !== 503) console.error(err);
      const extra = err.retryAfter ? { "retry-after": String(err.retryAfter) } : {};
      json(res, status, { ok: false, error: status === 500 ? "Something went wrong." : err.message }, extra);
    }
  };
}
