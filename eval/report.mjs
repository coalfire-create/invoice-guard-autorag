#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FRAUD_TYPES, loadLabels, scoreMode } from "./score.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RESULTS_DIR = path.join(__dirname, "results");
const FAKE_DIR = path.join(RESULTS_DIR, "_fake");

const MODE_ORDER = ["ours", "naive_rag", "llm_only"];
const MODE_LABELS = {
  ours: "송금지기 (ours)",
  naive_rag: "일반 RAG (naive_rag)",
  llm_only: "LLM만 (llm_only)",
};

const TYPE_LABELS = {
  account_change: "계좌 변경 (account_change)",
  lookalike_domain: "유사 도메인 (lookalike_domain)",
  impersonation: "사칭 (impersonation)",
  price_deviation: "단가 이탈 (price_deviation)",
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

function buildSummaryMd(scoredByMode, labels, { isFake, generatedAt }) {
  const lines = [];
  const titleSuffix = isFake ? " (가짜 응답 검증용 summary_fake)" : "";
  lines.push(`# 송금지기 평가 보고서${titleSuffix}`);
  lines.push("");
  lines.push(`- 생성 시각: \`${generatedAt}\``);
  lines.push(`- 시험셋: ${labels.length}건 (사기 20건 · 정상 20건, 정당한 변경 8건 포함)`);
  if (isFake) {
    lines.push("- **주의**: 본 문서는 `_fake/*.jsonl` 가짜 응답(`ours=random`, `naive_rag=all_red`, `llm_only=all_green`)으로 파이프라인을 검증한 결과입니다.");
  }
  lines.push("");

  // 1. 세 방식 비교표
  lines.push("## 1. 세 방식 전체 성능 비교");
  lines.push("");
  lines.push("| 방식 | 탐지율 (사기 20) | 오경보율 (정상 20) | 정당한 변경 오경보 (8) | 등급 일치율 (40) | 인용 정확도 (검사 불가) | 평균 처리 시간 |");
  lines.push("|---|---:|---:|---:|---:|---:|---:|");
  for (const mode of MODE_ORDER) {
    const m = scoredByMode[mode].metrics;
    const d = scoredByMode[mode].details;
    const citeCell =
      d.citations_checkable > 0 || d.citations_unverifiable > 0
        ? `${pct(m.citation_acc)} (${d.citations_valid}/${d.citations_checkable}, 불가 ${d.citations_unverifiable})`
        : "—";
    lines.push(
      `| ${MODE_LABELS[mode]} | ${pct(m.detect)} (${d.fraud_detected}/${d.fraud_total}) | ${pct(m.false_alarm)} (${d.normal_false_alarm}/${d.normal_total}) | ${m.legit_change_fa}/${d.legit_change_total} | ${pct(m.grade_match)} (${d.grade_match_count}/${d.n}) | ${citeCell} | ${m.avg_ms} ms |`
    );
  }
  lines.push("");

  // 2. 사기 유형별 탐지율 표
  lines.push("## 2. 사기 유형별 탐지율");
  lines.push("");
  lines.push("| 사기 유형 | 건수 | 송금지기 (ours) | 일반 RAG (naive_rag) | LLM만 (llm_only) |");
  lines.push("|---|---:|---:|---:|---:|");
  for (const t of FRAUD_TYPES) {
    const total = scoredByMode.ours.metrics.by_type[t][1];
    const cells = MODE_ORDER.map((mode) => {
      const [hit, tot] = scoredByMode[mode].metrics.by_type[t];
      return `${hit}/${tot} (${tot > 0 ? pct(hit / tot) : "0.0%"})`;
    });
    lines.push(`| ${TYPE_LABELS[t]} | ${total} | ${cells.join(" | ")} |`);
  }
  const totalFraudCells = MODE_ORDER.map((mode) => {
    const d = scoredByMode[mode].details;
    return `${d.fraud_detected}/${d.fraud_total} (${pct(scoredByMode[mode].metrics.detect)})`;
  });
  lines.push(`| **합계** | **20** | **${totalFraudCells.join("** | **")}** |`);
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
  lines.push("## 4. 사기 시나리오 출처 목록 (`eval/biz/labels.jsonl`의 `source`)");
  lines.push("");
  lines.push("### 4.1 검증된 공개 출처 요약");
  lines.push("");
  lines.push("| 기관 | 자료 제목 | 수법 요약 | 적용 시험 문서 |");
  lines.push("|---|---|---|---|");
  for (const s of collectUniqueVerifiedSources(labels)) {
    const urlPart = s.url ? ` ([링크](${s.url}))` : "";
    lines.push(`| ${s.org} | ${s.title}${urlPart} | ${s.technique} | ${s.docs.join(", ")} |`);
  }
  lines.push("");

  lines.push("### 4.2 사기 20건별 상세 출처");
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

  return lines.join("\n");
}

function main() {
  const args = process.argv.slice(2);
  const isFake = args.includes("--fake");
  const labels = loadLabels();
  const generatedAt = new Date().toISOString();

  const inputs = isFake
    ? {
        ours: path.join(FAKE_DIR, "random.jsonl"),
        naive_rag: path.join(FAKE_DIR, "all_red.jsonl"),
        llm_only: path.join(FAKE_DIR, "all_green.jsonl"),
      }
    : {
        ours: path.join(RESULTS_DIR, "ours.jsonl"),
        naive_rag: path.join(RESULTS_DIR, "naive_rag.jsonl"),
        llm_only: path.join(RESULTS_DIR, "llm_only.jsonl"),
      };

  const scoredByMode = {};
  for (const mode of MODE_ORDER) {
    if (!fs.existsSync(inputs[mode])) {
      console.warn(`[warn] missing result file for ${mode}: ${inputs[mode]} (counted as all missing)`);
    }
    scoredByMode[mode] = scoreMode(inputs[mode], labels);
  }

  const summaryJson = buildSummaryJson(scoredByMode, labels.length, generatedAt);
  const summaryMd = buildSummaryMd(scoredByMode, labels, { isFake, generatedAt });

  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  const jsonOut = path.join(RESULTS_DIR, isFake ? "summary_fake.json" : "summary.json");
  const mdOut = path.join(RESULTS_DIR, isFake ? "summary_fake.md" : "summary.md");

  fs.writeFileSync(jsonOut, JSON.stringify(summaryJson, null, 2) + "\n", "utf8");
  fs.writeFileSync(mdOut, summaryMd, "utf8");

  console.log(`Wrote ${jsonOut}`);
  console.log(`Wrote ${mdOut}`);
}

main();
