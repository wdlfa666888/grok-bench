import test from "node:test";
import assert from "node:assert/strict";
import { evaluateAssertions, extractJsonBlock } from "../src/assertions.mjs";

test("extractJsonBlock parses raw and fenced JSON blocks", () => {
  assert.deepEqual(extractJsonBlock('{"ok":true,"count":2}'), { ok: true, count: 2 });

  const fenced = 'Here is the review:\n```json\n{"summary":"ok","severity":"low"}\n```';
  assert.deepEqual(extractJsonBlock(fenced), { summary: "ok", severity: "low" });
});

test("evaluateAssertions validates contains, not_contains, regex, length, and latency", () => {
  const output = "export class TokenBucketRateLimiter { allow() { return true; } }";
  const result = evaluateAssertions(output, 420, [
    { type: "contains", value: "TokenBucketRateLimiter" },
    { type: "not_contains", value: "TODO" },
    { type: "regex", pattern: "allow\\s*\\(\\)" },
    { type: "min_length", value: 20 },
    { type: "max_length", value: 500 },
    { type: "max_latency_ms", value: 1000 },
  ]);

  assert.equal(result.passed, true);
  assert.equal(result.score, 1);
  assert.equal(result.results.length, 6);
});

test("evaluateAssertions validates json_valid requiredKeys and reports failures", () => {
  const valid = evaluateAssertions('{"summary":"good","severity":"low","issues":[]}', 100, [
    { type: "json_valid", requiredKeys: ["summary", "severity", "issues"] },
  ]);
  assert.equal(valid.passed, true);

  const missingKey = evaluateAssertions('{"summary":"good"}', 100, [
    { type: "json_valid", requiredKeys: ["summary", "severity"] },
  ]);
  assert.equal(missingKey.passed, false);
  assert.match(missingKey.results[0].detail, /missing keys: severity/i);
});
