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
