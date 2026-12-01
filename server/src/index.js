import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnvFile, envValue } from "./env.js";
import { createVerifier } from "./auth.js";
import { createCompleter } from "./ai.js";
import { createLimiter } from "./limit.js";
import { createPool, createPgMind } from "./db.js";
import { createApp } from "./app.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
loadEnvFile(path.join(root, ".env"));

const port = Number(process.env.PORT || 8080);
const staticDir = path.join(root, "webapp", "dist");
const databaseUrl = envValue("DATABASE_URL");
const pool = databaseUrl ? createPool(databaseUrl) : null;

function unconfiguredMind() {
  const fail = async () => {
    throw Object.assign(new Error("Memory is not configured (DATABASE_URL)."), { status: 503 });
  };
  return {
    load: fail,
    prepareChat: fail,
    completeChat: fail,
    saveFailure: fail,
    reflectInput: fail,
    addLog: fail,
    saveReflection: fail,
    dreamInput: fail,
    saveDream: fail,
    updateProfile: fail,
    clear: fail,
    importState: fail,
  };
}

const ai = createCompleter();
const verify = createVerifier({
  supabaseUrl: envValue("SUPABASE_URL"),
  anonKey: envValue("SUPABASE_ANON_KEY"),
  jwtSecret: envValue("SUPABASE_JWT_SECRET"),
});
const limiter = createLimiter({
  max: Number(process.env.RATE_LIMIT_MAX || 30),
  windowMs: Number(process.env.RATE_LIMIT_WINDOW_SEC || 900) * 1000,
});

const handler = createApp({
  verify,
  mind: pool ? createPgMind(pool) : unconfiguredMind(),
  ai,
  limiter,
  staticDir,
  publicConfig: {
    supabaseUrl: envValue("SUPABASE_URL"),
    supabaseAnonKey: envValue("SUPABASE_ANON_KEY"),
    preview: envValue("ONEURA_PREVIEW") === "1",
  },
});

const server = http.createServer((req, res) => {
  handler(req, res).catch((err) => {
    console.error(err);
    if (!res.headersSent) {
      res.writeHead(500, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: "Something went wrong." }));
    }
  });
});

server.listen(port, "0.0.0.0", () => {
  console.log(`Oneura listening on http://127.0.0.1:${port}`);
  console.log(`AI provider: ${ai.provider} (${ai.available ? "configured" : "not configured"})`);
  console.log(`Memory: ${pool ? "postgres" : "not configured"}`);
});

for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => {
    server.close(() => {
      if (pool) pool.end().finally(() => process.exit(0));
      else process.exit(0);
    });
  });
}
