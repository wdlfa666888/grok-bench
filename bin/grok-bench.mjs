#!/usr/bin/env node
import { runCli } from "../src/cli.mjs";

runCli(process.argv.slice(2))
  .then((code) => {
    if (process.argv[2] !== "ui" && process.argv[2] !== "mcp") {
      process.exitCode = code;
    }
  })
  .catch((err) => {
    console.error(`Error: ${err.message}`);
    process.exitCode = 1;
  });
