import test from "node:test";
import assert from "node:assert/strict";
import {
  buildResponsesPayload,
  callGrokResponses,
  extractOutputText,
  extractUsage,
  getBaseUrl,
} from "../src/client.mjs";

test("getBaseUrl resolves global and us regions and rejects unknown regions", () => {
  assert.equal(getBaseUrl("global"), "https://api.x.ai/v1");
  assert.equal(getBaseUrl("us"), "https://us.api.x.ai/v1");
  assert.throws(() => getBaseUrl("eu"), /Invalid region/);
});

test("buildResponsesPayload formats tools, instructions, and token limits", () => {
  const payload = buildResponsesPayload({
    model: "grok-4.7",
    input: "Check latest release",
    system: "Be concise.",
    tools: ["web_search", "x_search"],
    temperature: 0.2,
    maxOutputTokens: 512,
  });

  assert.deepEqual(payload, {
    model: "grok-4.7",
    input: "Check latest release",
    instructions: "Be concise.",
    tools: [{ type: "web_search" }, { type: "x_search" }],
    temperature: 0.2,
    max_output_tokens: 512,
  });
});

test("extractOutputText and extractUsage support both /v1/responses and /v1/chat/completions", () => {
  assert.equal(extractOutputText({ output_text: "hello" }), "hello");
  assert.equal(
    extractOutputText({
      output: [{ content: [{ type: "output_text", text: "from array" }] }],
    }),
    "from array"
  );
  assert.equal(
    extractOutputText({
      choices: [{ message: { content: "legacy chat" } }],
    }),
    "legacy chat"
  );

  assert.deepEqual(
    extractUsage({
      usage: {
        input_tokens: 120,
        output_tokens: 45,
        output_tokens_details: { reasoning_tokens: 15 },
        total_tokens: 165,
      },
    }),
    { inputTokens: 120, outputTokens: 45, reasoningTokens: 15, totalTokens: 165 }
  );
});

test("callGrokResponses works in demo mode without network or API key", async () => {
  const res = await callGrokResponses({
    model: "grok-4.7",
    input: "Write a TypeScript LRU cache",
    demo: true,
  });

  assert.equal(res.demo, true);
  assert.equal(res.model, "grok-4.7");
  assert.match(res.text, /LRUCache/);
  assert.ok(res.latencyMs > 0);
});

test("callGrokResponses sends live HTTP request via fetchImpl and handles errors", async () => {
  let capturedUrl = "";
  let capturedInit = null;

  const mockFetch = async (url, init) => {
    capturedUrl = url;
    capturedInit = init;
    return {
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          output_text: "Mocked Grok reply",
          usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15 },
        }),
    };
  };

  const res = await callGrokResponses({
    apiKey: "xai-test-key",
    region: "us",
    model: "grok-4.6",
    input: "ping",
    tools: ["code_interpreter"],
    fetchImpl: mockFetch,
  });

  assert.equal(capturedUrl, "https://us.api.x.ai/v1/responses");
  assert.equal(capturedInit.headers.Authorization, "Bearer xai-test-key");
  assert.equal(res.text, "Mocked Grok reply");
  assert.equal(res.usage.totalTokens, 15);

  await assert.rejects(
    () => callGrokResponses({ model: "grok-4.6", input: "ping", fetchImpl: mockFetch }),
    /XAI_API_KEY is required/
  );

  const errorFetch = async () => ({
    ok: false,
    status: 401,
    statusText: "Unauthorized",
    text: async () => JSON.stringify({ error: { message: "Invalid API key" } }),
  });

  await assert.rejects(
    () =>
      callGrokResponses({
        apiKey: "bad-key",
        model: "grok-4.6",
        input: "ping",
        fetchImpl: errorFetch,
      }),
    /xAI API error \(401\): Invalid API key/
  );
});
