#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_TESTS_DIR = path.join(__dirname, "biz", "tests");
const DEFAULT_OUT_DIR = path.join(__dirname, "results");
const ALL_MODES = ["ours", "naive_rag", "llm_only", "rules_ledger"]; // rules_ledger: 절제 실험(규칙 동일, 근거=대장만)
const VALID_MODES = new Set(ALL_MODES);

function sanitizeError(err) {
  const raw = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  return raw
    .replace(/https?:\/\/\S+/gi, "[URL]")
    .replace(/\b(sk|rk|pk)-[A-Za-z0-9_-]{8,}\b/g, "[REDACTED]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

function parseArgs(argv) {
  const opts = {
    mode: "all",
    outDir: DEFAULT_OUT_DIR,
    testsDir: DEFAULT_TESTS_DIR,
    labelsPath: null,
    outSuffix: "",
    limit: Infinity,
    timeoutMs: 120000,
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--mode" && argv[i + 1]) {
      opts.mode = argv[++i];
    } else if (a.startsWith("--mode=")) {
      opts.mode = a.slice("--mode=".length);
    } else if (a === "--out-dir" && argv[i + 1]) {
      opts.outDir = path.resolve(argv[++i]);
    } else if (a.startsWith("--out-dir=")) {
      opts.outDir = path.resolve(a.slice("--out-dir=".length));
    } else if (a === "--tests" && argv[i + 1]) {
      opts.testsDir = path.resolve(argv[++i]);
    } else if (a.startsWith("--tests=")) {
      opts.testsDir = path.resolve(a.slice("--tests=".length));
    } else if (a === "--labels" && argv[i + 1]) {
      opts.labelsPath = path.resolve(argv[++i]);
    } else if (a.startsWith("--labels=")) {
      opts.labelsPath = path.resolve(a.slice("--labels=".length));
    } else if (a === "--out-suffix" && argv[i + 1] !== undefined) {
      opts.outSuffix = argv[++i];
    } else if (a.startsWith("--out-suffix=")) {
      opts.outSuffix = a.slice("--out-suffix=".length);
    } else if (a === "--limit" && argv[i + 1]) {
      opts.limit = Number(argv[++i]);
    } else if (a.startsWith("--limit=")) {
      opts.limit = Number(a.slice("--limit=".length));
    } else if (a === "--timeout-ms" && argv[i + 1]) {
      opts.timeoutMs = Number(argv[++i]);
    } else if (a.startsWith("--timeout-ms=")) {
      opts.timeoutMs = Number(a.slice("--timeout-ms=".length));
    } else if (a === "--help" || a === "-h") {
      console.log(
        "Usage: node eval/run.mjs --mode ours|llm_only|naive_rag|rules_ledger|all [--tests dir] [--labels file] [--out-suffix suffix] [--out-dir dir] [--limit N] [--timeout-ms N]"
      );
      process.exit(0);
    }
  }

  return opts;
}

function listTestEmls(testsDir, labelsPath, limit) {
  let items;
  if (labelsPath) {
    const rows = fs
      .readFileSync(labelsPath, "utf8")
      .split(/\r?\n/)
      .filter((l) => l.trim())
      .map((l) => JSON.parse(l));
    items = rows.map((r) => ({
      id: r.id,
      absPath: path.resolve(testsDir, path.basename(r.eml ?? r.file)),
    }));
  } else {
    const files = fs
      .readdirSync(testsDir)
      .filter((f) => /^[A-Z]+\d+\.eml$/i.test(f))
      .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
    items = files.map((f) => ({
      id: path.basename(f, path.extname(f)),
      absPath: path.resolve(testsDir, f),
    }));
  }

  return Number.isFinite(limit) && limit > 0 ? items.slice(0, limit) : items;
}

async function checkOne(endpoint, emlAbsPath, mode, timeoutMs) {
  const start = Date.now();
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // CONTRACT: evaluation runner must NOT send the `verify` field
      body: JSON.stringify(/\.eml$/i.test(emlAbsPath) ? { eml: emlAbsPath, mode } : { file: emlAbsPath, mode }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const elapsed_ms = Date.now() - start;
    const text = await res.text();

    if (!res.ok) {
      return {
        ok: false,
        row: {
          error: `HTTP ${res.status}`,
          elapsed_ms,
        },
      };
    }

    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      return {
        ok: false,
        row: {
          error: "Invalid JSON response",
          elapsed_ms,
        },
      };
    }

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {
        ok: false,
        row: {
          error: "Unexpected JSON payload shape",
          elapsed_ms,
        },
      };
    }

    return {
      ok: !parsed.error,
      row: {
        ...parsed,
        elapsed_ms,
      },
    };
  } catch (err) {
    const elapsed_ms = Date.now() - start;
    return {
      ok: false,
      row: {
        error: sanitizeError(err),
        elapsed_ms,
      },
    };
  }
}

async function runMode(mode, tests, endpoint, outDir, outSuffix, timeoutMs) {
  fs.mkdirSync(outDir, { recursive: true });
  const finalPath = path.join(outDir, `${mode}${outSuffix}.jsonl`);
  const tmpPath = path.join(outDir, `${mode}${outSuffix}.jsonl.tmp`);
  fs.writeFileSync(tmpPath, "", "utf8");

  let okCount = 0;
  let errCount = 0;

  for (let i = 0; i < tests.length; i++) {
    const { id, absPath } = tests[i];
    const result = await checkOne(endpoint, absPath, mode, timeoutMs);
    const outRow = {
      id,
      mode,
      ...result.row,
    };
    fs.appendFileSync(tmpPath, JSON.stringify(outRow) + "\n", "utf8");
    if (result.ok) {
      okCount++;
      console.log(
        `[${mode}] (${i + 1}/${tests.length}) ${id} -> risk=${outRow.risk ?? "?"} (${outRow.elapsed_ms}ms)`
      );
    } else {
      errCount++;
      console.log(
        `[${mode}] (${i + 1}/${tests.length}) ${id} -> ERROR: ${outRow.error} (${outRow.elapsed_ms}ms)`
      );
    }
  }

  fs.renameSync(tmpPath, finalPath);
  console.log(`[${mode}] saved ${finalPath} (ok=${okCount}, error=${errCount})`);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const modes = opts.mode === "all" ? ALL_MODES : [opts.mode];

  for (const m of modes) {
    if (!VALID_MODES.has(m)) {
      console.error(`Invalid mode: ${m}. Expected one of: ${ALL_MODES.join(", ")}, all`);
      process.exit(1);
    }
  }

  const base = (process.env.API_BASE || "http://localhost:8787").replace(/\/+$/, "");
  const endpoint = `${base}/api/check`;
  const tests = listTestEmls(opts.testsDir, opts.labelsPath, opts.limit);

  console.log(`Target: /api/check | modes=${modes.join(",")} | n=${tests.length} | suffix=${opts.outSuffix || "(none)"}`);
  for (const m of modes) {
    await runMode(m, tests, endpoint, opts.outDir, opts.outSuffix, opts.timeoutMs);
  }
}

main().catch((err) => {
  console.error("Runner fatal:", sanitizeError(err));
  process.exit(1);
});
