// CONTRACT.md 확정 사항 4 기준 타입
export type Risk = "red" | "yellow" | "green" | "gray";
export type FactStatus = "match" | "mismatch" | "changed_with_notice" | "no_history";
export type Method = "keyword" | "semantic" | "sparse" | "grep" | "hybrid";

export interface Citation {
  file: string;
  quote: string;
  method?: Method | string;
}

export interface Fact {
  field: string;
  value: string | number | null;
  status: FactStatus | string;
  expected?: string | number | null;
  seen_count?: number;
  citations: Citation[];
}

export interface CheckResult {
  id: string;
  file?: string;
  mode?: string;
  vendor: { id: string; name: string } | null;
  risk: Risk;
  headline: string;
  facts: Fact[];
  summary: string;
  timing_ms?: number;
  /** 화면에서만 쓰는 도착 시각 */
  receivedAt?: string;
}

export type TraceKind = "qwen" | "autorag-lite" | "autorag-agent" | "autorag-automate";

export interface Trace {
  ts: string;
  doc?: string | null;
  kind: TraceKind | string;
  model: string | null;
  purpose: string;
  ms?: number | null;
  tokens?: { in: number; out: number } | null;
  status?: "ok" | "error" | string;
}

export type VerifyEventName = "start" | "preliminary" | "revision" | "complete" | "error";

export interface VerifyEvent {
  id: string;
  event: VerifyEventName;
  text?: string;
  citations?: Citation[];
  ms?: number;
}

export interface VerifyState {
  phase: "running" | "confirmed" | "reinforced" | "error";
  text: string;
  citations: Citation[];
  revisions: number;
  ms?: number;
}

export interface AskLine {
  event: "preliminary" | "revision" | "complete" | "error";
  text: string;
  citations?: Citation[];
}

export type SourceKind = "mail" | "invoice" | "notice" | "chat" | "ledger";

export interface SourceDoc {
  file: string;
  kind: SourceKind;
  text: string;
}
