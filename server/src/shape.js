import { DEFAULT_PERSONA } from "./persona.js";
import { LIMITS } from "./limits.js";
import { newId } from "./ids.js";

export function clip(value, max) {
  if (typeof value !== "string") return "";
  return value.replaceAll("\u0000", "").trim().slice(0, max);
}

export function clipPersona(value) {
  const text = clip(typeof value === "string" ? value : "", LIMITS.persona);
  return text || DEFAULT_PERSONA;
}

export function safeId(id) {
  if (typeof id !== "string") return newId();
  const clean = id.replace(/[^\w.-]/g, "").slice(0, 80);
  return clean || newId();
}

export function safeTime(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return Date.now();
  if (n < 1_577_836_800_000 || n > 4_102_444_800_000) return Date.now();
  return n;
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function normalizeMessage(raw) {
  if (!raw || typeof raw !== "object") return null;
  const role = raw.role === "oneura" || raw.role === "assistant" ? "oneura" : raw.role === "user" ? "user" : null;
  if (!role) return null;
  const content = clip(raw.content, LIMITS.content);
  if (!content) return null;
  const inner = clip(raw.inner, LIMITS.inner);
  return {
    id: safeId(raw.id),
    role,
    content,
    inner: inner || null,
    timestamp: safeTime(raw.timestamp),
  };
}

function normalizeReflection(raw) {
  if (!raw || typeof raw !== "object") return null;
  const content = clip(raw.content, LIMITS.reflection);
  if (!content) return null;
  const triggerSource = ["AUTO_MONOLOGUE", "CRITIC", "USER"].includes(raw.triggerSource) ? raw.triggerSource : "USER";
  const insightRaw = String(raw.insightType || "observation").toLowerCase();
  const insightType = ["observation", "critique", "shift"].includes(insightRaw) ? insightRaw : "observation";
  return {
    id: safeId(raw.id),
    timestamp: safeTime(raw.timestamp),
    content,
    triggerSource,
    insightType,
  };
}

function normalizeDream(raw) {
  if (!raw || typeof raw !== "object") return null;
  const light = clip(raw.light, LIMITS.dream);
  const deep = clip(raw.deep, LIMITS.dream);
  const rem = clip(raw.rem, LIMITS.dream);
  const insight = clip(raw.insight, LIMITS.dream);
  if (!light && !deep && !rem && !insight) return null;
  return {
    id: safeId(raw.id),
    timestamp: safeTime(raw.timestamp),
    light: light || "—",
    deep: deep || "—",
    rem: rem || "—",
    insight: insight || "—",
  };
}

function normalizeLog(raw) {
  if (!raw || typeof raw !== "object") return null;
  const message = clip(raw.message, LIMITS.log);
  if (!message) return null;
  const tag = ["SYS", "NET", "MIND", "ERR"].includes(raw.tag) ? raw.tag : "SYS";
  return {
    id: safeId(raw.id),
    timestamp: safeTime(raw.timestamp),
    tag,
    message,
  };
}

/**
 * Accepts either a Zustand persist blob `{ state, version }` or the state object
 * written under localStorage key `oneura-mind`.
 */
export function normalizeSnapshot(input) {
  const root = input && typeof input === "object" ? input : {};
  const state = root.state && typeof root.state === "object" ? root.state : root;
  const showThought =
    state.showInner !== undefined ? Boolean(state.showInner) : state.showThought !== undefined ? Boolean(state.showThought) : null;
  return {
    persona: typeof state.persona === "string" ? clipPersona(state.persona) : null,
    showThought,
    messages: asArray(state.messages).slice(-LIMITS.messages).map(normalizeMessage).filter(Boolean),
    reflections: asArray(state.reflections).slice(0, LIMITS.reflections).map(normalizeReflection).filter(Boolean),
    dreams: asArray(state.dreams).slice(0, LIMITS.dreams).map(normalizeDream).filter(Boolean),
    logs: asArray(state.logs).slice(0, LIMITS.logs).map(normalizeLog).filter(Boolean),
  };
}

export function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}
