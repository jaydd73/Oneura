export function createLimiter({ max = 30, windowMs = 900_000, now = () => Date.now() } = {}) {
  const hits = new Map();
  return {
    check(key) {
      const t = now();
      const windowStart = t - windowMs;
      const list = (hits.get(key) || []).filter((ts) => ts > windowStart);
      if (list.length >= max) {
        hits.set(key, list);
        const retryAfter = Math.max(1, Math.ceil((list[0] + windowMs - t) / 1000));
        return { ok: false, retryAfter };
      }
      list.push(t);
      hits.set(key, list);
      if (hits.size > 10_000) {
        for (const [id, times] of hits) {
          if (times.every((ts) => ts <= windowStart)) hits.delete(id);
        }
      }
      return { ok: true };
    },
  };
}
