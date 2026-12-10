// core/trace.ts — 외부 호출 기록(Qwen·AutoRAG Lite·AutoRAG Agent·autorag automate)을 SSE trace 이벤트 + 콘솔 한 줄로 남긴다. 키·Base URL은 절대 기록하지 않는다.
import { EventEmitter } from "node:events";

export type TraceKind = "qwen" | "autorag-lite" | "autorag-agent" | "autorag-automate";
export interface TraceMeta { doc: string | null; model: string | null; purpose: string }
export interface TraceEvent {
  type: "trace"; ts: string; doc: string | null; kind: TraceKind; model: string | null;
  purpose: string; ms: number; tokens: { in: number; out: number } | null; status: "ok" | "error";
  count?: number;
}

/** 서버의 SSE가 구독하는 버스. result·trace·verify 모두 여기로 흐른다. */
export const bus = new EventEmitter();
bus.setMaxListeners(100);
export function publish(ev: { type: string; [k: string]: unknown }) { bus.emit("event", ev); }

const LABEL: Record<TraceKind, string> = {
  qwen: "Qwen", "autorag-lite": "AutoRAG Lite", "autorag-agent": "AutoRAG Agent", "autorag-automate": "AutoRAG automate",
};

/** 키·URL이 섞일 수 있는 에러 메시지를 지운다. */
export function safeError(err: unknown): string {
  const e = err as { status?: number; message?: string };
  let msg = String(e?.message ?? err ?? "error");
  for (const v of [process.env.QWEN_API_KEY, process.env.QWEN_BASE_URL]) if (v) msg = msg.split(v).join("[hidden]");
  msg = msg.replace(/https?:\/\/\S+/g, "[url]").replace(/sk-[A-Za-z0-9_-]+/g, "[key]");
  return e?.status ? `HTTP ${e.status}: ${msg.slice(0, 200)}` : msg.slice(0, 200);
}

function line(ev: TraceEvent) {
  const head = ev.model ? `[${LABEL[ev.kind]} ${ev.model}]` : `[${LABEL[ev.kind]}]`;
  const tail = ev.tokens ? ` ${ev.tokens.in}→${ev.tokens.out} tok` : ev.count != null ? ` ${ev.count}건` : "";
  const err = ev.status === "error" ? " (error)" : "";
  return `${head} ${ev.purpose}${ev.doc ? ` <${ev.doc}>` : ""} ${(ev.ms / 1000).toFixed(2)}s${tail}${err}`;
}

export function emitTrace(kind: TraceKind, meta: TraceMeta, extra: Partial<TraceEvent> = {}) {
  const ev: TraceEvent = {
    type: "trace", ts: new Date().toISOString(), doc: meta.doc, kind, model: meta.model,
    purpose: meta.purpose, ms: 0, tokens: null, status: "ok", ...extra,
  };
  console.log(line(ev));
  publish(ev as unknown as { type: string });
  return ev;
}

/**
 * 외부 호출을 감싼다. fn 결과에서 토큰 수(OpenAI usage)·건수(results 배열)를 자동으로 읽는다.
 * 필요하면 measure로 직접 지정.
 */
export async function traced<T>(
  kind: TraceKind, meta: TraceMeta, fn: () => Promise<T>,
  measure?: (r: T) => { tokens?: { in: number; out: number } | null; count?: number },
): Promise<T> {
  const t0 = Date.now();
  try {
    const r = await fn();
    const m = measure ? measure(r) : autoMeasure(r);
    emitTrace(kind, meta, { ms: Date.now() - t0, tokens: m.tokens ?? null, count: m.count, status: "ok" });
    return r;
  } catch (err) {
    emitTrace(kind, meta, { ms: Date.now() - t0, status: "error" });
    throw err;
  }
}

function autoMeasure(r: unknown): { tokens?: { in: number; out: number } | null; count?: number } {
  const o = r as any;
  if (o?.usage && typeof o.usage.prompt_tokens === "number")
    return { tokens: { in: o.usage.prompt_tokens, out: o.usage.completion_tokens ?? 0 } };
  if (Array.isArray(o?.results)) return { count: o.results.length };
  if (o?.byMethod instanceof Map) { let n = 0; for (const v of o.byMethod.values()) n += v.length; return { count: n }; }
  if (Array.isArray(o)) return { count: o.length };
  return {};
}
