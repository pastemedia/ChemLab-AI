import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const cwd = mkdtempSync(join(tmpdir(), "chemlab-tests-"));
console.log("Browser screenshots", cwd);
for (const suite of [
  "check-student",
  "check-import-calibration",
  "check-online-stock",
  "check-tutor-model",
  "check-pubchem-reaction",
  "check-instrument-data",
  "check-experiment",
  "check-research",
  "check",
  "check-effects",
  "check-graph",
  "check-audit",
  "check-ux",
]) {
  const file = fileURLToPath(new URL(suite + ".mjs", import.meta.url));
  execFileSync(process.execPath, [file], { cwd, stdio: "inherit" });
}
