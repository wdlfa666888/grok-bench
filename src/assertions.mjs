/**
 * Deterministic assertion engine for evaluating Grok model responses.
 */

/**
 * Extract JSON from raw text or a fenced ```json ... ``` markdown block.
 * @param {string} text
 * @returns {any}
 */
export function extractJsonBlock(text) {
  const trimmed = String(text ?? "").trim();
  if (!trimmed) {
    throw new Error("Empty output cannot be parsed as JSON");
  }

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    // Fallback: locate outermost object or array slice if prose surrounds JSON
    const objStart = candidate.indexOf("{");
    const objEnd = candidate.lastIndexOf("}");
    if (objStart !== -1 && objEnd > objStart) {
      return JSON.parse(candidate.slice(objStart, objEnd + 1));
    }
    const arrStart = candidate.indexOf("[");
    const arrEnd = candidate.lastIndexOf("]");
    if (arrStart !== -1 && arrEnd > arrStart) {
      return JSON.parse(candidate.slice(arrStart, arrEnd + 1));
    }
    throw new Error("Output does not contain valid JSON");
  }
}

function runSingleAssertion(outputText, latencyMs, assertion) {
  const text = String(outputText ?? "");
  const type = assertion?.type;

  switch (type) {
    case "contains": {
      const needle = String(assertion.value ?? "");
      const haystack = assertion.caseSensitive ? text : text.toLowerCase();
      const target = assertion.caseSensitive ? needle : needle.toLowerCase();
      const passed = haystack.includes(target);
      return {
        type,
        passed,
        detail: passed ? `Contains "${needle}"` : `Missing expected substring "${needle}"`,
      };
    }

    case "not_contains": {
      const needle = String(assertion.value ?? "");
      const haystack = assertion.caseSensitive ? text : text.toLowerCase();
      const target = assertion.caseSensitive ? needle : needle.toLowerCase();
      const passed = !haystack.includes(target);
      return {
        type,
        passed,
        detail: passed ? `Does not contain "${needle}"` : `Unexpected substring "${needle}" found`,
      };
    }

    case "regex": {
      const re = new RegExp(assertion.pattern, assertion.flags ?? "i");
      const passed = re.test(text);
      return {
        type,
        passed,
        detail: passed
          ? `Matched /${assertion.pattern}/${assertion.flags ?? "i"}`
          : `Did not match /${assertion.pattern}/${assertion.flags ?? "i"}`,
      };
    }

    case "json_valid": {
      try {
        const parsed = extractJsonBlock(text);
        const requiredKeys = Array.isArray(assertion.requiredKeys) ? assertion.requiredKeys : [];
        const missingKeys = requiredKeys.filter(
          (k) => parsed === null || typeof parsed !== "object" || !(k in parsed)
        );
        const passed = missingKeys.length === 0;
        return {
          type,
          passed,
          detail: passed
            ? requiredKeys.length > 0
              ? `Valid JSON with required keys: ${requiredKeys.join(", ")}`
              : "Valid JSON"
            : `Valid JSON, but missing keys: ${missingKeys.join(", ")}`,
        };
      } catch (err) {
        return {
          type,
          passed: false,
          detail: err.message,
        };
      }
    }

    case "max_latency_ms": {
      const limit = Number(assertion.value);
      const passed = Number.isFinite(limit) && latencyMs <= limit;
      return {
        type,
        passed,
        detail: passed
          ? `Latency ${latencyMs}ms <= ${limit}ms`
          : `Latency ${latencyMs}ms exceeded limit ${limit}ms`,
      };
    }

    case "min_length": {
      const minLen = Number(assertion.value ?? 0);
      const passed = text.length >= minLen;
      return {
        type,
        passed,
        detail: passed
          ? `Length ${text.length} >= ${minLen}`
          : `Length ${text.length} < ${minLen}`,
      };
    }

    case "max_length": {
      const maxLen = Number(assertion.value ?? Infinity);
      const passed = text.length <= maxLen;
      return {
        type,
        passed,
        detail: passed
          ? `Length ${text.length} <= ${maxLen}`
          : `Length ${text.length} > ${maxLen}`,
      };
    }

    default:
      return {
        type: String(type ?? "unknown"),
        passed: false,
        detail: `Unsupported assertion type "${type}"`,
      };
  }
}

/**
 * Evaluate a list of assertions against a model output and latency measurement.
 * @param {string} outputText
 * @param {number} latencyMs
 * @param {Array<object>} [assertions=[]]
 * @returns {{ passed: boolean, score: number, results: Array<{ type: string, passed: boolean, detail: string }> }}
 */
export function evaluateAssertions(outputText, latencyMs, assertions = []) {
  if (!Array.isArray(assertions) || assertions.length === 0) {
    return { passed: true, score: 1, results: [] };
  }

  const results = assertions.map((a) => runSingleAssertion(outputText, latencyMs, a));
  const passedCount = results.filter((r) => r.passed).length;
  return {
    passed: passedCount === results.length,
    score: Number((passedCount / results.length).toFixed(4)),
    results,
  };
}
