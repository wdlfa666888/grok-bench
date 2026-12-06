import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { loadSuite, runSuite } from "./runner.mjs";
import { formatConsoleTable, formatMarkdownReport } from "./reporter.mjs";
import { startMcpServer } from "./mcp.mjs";
import { startUiServer } from "./server.mjs";

const HELP_TEXT = `
grok-bench — Zero-dependency eval, grounding & MCP benchmark workbench for xAI Grok 4

Usage:
  grok-bench run <suite.json> [options]      Run a JSON evaluation suite across Grok models
  grok-bench compare "<prompt>" [options]    Compare a single prompt across models side-by-side
  grok-bench ui [--port 4173]                Start the interactive local web workbench
  grok-bench mcp                             Start the stdio MCP server (for Grok Build / editors)
  grok-bench --help                          Show this help message

Options:
  --models <m1,m2>    Comma-separated model IDs (default: grok-4.7,grok-4.6,grok-4.5)
  --region <region>   Endpoint region: global (api.x.ai/v1) or us (us.api.x.ai/v1)
  --tools <t1,t2>     Server-side tools: web_search,x_search,code_interpreter
  --demo              Run offline with deterministic demo outputs (no XAI_API_KEY needed)
  --report <path>     Write a Markdown benchmark report to <path>
  --json <path>       Write full JSON results to <path>
  --port <num>        Port for "ui" command (default: 4173)
  -h, --help          Show help

Environment:
  XAI_API_KEY         Required for live requests unless --demo is passed
`.trim();

/**
 * Parse CLI arguments into a structured command + options object.
 * @param {string[]} argv
 */
export function parseArgs(argv) {
  const positionals = [];
  const options = {
    models: null,
    region: "global",
    tools: [],
    demo: false,
    report: null,
    json: null,
    port: 4173,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      options.help = true;
    } else if (arg === "--demo") {
      options.demo = true;
    } else if (arg === "--models" && argv[i + 1]) {
      options.models = argv[++i].split(",").map((s) => s.trim()).filter(Boolean);
    } else if (arg === "--region" && argv[i + 1]) {
      options.region = argv[++i].trim();
    } else if (arg === "--tools" && argv[i + 1]) {
      options.tools = argv[++i].split(",").map((s) => s.trim()).filter(Boolean);
    } else if (arg === "--report" && argv[i + 1]) {
      options.report = argv[++i];
    } else if (arg === "--json" && argv[i + 1]) {
      options.json = argv[++i];
    } else if (arg === "--port" && argv[i + 1]) {
      options.port = Number(argv[++i]) || 4173;
    } else if (!arg.startsWith("-")) {
      positionals.push(arg);
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  return {
    command: positionals[0] ?? "help",
    target: positionals.slice(1).join(" "),
    options,
  };
}

async function writeOutputs(result, options) {
  if (options.report) {
    await mkdir(dirname(options.report), { recursive: true });
    await writeFile(options.report, formatMarkdownReport(result), "utf8");
    console.log(`\nSaved Markdown report to ${options.report}`);
  }
  if (options.json) {
    await mkdir(dirname(options.json), { recursive: true });
    await writeFile(options.json, JSON.stringify(result, null, 2), "utf8");
    console.log(`Saved JSON results to ${options.json}`);
  }
}

/**
 * Execute the CLI with the provided argv slice.
 * @param {string[]} argv
 * @returns {Promise<number>} exit code
 */
export async function runCli(argv) {
  const { command, target, options } = parseArgs(argv);

  if (options.help || command === "help") {
    console.log(HELP_TEXT);
    return 0;
  }

  if (command === "mcp") {
    startMcpServer();
    return 0;
  }

  if (command === "ui") {
    const { url } = await startUiServer({ port: options.port });
    console.log(`grok-bench workbench running at ${url}`);
    console.log("Press Ctrl+C to stop.");
    return 0;
  }

  if (command === "run") {
    if (!target) {
      throw new Error("Missing <suite.json> path. Example: grok-bench run evals/grok-coding.json --demo");
    }
    const suite = await loadSuite(target);
    const result = await runSuite(suite, {
      models: options.models,
      region: options.region,
      tools: options.tools,
      demo: options.demo,
    });
    console.log(formatConsoleTable(result));
    await writeOutputs(result, options);
    const hasFailures = result.runs.some((r) => !r.passed || r.error);
    return hasFailures ? 1 : 0;
  }

  if (command === "compare") {
    if (!target) {
      throw new Error('Missing prompt. Example: grok-bench compare "Write a TypeScript LRU cache" --demo');
    }
    const suite = {
      name: "Ad-hoc Prompt Comparison",
      cases: [{ id: "prompt-1", name: "Prompt", input: target }],
    };
    const result = await runSuite(suite, {
      models: options.models,
      region: options.region,
      tools: options.tools,
      demo: options.demo,
    });
    console.log(formatConsoleTable(result));
    console.log("\nOutputs:");
    for (const r of result.runs) {
      console.log(`\n--- ${r.model} (${r.latencyMs} ms, ${r.usage.totalTokens} tokens) ---`);
      console.log(r.error ? `ERROR: ${r.error}` : r.output);
    }
    await writeOutputs(result, options);
    const hasErrors = result.runs.some((r) => Boolean(r.error));
    return hasErrors ? 1 : 0;
  }

  throw new Error(`Unknown command "${command}". Run "grok-bench --help" for usage.`);
}
