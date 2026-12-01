import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { DEFAULT_PERSONA } from "../src/persona.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const sql = readFileSync(path.join(root, "supabase/migrations/20261201120000_create_oneura_schema.sql"), "utf8");
const lowered = sql
  .replace(/--.*$/gm, "")
  .toLowerCase();

test("migration is additive and stays inside schema oneura", () => {
  assert.match(lowered, /create schema if not exists oneura/);
  assert.equal((lowered.match(/enable row level security/g) || []).length, 5);
  assert.equal((lowered.match(/force row level security/g) || []).length, 5);
  assert.doesNotMatch(lowered, /\bdrop\b/);
  assert.doesNotMatch(lowered, /\btruncate\b/);
  assert.doesNotMatch(lowered, /\balter\s+database\b/);
  assert.doesNotMatch(lowered, /\balter\s+role\b/);
  assert.doesNotMatch(lowered, /\balter\s+user\b/);
  assert.doesNotMatch(lowered, /\bpublic\./);
  assert.doesNotMatch(lowered, /security definer/);
  assert.doesNotMatch(lowered, /to anon\b/);
  assert.doesNotMatch(lowered, /service_role/);
  assert.doesNotMatch(lowered, /grant\s+all\b/);

  const outsideAuthUsers = lowered.replace(/references\s+auth\.users\s*\(\s*id\s*\)\s*on\s+delete\s+cascade/g, "");
  assert.doesNotMatch(outsideAuthUsers, /auth\.users/);
  assert.equal((lowered.match(/references\s+auth\.users/g) || []).length, 5);

  for (const line of lowered.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.startsWith("--")) continue;
    if (trimmed.includes("alter table")) {
      assert.match(trimmed, /alter table oneura\./);
    }
  }
});

test("migration locks the diary to auth.uid and keeps subscription_status from clients", () => {
  assert.match(lowered, /\(select auth\.uid\(\)\) = user_id/);
  assert.match(lowered, /subscription_status/);
  assert.match(sql, /grant update \(persona, show_thought, updated_at\)/);
  assert.doesNotMatch(lowered, /grant update \(.*subscription_status/);
  assert.ok(sql.includes(DEFAULT_PERSONA));
});

test("web and server share the default persona", () => {
  const web = readFileSync(path.join(root, "webapp/src/persona.js"), "utf8");
  assert.ok(web.includes(DEFAULT_PERSONA));
});
