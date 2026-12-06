import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { loadSuite, runSuite } from "../src/runner.mjs";
import { formatConsoleTable, formatMarkdownReport } from "../src/reporter.mjs";
import { handleJsonRpcMessage } from "../src/mcp.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const CODING_SUITE_PATH = join(__dirname, "..", "evals", "grok-coding.json");

test("runSuite executes evals/grok-coding.json in demo mode and produces valid reports", async () => {
  const suite = await loadSuite(CODING_SUITE_PATH);
  const result = await runSuite(suite, { demo: true });

  assert.equal(result.models.length, 3);
  assert.equal(result.runs.length, 9);
  for (const model of result.models) {
    assert.equal(result.summary[model].passRate, 1);
  }

  const consoleOut = formatConsoleTable(result);
  assert.match(consoleOut, /grok-4\.7/);
  assert.match(consoleOut, /\[PASS \]/);

  const mdOut = formatMarkdownReport(result);
  assert.match(mdOut, /# grok-bench Report:/);
  assert.match(mdOut, /\| `grok-4\.7` \|/);
});

test("MCP server handles initialize, tools/list, and tools/call cleanly", async () => {
  const initRes = await handleJsonRpcMessage({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {},
  });
  assert.equal(initRes.result.serverInfo.name, "grok-bench");

  const listRes = await handleJsonRpcMessage({
    jsonrpc: "2.0",
    id: 2,
    method: "tools/list",
    params: {},
  });
  const toolNames = listRes.result.tools.map((t) => t.name);
  assert.deepEqual(toolNames, [
    "grok_list_models",
    "grok_compare_models",
    "grok_run_eval_suite",
  ]);

  const callRes = await handleJsonRpcMessage({
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: {
      name: "grok_compare_models",
      arguments: {
        prompt: "Write a TypeScript LRU cache",
        models: ["grok-4.7", "grok-4.6"],
        demo: true,
      },
    },
  });
  assert.equal(callRes.result.content.length, 2);
  assert.match(callRes.result.content[0].text, /grok-bench Report/);
});
