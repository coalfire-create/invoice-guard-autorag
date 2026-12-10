// 서버(8787, Vite 프록시 /api) 연결. 서버가 없으면 App이 목업 모드로 바꾼다.
import type { AskLine, CheckResult, EvalSummary, ModeVerdict, SourceDoc, Trace, VerifyEvent } from "./types";

export interface StreamHandlers {
  onResult: (r: CheckResult) => void;
  onTrace: (t: Trace) => void;
  onVerify: (v: VerifyEvent) => void;
}

/** 서버가 살아 있으면 결과 배열, 아니면 null */
export async function probeServer(): Promise<CheckResult[] | null> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2500);
    const r = await fetch("/api/results", { signal: ctrl.signal });
    clearTimeout(timer);
    if (!r.ok) return null;
    if (!(r.headers.get("content-type") ?? "").includes("json")) return null;
    const j = await r.json();
    return Array.isArray(j) ? (j as CheckResult[]) : null;
  } catch {
    return null;
  }
}

export function openEvents(h: StreamHandlers): () => void {
  const es = new EventSource("/api/events");
  const dispatch = (raw: string, fallbackType?: string) => {
    let msg: any;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    const type = msg.type ?? fallbackType;
    if (type === "result") {
      const { type: _t, ...rest } = msg;
      h.onResult(rest as CheckResult);
    } else if (type === "trace") {
      h.onTrace(msg as Trace);
    } else if (type === "verify") {
      h.onVerify(msg as VerifyEvent);
    }
  };
  es.onmessage = (e) => dispatch(e.data);
  // 서버가 이름 붙은 이벤트로 보내는 경우도 받는다
  for (const t of ["result", "trace", "verify"]) {
    es.addEventListener(t, (e) => dispatch((e as MessageEvent).data, t));
  }
  return () => es.close();
}

export async function fetchSource(file: string): Promise<SourceDoc> {
  const r = await fetch(`/api/source?file=${encodeURIComponent(file)}`);
  if (!r.ok) throw new Error(`원문을 불러오지 못했습니다 (HTTP ${r.status})`);
  return (await r.json()) as SourceDoc;
}

/** POST /api/ask NDJSON 스트림을 줄마다 넘긴다 */
export async function askStream(
  id: string,
  question: string,
  onLine: (l: AskLine) => void,
  signal?: AbortSignal,
): Promise<void> {
  const r = await fetch("/api/ask", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id, question }),
    signal,
  });
  if (!r.ok || !r.body) throw new Error(`질문을 보내지 못했습니다 (HTTP ${r.status})`);
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      try {
        onLine(JSON.parse(line) as AskLine);
      } catch {
        /* 깨진 줄은 건너뜀 */
      }
    }
  }
  const tail = buf.trim();
  if (tail) {
    try {
      onLine(JSON.parse(tail) as AskLine);
    } catch {
      /* 무시 */
    }
  }
}

/** GET /api/eval → summary.json. 없으면(404 등) null */
export async function fetchEval(): Promise<EvalSummary | null> {
  try {
    const r = await fetch("/api/eval");
    if (!r.ok || !(r.headers.get("content-type") ?? "").includes("json")) return null;
    const j = await r.json();
    return j && typeof j === "object" && j.modes ? (j as EvalSummary) : null;
  } catch {
    return null;
  }
}

/** 시험 문서 경로. 결과에 경로가 없으면 서버 작업 트리 기준 시험 폴더로 본다(CONTRACT 확정 4: 상대 경로는 서버 루트 기준) */
export function emlPathOf(r: CheckResult): string {
  const anyR = r as CheckResult & { eml?: string };
  if (anyR.eml) return anyR.eml;
  const f = r.file ?? `${r.id}.eml`;
  return f.includes("/") ? f : `eval/biz/tests/${f}`;
}

/** POST /api/check 를 다른 모드로 (비교 토글) */
export async function checkWithMode(r: CheckResult, mode: "llm_only" | "naive_rag"): Promise<ModeVerdict> {
  const res = await fetch("/api/check", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ eml: emlPathOf(r), mode, verify: false }),
  });
  if (!res.ok) throw new Error(`판정 요청 실패 (HTTP ${res.status})`);
  const j = (await res.json()) as CheckResult;
  return { risk: j.risk, headline: j.headline, timing_ms: j.timing_ms };
}

/** GET /api/traces → 최근 실행 기록(있으면). 없거나(404) 형식이 다르면 null */
export async function fetchTraces(): Promise<Trace[] | null> {
  try {
    const r = await fetch("/api/traces");
    if (!r.ok || !(r.headers.get("content-type") ?? "").includes("json")) return null;
    const j = await r.json();
    const list = Array.isArray(j) ? j : Array.isArray(j?.traces) ? j.traces : null;
    return list ? (list as Trace[]).filter((t) => t && typeof t.kind === "string") : null;
  } catch {
    return null;
  }
}
