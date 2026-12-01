import { DEFAULT_PERSONA } from "./persona.js";
import { LIMITS } from "./limits.js";
import { newId } from "./ids.js";
import { clip, clipPersona, normalizeSnapshot } from "./shape.js";

function blankBucket() {
  return {
    profile: {
      persona: DEFAULT_PERSONA,
      showThought: true,
      subscriptionStatus: null,
    },
    messages: [],
    reflections: [],
    dreams: [],
    logs: [],
  };
}

function trimChronological(list, max) {
  if (list.length > max) list.splice(0, list.length - max);
}

function byNewest(a, b) {
  return b.timestamp - a.timestamp || (a.id < b.id ? 1 : -1);
}

function publicState(bucket) {
  return {
    persona: bucket.profile.persona,
    showThought: bucket.profile.showThought,
    subscriptionStatus: bucket.profile.subscriptionStatus,
    messages: bucket.messages.map((row) => ({ ...row, inner: row.inner || undefined })),
    reflections: [...bucket.reflections].sort(byNewest),
    dreams: [...bucket.dreams].sort(byNewest),
    logs: [...bucket.logs].sort(byNewest),
  };
}

/**
 * In-memory diary used by tests. Production uses the Postgres store in db.js,
 * which applies the same caps and the same public shape.
 */
export function createMemoryMind() {
  const users = new Map();
  const bucket = (userId) => {
    let found = users.get(userId);
    if (!found) {
      found = blankBucket();
      users.set(userId, found);
    }
    return found;
  };

  function pushLog(userId, tag, message) {
    const row = { id: newId(), timestamp: Date.now(), tag, message: clip(message, LIMITS.log) };
    const list = bucket(userId).logs;
    list.push(row);
    trimChronological(list, LIMITS.logs);
    return row;
  }

  return {
    async load(userId) {
      return publicState(bucket(userId));
    },

    async prepareChat(userId, prompt) {
      const data = bucket(userId);
      const history = data.messages.map((row) => ({ role: row.role, content: row.content }));
      const userMessage = {
        id: newId(),
        role: "user",
        content: clip(prompt, LIMITS.prompt),
        timestamp: Date.now(),
      };
      data.messages.push(userMessage);
      trimChronological(data.messages, LIMITS.messages);
      const log = pushLog(userId, "SYS", `Processing message: ${userMessage.content.slice(0, 80)}`);
      return { persona: data.profile.persona, history, userMessage, logs: [log] };
    },

    async completeChat(userId, { outer, inner }) {
      const data = bucket(userId);
      const message = {
        id: newId(),
        role: "oneura",
        content: clip(outer, LIMITS.content),
        inner: clip(inner, LIMITS.inner) || null,
        timestamp: Date.now(),
      };
      data.messages.push(message);
      trimChronological(data.messages, LIMITS.messages);
      const logs = [pushLog(userId, "NET", `AI replied: ${message.content.slice(0, 40)}…`)];
      let reflection = null;
      if (message.inner) {
        reflection = {
          id: newId(),
          timestamp: Date.now(),
          content: message.inner,
          triggerSource: "AUTO_MONOLOGUE",
          insightType: "observation",
        };
        data.reflections.push(reflection);
        trimChronological(data.reflections, LIMITS.reflections);
        logs.push(pushLog(userId, "MIND", "Inner monologue recorded"));
      }
      return {
        message: { ...message, inner: message.inner || undefined },
        reflection,
        logs,
      };
    },

    async saveFailure(userId, errorText) {
      const data = bucket(userId);
      const message = {
        id: newId(),
        role: "oneura",
        content: clip(errorText, LIMITS.content),
        timestamp: Date.now(),
      };
      data.messages.push(message);
      trimChronological(data.messages, LIMITS.messages);
      const log = pushLog(userId, "ERR", message.content.slice(0, LIMITS.log));
      return { message, reflection: null, logs: [log] };
    },

    async reflectInput(userId) {
      const data = bucket(userId);
      return {
        persona: data.profile.persona,
        history: data.messages.map((row) => ({ role: row.role, content: row.content })),
      };
    },

    async addLog(userId, tag, message) {
      return pushLog(userId, tag, message);
    },

    async saveReflection(userId, { content, triggerSource, insightType }) {
      const data = bucket(userId);
      const reflection = {
        id: newId(),
        timestamp: Date.now(),
        content: clip(content, LIMITS.reflection),
        triggerSource,
        insightType,
      };
      data.reflections.push(reflection);
      trimChronological(data.reflections, LIMITS.reflections);
      const log = pushLog(userId, "MIND", `Reflection stored (${insightType})`);
      return { reflection, logs: [log] };
    },

    async dreamInput(userId) {
      const data = bucket(userId);
      return {
        persona: data.profile.persona,
        history: data.messages.map((row) => ({ role: row.role, content: row.content })),
        reflections: [...data.reflections].sort(byNewest).slice(0, 6).map((row) => row.content),
      };
    },

    async saveDream(userId, dream) {
      const data = bucket(userId);
      const row = {
        id: newId(),
        timestamp: Date.now(),
        light: clip(dream.light, LIMITS.dream),
        deep: clip(dream.deep, LIMITS.dream),
        rem: clip(dream.rem, LIMITS.dream),
        insight: clip(dream.insight, LIMITS.dream),
      };
      data.dreams.push(row);
      trimChronological(data.dreams, LIMITS.dreams);
      const log = pushLog(userId, "MIND", "Dream consolidated");
      return { dream: row, logs: [log] };
    },

    async updateProfile(userId, patch) {
      const data = bucket(userId);
      if (patch.persona !== undefined) data.profile.persona = clipPersona(patch.persona);
      if (patch.showThought !== undefined) data.profile.showThought = Boolean(patch.showThought);
      return {
        persona: data.profile.persona,
        showThought: data.profile.showThought,
        subscriptionStatus: data.profile.subscriptionStatus,
      };
    },

    async clear(userId) {
      const data = bucket(userId);
      data.messages = [];
      data.reflections = [];
      data.dreams = [];
      data.logs = [];
      pushLog(userId, "SYS", "Memory cleared");
      return publicState(data);
    },

    async importState(userId, snapshot) {
      const data = bucket(userId);
      const incoming = normalizeSnapshot(snapshot);
      const merge = (list, rows, max) => {
        const seen = new Set(list.map((row) => row.id));
        for (const row of rows) {
          if (!seen.has(row.id)) {
            list.push(row);
            seen.add(row.id);
          }
        }
        list.sort((a, b) => a.timestamp - b.timestamp);
        trimChronological(list, max);
      };
      merge(data.messages, incoming.messages, LIMITS.messages);
      merge(data.reflections, incoming.reflections, LIMITS.reflections);
      merge(data.dreams, incoming.dreams, LIMITS.dreams);
      merge(data.logs, incoming.logs, LIMITS.logs);
      if (incoming.persona) data.profile.persona = incoming.persona;
      if (incoming.showThought !== null) data.profile.showThought = incoming.showThought;
      pushLog(userId, "SYS", "Imported the diary that was saved in the browser");
      return publicState(data);
    },
  };
}
