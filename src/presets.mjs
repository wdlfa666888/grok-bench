/**
 * Presets, endpoints, model catalog, and deterministic demo response generator
 * for xAI's Grok 4 Responses API.
 */

export const XAI_ENDPOINTS = Object.freeze({
  global: "https://api.x.ai/v1",
  us: "https://us.api.x.ai/v1",
});

export const SERVER_TOOLS = Object.freeze([
  "web_search",
  "x_search",
  "code_interpreter",
]);

/**
 * Grok 4 family model catalog.
 * Note: Pricing fields are configurable reference estimates ($ per 1M tokens)
 * for relative benchmark cost comparison and may differ from live billing.
 */
export const GROK_MODELS = Object.freeze([
  {
    id: "grok-4.7",
    label: "Grok 4.7",
    tier: "flagship",
    role: "Flagship reasoning, deep code generation, live web/X grounding & structured outputs",
    contextWindow: 256000,
    estimatedInputPer1M: 3.0,
    estimatedOutputPer1M: 15.0,
    supportsServerTools: true,
    defaultLatencyMs: 920,
  },
  {
    id: "grok-4.6",
    label: "Grok 4.6",
    tier: "fast",
    role: "High-performance variant optimized for iterative coding & low-latency generation",
    contextWindow: 256000,
    estimatedInputPer1M: 1.5,
    estimatedOutputPer1M: 7.5,
    supportsServerTools: true,
    defaultLatencyMs: 540,
  },
  {
    id: "grok-4.5",
    label: "Grok 4.5",
    tier: "baseline",
    role: "Standard baseline model for everyday generation and tool orchestration",
    contextWindow: 131072,
    estimatedInputPer1M: 0.8,
    estimatedOutputPer1M: 4.0,
    supportsServerTools: true,
    defaultLatencyMs: 390,
  },
]);

export const GROK_MODEL_MAP = Object.freeze(
  Object.fromEntries(GROK_MODELS.map((m) => [m.id, m]))
);

/**
 * Estimate USD cost using reference per-1M rates (with optional 10% US regional premium).
 * @param {string} modelId
 * @param {{ inputTokens?: number, outputTokens?: number }} usage
 * @param {string} [region="global"]
 * @returns {number}
 */
export function estimateCostUsd(modelId, usage = {}, region = "global") {
  const model = GROK_MODEL_MAP[modelId] ?? {
    estimatedInputPer1M: 1.5,
    estimatedOutputPer1M: 7.5,
  };
  const multiplier = region === "us" ? 1.1 : 1.0;
  const inputCost = ((usage.inputTokens ?? 0) / 1_000_000) * model.estimatedInputPer1M;
  const outputCost = ((usage.outputTokens ?? 0) / 1_000_000) * model.estimatedOutputPer1M;
  return Number(((inputCost + outputCost) * multiplier).toFixed(6));
}

function simpleHash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * Generate a deterministic, realistic demo response without network access.
 * Produces domain-appropriate outputs for TypeScript/SQL/JSON/grounding prompts.
 *
 * @param {{ model: string, input: string, tools?: string[], region?: string }} params
 * @returns {{ text: string, latencyMs: number, usage: { inputTokens: number, outputTokens: number, reasoningTokens: number, totalTokens: number } }}
 */
export function generateDemoResponse({
  model = "grok-4.7",
  input = "",
  tools = [],
  region = "global",
}) {
  const normalized = input.toLowerCase();
  const modelMeta = GROK_MODEL_MAP[model] ?? GROK_MODELS[0];
  const jitter = (simpleHash(`${model}:${input}`) % 120) - 40;
  const toolOverhead = Array.isArray(tools) ? tools.length * 110 : 0;
  const regionOverhead = region === "us" ? 25 : 0;
  const latencyMs = Math.max(180, modelMeta.defaultLatencyMs + jitter + toolOverhead + regionOverhead);

  let text = "";

  if (normalized.includes("json") && (normalized.includes("review") || normalized.includes("severity") || normalized.includes("issues"))) {
    text = JSON.stringify(
      {
        summary: `${model} detected a potential SQL injection vector and missing input validation.`,
        severity: model === "grok-4.5" ? "medium" : "high",
        issues: [
          {
            line: 2,
            category: "security",
            message: "Interpolating user-controlled id directly into SQL query string.",
            fix: "Use parameterized bindings ($1) via your database driver.",
          },
          {
            line: 1,
            category: "validation",
            message: "Missing type/schema validation for incoming request parameter.",
            fix: "Validate id format before executing the query.",
          },
        ],
        approved: false,
      },
      null,
      2
    );
  } else if (normalized.includes("json")) {
    text = JSON.stringify(
      {
        model,
        region,
        tools,
        status: "ok",
        findings: [
          "Structured JSON output verified against schema constraints.",
          "Low-latency execution via xAI /v1/responses endpoint.",
        ],
      },
      null,
      2
    );
  } else if (normalized.includes("rate limiter") || normalized.includes("token bucket") || normalized.includes("tokenbucket")) {
    text = [
      `// Implemented by ${model} (${region} endpoint)`,
      "export class TokenBucketRateLimiter {",
      "  private tokens: number;",
      "  private lastRefillMs: number;",
      "",
      "  constructor(",
      "    private readonly capacity: number,",
      "    private readonly refillPerSecond: number",
      "  ) {",
      "    if (capacity <= 0 || refillPerSecond <= 0) {",
      "      throw new RangeError('capacity and refillPerSecond must be positive');",
      "    }",
      "    this.tokens = capacity;",
      "    this.lastRefillMs = Date.now();",
      "  }",
      "",
      "  allow(cost = 1, now = Date.now()): boolean {",
      "    const elapsedSec = Math.max(0, (now - this.lastRefillMs) / 1000);",
      "    this.tokens = Math.min(this.capacity, this.tokens + elapsedSec * this.refillPerSecond);",
      "    this.lastRefillMs = now;",
      "    if (this.tokens < cost) return false;",
      "    this.tokens -= cost;",
      "    return true;",
      "  }",
      "}",
    ].join("\n");
  } else if (normalized.includes("lru")) {
    text = [
      `// TypeScript LRU Cache (${model})`,
      "export class LRUCache<K, V> {",
      "  private readonly cache = new Map<K, V>();",
      "  constructor(private readonly maxEntries: number) {",
      "    if (maxEntries <= 0) throw new RangeError('maxEntries must be > 0');",
      "  }",
      "",
      "  get(key: K): V | undefined {",
      "    if (!this.cache.has(key)) return undefined;",
      "    const value = this.cache.get(key)!;",
      "    this.cache.delete(key);",
      "    this.cache.set(key, value);",
      "    return value;",
      "  }",
      "",
      "  set(key: K, value: V): void {",
      "    if (this.cache.has(key)) this.cache.delete(key);",
      "    else if (this.cache.size >= this.maxEntries) {",
      "      const oldestKey = this.cache.keys().next().value!;",
      "      this.cache.delete(oldestKey);",
      "    }",
      "    this.cache.set(key, value);",
      "  }",
      "}",
    ].join("\n");
  } else if (normalized.includes("postgres") || normalized.includes("index") || normalized.includes("sql")) {
    text = [
      `### PostgreSQL Query Diagnosis (${model})`,
      "",
      "1. **Root Cause**: Filtering by `status` and ordering by `created_at DESC` without a composite B-tree index forces a sequential scan or expensive sort.",
      "2. **Recommended Index**:",
      "```sql",
      "CREATE INDEX CONCURRENTLY idx_orders_tenant_status_created",
      "  ON orders (tenant_id, status, created_at DESC);",
      "```",
      "3. **Verification**: Run `EXPLAIN (ANALYZE, BUFFERS)` to confirm an `Index Scan` (or `Index Only Scan`) replaces `Seq Scan`.",
    ].join("\n");
  } else if (tools.includes("web_search") || tools.includes("x_search") || normalized.includes("search") || normalized.includes("xai")) {
    const activeTools = tools.length > 0 ? tools.join(", ") : "web_search";
    text = [
      `### Grounded Summary via ${model} [${activeTools}]`,
      "",
      "- **Primary Endpoint**: `POST https://api.x.ai/v1/responses` (with `us.api.x.ai/v1` for US regional residency).",
      "- **Server-Side Tools**: Native support for `web_search`, `x_search`, and `code_interpreter` executed server-side in a single round-trip.",
      "- **Developer Workflow**: Compare latency, assertion pass rate, and token footprint across `grok-4.7`, `grok-4.6`, and `grok-4.5` before shipping prompts.",
    ].join("\n");
  } else if (tools.includes("code_interpreter") || normalized.includes("calculate") || normalized.includes("median")) {
    text = [
      `### Code Interpreter Execution (${model})`,
      "",
      "```python",
      "import statistics",
      "latencies = [390, 540, 920, 610, 480]",
      "print('median:', statistics.median(latencies))",
      "```",
      "",
      "Result: `median: 540` ms across the sample benchmark run.",
    ].join("\n");
  } else {
    text = `[${model} | ${region} | demo] Processed prompt (${input.length} chars) using xAI Responses API semantics.`;
  }

  const inputTokens = Math.max(24, Math.ceil(input.length / 3.8) + tools.length * 18);
  const outputTokens = Math.max(32, Math.ceil(text.length / 3.6));
  const reasoningTokens = model === "grok-4.7" ? Math.round(outputTokens * 0.45) : model === "grok-4.6" ? Math.round(outputTokens * 0.2) : 0;
  const totalTokens = inputTokens + outputTokens + reasoningTokens;

  return {
    text,
    latencyMs,
    usage: {
      inputTokens,
      outputTokens,
      reasoningTokens,
      totalTokens,
    },
  };
}
