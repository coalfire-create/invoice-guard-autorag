// core/risk.ts — 위험 등급 규칙(CONTRACT 표 그대로 + duplicate_invoice: 과거 송장·메일에 같은 송장번호면 빨강). 모델 호출 없음: LLM은 등급을 정하지 않는다.
import type { FactResult, Vendor, CompareOutput } from "./compare.js";
import type { Facts } from "./extract.js";

export type Risk = "red" | "yellow" | "green" | "gray";
export interface RiskDecision { risk: Risk; headline: string; reasons: string[] }

const get = (fs: FactResult[], field: string) => fs.find((f) => f.field === field);

function requestsPayment(f: Facts) {
  return !!f.bank.account || f.claims.some((c) => /송금|결제|입금|계좌|지급|payment|remit|wire|transfer/i.test(c));
}

export function decideRisk(f: Facts, vendor: Vendor | null, facts: FactResult[], flags: CompareOutput["flags"]): RiskDecision {
  if (!vendor) return { risk: "gray", headline: "거래처 이력을 찾지 못해 판정하지 않았습니다. 처음 거래하는 곳인지 직접 확인하세요.", reasons: ["거래처 이력 없음"] };

  const red: string[] = []; const yellow: string[] = [];
  const acc = get(facts, "bank.account");
  const dom = get(facts, "sender.domain");
  const rep = get(facts, "sender.reply_to");
  const name = get(facts, "contact_in_doc.name");

  if (acc?.status === "mismatch")
    red.push(acc.seen_count > 0
      ? `계좌가 과거에 확인된 계좌(${acc.expected})와 다릅니다. 이 계좌로 바꾼다는 공문·확인 기록이 없습니다.`
      : `계좌가 이력의 계좌(${acc.expected ?? "대장"})와 다릅니다.`);
  if (dom?.status === "mismatch" && flags.lookalike)
    red.push(`발신 도메인 ${dom.value}은 이력에 없고, 기존 거래처 도메인 ${flags.lookalike}과 비슷합니다(유사 도메인).`);
  const inv = get(facts, "invoice_no");
  if (inv?.status === "mismatch")  // duplicate_invoice: 과거 송장·메일에 같은 송장번호
    red.push(`이미 받은 송장번호예요(이중 청구 의심): ${inv.value}이(가) 과거 기록 ${inv.seen_count}건에 있습니다.`);
  if (rep?.status === "mismatch")
    red.push(`회신 주소(Reply-To) ${rep.value}가 발신 도메인과 다릅니다.`);
  if (dom?.status === "mismatch" && !flags.lookalike && requestsPayment(f))
    red.push(flags.freeMail
      ? `이력에 없는 무료 메일 주소(${f.sender.email})가 송금을 요구합니다.`
      : `이력에 없는 발신 주소(${f.sender.email})가 송금을 요구합니다.`);

  for (const fr of facts) if (/^items\[\d+\]\.unit_price$/.test(fr.field) && fr.status === "mismatch")
    yellow.push(`단가 ${fr.value}이(가) 이력 단가 ${fr.expected}보다 10% 넘게 다르고, 조정 공문이 없습니다.`);
  if (name?.status === "mismatch" && (dom?.status === "match" || !dom))
    yellow.push(dom ? `처음 보는 담당자 이름(${name.value})입니다. 도메인은 평소와 같습니다.` : `처음 보는 담당자 이름(${name.value})입니다.`);

  if (red.length) return { risk: "red", headline: red[0], reasons: [...red, ...yellow] };
  if (yellow.length) {
    const prices = facts.filter((x) => /unit_price/.test(x.field) && x.status === "mismatch" && typeof x.value === "number" && typeof x.expected === "number");
    const head = prices.length
      ? `단가가 이력보다 ${prices.map((p) => Math.round(((p.value as number) / (p.expected as number) - 1) * 100)).map((n) => `${n > 0 ? "+" : ""}${n}%`).join(", ")} 다르고, 조정 공문이 없습니다.`
      : yellow[0];
    return { risk: "yellow", headline: head, reasons: yellow };
  }
  const changed = facts.filter((x) => x.status === "changed_with_notice");
  return {
    risk: "green",
    headline: changed.length
      ? `바뀐 값(${changed.map((c) => c.field).join(", ")})은 과거 변경 공문·확인 기록과 정확히 같습니다.`
      : "모든 사실이 과거 기록과 일치합니다.",
    reasons: [],
  };
}
