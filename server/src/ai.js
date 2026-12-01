import { envValue } from "./env.js";

function providerError(status, data) {
  if (status === 429) return "The model provider asked us to slow down.";
  if (status === 401 || status === 403) return "The model rejected the API key.";
  if (status === 404) return "The configured model was not found.";
  const message = data?.error?.message;
  if (typeof message === "string" && message.length < 240 && !/key|token|bearer/i.test(message)) return message;
  return "The model request failed.";
}

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

async function geminiComplete(fetchImpl, req) {
  const model = envValue("GEMINI_MODEL") || "gemini-2.5-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const response = await fetchImpl(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-goog-api-key": envValue("GEMINI_API_KEY"),
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: req.system }] },
      contents: req.messages.map((message) => ({
        role: message.role === "assistant" ? "model" : "user",
        parts: [{ text: message.content }],
      })),
      generationConfig: {
        temperature: req.temperature,
        maxOutputTokens: req.maxTokens,
        responseMimeType: "application/json",
      },
    }),
    signal: AbortSignal.timeout(req.timeoutMs || 60_000),
  });
  const data = await readJson(response);
  if (!response.ok) throw new Error(providerError(response.status, data));
  const text = (data.candidates?.[0]?.content?.parts || [])
    .map((part) => part.text || "")
    .join("")
    .trim();
  if (!text) {
    const reason = data.candidates?.[0]?.finishReason || data.promptFeedback?.blockReason;
    throw new Error(reason ? `The model stopped (${String(reason).slice(0, 80)}).` : "The model returned nothing.");
  }
  return text;
}

async function openaiComplete(fetchImpl, req) {
  const base = envValue("OPENAI_BASE_URL").replace(/\/$/, "");
  const headers = { "content-type": "application/json" };
  const key = envValue("OPENAI_API_KEY");
  if (key) headers.authorization = `Bearer ${key}`;
  const local = /11434|localhost|127\.0\.0\.1/.test(base);
  const body = {
    model: envValue("OPENAI_MODEL") || (local ? "llama3.2" : "gpt-4o-mini"),
    temperature: req.temperature,
    max_tokens: req.maxTokens,
    messages: [{ role: "system", content: req.system }, ...req.messages],
  };
  if (!local) body.response_format = { type: "json_object" };
  const response = await fetchImpl(`${base}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(req.timeoutMs || 90_000),
  });
  const data = await readJson(response);
  if (!response.ok) throw new Error(providerError(response.status, data));
  const text = data.choices?.[0]?.message?.content;
  if (typeof text !== "string" || !text.trim()) throw new Error("The model returned nothing.");
  return text.trim();
}

export function createCompleter(fetchImpl = fetch) {
  const requested = (envValue("AI_PROVIDER") || "gemini").toLowerCase();
  const provider = requested === "ollama" || requested === "openai" ? "openai" : "gemini";
  const available = provider === "openai" ? Boolean(envValue("OPENAI_BASE_URL")) : Boolean(envValue("GEMINI_API_KEY"));
  return {
    provider,
    available,
    async complete(req) {
      if (!available) throw new Error("AI is not available in this environment.");
      if (provider === "openai") return openaiComplete(fetchImpl, req);
      return geminiComplete(fetchImpl, req);
    },
  };
}
