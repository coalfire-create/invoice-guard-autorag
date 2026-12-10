import type { Risk, SourceKind } from "./types";

export const RISK: Record<Risk, { stamp: string; desc: string; say: string; glyph: string }> = {
  red: { stamp: "송금 보류", desc: "위험", say: "이 계좌로 송금하지 마세요", glyph: "!" },
  yellow: { stamp: "확인 필요", desc: "주의", say: "송금 전에 한 번 확인하세요", glyph: "?" },
  green: { stamp: "이상 없음", desc: "정상", say: "평소와 같은 거래예요", glyph: "✓" },
  gray: { stamp: "판정 보류", desc: "이력 없음", say: "판단할 이력이 없어요", glyph: "–" },
};

export const STATUS: Record<string, { label: string; tone: "bad" | "ok" | "notice" | "none" }> = {
  match: { label: "일치", tone: "ok" },
  mismatch: { label: "불일치", tone: "bad" },
  changed_with_notice: { label: "공문으로 변경됨", tone: "notice" },
  no_history: { label: "이력 없음", tone: "none" },
};

export function fieldLabel(field: string): string {
  const m = field.match(/^items\[(\d+)\]\.unit_price$/);
  if (m) return `단가 (품목 ${Number(m[1]) + 1})`;
  const map: Record<string, string> = {
    "sender.domain": "발신 도메인",
    "sender.email": "발신 주소",
    "sender.reply_to": "회신 주소",
    "contact_in_doc.name": "담당자",
    "bank.account": "입금 계좌",
    invoice_no: "송장번호",
    "invoice.no": "송장번호",
    total: "합계 금액",
    currency: "통화",
  };
  return map[field] ?? field;
}

export const METHOD: Record<string, string> = {
  keyword: "키워드",
  semantic: "의미",
  sparse: "sparse",
  grep: "grep",
  hybrid: "하이브리드",
};

export function methodLabel(m?: string): string {
  if (!m) return METHOD.hybrid;
  return METHOD[m] ?? m;
}

export function sourceKindOf(file: string): SourceKind {
  if (file.includes("/mail/") || file.endsWith(".eml")) return "mail";
  if (file.includes("/invoices/")) return "invoice";
  if (file.includes("/notices/")) return "notice";
  if (file.includes("/chat/")) return "chat";
  if (file.includes("/ledger/") || file.endsWith(".xlsx")) return "ledger";
  return "mail";
}

export const SOURCE_KIND: Record<SourceKind, string> = {
  mail: "메일",
  invoice: "송장",
  notice: "공문",
  chat: "카톡",
  ledger: "대장",
};

export function baseName(file: string): string {
  return file.split("/").pop() ?? file;
}

export function fmtValue(v: unknown): string {
  if (v === null || v === undefined || v === "") return "없음";
  if (typeof v === "number") return v.toLocaleString("en-US", { minimumFractionDigits: v % 1 ? 1 : 0, maximumFractionDigits: 2 });
  return String(v);
}

export function fmtMs(ms?: number | null): string {
  if (ms === null || ms === undefined) return "";
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(ms < 10000 ? 2 : 1)}s`;
}

export function fmtClock(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("ko-KR", { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

/** 서버 문구에 주소가 섞여 와도 화면에는 내보내지 않는다(키·Base URL 비표시 원칙) */
export function scrub(s: string | undefined | null): string {
  if (!s) return "";
  return s.replace(/https?:\/\/\S+/gi, "[주소 숨김]").replace(/\bsk-[A-Za-z0-9_-]{8,}/g, "[키 숨김]");
}

export type ChannelKey = "email" | "pdf" | "image" | "kakao" | "whatsapp" | "messenger";

/** 결과가 들어온 경로. channel이 없으면 파일 확장자로 짐작한다 */
export function channelOf(r: { channel?: string; messenger?: string; file?: string; id: string }): ChannelKey {
  const ch = r.channel;
  if (ch === "messenger") return r.messenger === "kakao" ? "kakao" : r.messenger === "whatsapp" ? "whatsapp" : "messenger";
  if (ch === "email" || ch === "pdf" || ch === "image") return ch;
  const f = (r.file ?? "").toLowerCase();
  if (/\.(png|jpe?g|heic|webp)$/.test(f)) return "image";
  if (f.endsWith(".pdf")) return "pdf";
  if (f.endsWith(".txt") || f.endsWith(".json")) return "messenger";
  return "email";
}

export const CHANNEL: Record<ChannelKey, { label: string; chip: string }> = {
  email: { label: "메일", chip: "bg-paper text-ink-soft" },
  pdf: { label: "PDF", chip: "bg-paper text-ink-soft" },
  image: { label: "사진", chip: "bg-paper text-ink-soft" },
  kakao: { label: "카카오톡", chip: "bg-[#FFF9DB] text-[#6b5a00]" },
  whatsapp: { label: "WhatsApp", chip: "bg-[#E9F8EF] text-[#1d7a46]" },
  messenger: { label: "메신저", chip: "bg-paper text-ink-soft" },
};

/** 카드 머리의 짧은 한 줄(숫자·괄호 없이). 규칙 문장(headline) 첫 문장을 다듬고, 못 쓰면 등급·사실로 고정 문구 */
export function shortReason(r: { risk: string; headline?: string; facts: { field: string; status: string }[] }): string {
  const first = (r.headline ?? "").split(/(?<=[.!?])\s+/)[0] ?? "";
  let t = first
    .replace(/\([^)]*\)/g, "")
    .replace(/이 계좌로.*$/, "")
    .replace(/[+-]?\d[\d,.\s%-]*/g, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.])/g, "$1")
    .trim();
  if (t && !/[.!?]$/.test(t) && /니다$|요$/.test(t)) t += ".";
  if (t.length >= 6 && t.length <= 26 && !/\d/.test(t)) return t;
  const bad = (k: string) => r.facts.some((f) => f.status === "mismatch" && f.field.startsWith(k));
  if (r.risk === "green") return "모든 사실이 기록과 같아요";
  if (r.risk === "gray") return "판단할 이력이 없어요";
  if (bad("bank.account")) return "계좌가 확인된 계좌와 달라요";
  if (bad("items[")) return "단가가 공문 없이 올랐어요";
  if (bad("sender")) return "보낸 곳이 평소와 달라요";
  if (bad("contact")) return "처음 보는 담당자예요";
  return r.risk === "red" ? "송금 전에 꼭 확인이 필요해요" : "한 번 더 확인이 필요해요";
}
