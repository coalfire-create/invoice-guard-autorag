// core/explain.ts — 경고 설명 2~3문장(등급은 바꾸지 않음). Qwen qwen3.8-flash (enable_thinking:false).
import { chat, QWEN_FAST_MODEL } from "./qwen.js";
import type { FactResult, Vendor } from "./compare.js";
import type { Risk } from "./risk.js";

const RISK_KO: Record<Risk, string> = { red: "위험(빨강)", yellow: "주의(노랑)", green: "정상(초록)", gray: "판정 보류(회색)" };

const EXPLAIN_TIMEOUT_MS = 3000;
function template(risk: Risk, headline: string) {
  if (risk === "red" || risk === "yellow") return `${headline} 송금 전에 거래처 대장에 등록된 전화번호로 직접 확인하세요.`;
  if (risk === "gray") return headline;
  return `${headline} 평소대로 처리해도 됩니다.`;
}

export async function explain(doc: string, risk: Risk, headline: string, vendor: Vendor | null, facts: FactResult[], reasons: string[]): Promise<string> {
  const factLines = facts.map((f) => `- ${f.field}: ${f.value} → ${f.status}${f.expected != null ? ` (이력: ${f.expected})` : ""}${f.note ? ` / ${f.note}` : ""}`).join("\n");
  const prompt = `송금 담당자에게 보낼 짧은 설명을 한국어 2~3문장으로 써라. 등급은 이미 규칙으로 "${RISK_KO[risk]}"로 정해졌고 바꾸거나 반박하면 안 된다. 사실에 없는 내용은 쓰지 마라. 위험·주의면 송금 전에 거래처 대장에 등록된 전화번호로 확인하라고 권하라. 문장만 출력.
거래처: ${vendor ? `${vendor.name} (${vendor.id})` : "이력 없음"}
핵심: ${headline}
이유: ${reasons.join(" / ") || "없음"}
사실별 대조:
${factLines || "(없음)"}`;
  // 3초 안에 안 오면 템플릿 문장(응답을 늦추지 않음). 등급은 이미 정해져 있다.
  const fallback = template(risk, headline);
  const call = chat([{ role: "user", content: prompt }], { model: QWEN_FAST_MODEL, doc, purpose: "경고 설명", temperature: 0.2, maxTokens: 200 })
    .then((t) => t.trim().replace(/^["']|["']$/g, "") || fallback).catch(() => fallback);
  const timeout = new Promise<string>((res) => setTimeout(() => res(fallback), EXPLAIN_TIMEOUT_MS));
  return Promise.race([call, timeout]);
}
