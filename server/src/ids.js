import { randomBytes } from "node:crypto";

export function newId() {
  return `${Date.now().toString(36)}-${randomBytes(4).toString("hex").slice(0, 6)}`;
}
