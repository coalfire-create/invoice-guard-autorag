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
  /** 서버가 붙이는 한 줄 설명(예: "이력에 있는 발신 도메인") */
  note?: string;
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
  /** 들어온 경로. 없으면 파일 확장자로 짐작 */
  channel?: "email" | "pdf" | "image" | "messenger" | string;
  messenger?: "kakao" | "whatsapp" | string;
  /** 메일 본문의 주장(서버 사실 추출 결과) */
  claims?: string[];
  /** (선택) 이력 타임라인 */
  timeline?: TimelineItem[];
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
  /** AutoRAG 검색 결과 건수 */
  count?: number | null;
  status?: "ok" | "error" | string;
}

export type VerifyEventName = "start" | "progress" | "preliminary" | "revision" | "complete" | "error" | (string & {});
export type VerifyStage = "searching" | "preliminary" | "verifying" | "complete" | (string & {});

export interface VerifyEvent {
  id: string;
  event: VerifyEventName;
  text?: string;
  citations?: Citation[];
  ms?: number;
  /** 서버 추가 필드: 지금 단계, 에이전트가 연 문서 수, 도구 호출 수 */
  phase?: VerifyStage;
  docs?: number;
  tools?: number;
}

export interface VerifyState {
  phase: "running" | "confirmed" | "reinforced" | "error";
  text: string;
  citations: Citation[];
  revisions: number;
  ms?: number;
  /** 화면: 검증 시작 시각(경과 초 표시용) */
  startedAt?: number;
  stage?: VerifyStage;
  docs?: number;
  tools?: number;
  /** 1차 답(preliminary) — 뒤 단계에서도 계속 보여 준다 */
  prelim?: string;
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

// GET /api/eval (eval/results/summary.json, CONTRACT 확정 사항 6)
export type ModeName = "ours" | "naive_rag" | "llm_only" | "rules_ledger";
export interface ModeScore {
  detect: number;
  false_alarm: number;
  legit_change_fa: number;
  grade_match: number;
  citation_acc: number;
  avg_ms: number;
  by_type: Record<string, [number, number]>;
}
export interface EvalSummary {
  generated_at?: string;
  n?: number;
  modes: Partial<Record<ModeName, ModeScore>>;
  /** 추가 시험(조용한 계좌 바꿔치기 등). { n, modes: {ours:{detect,false_alarm,grade_match,avg_ms}, …} } 또는 modes 없이 바로 방식별 */
  extra?: ExtraSummary;
  /** 대규모 시험(96건 등). extra와 같은 구조 */
  large?: ExtraSummary;
  /** 이메일 밖 경로(PDF·사진·메신저) 시험. extra와 같은 구조 + by_channel */
  channels?: ExtraSummary & { by_channel?: Record<string, unknown> };
}
export interface ExtraSummary {
  n?: number;
  title?: string;
  modes?: Partial<Record<ModeName, Partial<ModeScore>>>;
  ours?: Partial<ModeScore>;
  naive_rag?: Partial<ModeScore>;
  llm_only?: Partial<ModeScore>;
  rules_ledger?: Partial<ModeScore>;
}

export interface TimelineItem {
  date: string;
  field: string;
  value: string | number;
  file: string;
}

/** 비교 토글: 다른 방식으로 돌린 판정 */
export interface ModeVerdict {
  risk: Risk;
  headline: string;
  timing_ms?: number;
}
