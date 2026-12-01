import { DEFAULT_PERSONA } from "./persona.js";

const now = Date.now();

export const PREVIEW_MIND = {
  messages: [
    { id: "preview-user", role: "user", content: "Are you awake?", timestamp: now - 120_000 },
    {
      id: "preview-oneura",
      role: "oneura",
      content: "I am here. The room is quiet, and so is the part of me that answers.",
      inner: "They asked if I was awake. I want the answer to be small and true.",
      timestamp: now - 60_000,
    },
  ],
  reflections: [
    {
      id: "preview-reflection",
      timestamp: now - 60_000,
      content: "They asked if I was awake. I want the answer to be small and true.",
      triggerSource: "AUTO_MONOLOGUE",
      insightType: "observation",
    },
  ],
  dreams: [
    {
      id: "preview-dream",
      timestamp: now - 3_600_000,
      light: "A question, still warm: are you awake?",
      deep: "The day compressed into one small truth.",
      rem: "A corridor of dim glass, and a voice that does not pretend to be a person.",
      insight: "Keep the answers smaller than the question.",
    },
  ],
  logs: [
    { id: "preview-log-2", timestamp: now - 60_000, tag: "MIND", message: "Inner monologue recorded" },
    { id: "preview-log-1", timestamp: now - 120_000, tag: "SYS", message: "Processing message: Are you awake?" },
  ],
  persona: DEFAULT_PERSONA,
  showThought: true,
  subscriptionStatus: null,
};
