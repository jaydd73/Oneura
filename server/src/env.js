import { readFileSync, existsSync } from "node:fs";

/** Load a dotenv-style file without overriding variables that are already set. */
export function loadEnvFile(file) {
  if (!file || !existsSync(file)) return;
  const text = readFileSync(file, "utf8");
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    if (process.env[key] !== undefined) continue;
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

const PLACEHOLDERS = new Set([
  "",
  "your-gemini-api-key",
  "your-anon-or-publishable-key",
  "your-db-password",
  "changeme",
  "todo",
]);

export function envValue(name) {
  const value = (process.env[name] || "").trim();
  if (PLACEHOLDERS.has(value.toLowerCase())) return "";
  return value;
}
