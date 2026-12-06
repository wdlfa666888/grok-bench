# grok-bench

Zero-dependency evaluation, server-tool grounding, and MCP benchmark workbench for **xAI's Grok 4 Responses API** (`grok-4.7`, `grok-4.6`, `grok-4.5`).

Compare latency, token footprint, estimated cost, and deterministic assertion pass rates across Grok models from your terminal, local web workbench, GitHub Pages, or **Grok Build** via MCP.

## Features

- **Zero External Dependencies**: Pure Node.js (`>=20`) ESM codebase and a self-contained single-file web UI (`docs/index.html`).
- **xAI `/v1/responses` First-Class Support**: Supports both global (`https://api.x.ai/v1`) and US regional (`https://us.api.x.ai/v1`) endpoints, plus native server-side tools (`web_search`, `x_search`, `code_interpreter`).
- **Deterministic Assertion Engine**: Validate outputs with `contains`, `not_contains`, `regex`, `json_valid` (with `requiredKeys`), `min_length`, `max_length`, and `max_latency_ms`.
- **Offline Demo Mode (`--demo`)**: Run complete benchmark suites, CLI comparisons, MCP tools, and the web workbench offline without an API key.
- **Built-in MCP Server (`grok-bench mcp`)**: Exposes `grok_list_models`, `grok_compare_models`, and `grok_run_eval_suite` over stdio JSON-RPC 2.0.
- **Interactive Web Workbench (`grok-bench ui` or GitHub Pages)**: Side-by-side latency bars, token telemetry, assertion badges, and synchronized `curl` / Python / Node.js snippet generator.

## Quickstart

```bash
git clone https://github.com/wdlfa666888/grok-bench.git
cd grok-bench

# Run automated tests
npm test

# Run the coding benchmark suite offline (no API key required)
npm run demo
```

To run against the live xAI API:

```bash
export XAI_API_KEY="xai-..."
node bin/grok-bench.mjs run evals/grok-coding.json --report reports/latest.md
```

## CLI Commands

```bash
# Run an evaluation suite
node bin/grok-bench.mjs run evals/grok-coding.json --demo
node bin/grok-bench.mjs run evals/grok-grounding.json --region us --demo

# Compare a single prompt across models with server tools
node bin/grok-bench.mjs compare "Write a TypeScript LRU cache" --models grok-4.7,grok-4.6 --tools code_interpreter --demo

# Start the interactive web workbench (http://127.0.0.1:4173)
node bin/grok-bench.mjs ui --port 4173

# Start the stdio MCP server
node bin/grok-bench.mjs mcp
```

### Flags

| Flag | Description | Default |
| --- | --- | --- |
| `--models <m1,m2>` | Comma-separated Grok model IDs | `grok-4.7,grok-4.6,grok-4.5` |
| `--region <global\|us>` | xAI endpoint region | `global` |
| `--tools <t1,t2>` | `web_search`, `x_search`, `code_interpreter` | none |
| `--demo` | Deterministic offline demo mode | `false` |
| `--report <path>` | Save a Markdown report | none |
| `--json <path>` | Save raw JSON run telemetry | none |
| `--port <num>` | Port for `grok-bench ui` | `4173` |

## Grok Build / Editor MCP Integration

Add `grok-bench` as a local stdio MCP server so your coding agent can benchmark prompts and eval suites directly:

```json
{
  "mcpServers": {
    "grok-bench": {
      "command": "node",
      "args": ["/path/to/grok-bench/bin/grok-bench.mjs", "mcp"],
      "env": {
        "XAI_API_KEY": "${XAI_API_KEY}"
      }
    }
  }
}
```

Available MCP tools:
- `grok_list_models` — Lists supported models, regional endpoints, and server-side tools.
- `grok_compare_models` — Runs an ad-hoc prompt across selected Grok models.
- `grok_run_eval_suite` — Runs a JSON evaluation suite and returns Markdown + JSON metrics.

## Eval Suite Schema

```json
{
  "name": "Grok Coding Benchmark",
  "region": "global",
  "models": ["grok-4.7", "grok-4.6", "grok-4.5"],
  "cases": [
    {
      "id": "ts-rate-limiter",
      "input": "Write a TypeScript TokenBucketRateLimiter class.",
      "tools": ["code_interpreter"],
      "assertions": [
        { "type": "contains", "value": "TokenBucketRateLimiter" },
        { "type": "max_latency_ms", "value": 5000 }
      ]
    }
  ]
}
```

## GitHub Pages Live Workbench

`docs/index.html` is completely self-contained with zero build step. In your GitHub repository settings, set **Pages -> Deploy from a branch -> `main` / `docs`** to host the live interactive workbench directly.

## License

[MIT](./LICENSE) © 2026 wdlfa666888
