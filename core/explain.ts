// core/explain.ts — 경고 설명 2~3문장(등급은 바꾸지 않음). Qwen qwen3.8-flash (enable_thinking:false).
import { chat, QWEN_FAST_MODEL } from "./qwen.js";
import type { FactResult, Vendor } from "./compare.js";
import type { Risk } from "./risk.js";


const EXPLAIN_TIMEOUT_MS = 3000;
function template(risk: Risk, headline: string) {
  if (risk === "red" || risk === "yellow") return `${headline} 송금 전에 거래처 대장에 등록된 전화번호로 직접 확인하세요.`;
  if (risk === "gray") return headline;
  return `${headline} 평소대로 처리해도 됩니다.`;
}

export async function explain(doc: string, risk: Risk, headline: string, vendor: Vendor | null, facts: FactResult[], reasons: string[], currency: string | null = null): Promise<string> {
  const factLines = facts.map((f) => `- ${f.field}: ${f.value} → ${f.status}${f.expected != null ? ` (이력: ${f.expected})` : ""}${f.note ? ` / ${f.note}` : ""}`).join("\n");
  const advice = risk === "red" || risk === "yellow" ? "마지막 문장은 송금 전에 무엇을 어떻게 확인할지(거래처 대장에 등록된 전화번호로 확인 등)." : "확인할 것이 없으면 평소대로 처리해도 된다고 짧게.";
  const prompt = `송금 담당자에게 보낼 짧은 설명을 한국어 2~3문장으로 써라. 등급·위험도·색깔·'규칙'이라는 말은 쓰지 말고, 무엇이 과거 기록과 왜 다른지(또는 같은지)와 무엇을 확인할지만 써라. 사실에 없는 내용은 쓰지 마라. ${advice} 문장만 출력.
거래처: ${vendor ? `${vendor.name} (${vendor.id})` : "이력 없음"}
통화: ${currency ?? "문서에 없음"} (금액·단가는 이 통화로 쓴다)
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
