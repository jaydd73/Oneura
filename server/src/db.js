import pg from "pg";
import { LIMITS } from "./limits.js";
import { newId } from "./ids.js";
import { clip, clipPersona, normalizeSnapshot } from "./shape.js";

const { Pool } = pg;

export function createPool(connectionString) {
  const local = /sslmode=disable/i.test(connectionString) || /@(localhost|127\.0\.0\.1)([:/]|$)/.test(connectionString);
  const pool = new Pool({
    connectionString,
    max: Number(process.env.PG_POOL_MAX || 4),
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 8_000,
    ssl: local ? false : { rejectUnauthorized: false },
    application_name: "oneura",
  });
  pool.on("connect", (client) => {
    client.query("set statement_timeout = '15s'").catch(() => {});
  });
  return pool;
}

/** Same session setup the request path uses, so tests can exercise it. */
export async function assumeUser(client, userId) {
  if (!/^[0-9a-f-]{36}$/i.test(userId)) {
    const error = new Error("bad user");
    error.status = 400;
    throw error;
  }
  await client.query(
    `select set_config('request.jwt.claims', $1, true),
            set_config('request.jwt.claim.sub', $2, true)`,
    [JSON.stringify({ sub: userId, role: "authenticated", aud: "authenticated" }), userId],
  );
  await client.query("set local role authenticated");
}

function mapDbError(err) {
  if (err.status) return err;
  if (err.code === "23514") return Object.assign(new Error("That was too long to keep."), { status: 400 });
  if (err.code === "42501") {
    return Object.assign(new Error("The database refused this diary write. Check the oneura grants."), { status: 503 });
  }
  console.error("database", err.code || "", err.message);
  return Object.assign(new Error("Memory is unreachable right now."), { status: 503 });
}

function ms(value) {
  return new Date(value).getTime();
}

function toMessage(row) {
  return {
    id: row.client_id,
    role: row.role,
    content: row.content,
    inner: row.inner_thought || undefined,
    timestamp: ms(row.created_at),
  };
}

function toReflection(row) {
  return {
    id: row.client_id,
    timestamp: ms(row.created_at),
    content: row.content,
    triggerSource: row.trigger_source,
    insightType: row.insight_type,
  };
}

function toDream(row) {
  return {
    id: row.client_id,
    timestamp: ms(row.created_at),
    light: row.light,
    deep: row.deep,
    rem: row.rem,
    insight: row.insight,
  };
}

function toLog(row) {
  return {
    id: row.client_id,
    timestamp: ms(row.created_at),
    tag: row.tag,
    message: row.message,
  };
}

const TRIM_TABLES = new Set(["messages", "reflections", "dreams", "logs"]);

async function trim(client, table, userId, max) {
  if (!TRIM_TABLES.has(table)) throw new Error("bad table");
  await client.query(
    `delete from oneura.${table}
     where user_id = $1
       and id not in (
         select id from oneura.${table}
         where user_id = $1
         order by created_at desc, id desc
         limit $2
       )`,
    [userId, max],
  );
}

export function createPgMind(pool) {
  async function withUser(userId, fn) {
    const client = await pool.connect();
    try {
      await client.query("begin");
      await assumeUser(client, userId);
      const result = await fn(client);
      await client.query("commit");
      return result;
    } catch (err) {
      try {
        await client.query("rollback");
      } catch {
        /* the connection may already be closed */
      }
      throw mapDbError(err);
    } finally {
      client.release();
    }
  }

  async function ensureProfile(client, userId) {
    await client.query(
      `insert into oneura.profiles (user_id) values ($1) on conflict (user_id) do nothing`,
      [userId],
    );
  }

  async function readProfile(client, userId) {
    await ensureProfile(client, userId);
    const { rows } = await client.query(
      `select persona, show_thought, subscription_status from oneura.profiles where user_id = $1`,
      [userId],
    );
    return rows[0];
  }

  async function insertLog(client, userId, tag, message) {
    const id = newId();
    const { rows } = await client.query(
      `insert into oneura.logs (user_id, client_id, tag, message)
       values ($1, $2, $3, $4)
       returning client_id, tag, message, created_at`,
      [userId, id, tag, clip(message, LIMITS.log)],
    );
    await trim(client, "logs", userId, LIMITS.logs);
    return toLog(rows[0]);
  }

  async function loadWith(client, userId) {
    const profile = await readProfile(client, userId);
    const messages = await client.query(
      `select client_id, role, content, inner_thought, created_at
       from oneura.messages where user_id = $1
       order by created_at asc, id asc`,
      [userId],
    );
    const reflections = await client.query(
      `select client_id, content, trigger_source, insight_type, created_at
       from oneura.reflections where user_id = $1
       order by created_at desc, id desc`,
      [userId],
    );
    const dreams = await client.query(
      `select client_id, light, deep, rem, insight, created_at
       from oneura.dreams where user_id = $1
       order by created_at desc, id desc`,
      [userId],
    );
    const logs = await client.query(
      `select client_id, tag, message, created_at
       from oneura.logs where user_id = $1
       order by created_at desc, id desc`,
      [userId],
    );
    return {
      persona: profile.persona,
      showThought: profile.show_thought,
      subscriptionStatus: profile.subscription_status,
      messages: messages.rows.map(toMessage),
      reflections: reflections.rows.map(toReflection),
      dreams: dreams.rows.map(toDream),
      logs: logs.rows.map(toLog),
    };
  }

  return {
    async load(userId) {
      return withUser(userId, (client) => loadWith(client, userId));
    },

    async prepareChat(userId, prompt) {
      return withUser(userId, async (client) => {
        const profile = await readProfile(client, userId);
        const prior = await client.query(
          `select role, content from oneura.messages
           where user_id = $1
           order by created_at asc, id asc`,
          [userId],
        );
        const content = clip(prompt, LIMITS.prompt);
        const { rows } = await client.query(
          `insert into oneura.messages (user_id, client_id, role, content)
           values ($1, $2, 'user', $3)
           returning client_id, role, content, inner_thought, created_at`,
          [userId, newId(), content],
        );
        await trim(client, "messages", userId, LIMITS.messages);
        const log = await insertLog(client, userId, "SYS", `Processing message: ${content.slice(0, 80)}`);
        return {
          persona: profile.persona,
          history: prior.rows,
          userMessage: toMessage(rows[0]),
          logs: [log],
        };
      });
    },

    async completeChat(userId, { outer, inner }) {
      return withUser(userId, async (client) => {
        const content = clip(outer, LIMITS.content);
        const thought = clip(inner, LIMITS.inner);
        const { rows } = await client.query(
          `insert into oneura.messages (user_id, client_id, role, content, inner_thought)
           values ($1, $2, 'oneura', $3, $4)
           returning client_id, role, content, inner_thought, created_at`,
          [userId, newId(), content, thought || null],
        );
        await trim(client, "messages", userId, LIMITS.messages);
        const logs = [await insertLog(client, userId, "NET", `AI replied: ${content.slice(0, 40)}…`)];
        let reflection = null;
        if (thought) {
          const saved = await client.query(
            `insert into oneura.reflections (user_id, client_id, content, trigger_source, insight_type)
             values ($1, $2, $3, 'AUTO_MONOLOGUE', 'observation')
             returning client_id, content, trigger_source, insight_type, created_at`,
            [userId, newId(), thought],
          );
          await trim(client, "reflections", userId, LIMITS.reflections);
          reflection = toReflection(saved.rows[0]);
          logs.push(await insertLog(client, userId, "MIND", "Inner monologue recorded"));
        }
        return { message: toMessage(rows[0]), reflection, logs };
      });
    },

    async saveFailure(userId, errorText) {
      return withUser(userId, async (client) => {
        const content = clip(errorText, LIMITS.content);
        const { rows } = await client.query(
          `insert into oneura.messages (user_id, client_id, role, content)
           values ($1, $2, 'oneura', $3)
           returning client_id, role, content, inner_thought, created_at`,
          [userId, newId(), content],
        );
        await trim(client, "messages", userId, LIMITS.messages);
        const log = await insertLog(client, userId, "ERR", content);
        return { message: toMessage(rows[0]), reflection: null, logs: [log] };
      });
    },

    async reflectInput(userId) {
      return withUser(userId, async (client) => {
        const profile = await readProfile(client, userId);
        const prior = await client.query(
          `select role, content from oneura.messages
           where user_id = $1
           order by created_at asc, id asc`,
          [userId],
        );
        return { persona: profile.persona, history: prior.rows };
      });
    },

    async addLog(userId, tag, message) {
      return withUser(userId, (client) => insertLog(client, userId, tag, message));
    },

    async saveReflection(userId, { content, triggerSource, insightType }) {
      return withUser(userId, async (client) => {
        const { rows } = await client.query(
          `insert into oneura.reflections (user_id, client_id, content, trigger_source, insight_type)
           values ($1, $2, $3, $4, $5)
           returning client_id, content, trigger_source, insight_type, created_at`,
          [userId, newId(), clip(content, LIMITS.reflection), triggerSource, insightType],
        );
        await trim(client, "reflections", userId, LIMITS.reflections);
        const log = await insertLog(client, userId, "MIND", `Reflection stored (${insightType})`);
        return { reflection: toReflection(rows[0]), logs: [log] };
      });
    },

    async dreamInput(userId) {
      return withUser(userId, async (client) => {
        const profile = await readProfile(client, userId);
        const prior = await client.query(
          `select role, content from oneura.messages
           where user_id = $1 order by created_at asc, id asc`,
          [userId],
        );
        const notes = await client.query(
          `select content from oneura.reflections
           where user_id = $1 order by created_at desc, id desc limit 6`,
          [userId],
        );
        return {
          persona: profile.persona,
          history: prior.rows,
          reflections: notes.rows.map((row) => row.content),
        };
      });
    },

    async saveDream(userId, dream) {
      return withUser(userId, async (client) => {
        const { rows } = await client.query(
          `insert into oneura.dreams (user_id, client_id, light, deep, rem, insight)
           values ($1, $2, $3, $4, $5, $6)
           returning client_id, light, deep, rem, insight, created_at`,
          [
            userId,
            newId(),
            clip(dream.light, LIMITS.dream),
            clip(dream.deep, LIMITS.dream),
            clip(dream.rem, LIMITS.dream),
            clip(dream.insight, LIMITS.dream),
          ],
        );
        await trim(client, "dreams", userId, LIMITS.dreams);
        const log = await insertLog(client, userId, "MIND", "Dream consolidated");
        return { dream: toDream(rows[0]), logs: [log] };
      });
    },

    async updateProfile(userId, patch) {
      return withUser(userId, async (client) => {
        const current = await readProfile(client, userId);
        const persona = patch.persona !== undefined ? clipPersona(patch.persona) : current.persona;
        const showThought = patch.showThought !== undefined ? Boolean(patch.showThought) : current.show_thought;
        const { rows } = await client.query(
          `update oneura.profiles
           set persona = $2, show_thought = $3, updated_at = now()
           where user_id = $1
           returning persona, show_thought, subscription_status`,
          [userId, persona, showThought],
        );
        return {
          persona: rows[0].persona,
          showThought: rows[0].show_thought,
          subscriptionStatus: rows[0].subscription_status,
        };
      });
    },

    async clear(userId) {
      return withUser(userId, async (client) => {
        await ensureProfile(client, userId);
        await client.query(`delete from oneura.messages where user_id = $1`, [userId]);
        await client.query(`delete from oneura.reflections where user_id = $1`, [userId]);
        await client.query(`delete from oneura.dreams where user_id = $1`, [userId]);
        await client.query(`delete from oneura.logs where user_id = $1`, [userId]);
        await insertLog(client, userId, "SYS", "Memory cleared");
        return loadWith(client, userId);
      });
    },

    async importState(userId, snapshot) {
      const incoming = normalizeSnapshot(snapshot);
      return withUser(userId, async (client) => {
        await ensureProfile(client, userId);
        for (const row of incoming.messages) {
          await client.query(
            `insert into oneura.messages (user_id, client_id, role, content, inner_thought, created_at)
             values ($1, $2, $3, $4, $5, $6)
             on conflict (user_id, client_id) do nothing`,
            [userId, row.id, row.role, row.content, row.inner, new Date(row.timestamp)],
          );
        }
        for (const row of incoming.reflections) {
          await client.query(
            `insert into oneura.reflections (user_id, client_id, content, trigger_source, insight_type, created_at)
             values ($1, $2, $3, $4, $5, $6)
             on conflict (user_id, client_id) do nothing`,
            [userId, row.id, row.content, row.triggerSource, row.insightType, new Date(row.timestamp)],
          );
        }
        for (const row of incoming.dreams) {
          await client.query(
            `insert into oneura.dreams (user_id, client_id, light, deep, rem, insight, created_at)
             values ($1, $2, $3, $4, $5, $6, $7)
             on conflict (user_id, client_id) do nothing`,
            [userId, row.id, row.light, row.deep, row.rem, row.insight, new Date(row.timestamp)],
          );
        }
        for (const row of incoming.logs) {
          await client.query(
            `insert into oneura.logs (user_id, client_id, tag, message, created_at)
             values ($1, $2, $3, $4, $5)
             on conflict (user_id, client_id) do nothing`,
            [userId, row.id, row.tag, row.message, new Date(row.timestamp)],
          );
        }
        await trim(client, "messages", userId, LIMITS.messages);
        await trim(client, "reflections", userId, LIMITS.reflections);
        await trim(client, "dreams", userId, LIMITS.dreams);
        await trim(client, "logs", userId, LIMITS.logs);
        if (incoming.persona || incoming.showThought !== null) {
          const current = await readProfile(client, userId);
          await client.query(
            `update oneura.profiles
             set persona = $2, show_thought = $3, updated_at = now()
             where user_id = $1`,
            [
              userId,
              incoming.persona || current.persona,
              incoming.showThought === null ? current.show_thought : incoming.showThought,
            ],
          );
        }
        await insertLog(client, userId, "SYS", "Imported the diary that was saved in the browser");
        return loadWith(client, userId);
      });
    },
  };
}
