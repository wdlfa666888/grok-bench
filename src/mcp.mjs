import { createInterface } from "node:readline";
import { GROK_MODELS, SERVER_TOOLS, XAI_ENDPOINTS } from "./presets.mjs";
import { loadSuite, runSuite } from "./runner.mjs";
import { formatMarkdownReport } from "./reporter.mjs";

const MCP_TOOLS = [
  {
    name: "grok_list_models",
    description:
      "List supported xAI Grok 4 models, regional endpoints (global / us), and native server-side tools.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "grok_compare_models",
    description:
      "Run a prompt side-by-side across Grok models via xAI /v1/responses (or deterministic offline demo mode) and compare latency, tokens, and outputs.",
    inputSchema: {
      type: "object",
      properties: {
        prompt: { type: "string", description: "Prompt input to evaluate across models." },
        models: {
          type: "array",
          items: { type: "string" },
          description: "Model IDs, e.g. ['grok-4.7', 'grok-4.6'].",
        },
        region: {
          type: "string",
          enum: ["global", "us"],
          description: "xAI API endpoint region.",
        },
        tools: {
          type: "array",
          items: { type: "string", enum: ["web_search", "x_search", "code_interpreter"] },
          description: "Server-side xAI tools to attach.",
        },
        demo: {
          type: "boolean",
          description: "Use offline deterministic demo mode instead of live xAI API.",
        },
      },
      required: ["prompt"],
      additionalProperties: false,
    },
  },
  {
    name: "grok_run_eval_suite",
    description:
      "Execute a grok-bench JSON evaluation suite file and return structured metrics and a Markdown summary.",
    inputSchema: {
      type: "object",
      properties: {
        suitePath: { type: "string", description: "Path to the JSON eval suite file." },
        models: {
          type: "array",
          items: { type: "string" },
          description: "Optional model ID override.",
        },
        region: {
          type: "string",
          enum: ["global", "us"],
        },
        demo: {
          type: "boolean",
          description: "Run in offline demo mode.",
        },
      },
      required: ["suitePath"],
      additionalProperties: false,
    },
  },
];

function jsonRpcResult(id, result) {
  return { jsonrpc: "2.0", id, result };
}

function jsonRpcError(id, code, message) {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

/**
 * Process a single MCP JSON-RPC 2.0 request object and return a response object (or null for notifications).
 * @param {object} msg
 * @param {object} [env=process.env]
 * @returns {Promise<object | null>}
 */
export async function handleJsonRpcMessage(msg, env = process.env) {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0") {
    return jsonRpcError(msg?.id ?? null, -32600, "Invalid JSON-RPC 2.0 request");
  }

  const { id, method, params = {} } = msg;
  const hasId = id !== undefined && id !== null;

  if (method === "notifications/initialized" || method?.startsWith("notifications/")) {
    return null;
  }

  try {
    switch (method) {
      case "initialize":
        return jsonRpcResult(id, {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "grok-bench", version: "0.1.0" },
        });

      case "ping":
        return jsonRpcResult(id, {});

      case "tools/list":
        return jsonRpcResult(id, { tools: MCP_TOOLS });

      case "tools/call": {
        const toolName = params?.name;
        const args = params?.arguments ?? {};

        if (toolName === "grok_list_models") {
          return jsonRpcResult(id, {
            content: [
              {
                type: "text",
                text: JSON.stringify(
                  { endpoints: XAI_ENDPOINTS, serverTools: SERVER_TOOLS, models: GROK_MODELS },
                  null,
                  2
                ),
              },
            ],
          });
        }

        if (toolName === "grok_compare_models") {
          const prompt = String(args.prompt ?? "").trim();
          if (!prompt) {
            return jsonRpcError(id, -32602, "Missing required argument: prompt");
          }
          const apiKey = env.XAI_API_KEY ?? "";
          const useDemo = args.demo !== undefined ? Boolean(args.demo) : !apiKey;
          const result = await runSuite(
            {
              name: "MCP Ad-hoc Comparison",
              cases: [{ id: "compare-1", name: "Ad-hoc prompt", input: prompt }],
            },
            {
              models: args.models,
              region: args.region ?? "global",
              tools: args.tools ?? [],
              demo: useDemo,
              apiKey,
            }
          );

          return jsonRpcResult(id, {
            content: [
              { type: "text", text: formatMarkdownReport(result) },
              { type: "text", text: JSON.stringify(result, null, 2) },
            ],
          });
        }

        if (toolName === "grok_run_eval_suite") {
          const suitePath = String(args.suitePath ?? "").trim();
          if (!suitePath) {
            return jsonRpcError(id, -32602, "Missing required argument: suitePath");
          }
          const suite = await loadSuite(suitePath);
          const apiKey = env.XAI_API_KEY ?? "";
          const useDemo = args.demo !== undefined ? Boolean(args.demo) : !apiKey;
          const result = await runSuite(suite, {
            models: args.models,
            region: args.region,
            demo: useDemo,
            apiKey,
          });

          return jsonRpcResult(id, {
            content: [
              { type: "text", text: formatMarkdownReport(result) },
              { type: "text", text: JSON.stringify(result, null, 2) },
            ],
          });
        }

        return jsonRpcError(id, -32601, `Unknown tool: ${toolName}`);
      }

      default:
        return hasId ? jsonRpcError(id, -32601, `Method not found: ${method}`) : null;
    }
  } catch (err) {
    return hasId ? jsonRpcError(id, -32603, err.message) : null;
  }
}

/**
 * Start the stdio MCP server for Grok Build / editor integrations.
 */
export function startMcpServer() {
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on("line", async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let msg;
    try {
      msg = JSON.parse(trimmed);
    } catch {
      process.stdout.write(`${JSON.stringify(jsonRpcError(null, -32700, "Parse error"))}\n`);
      return;
    }
    const response = await handleJsonRpcMessage(msg, process.env);
    if (response) {
      process.stdout.write(`${JSON.stringify(response)}\n`);
    }
  });
}
