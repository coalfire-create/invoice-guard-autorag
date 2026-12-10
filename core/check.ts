// core/check.ts — ours 파이프라인: 사실 추출(Qwen qwen3.8-flash) → 사실별 검색(AutoRAG Lite) → 대조·인용 검사 → 등급(규칙) → 설명(Qwen qwen3.8-flash). mode rules_ledger = 절제 실험: 규칙 동일, 근거=대장만.
import path from "node:path";
import { extractFacts } from "./extract.js";
import { compareFacts, verifyCitations, type FactResult, type TimelineEntry } from "./compare.js";
import { decideRisk, type Risk } from "./risk.js";
import { explain } from "./explain.js";

export interface CheckResult {
  id: string; file: string; eml?: string; channel?: string; messenger?: string; mode: "ours" | "llm_only" | "naive_rag" | "rules_ledger";
  vendor: { id: string; name: string } | null; risk: Risk;
  facts: FactResult[]; headline: string; summary: string; timing_ms: number;
  timeline?: TimelineEntry[]; claims?: string[];
}

/** emlPath: .eml .pdf .png .jpg .jpeg .txt 아무거나(이름은 호환용) */
export async function checkOurs(emlPath: string, mode: "ours" | "rules_ledger" = "ours"): Promise<CheckResult> {
  // rules_ledger = 절제 실험: 규칙 동일, 근거=대장만(data/biz/ledger/). 사실 추출·대조·risk.ts·설명은 ours와 같다.
  const only = mode === "rules_ledger" ? "ledger" : undefined;
  const t0 = Date.now();
  const doc = await extractFacts(emlPath);
  const t1 = Date.now();
  const cmp = await compareFacts(doc.facts, doc.id, doc.channel, only);
  const facts = verifyCitations(cmp.facts, cmp.hits);
  const dec = decideRisk(doc.facts, cmp.vendor, facts, cmp.flags);
  const t2 = Date.now();
  const summary = await explain(doc.id, dec.risk, dec.headline, cmp.vendor, facts, dec.reasons, doc.facts.currency);
  const t3 = Date.now();
  console.log(`[check${mode === "ours" ? "" : " " + mode}] ${doc.id} ${dec.risk} 추출 ${((t1 - t0) / 1000).toFixed(1)}s · 검색+대조 ${((t2 - t1) / 1000).toFixed(1)}s · 설명 ${((t3 - t2) / 1000).toFixed(1)}s · 합계 ${((t3 - t0) / 1000).toFixed(1)}s`);
  return {
    id: doc.id, file: path.basename(emlPath), eml: path.resolve(emlPath), channel: doc.channel, ...(doc.messenger ? { messenger: doc.messenger } : {}), mode,
    vendor: cmp.vendor ? { id: cmp.vendor.id, name: cmp.vendor.name } : null,
    risk: dec.risk, headline: dec.headline, facts, summary, timing_ms: Date.now() - t0,
    ...(cmp.timeline.length ? { timeline: cmp.timeline } : {}),
    claims: doc.facts.claims,
  };
}
