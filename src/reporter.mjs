/**
 * Human-readable console table and GitHub-flavored Markdown report formatters.
 */

function padRight(value, width) {
  const s = String(value);
  return s.length >= width ? s : s + " ".repeat(width - s.length);
}

/**
 * Render an aligned plain-text summary table + per-case status lines.
 * @param {object} runResult
 * @returns {string}
 */
export function formatConsoleTable(runResult) {
  const modeLabel = runResult.demo ? "DEMO (offline)" : "LIVE (xAI API)";
  const lines = [
    `grok-bench | Suite: ${runResult.suiteName} | Region: ${runResult.region} | Mode: ${modeLabel}`,
    "",
  ];

  const headers = ["Model", "Pass Rate", "Avg Latency", "P95 Latency", "Tokens (In/Out)", "Est. Cost"];
  const rows = runResult.models.map((m) => {
    const s = runResult.summary[m];
    return [
      s.model,
      `${Math.round(s.passRate * 100)}% (${s.passedCases}/${s.totalCases})`,
      `${s.avgLatencyMs} ms`,
      `${s.p95LatencyMs} ms`,
      `${s.totalInputTokens} / ${s.totalOutputTokens}`,
      `$${s.estimatedCostUsd.toFixed(5)}`,
    ];
  });

  const widths = headers.map((h, i) =>
    Math.max(h.length, ...rows.map((r) => String(r[i]).length))
  );

  const renderRow = (cols) => cols.map((c, i) => padRight(c, widths[i])).join("  |  ");
  const separator = widths.map((w) => "-".repeat(w)).join("--+--");

  lines.push(renderRow(headers));
  lines.push(separator);
  for (const row of rows) {
    lines.push(renderRow(row));
  }

  lines.push("");
  lines.push("Case Breakdown:");
  for (const r of runResult.runs) {
    const badge = r.error ? "ERROR" : r.passed ? "PASS " : "FAIL ";
    const detail = r.error
      ? r.error
      : `${r.latencyMs}ms, ${r.usage.totalTokens} tok, ${r.assertions.filter((a) => a.passed).length}/${r.assertions.length} assertions`;
    lines.push(`  [${badge}] ${r.caseId} @ ${r.model} — ${detail}`);
  }

  return lines.join("\n");
}

/**
 * Render a GitHub-flavored Markdown report with summary metrics and case outputs.
 * @param {object} runResult
 * @returns {string}
 */
export function formatMarkdownReport(runResult) {
  const modeLabel = runResult.demo ? "Demo (Offline)" : "Live (xAI API)";
  const lines = [
    `# grok-bench Report: ${runResult.suiteName}`,
    "",
    `- **Mode**: ${modeLabel}`,
    `- **Region**: \`${runResult.region}\``,
    `- **Generated**: ${runResult.createdAt}`,
    "",
    "## Model Summary",
    "",
    "| Model | Pass Rate | Avg Latency | P95 Latency | Input Tokens | Output Tokens | Total Tokens | Est. Cost (USD) |",
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
  ];

  for (const m of runResult.models) {
    const s = runResult.summary[m];
    lines.push(
      `| \`${s.model}\` | ${Math.round(s.passRate * 100)}% (${s.passedCases}/${s.totalCases}) | ${s.avgLatencyMs} ms | ${s.p95LatencyMs} ms | ${s.totalInputTokens} | ${s.totalOutputTokens} | ${s.totalTokens} | $${s.estimatedCostUsd.toFixed(5)} |`
    );
  }

  lines.push("", "## Case Breakdown", "");

  for (const r of runResult.runs) {
    const status = r.error ? "ERROR" : r.passed ? "PASS" : "FAIL";
    lines.push(`### \`${r.caseId}\` — \`${r.model}\` (${status})`);
    lines.push("");
    lines.push(`- **Latency**: ${r.latencyMs} ms`);
    lines.push(`- **Tokens**: ${r.usage.totalTokens} (in: ${r.usage.inputTokens}, out: ${r.usage.outputTokens}, reasoning: ${r.usage.reasoningTokens})`);
    if (r.tools?.length) {
      lines.push(`- **Tools**: ${r.tools.map((t) => `\`${t}\``).join(", ")}`);
    }
    if (r.error) {
      lines.push(`- **Error**: ${r.error}`);
    } else if (r.assertions.length > 0) {
      lines.push("- **Assertions**:");
      for (const a of r.assertions) {
        lines.push(`  - [${a.passed ? "x" : " "}] \`${a.type}\`: ${a.detail}`);
      }
    }
    lines.push("");
  }

  return lines.join("\n");
}
