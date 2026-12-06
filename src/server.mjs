import { createServer } from "node:http";
import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { GROK_MODELS, SERVER_TOOLS, XAI_ENDPOINTS } from "./presets.mjs";
import { runSuite } from "./runner.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = join(__dirname, "..");
const DOCS_INDEX = join(ROOT_DIR, "docs", "index.html");
const EVALS_DIR = join(ROOT_DIR, "evals");

async function readBundledSuites() {
  try {
    const files = (await readdir(EVALS_DIR)).filter((f) => f.endsWith(".json")).sort();
    const suites = [];
    for (const file of files) {
      const raw = await readFile(join(EVALS_DIR, file), "utf8");
      suites.push({ file, ...JSON.parse(raw) });
    }
    return suites;
  } catch {
    return [];
  }
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

/**
 * Start the local grok-bench interactive workbench server.
 * @param {{ port?: number, host?: string }} [opts]
 * @returns {Promise<{ server: import("node:http").Server, url: string, close: () => Promise<void> }>}
 */
export async function startUiServer({ port = 4173, host = "127.0.0.1" } = {}) {
  const server = createServer(async (req, res) => {
    const reqUrl = new URL(req.url || "/", `http://${req.headers.host || host}`);

    try {
      if (req.method === "GET" && (reqUrl.pathname === "/" || reqUrl.pathname === "/index.html")) {
        const html = await readFile(DOCS_INDEX, "utf8");
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(html);
        return;
      }

      if (req.method === "GET" && reqUrl.pathname === "/api/presets") {
        const suites = await readBundledSuites();
        sendJson(res, 200, {
          endpoints: XAI_ENDPOINTS,
          serverTools: SERVER_TOOLS,
          models: GROK_MODELS,
          hasEnvApiKey: Boolean(process.env.XAI_API_KEY),
          suites,
        });
        return;
      }

      if (req.method === "POST" && reqUrl.pathname === "/api/compare") {
        const body = await readJsonBody(req);
        const models = Array.isArray(body.models) && body.models.length > 0
          ? body.models
          : ["grok-4.7", "grok-4.6", "grok-4.5"];
        const region = body.region === "us" ? "us" : "global";
        const tools = Array.isArray(body.tools) ? body.tools : [];
        const demo = Boolean(body.demo);
        const apiKey = body.apiKey || process.env.XAI_API_KEY || "";

        const suite = body.suite?.cases?.length
          ? body.suite
          : {
              name: "Interactive Workbench Comparison",
              cases: [
                {
                  id: "interactive-1",
                  name: "Custom Prompt",
                  input: String(body.prompt ?? "").trim() || "Write a TypeScript token-bucket rate limiter.",
                  assertions: Array.isArray(body.assertions) ? body.assertions : [],
                },
              ],
            };

        const result = await runSuite(suite, {
          models,
          region,
          tools,
          demo,
          apiKey,
        });
        sendJson(res, 200, result);
        return;
      }

      sendJson(res, 404, { error: `Not found: ${req.method} ${reqUrl.pathname}` });
    } catch (err) {
      sendJson(res, 500, { error: err.message });
    }
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, resolve);
  });

  const addr = server.address();
  const actualPort = typeof addr === "object" && addr ? addr.port : port;
  const url = `http://${host}:${actualPort}`;

  return {
    server,
    url,
    close: () =>
      new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}
