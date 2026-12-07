// Typecheck the files this session changed before Claude finishes (Stop hook).
// `node stop-checks.mjs start` (SessionStart) records what was already uncommitted, so Jonas's own
// work in progress never blocks a session. Exit 2 sends errors back to Claude; after three failed
// rounds the hook only warns, so a state the session cannot fix never traps it in a loop.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const MAX_BLOCKS = 3;
const CHECK_TIMEOUT_MS = 90_000;
const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const mode = process.argv[2] === "start" ? "start" : "stop";

let input = {};
try {
  input = JSON.parse(readFileSync(0, "utf8") || "{}");
} catch {}
const session = String(input.session_id || "unknown").replace(/[^\w-]/g, "");
const repoKey = createHash("sha256").update(root).digest("hex").slice(0, 12);
const sessionFile = path.join(tmpdir(), `habit-tracker-checks-${repoKey}-${session}.json`);
const passedFile = path.join(tmpdir(), `habit-tracker-checks-${repoKey}-passed.json`);

const readJson = (file) => {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return {};
  }
};
const fileHash = (file) => {
  try {
    return createHash("sha256").update(readFileSync(path.join(root, file))).digest("hex");
  } catch {
    return "missing";
  }
};

function uncommittedFiles() {
  const run = spawnSync("git", ["status", "--porcelain=v1", "-z", "-uall"], { cwd: root, encoding: "utf8" });
  if (run.status !== 0) return null;
  const fields = run.stdout.split("\0").filter(Boolean);
  const files = [];
  for (let i = 0; i < fields.length; i++) {
    const entry = fields[i];
    files.push(entry.slice(3));
    if (entry[0] === "R" || entry[0] === "C") i++; // the next field is the old path
  }
  return files;
}

const files = uncommittedFiles();
if (!files) process.exit(0);

if (mode === "start") {
  if (existsSync(sessionFile)) process.exit(0); // resume or compact: keep the original baseline
  const baseline = Object.fromEntries(files.map((f) => [f, fileHash(f)]));
  writeFileSync(sessionFile, JSON.stringify({ baseline, blocks: 0 }));
  process.exit(0);
}

const state = readJson(sessionFile);
const baseline = state.baseline || {};
const mine = files.filter((f) => baseline[f] !== fileHash(f));

const checks = [
  {
    name: "Frontend (vue-tsc)",
    when: (f) => f.startsWith("frontend/src/") && /\.(ts|tsx|vue)$/.test(f),
    cwd: "frontend",
    bin: "node_modules/vue-tsc/bin/vue-tsc.js",
    args: ["--noEmit", "-p", "tsconfig.app.json"],
  },
  {
    name: "Frontend-Konfiguration (tsc)",
    when: (f) => f === "frontend/vite.config.ts",
    cwd: "frontend",
    bin: "node_modules/typescript/bin/tsc",
    args: ["-p", "tsconfig.node.json"],
  },
  {
    name: "Frontend-E2E (tsc)",
    when: (f) => (f.startsWith("frontend/e2e/") && f.endsWith(".ts")) || f === "frontend/playwright.config.ts",
    cwd: "frontend",
    bin: "node_modules/typescript/bin/tsc",
    args: ["-p", "tsconfig.e2e.json"],
  },
  {
    name: "Backend (tsc, wie der Build)",
    when: (f) => f.startsWith("backend/src/") && f.endsWith(".ts"),
    cwd: "backend",
    bin: "node_modules/typescript/bin/tsc",
    args: ["--noEmit", "-p", "tsconfig.build.json"],
  },
  {
    name: "Backend-Tests (tsc)",
    when: (f) =>
      (f.startsWith("backend/test/") || f.startsWith("backend/scripts/") || f.startsWith("backend/src/")) &&
      f.endsWith(".ts") &&
      f !== "backend/test/contract.check.ts",
    cwd: "backend",
    bin: "node_modules/typescript/bin/tsc",
    args: ["-p", "tsconfig.test.json"],
  },
  {
    name: "API-Vertrag Backend/Frontend (tsc)",
    when: (f) =>
      (f.startsWith("backend/src/") && f.endsWith(".ts")) ||
      f.startsWith("frontend/src/types/") ||
      f === "backend/test/contract.check.ts",
    cwd: "backend",
    bin: "node_modules/typescript/bin/tsc",
    args: ["-p", "tsconfig.contract.json"],
  },
].filter((check) => mine.some(check.when) && existsSync(path.join(root, check.cwd, check.bin)));

if (checks.length === 0) process.exit(0);

const fingerprint = createHash("sha256")
  .update(mine.sort().map((f) => `${f}:${fileHash(f)}`).join("\n"))
  .digest("hex");
const passed = readJson(passedFile);
if (passed.fingerprint === fingerprint) process.exit(0);
if (state.failed === fingerprint) process.exit(0); // nothing changed since the last reported failure

const failures = [];
const skipped = [];
for (const check of checks) {
  const run = spawnSync(process.execPath, [check.bin, ...check.args], {
    cwd: path.join(root, check.cwd),
    encoding: "utf8",
    timeout: CHECK_TIMEOUT_MS,
  });
  if (run.error || run.signal) {
    skipped.push(`${check.name}: ${run.error?.message || run.signal}`);
  } else if (run.status !== 0) {
    const output = `${run.stdout}${run.stderr}`.trim().split("\n").slice(0, 60).join("\n");
    failures.push(`## ${check.name}\n${output}`);
  }
}

const note = skipped.length ? `Typecheck nicht gelaufen: ${skipped.join("; ")}` : "";

if (failures.length === 0) {
  if (!skipped.length) writeFileSync(passedFile, JSON.stringify({ fingerprint }));
  state.failed = undefined;
  writeFileSync(sessionFile, JSON.stringify(state));
  if (note) process.stdout.write(JSON.stringify({ systemMessage: note }));
  process.exit(0);
}

state.failed = fingerprint;
state.blocks = (state.blocks || 0) + 1;
writeFileSync(sessionFile, JSON.stringify(state));

if (state.blocks > MAX_BLOCKS) {
  process.stdout.write(
    JSON.stringify({
      systemMessage: `Typecheck schlägt nach ${MAX_BLOCKS} Runden weiter fehl; Claude hört auf. Bitte selbst ansehen:\n${failures.join("\n\n")}`,
    }),
  );
  process.exit(0);
}

process.stderr.write(
  `Der Typecheck der Dateien, die du in dieser Session geändert hast, schlägt fehl (Runde ${state.blocks} von ${MAX_BLOCKS}). ` +
    `Behebe Fehler in deinen Änderungen, bevor du fertig meldest. Liegt ein Fehler in Code, den du nicht angefasst hast, ändere ihn nicht, sondern nenne ihn Jonas. ` +
    `Klappt es nach Runde ${MAX_BLOCKS} nicht, sag Jonas, was du versucht hast.\n\n${failures.join("\n\n")}\n${note}`,
);
process.exit(2);
