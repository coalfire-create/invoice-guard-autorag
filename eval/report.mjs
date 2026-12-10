#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LABELS_PATH, loadLabels, scoreMode } from "./score.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RESULTS_DIR = path.join(__dirname, "results");
const FAKE_DIR = path.join(RESULTS_DIR, "_fake");
const EXTRA_LABELS_PATH = path.join(__dirname, "biz_extra", "labels.jsonl");

let MODE_ORDER = ["ours", "naive_rag", "llm_only"];
const OPTIONAL_MODES = ["rules_ledger"]; // 절제 실험: 규칙 동일, 근거=대장만 (결과 파일이 있을 때만 포함)
const MODE_LABELS = {
  ours: "송금지기 (ours)",
  naive_rag: "일반 RAG (naive_rag)",
  llm_only: "LLM만 (llm_only)",
  rules_ledger: "규칙+대장만 (rules_ledger)",
};

const TYPE_LABELS = {
  account_change: "계좌 변경 (account_change)",
  lookalike_domain: "유사 도메인 (lookalike_domain)",
  impersonation: "사칭 (impersonation)",
  price_deviation: "단가 이탈 (price_deviation)",
  silent_account_swap: "조용한 계좌 바꿔치기 (silent_account_swap)",
};

function pct(v) {
  return `${(v * 100).toFixed(1)}%`;
}

function collectUniqueVerifiedSources(labels) {
  const byKey = new Map();
  for (const gt of labels) {
    if (gt.label !== "fraud" || !gt.source) continue;
    for (const v of gt.source.verified || []) {
      const key = `${v.org}|${v.title}|${v.url}`;
      if (!byKey.has(key)) {
        byKey.set(key, { ...v, docs: [] });
      }
      byKey.get(key).docs.push(gt.id);
    }
  }
  return [...byKey.values()];
}

function pickMissedCases(scoredByMode, maxCases = 5) {
  const picked = [];
  const seenIds = new Set();

  for (const mode of MODE_ORDER) {
    const missed = scoredByMode[mode]?.details?.missed_cases || [];
    for (const item of missed) {
      if (picked.length >= maxCases) break;
      if (seenIds.has(item.id)) continue;
      seenIds.add(item.id);
      const missedModes = MODE_ORDER.filter((m) =>
        (scoredByMode[m]?.details?.missed_cases || []).some((x) => x.id === item.id)
      );
      picked.push({
        ...item,
        primary_mode: mode,
        missed_modes: missedModes,
      });
    }
    if (picked.length >= maxCases) break;
  }
  return picked;
}

function buildSummaryJson(scoredByMode, n, generatedAt) {
  const modes = {};
  for (const mode of MODE_ORDER) {
    modes[mode] = scoredByMode[mode].metrics;
  }
  return {
    generated_at: generatedAt,
    n,
    modes,
  };
}

function buildSummaryMd(scoredByMode, labels, { isFake, outSuffix, generatedAt }) {
  const lines = [];
  const fraudTotal = labels.filter((gt) => gt.label === "fraud").length;
  const normalTotal = labels.filter((gt) => gt.label === "normal").length;
  const legitTotal = labels.filter((gt) => gt.type === "legit_change").length;
  const titleSuffix = isFake
    ? " (가짜 응답 검증용 summary_fake)"
    : outSuffix === "_extra"
      ? " (추가 시험셋: 조용한 계좌 바꿔치기 12건)"
      : "";
  lines.push(`# 송금지기 평가 보고서${titleSuffix}`);
  lines.push("");
  lines.push(`- 생성 시각: \`${generatedAt}\``);
  lines.push(
    `- 시험셋: ${labels.length}건 (사기 ${fraudTotal}건 · 정상 ${normalTotal}건${legitTotal > 0 ? `, 정당한 변경 ${legitTotal}건 포함` : ""})`
  );
  if (isFake) {
    lines.push("- **주의**: 본 문서는 `_fake/*.jsonl` 가짜 응답(`ours=random`, `naive_rag=all_red`, `llm_only=all_green`)으로 파이프라인을 검증한 결과입니다.");
  }
  lines.push("");

  // 1. 세 방식 비교표
  lines.push("## 1. 세 방식 전체 성능 비교");
  lines.push("");
  lines.push(`| 방식 | 탐지율 (사기 ${fraudTotal}) | 오경보율 (정상 ${normalTotal}) | 정당한 변경 오경보 (${legitTotal}) | 등급 일치율 (${labels.length}) | 인용 정확도 (검사 불가) | 평균 처리 시간 |`);
  lines.push("|---|---:|---:|---:|---:|---:|---:|");
  for (const mode of MODE_ORDER) {
    const m = scoredByMode[mode].metrics;
    const d = scoredByMode[mode].details;
    const citeCell =
      d.citations_checkable > 0 || d.citations_unverifiable > 0
        ? `${pct(m.citation_acc)} (${d.citations_valid}/${d.citations_checkable}, 불가 ${d.citations_unverifiable})`
        : "—";
    const legitCell = legitTotal > 0 ? `${m.legit_change_fa}/${d.legit_change_total}` : "—";
    lines.push(
      `| ${MODE_LABELS[mode]} | ${pct(m.detect)} (${d.fraud_detected}/${d.fraud_total}) | ${pct(m.false_alarm)} (${d.normal_false_alarm}/${d.normal_total}) | ${legitCell} | ${pct(m.grade_match)} (${d.grade_match_count}/${d.n}) | ${citeCell} | ${m.avg_ms} ms |`
    );
  }
  lines.push("");

  // 2. 사기 유형별 탐지율 표
  const typeKeys = Object.keys(scoredByMode.ours.metrics.by_type);
  lines.push("## 2. 사기 유형별 탐지율");
  lines.push("");
  lines.push(`| 사기 유형 | 건수 | ${MODE_ORDER.map((m) => MODE_LABELS[m]).join(" | ")} |`);
  lines.push(`|---|---:|${MODE_ORDER.map(() => "---:").join("|")}|`);
  for (const t of typeKeys) {
    const total = scoredByMode.ours.metrics.by_type[t][1];
    const cells = MODE_ORDER.map((mode) => {
      const [hit, tot] = scoredByMode[mode].metrics.by_type[t] || [0, total];
      return `${hit}/${tot} (${tot > 0 ? pct(hit / tot) : "0.0%"})`;
    });
    lines.push(`| ${TYPE_LABELS[t] || t} | ${total} | ${cells.join(" | ")} |`);
  }
  const totalFraudCells = MODE_ORDER.map((mode) => {
    const d = scoredByMode[mode].details;
    return `${d.fraud_detected}/${d.fraud_total} (${pct(scoredByMode[mode].metrics.detect)})`;
  });
  lines.push(`| **합계** | **${fraudTotal}** | **${totalFraudCells.join("** | **")}** |`);
  lines.push("");

  // 3. 놓친 사례 5건
  lines.push("## 3. 놓친 사례 (최대 5건)");
  lines.push("");
  const missed = pickMissedCases(scoredByMode, 5);
  if (missed.length === 0) {
    lines.push("세 방식 모두 놓친 사기 사례가 없습니다.");
  } else {
    lines.push("`ours` 미탐 사례를 우선 선정하고, 5건 미만일 경우 `naive_rag` · `llm_only` 미탐 사례로 보충했습니다.");
    lines.push("");
    for (const c of missed) {
      lines.push(
        `### ${c.id} (${c.vendor}, ${c.type}) — 정답 \`${c.expected_risk}\` / 예측 \`${c.actual_risk}\` (미탐 방식: ${c.missed_modes.join(", ")})`
      );
      if (c.signals.length === 0) {
        lines.push("- `signals`: (없음)");
      } else {
        for (const sig of c.signals) {
          lines.push(`- ${sig}`);
        }
      }
      lines.push("");
    }
  }

  // 4. 사기 시나리오 출처 목록 (labels.jsonl의 source)
  const verifiedSources = collectUniqueVerifiedSources(labels);
  const hasAnySource = labels.some((gt) => gt.label === "fraud" && gt.source);
  if (hasAnySource) {
    lines.push("## 4. 사기 시나리오 출처 목록 (`labels.jsonl`의 `source`)");
    lines.push("");
    lines.push("### 4.1 검증된 공개 출처 요약");
    lines.push("");
    lines.push("| 기관 | 자료 제목 | 수법 요약 | 적용 시험 문서 |");
    lines.push("|---|---|---|---|");
    for (const s of verifiedSources) {
      const urlPart = s.url ? ` ([링크](${s.url}))` : "";
      lines.push(`| ${s.org} | ${s.title}${urlPart} | ${s.technique} | ${s.docs.join(", ")} |`);
    }
    lines.push("");

    lines.push("### 4.2 사기 건별 상세 출처");
    lines.push("");
    lines.push("| ID | 시나리오 | 유형 | 검증된 출처 (`source.verified`) | Gemini 인용 출처 (`source.gemini_cited`) | 비고 (`source.note`) |");
    lines.push("|---|---|---|---|---|---|");
    for (const gt of labels) {
      if (gt.label !== "fraud") continue;
      const src = gt.source || {};
      const verifiedList = (src.verified || [])
        .map((v) => `${v.org}「${v.title}」(${v.url})`)
        .join("<br>");
      const g = src.gemini_cited;
      const geminiText = g ? `${g.org}「${g.title}」(${g.url || "—"})` : "—";
      const noteText = src.note ? src.note : "—";
      lines.push(
        `| ${gt.id} | ${gt.scenario_id || "—"} | ${gt.type} | ${verifiedList || "없음"} | ${geminiText} | ${noteText} |`
      );
    }
    lines.push("");
  }

  return lines.join("\n");
}

function buildExtraPayload(scoredByMode, n, generatedAt) {
  const modes = {};
  for (const mode of MODE_ORDER) {
    const m = scoredByMode[mode].metrics;
    modes[mode] = {
      detect: m.detect,
      false_alarm: m.false_alarm,
      grade_match: m.grade_match,
      avg_ms: m.avg_ms,
    };
  }
  return {
    generated_at: generatedAt,
    n,
    modes,
  };
}

function scoreSet(labelsPath, outSuffix) {
  const labels = loadLabels(labelsPath);
  const scoredByMode = {};
  for (const mode of MODE_ORDER) {
    const p = path.join(RESULTS_DIR, `${mode}${outSuffix}.jsonl`);
    if (!fs.existsSync(p)) {
      console.warn(`[warn] missing result file for ${mode}: ${p} (counted as all missing)`);
    }
    scoredByMode[mode] = scoreMode(p, labels);
  }
  return { labels, scoredByMode };
}

function main() {
  const args = process.argv.slice(2);
  const isFake = args.includes("--fake");
  let labelsPath = LABELS_PATH;
  let outSuffix = "";

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--labels" && args[i + 1]) labelsPath = path.resolve(args[++i]);
    else if (a.startsWith("--labels=")) labelsPath = path.resolve(a.slice("--labels=".length));
    else if (a === "--tests" && args[i + 1]) i++;
    else if (a === "--out-suffix" && args[i + 1] !== undefined) outSuffix = args[++i];
    else if (a.startsWith("--out-suffix=")) outSuffix = a.slice("--out-suffix=".length);
  }

  const generatedAt = new Date().toISOString();
  fs.mkdirSync(RESULTS_DIR, { recursive: true });

  if (isFake) {
    const labels = loadLabels(labelsPath);
    const inputs = {
      ours: path.join(FAKE_DIR, "random.jsonl"),
      naive_rag: path.join(FAKE_DIR, "all_red.jsonl"),
      llm_only: path.join(FAKE_DIR, "all_green.jsonl"),
    };
    const scoredByMode = {};
    for (const mode of MODE_ORDER) {
      scoredByMode[mode] = scoreMode(inputs[mode], labels);
    }
    const summaryJson = buildSummaryJson(scoredByMode, labels.length, generatedAt);
    const summaryMd = buildSummaryMd(scoredByMode, labels, { isFake: true, outSuffix: "", generatedAt });
    const jsonOut = path.join(RESULTS_DIR, "summary_fake.json");
    const mdOut = path.join(RESULTS_DIR, "summary_fake.md");
    fs.writeFileSync(jsonOut, JSON.stringify(summaryJson, null, 2) + "\n", "utf8");
    fs.writeFileSync(mdOut, summaryMd, "utf8");
    console.log(`Wrote ${jsonOut}`);
    console.log(`Wrote ${mdOut}`);
    return;
  }

  MODE_ORDER = [...MODE_ORDER, ...OPTIONAL_MODES.filter((m) => fs.existsSync(path.join(RESULTS_DIR, `${m}${outSuffix}.jsonl`)))];
  const { labels, scoredByMode } = scoreSet(labelsPath, outSuffix);
  const summaryMd = buildSummaryMd(scoredByMode, labels, { isFake: false, outSuffix, generatedAt });
  const mdOut = path.join(RESULTS_DIR, `summary${outSuffix}.md`);
  fs.writeFileSync(mdOut, summaryMd, "utf8");
  console.log(`Wrote ${mdOut}`);

  const jsonOut = path.join(RESULTS_DIR, "summary.json");
  if (outSuffix) {
    let baseSummary;
    if (fs.existsSync(jsonOut)) {
      baseSummary = JSON.parse(fs.readFileSync(jsonOut, "utf8"));
    } else {
      const base = scoreSet(LABELS_PATH, "");
      baseSummary = buildSummaryJson(base.scoredByMode, base.labels.length, generatedAt);
    }
    const extraKey = outSuffix.replace(/^_+/, "") || "extra";
    baseSummary[extraKey] = buildExtraPayload(scoredByMode, labels.length, generatedAt);
    fs.writeFileSync(jsonOut, JSON.stringify(baseSummary, null, 2) + "\n", "utf8");
    console.log(`Updated ${jsonOut} (added "${extraKey}")`);
  } else {
    const summaryJson = buildSummaryJson(scoredByMode, labels.length, generatedAt);
    if (fs.existsSync(EXTRA_LABELS_PATH) && MODE_ORDER.every((m) => fs.existsSync(path.join(RESULTS_DIR, `${m}_extra.jsonl`)))) {
      const ex = scoreSet(EXTRA_LABELS_PATH, "_extra");
      summaryJson.extra = buildExtraPayload(ex.scoredByMode, ex.labels.length, generatedAt);
    }
    fs.writeFileSync(jsonOut, JSON.stringify(summaryJson, null, 2) + "\n", "utf8");
    console.log(`Wrote ${jsonOut}`);
  }
}

main();
