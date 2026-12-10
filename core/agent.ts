// core/agent.ts — 판정 뒤 근거 검증·근거 질문(/api/ask). AutoRAG AutoRAGAgent + searchDocumentsStream (채팅 qwen3.8-flash[AGENT_MODEL], 판단 모델 Jev sllm·질문 분해 qwen3.8-flash — ~/.autorag/config.json 읽기 전용). 등급은 바꾸지 않는다. 한 번에 하나(대기열).
import "dotenv/config";
import path from "node:path";
import { AutoRAGAgent, buildAgentOptions, resolveConfigReadOnly } from "@autorag/librarian";
import { resolveAgentModel } from "@autorag/librarian/core";
import { emitTrace, safeError } from "./trace.js";
import { BIZ_DATA_DIR } from "./retrieve.js";
import type { Citation } from "./compare.js";

export type VerifyEventName = "start" | "progress" | "preliminary" | "revision" | "complete" | "error";
export type VerifyPhase = "searching" | "preliminary" | "verifying" | "complete";
export interface AgentEvent {
  event: VerifyEventName; text: string; citations: Citation[]; ms: number;
  phase?: VerifyPhase;  // 지금 단계(추가 필드)
  docs?: number;        // 지금까지 에이전트가 연(읽기·grep 대상) 서로 다른 문서 수(추가 필드)
  tools?: number;       // 지금까지 검색·읽기 도구 호출 수(추가 필드)
}

let agentP: Promise<{ agent: AutoRAGAgent; modelId: string }> | null = null;
function getAgent() {
  if (!agentP) agentP = (async () => {
    // 읽기 전용으로 전역 설정을 읽고 검색 경로만 data/biz로(설정 파일은 쓰지 않음)
    const config = resolveConfigReadOnly({ flags: { "search-paths": BIZ_DATA_DIR } });
    // 채팅 모델: 전역 설정 model과 같은 공급자·주소에 id만 AGENT_MODEL(기본 qwen3.8-flash)로 — 긴 답 생성 시간이 대부분이라
    const cfg0: any = config;
    const agentModelId = process.env.AGENT_MODEL || "qwen3.8-flash";
    const chatRef = cfg0.model && typeof cfg0.model === "object" ? { ...cfg0.model, id: agentModelId } : cfg0.model;
    const resolved: any = await resolveAgentModel({ ...cfg0, model: chatRef });
    // buildAgentOptions는 jev.sllm·질문 분해 모델을 빼므로 CLI(resolveSllmDecisionModel)처럼 따로 풀어 넣는다
    const role = async (ref: unknown) => {
      const r: any = await resolveAgentModel({ ...(config as any), model: ref });
      const apiKey = r.apiKey ?? r.providerApiKeys?.[r.model?.provider];
      return { model: r.model, ...(apiKey === undefined ? {} : { apiKey }) };
    };
    const cfg: any = config;
    const base: any = buildAgentOptions(config);
    const jevSllmRef = cfg.jev?.sllm?.model ?? (cfg.queryDecomposition === false ? undefined : cfg.queryDecomposition?.model);
    const agent = new AutoRAGAgent({
      ...base,
      // 전역 설정의 원격 재정렬(Dazzi)은 검색마다 3~7초 → 에이전트에서는 끈다(설정 파일은 그대로)
      rerank: false,
      searchPaths: [BIZ_DATA_DIR],
      routeMode: "local",                    // 로컬 문서 검색으로 고정(Jev의 첫 턴 분기 판단 생략)
      thinking: { fast: "minimal", final: "low" },
      parallelFastPhase: { toolCap: 4 },     // 빠른 답 전 탐색 호출 상한
      persistPiSessions: false,
      model: resolved.model,
      ...(resolved.apiKey === undefined ? {} : { apiKey: resolved.apiKey }),
      ...(resolved.providerApiKeys ? { providerApiKeys: resolved.providerApiKeys } : {}),
      ...(cfg.jev?.backend === "sllm" && jevSllmRef ? { jev: { ...(base.jev ?? {}), sllm: await role(jevSllmRef) } } : {}),
      ...(cfg.queryDecomposition && cfg.queryDecomposition !== false && cfg.queryDecomposition.model
        ? { queryDecomposition: await role(cfg.queryDecomposition.model) } : {}),
    } as any);
    return { agent, modelId: String(resolved.model?.id ?? "qwen3.7-plus") };
  })();
  agentP.catch(() => { agentP = null; });
  return agentP;
}

/** 에이전트 결과 source(절대경로 또는 /biz/... 가상경로) → data/biz/... */
export function toBizFile(src: string | undefined): string | null {
  if (!src) return null;
  const s = src.replace(/\\/g, "/");
  if (path.isAbsolute(s) && s.startsWith(BIZ_DATA_DIR + "/")) return "data/biz/" + s.slice(BIZ_DATA_DIR.length + 1);
  const i = s.indexOf("/biz/");
  if (i >= 0 && !s.includes("/eval/")) {
    let rest = s.slice(i + 5);
    if (/\.(pdf|eml|xlsx|txt)\.md$/i.test(rest)) rest = rest.slice(0, -3); // 파싱 사본 이름 → 원본 이름
    return "data/biz/" + rest;
  }
  return null;
}
function citationsOf(resp: any): Citation[] {
  const out: Citation[] = [];
  for (const r of resp?.results ?? []) {
    const file = toBizFile(r.source);
    if (!file) continue;
    const ex = String(r.evidence?.[0]?.excerpt ?? r.summary ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
    out.push({ file, quote: ex, method: "hybrid" });
  }
  return out;
}

// 대기열: 한 번에 하나
let chain: Promise<unknown> = Promise.resolve();
function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const p = chain.then(fn, fn);
  chain = p.catch(() => {});
  return p;
}

/** 질문 하나를 스트리밍으로 돌린다. onEvent는 단계마다(start → preliminary → revision* → complete | error). */
export function runAgent(doc: string, question: string, purpose: string, onEvent: (e: AgentEvent) => void): Promise<void> {
  return enqueue(async () => {
    const t0 = Date.now();
    const ms = () => Date.now() - t0;
    let modelId: string | null = null;
    let phase: VerifyPhase = "searching";
    const docSet = new Set<string>(); let tools = 0; let lastProgress = 0;
    let unsub: (() => void) | null = null;
    const emit = (e: AgentEvent) => onEvent({ ...e, phase, docs: docSet.size, tools });
    try {
      const { agent, modelId: mid } = await getAgent();
      modelId = mid;
      // 도구 호출을 구독해 '연 문서 수'를 센다(경로처럼 보이는 인자만, 중복 제거)
      unsub = agent.subscribe((ev: any) => {
        if (ev?.type !== "tool_execution_start") return;
        tools++;
        let added = false;
        for (const v of Object.values(ev.args ?? {})) {
          if (typeof v === "string" && /(\/biz\/|\.(pdf|eml|xlsx|txt|md)$)/i.test(v) && !docSet.has(v)) { docSet.add(v); added = true; }
        }
        if (added && Date.now() - lastProgress > 2000) {
          lastProgress = Date.now();
          emit({ event: "progress", text: phase === "verifying" ? "공문·카톡·송장 원문 다시 확인 중" : "과거 기록 검색 중", citations: [], ms: ms() });
        }
      }) as unknown as () => void;
      emit({ event: "start", text: question, citations: [], ms: 0 });
      emitTrace("autorag-agent", { doc, model: modelId, purpose: `${purpose} start` });
      let done = false;
      // 시간 제한: complete가 AGENT_DEADLINE_MS(기본 120초) 안에 안 오면 중단하고, 1차 답 + 그때까지의 정정으로 마감(문구로 표시)
      const deadline = Number(process.env.AGENT_DEADLINE_MS || 120_000);
      let prelim: { text: string; citations: Citation[] } | null = null;
      const revisions: string[] = [];
      let timedOut = false;
      // 마감 시각에 바로 complete를 보낸다(abort가 풀리는 데 수십 초 걸릴 수 있어 루프 종료를 기다리지 않음)
      const finishByDeadline = () => {
        if (done || !prelim) return;
        done = true; phase = "complete";
        const text = `${prelim.text}${revisions.length ? `\n\n${revisions.join("\n")}` : ""}\n\n(검증 단계 ${Math.round(deadline / 1000)}초 제한으로 마감 — 정정 ${revisions.length}건 반영)`;
        emit({ event: "complete", text, citations: prelim.citations, ms: ms() });
        emitTrace("autorag-agent", { doc, model: modelId, purpose: `${purpose} complete(시간 제한)` }, { ms: ms() });
      };
      const timer = setTimeout(() => { timedOut = true; finishByDeadline(); try { agent.abort(); } catch { /* 무시 */ } }, deadline);
      // 라이브러리는 Jev가 '1차 답으로 충분'이라 보면 검증 단계를 건너뛰고 preliminary 없이 complete만 낸다.
      // 공식 API agent.steer()로 "원문 대조" 지시를 한 번 넣으면 검증 단계가 항상 돌고 1차 답이 preliminary로 나온다(AGENT_FORCE_VERIFY=0이면 끔).
      const forceVerify = process.env.AGENT_FORCE_VERIFY !== "0";
      let steeredOnce = false;
      try {
        for await (const ev of agent.searchDocumentsStream(question + SHORT) as AsyncIterable<any>) {
          if (timedOut || done) break;
          if (forceVerify && !steeredOnce && ev.type === "progress" && ev.text !== "Reviewing the query.") {
            steeredOnce = agent.steer("1차 답의 각 주장(날짜·계좌·확인 기록)을 공문·카톡·송장 원문으로 한 번 더 대조해 확인할 것.");
          }
          if (ev.type === "progress" && process.env.AGENT_DEBUG) console.log(`  [agent progress ${(ms() / 1000).toFixed(1)}s] ${String(ev.text).slice(0, 140).replace(/\n/g, " ")}`);
          if (ev.type === "preliminary") {
            prelim = { text: String(ev.response?.answer ?? ""), citations: citationsOf(ev.response) };
            phase = "preliminary";
            emit({ event: "preliminary", text: prelim.text, citations: prelim.citations, ms: ms() });
            phase = "verifying";
            emitTrace("autorag-agent", { doc, model: modelId, purpose: `${purpose} preliminary` }, { ms: ms() });
          } else if (ev.type === "revision") {
            const r = ev.revision ?? {};
            const text = [r.op, r.reason, r.replacement].filter(Boolean).join(" · ");
            if (r.op !== "confirm") revisions.push(`정정: ${r.reason ?? ""}${r.replacement ? ` → ${r.replacement}` : ""}`);
            emit({ event: "revision", text, citations: [], ms: ms() });
            emitTrace("autorag-agent", { doc, model: modelId, purpose: `${purpose} revision` }, { ms: ms() });
          } else if (ev.type === "complete") {
            done = true; phase = "complete";
            emit({ event: "complete", text: String(ev.response?.answer ?? ""), citations: citationsOf(ev.response), ms: ms() });
            emitTrace("autorag-agent", { doc, model: modelId, purpose: `${purpose} complete` }, { ms: ms() });
          }
        }
      } catch (e) {
        if (!timedOut) throw e;
      } finally {
        clearTimeout(timer);
      }
      if (timedOut) finishByDeadline();
      unsub?.(); unsub = null;
      if (!done) throw new Error("에이전트가 최종 답을 내지 않았습니다");
    } catch (e) {
      const msg = safeError(e);
      unsub?.(); unsub = null;
      emit({ event: "error", text: msg, citations: [], ms: ms() });
      emitTrace("autorag-agent", { doc, model: modelId, purpose: `${purpose} error` }, { ms: ms(), status: "error" });
    }
  });
}

/** 짧고 구체적인 한 줄 질문(경고 종류에 맞춰). */
export function verifyQuestion(vendorName: string | null, facts: { field: string; status: string }[] = []): string {
  const v = vendorName ?? "이 거래처";
  const bad = facts.find((f) => f.status === "mismatch" || f.status === "changed_with_notice")?.field ?? "bank.account";
  if (bad.startsWith("sender")) return `${v} 메일 도메인·발신 주소 변경 안내 기록`;
  if (bad.startsWith("contact")) return `${v} 담당자 변경 안내 기록`;
  if (bad.includes("unit_price")) return `${v} 단가 조정 공문 기록`;
  return `${v} 계좌 변경 공문·전화 확인 기록`;
}
/** 짧게 답하라는 꼬리말(답 생성 시간 = 검증 시간). */
export const SHORT = " — 날짜·문서와 함께 3줄 이내로";
