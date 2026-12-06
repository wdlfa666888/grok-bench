import { readFile } from "node:fs/promises";
import { callGrokResponses } from "./client.mjs";
import { evaluateAssertions } from "./assertions.mjs";
import { estimateCostUsd } from "./presets.mjs";

/**
 * Load and validate a JSON evaluation suite file.
 * @param {string} filePath
 * @returns {Promise<object>}
 */
export async function loadSuite(filePath) {
  const raw = await readFile(filePath, "utf8");
  const suite = JSON.parse(raw);

  if (!suite || typeof suite !== "object") {
    throw new Error(`Invalid suite file: ${filePath}`);
  }
  if (!Array.isArray(suite.cases) || suite.cases.length === 0) {
    throw new Error(`Suite "${filePath}" must contain a non-empty "cases" array`);
  }

  return suite;
}

function percentile95(values) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1);
  return sorted[idx];
}

/**
 * Execute an evaluation suite across all specified models with bounded concurrency.
 *
 * @param {object} suite
 * @param {object} [options]
 * @returns {Promise<object>}
 */
export async function runSuite(suite, options = {}) {
  const models =
    Array.isArray(options.models) && options.models.length > 0
      ? options.models
      : Array.isArray(suite.models) && suite.models.length > 0
        ? suite.models
        : ["grok-4.7", "grok-4.6", "grok-4.5"];

  const region = options.region ?? suite.region ?? "global";
  const demo = Boolean(options.demo);
  const apiKey = options.apiKey ?? process.env.XAI_API_KEY ?? "";
  const concurrency = Math.max(1, Number(options.concurrency ?? 4));
  const defaultTools = Array.isArray(options.tools) ? options.tools : suite.tools ?? [];

  const tasks = [];
  for (const testCase of suite.cases) {
    for (const model of models) {
      tasks.push({ testCase, model });
    }
  }

  const runs = new Array(tasks.length);
  let cursor = 0;

  async function worker() {
    while (cursor < tasks.length) {
      const idx = cursor;
      cursor += 1;
      const { testCase, model } = tasks[idx];
      const caseTools = Array.isArray(testCase.tools) ? testCase.tools : defaultTools;

      try {
        const res = await callGrokResponses({
          apiKey,
          region,
          endpointMode: options.endpointMode ?? suite.endpointMode ?? "responses",
          model,
          input: testCase.input,
          system: testCase.system ?? suite.system,
          tools: caseTools,
          temperature: testCase.temperature ?? suite.temperature,
          maxOutputTokens: testCase.maxOutputTokens ?? suite.maxOutputTokens,
          fetchImpl: options.fetchImpl,
          demo,
        });

        const evaluation = evaluateAssertions(res.text, res.latencyMs, testCase.assertions ?? []);
        const estimatedCostUsd = estimateCostUsd(model, res.usage, region);

        runs[idx] = {
          caseId: testCase.id,
          caseName: testCase.name ?? testCase.id,
          model,
          region,
          tools: caseTools,
          input: testCase.input,
          output: res.text,
          latencyMs: res.latencyMs,
          usage: res.usage,
          estimatedCostUsd,
          passed: evaluation.passed,
          score: evaluation.score,
          assertions: evaluation.results,
          error: null,
          demo: res.demo,
        };
      } catch (err) {
        runs[idx] = {
          caseId: testCase.id,
          caseName: testCase.name ?? testCase.id,
          model,
          region,
          tools: caseTools,
          input: testCase.input,
          output: "",
          latencyMs: 0,
          usage: { inputTokens: 0, outputTokens: 0, reasoningTokens: 0, totalTokens: 0 },
          estimatedCostUsd: 0,
          passed: false,
          score: 0,
          assertions: [],
          error: err.message,
          demo,
        };
      }
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, tasks.length) }, () => worker());
  await Promise.all(workers);

  const summary = {};
  for (const model of models) {
    const modelRuns = runs.filter((r) => r.model === model);
    const totalCases = modelRuns.length;
    const passedCases = modelRuns.filter((r) => r.passed).length;
    const latencies = modelRuns.filter((r) => !r.error).map((r) => r.latencyMs);
    const avgLatencyMs =
      latencies.length > 0
        ? Math.round(latencies.reduce((acc, v) => acc + v, 0) / latencies.length)
        : 0;
    const totalInputTokens = modelRuns.reduce((acc, r) => acc + (r.usage?.inputTokens ?? 0), 0);
    const totalOutputTokens = modelRuns.reduce((acc, r) => acc + (r.usage?.outputTokens ?? 0), 0);
    const totalTokens = modelRuns.reduce((acc, r) => acc + (r.usage?.totalTokens ?? 0), 0);
    const estimatedCostUsd = Number(
      modelRuns.reduce((acc, r) => acc + (r.estimatedCostUsd ?? 0), 0).toFixed(6)
    );

    summary[model] = {
      model,
      totalCases,
      passedCases,
      passRate: totalCases > 0 ? Number((passedCases / totalCases).toFixed(4)) : 0,
      avgLatencyMs,
      p95LatencyMs: percentile95(latencies),
      totalInputTokens,
      totalOutputTokens,
      totalTokens,
      estimatedCostUsd,
    };
  }

  return {
    suiteName: suite.name ?? "Custom Eval Suite",
    description: suite.description ?? "",
    region,
    demo,
    models,
    createdAt: new Date().toISOString(),
    summary,
    runs,
  };
}
