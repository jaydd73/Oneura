import assert from "node:assert/strict";
import test from "node:test";
import pg from "pg";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { assumeUser } from "../src/db.js";

const { Client } = pg;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const migration = readFileSync(
  path.join(root, "supabase/migrations/20261201120000_create_oneura_schema.sql"),
  "utf8",
);

const USER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const USER_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

async function connect() {
  const connectionString =
    process.env.ONEURA_TEST_DATABASE_URL || "postgres://oneura_test:oneura_test@127.0.0.1:5432/oneura_test";
  const client = new Client({ connectionString, connectionTimeoutMillis: 1_000 });
  await client.connect();
  return client;
}

test("row level security hides one user from another", async (t) => {
  let client;
  try {
    client = await connect();
  } catch {
    t.skip("local Postgres is not reachable at ONEURA_TEST_DATABASE_URL");
    return;
  }

  try {
    await client.query("drop schema if exists oneura cascade");
    await client.query("drop schema if exists auth cascade");
    await client.query(`
      do $$ begin
        create role authenticated nologin;
      exception when duplicate_object then null;
      end $$;
    `);
    await client.query("grant authenticated to current_user");
    await client.query("create schema auth");
    await client.query("create table auth.users (id uuid primary key)");
    await client.query(`
      create function auth.uid()
      returns uuid
      language sql
      stable
      as $$
        select coalesce(
          nullif(current_setting('request.jwt.claim.sub', true), ''),
          (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
        )::uuid
      $$
    `);
    await client.query("grant usage on schema auth to authenticated");
    await client.query("grant execute on function auth.uid() to authenticated");
    await client.query("insert into auth.users (id) values ($1), ($2)", [USER_A, USER_B]);
    await client.query(migration);

    await client.query("begin");
    await assumeUser(client, USER_A);
    await client.query("insert into oneura.profiles (user_id) values ($1)", [USER_A]);
    await client.query(
      "insert into oneura.messages (user_id, client_id, role, content) values ($1, 'a1', 'user', 'hello from A')",
      [USER_A],
    );
    await client.query("commit");

    await client.query("begin");
    await assumeUser(client, USER_B);
    const hidden = await client.query("select content from oneura.messages");
    assert.equal(hidden.rows.length, 0);
    const wiped = await client.query("delete from oneura.messages");
    assert.equal(wiped.rowCount, 0);
    await assert.rejects(
      client.query(
        "insert into oneura.messages (user_id, client_id, role, content) values ($1, 'stolen', 'user', 'nope')",
        [USER_A],
      ),
    );
    await client.query("rollback");

    await client.query("begin");
    await assumeUser(client, USER_A);
    const visible = await client.query("select content from oneura.messages");
    assert.deepEqual(visible.rows.map((row) => row.content), ["hello from A"]);
    await client.query("update oneura.profiles set persona = 'Changed', updated_at = now() where user_id = $1", [USER_A]);
    const persona = await client.query("select persona, subscription_status from oneura.profiles");
    assert.equal(persona.rows[0].persona, "Changed");
    assert.equal(persona.rows[0].subscription_status, null);
    await assert.rejects(
      client.query("update oneura.profiles set subscription_status = 'active' where user_id = $1", [USER_A]),
    );
    await client.query("rollback");

    const everything = await client.query("select user_id::text from oneura.messages");
    assert.equal(everything.rows.length, 1);
  } finally {
    await client.query("drop schema if exists oneura cascade").catch(() => {});
    await client.query("drop schema if exists auth cascade").catch(() => {});
    await client.end();
  }
});
