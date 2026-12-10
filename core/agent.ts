// core/agent.ts — 판정 뒤 근거 검증·근거 질문(/api/ask). AutoRAG AutoRAGAgent + searchDocumentsStream (설정은 ~/.autorag/config.json: 채팅 qwen3.7-plus, 판단 모델 Jev sllm·질문 분해 qwen3.8-flash). 등급은 바꾸지 않는다. 한 번에 하나(대기열).
import "dotenv/config";
import path from "node:path";
import { AutoRAGAgent, buildAgentOptions, resolveConfigReadOnly } from "@autorag/librarian";
import { resolveAgentModel } from "@autorag/librarian/core";
import { emitTrace, safeError } from "./trace.js";
import { BIZ_DATA_DIR } from "./retrieve.js";
import type { Citation } from "./compare.js";

export type VerifyEventName = "start" | "preliminary" | "revision" | "complete" | "error";
export interface AgentEvent { event: VerifyEventName; text: string; citations: Citation[]; ms: number }

let agentP: Promise<{ agent: AutoRAGAgent; modelId: string }> | null = null;
function getAgent() {
  if (!agentP) agentP = (async () => {
    // 읽기 전용으로 전역 설정을 읽고 검색 경로만 data/biz로(설정 파일은 쓰지 않음)
    const config = resolveConfigReadOnly({ flags: { "search-paths": BIZ_DATA_DIR } });
    const resolved: any = await resolveAgentModel(config as any);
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
    try {
      const { agent, modelId: mid } = await getAgent();
      modelId = mid;
      onEvent({ event: "start", text: question, citations: [], ms: 0 });
      emitTrace("autorag-agent", { doc, model: modelId, purpose: `${purpose} start` });
      let done = false;
      for await (const ev of agent.searchDocumentsStream(question) as AsyncIterable<any>) {
        if (ev.type === "preliminary") {
          onEvent({ event: "preliminary", text: String(ev.response?.answer ?? ""), citations: citationsOf(ev.response), ms: ms() });
          emitTrace("autorag-agent", { doc, model: modelId, purpose: `${purpose} preliminary` }, { ms: ms() });
        } else if (ev.type === "revision") {
          const r = ev.revision ?? {};
          const text = [r.op, r.reason, r.replacement].filter(Boolean).join(" · ");
          onEvent({ event: "revision", text, citations: [], ms: ms() });
          emitTrace("autorag-agent", { doc, model: modelId, purpose: `${purpose} revision` }, { ms: ms() });
        } else if (ev.type === "complete") {
          done = true;
          onEvent({ event: "complete", text: String(ev.response?.answer ?? ""), citations: citationsOf(ev.response), ms: ms() });
          emitTrace("autorag-agent", { doc, model: modelId, purpose: `${purpose} complete` }, { ms: ms() });
        }
      }
      if (!done) throw new Error("에이전트가 최종 답을 내지 않았습니다");
    } catch (e) {
      const msg = safeError(e);
      onEvent({ event: "error", text: msg, citations: [], ms: ms() });
      emitTrace("autorag-agent", { doc, model: modelId, purpose: `${purpose} error` }, { ms: ms(), status: "error" });
    }
  });
}

export function verifyQuestion(vendorName: string | null, headline: string): string {
  const v = vendorName ?? "이 거래처";
  return `${v}의 계좌·메일 도메인·담당자·단가가 과거에 바뀐 적이 있나? 바뀌었다면 언제, 어떤 공문이나 전화 확인 기록이 있나? (검토 중인 경고: ${headline})`;
}
