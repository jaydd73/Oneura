const KEY = "oneura-mind";

/** The old Grok Build diary, if this browser still has it. */
export function readLocalMind() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const state = parsed?.state && typeof parsed.state === "object" ? parsed.state : parsed;
    if (!state || typeof state !== "object") return null;
    const count = ["messages", "reflections", "dreams", "logs"].reduce(
      (sum, name) => sum + (Array.isArray(state[name]) ? state[name].length : 0),
      0,
    );
    return count > 0 ? parsed : null;
  } catch {
    return null;
  }
}
