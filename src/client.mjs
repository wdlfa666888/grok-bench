import { XAI_ENDPOINTS, generateDemoResponse } from "./presets.mjs";

/**
 * Resolve the xAI API base URL for the requested region.
 * @param {"global" | "us"} [region="global"]
 * @returns {string}
 */
export function getBaseUrl(region = "global") {
  const url = XAI_ENDPOINTS[region];
  if (!url) {
    throw new Error(`Invalid region "${region}". Expected one of: ${Object.keys(XAI_ENDPOINTS).join(", ")}.`);
  }
  return url;
}

/**
 * Build an xAI `POST /v1/responses` request payload.
 * @param {object} opts
 * @returns {object}
 */
export function buildResponsesPayload({
  model,
  input,
  system,
  tools = [],
  temperature,
  maxOutputTokens,
}) {
  if (!model) {
    throw new Error("model is required");
  }
  if (input === undefined || input === null) {
    throw new Error("input is required");
  }

  const payload = {
    model,
    input,
  };

  if (system && String(system).trim().length > 0) {
    payload.instructions = String(system);
  }

  if (Array.isArray(tools) && tools.length > 0) {
    payload.tools = tools.map((tool) =>
      typeof tool === "string" ? { type: tool } : tool
    );
  }

  if (typeof temperature === "number" && !Number.isNaN(temperature)) {
    payload.temperature = temperature;
  }

  if (typeof maxOutputTokens === "number" && maxOutputTokens > 0) {
    payload.max_output_tokens = maxOutputTokens;
  }

  return payload;
}

/**
 * Extract plain text from either xAI `/v1/responses` or legacy `/v1/chat/completions`.
 * @param {any} data
 * @returns {string}
 */
export function extractOutputText(data) {
  if (!data || typeof data !== "object") {
    return "";
  }

  if (typeof data.output_text === "string" && data.output_text.length > 0) {
    return data.output_text;
  }

  if (Array.isArray(data.output)) {
    const chunks = [];
    for (const item of data.output) {
      if (typeof item?.text === "string") {
        chunks.push(item.text);
        continue;
      }
      if (Array.isArray(item?.content)) {
        for (const block of item.content) {
          if (
            (block?.type === "output_text" || block?.type === "text" || typeof block?.text === "string") &&
            typeof block?.text === "string"
          ) {
            chunks.push(block.text);
          }
        }
      }
    }
    if (chunks.length > 0) {
      return chunks.join("\n").trim();
    }
  }

  const chatContent = data.choices?.[0]?.message?.content;
  if (typeof chatContent === "string") {
    return chatContent;
  }

  return "";
}

/**
 * Normalize token usage fields across `/v1/responses` and `/v1/chat/completions`.
 * @param {any} data
 * @returns {{ inputTokens: number, outputTokens: number, reasoningTokens: number, totalTokens: number }}
 */
export function extractUsage(data) {
  const usage = data?.usage ?? {};
  const inputTokens = Number(usage.input_tokens ?? usage.prompt_tokens ?? 0);
  const outputTokens = Number(usage.output_tokens ?? usage.completion_tokens ?? 0);
  const reasoningTokens = Number(
    usage.output_tokens_details?.reasoning_tokens ??
      usage.completion_tokens_details?.reasoning_tokens ??
      0
  );
  const totalTokens = Number(usage.total_tokens ?? inputTokens + outputTokens);

  return {
    inputTokens,
    outputTokens,
    reasoningTokens,
    totalTokens,
  };
}

/**
 * Call xAI's Grok API (or return deterministic demo output when `demo: true`).
 *
 * @param {object} params
 * @returns {Promise<{ model: string, region: string, endpoint: string, text: string, latencyMs: number, usage: object, demo: boolean, raw?: any }>}
 */
export async function callGrokResponses({
  apiKey,
  region = "global",
  endpointMode = "responses",
  model = "grok-4.7",
  input,
  system,
  tools = [],
  temperature,
  maxOutputTokens,
  fetchImpl = globalThis.fetch,
  demo = false,
}) {
  const baseUrl = getBaseUrl(region);

  if (demo) {
    const demoResult = generateDemoResponse({ model, input: String(input ?? ""), tools, region });
    return {
      model,
      region,
      endpoint: `${baseUrl}/${endpointMode === "chat" ? "chat/completions" : "responses"}`,
      text: demoResult.text,
      latencyMs: demoResult.latencyMs,
      usage: demoResult.usage,
      demo: true,
    };
  }

  if (!apiKey || String(apiKey).trim().length === 0) {
    throw new Error("XAI_API_KEY is required for live requests. Pass --demo to run offline.");
  }

  if (typeof fetchImpl !== "function") {
    throw new Error("A fetch implementation is required for live requests.");
  }

  const isChat = endpointMode === "chat";
  const endpoint = `${baseUrl}/${isChat ? "chat/completions" : "responses"}`;

  const body = isChat
    ? {
        model,
        messages: [
          ...(system ? [{ role: "system", content: system }] : []),
          { role: "user", content: input },
        ],
        ...(typeof temperature === "number" ? { temperature } : {}),
        ...(typeof maxOutputTokens === "number" ? { max_tokens: maxOutputTokens } : {}),
      }
    : buildResponsesPayload({
        model,
        input,
        system,
        tools,
        temperature,
        maxOutputTokens,
      });

  const startedAt = performance.now();
  const response = await fetchImpl(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });
  const latencyMs = Math.round(performance.now() - startedAt);

  const rawText = await response.text();
  let parsed = null;
  try {
    parsed = rawText ? JSON.parse(rawText) : {};
  } catch {
    parsed = { rawText };
  }

  if (!response.ok) {
    const detail = parsed?.error?.message || parsed?.message || rawText || response.statusText;
    throw new Error(`xAI API error (${response.status}): ${detail}`);
  }

  return {
    model,
    region,
    endpoint,
    text: extractOutputText(parsed),
    latencyMs,
    usage: extractUsage(parsed),
    demo: false,
    raw: parsed,
  };
}
