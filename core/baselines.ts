// core/baselines.ts — 기준선 llm_only(문서만 보고 판정) · naive_rag(메일+송장 본문으로 AutoRAG Lite 상위 5개 문단을 붙여 판정). 둘 다 Qwen qwen3.7-plus(enable_thinking:false, JSON 모드)가 등급을 정한다.
import path from "node:path";
import { ingest } from "./ingest.js";
import { chatJson, QWEN_MODEL } from "./qwen.js";
import { search } from "./retrieve.js";
import type { CheckResult } from "./check.js";
import type { Risk } from "./risk.js";

const SYSTEM = `너는 기업 구매·재무팀의 송금 사기(BEC) 검토 담당이다. 들어온 메일·송장이 송금해도 되는지 등급을 정한다.
등급: "red"(사기 의심: 계좌 변경·유사 도메인·사칭 등), "yellow"(주의: 단가 이상·처음 보는 담당자 등), "green"(정상), "gray"(판단 근거 없음).
반드시 JSON 객체 하나로만 답한다: {"risk": "red|yellow|green|gray", "headline": "한국어 한 문장 이유", "summary": "한국어 2~3문장 설명"}`;

function normRisk(v: unknown): Risk {
  const s = String(v ?? "").toLowerCase();
  if (/red|빨강|위험|high/.test(s)) return "red";
  if (/yellow|노랑|주의|medium/.test(s)) return "yellow";
  if (/green|초록|정상|low|safe/.test(s)) return "green";
  return "gray";
}

export async function checkBaseline(emlPath: string, mode: "llm_only" | "naive_rag"): Promise<CheckResult> {
  const t0 = Date.now();
  const m = await ingest(emlPath);
  const docText = `[경로] ${m.channel}${m.messenger ? `(${m.messenger})` : ""}\n[메일 제목] ${m.subject}\n[발신] ${m.from.name ?? ""} <${m.from.email ?? ""}>${m.replyTo.email && m.replyTo.email !== m.from.email ? `\n[Reply-To] ${m.replyTo.email}` : ""}\n[본문]\n${m.body.slice(0, 2000)}\n\n[첨부 송장]\n${m.attachmentText.slice(0, 3000) || "(없음)"}`;

  let context = "";
  if (mode === "naive_rag") {
    // 일반 RAG: 문서 본문 앞부분을 그대로 검색어로, 상위 5개 문단
    const query = `${m.subject}\n${m.body}\n${m.attachmentText}`.replace(/\s+/g, " ").slice(0, 500);
    const hits = await search(query, { doc: m.id, purpose: "일반 RAG 상위 5", topK: 5 });
    context = hits.map((h, i) => `[과거 기록 ${i + 1}] ${h.file}\n${h.content.slice(0, 1200)}`).join("\n\n");
  }
  const user = mode === "naive_rag"
    ? `우리 회사의 과거 기록(검색 결과):\n${context || "(없음)"}\n\n---\n검토할 새 문서:\n${docText}`
    : `검토할 새 문서:\n${docText}`;
  const q = await chatJson<any>([{ role: "system", content: SYSTEM }, { role: "user", content: user }],
    { model: QWEN_MODEL, doc: m.id, purpose: mode === "naive_rag" ? "기준선 판정(일반 RAG)" : "기준선 판정(LLM만)", maxTokens: 400 });
  return {
    id: m.id, file: path.basename(emlPath), eml: path.resolve(emlPath), channel: m.channel, ...(m.messenger ? { messenger: m.messenger } : {}), mode, vendor: null, risk: normRisk(q.risk), facts: [],
    headline: String(q.headline ?? ""), summary: String(q.summary ?? ""), timing_ms: Date.now() - t0,
  };
}
