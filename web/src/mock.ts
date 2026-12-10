// 목업 모드: 서버(8787)가 없을 때 web/mock/*.json 3건과 가짜 trace·verify·ask를 흘린다.
import green from "../mock/green_T16.json";
import red from "../mock/red_T04.json";
import yellow from "../mock/yellow_T22.json";
import type { StreamHandlers } from "./api";
import type { AskLine, CheckResult, Citation, ModeVerdict, SourceDoc, Trace } from "./types";
import { fieldLabel, fmtValue, sourceKindOf } from "./labels";

export const MOCK_RESULTS: CheckResult[] = [green, red, yellow].map((r) => ({
  ...(r as CheckResult),
  file: `${r.id}.eml`,
}));

/** 가짜 에이전트 결론: 불일치·변경 사실을 한 문장씩 */
function agentConclusion(r: CheckResult): string {
  const cites = r.facts.reduce((n, f) => n + f.citations.length, 0);
  const odd = r.facts.filter((f) => f.status === "mismatch" || f.status === "changed_with_notice");
  if (!odd.length) return `과거 문서 ${cites}건과 맞춰 봤고, 바뀐 사실이 없습니다.`;
  const parts = odd.map((f) =>
    f.status === "mismatch"
      ? `${fieldLabel(f.field)}: 이력은 ${fmtValue(f.expected)}, 이번 문서는 ${fmtValue(f.value)}`
      : `${fieldLabel(f.field)}: 변경 공문과 같은 값(${fmtValue(f.value)})`,
  );
  return `과거 문서 ${cites}건에서 같은 결론을 확인했습니다. ${parts.join(" / ")}.`;
}

const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));
const now = () => new Date().toISOString();
const jitter = (base: number) => Math.round(base * (0.8 + Math.random() * 0.4));

function traceFor(doc: string, kind: Trace["kind"], model: string | null, purpose: string, ms: number, tokens?: [number, number]): Trace {
  return {
    ts: now(),
    doc,
    kind,
    model,
    purpose,
    ms: jitter(ms),
    tokens: tokens ? { in: jitter(tokens[0]), out: jitter(tokens[1]) } : null,
    status: "ok",
  };
}

const SEARCHES: Record<string, string[]> = {
  sender: ["검색 발신 도메인"],
  "sender.domain": ["검색 발신 도메인"],
  "bank.account": ["검색 계좌", "검색 계좌 변경 공문"],
  "items[0].unit_price": ["검색 단가"],
  "items[1].unit_price": ["검색 단가"],
};

/** 문서 1건 처리 흐름을 trace로 흉내 낸다. 끝나면 result, 그 뒤 verify 단계 */
async function replayDoc(r: CheckResult, h: StreamHandlers, alive: () => boolean, emitResult: boolean) {
  const doc = r.id;
  const step = async (t: Trace, wait: number) => {
    if (!alive()) return;
    h.onTrace(t);
    await sleep(wait);
  };
  await step(traceFor(doc, "autorag-automate", null, `inbox ${doc}.eml`, 12), 250);
  await step(traceFor(doc, "qwen", "qwen3.7-plus", "사실 추출", 1420, [812, 164]), 350);
  for (const f of r.facts) {
    for (const p of SEARCHES[f.field] ?? ["검색 이력"]) {
      await step(traceFor(doc, "autorag-lite", null, p, 310), 120);
    }
  }
  await step(traceFor(doc, "qwen", "qwen3.8-flash", "경고 설명", 860, [640, 96]), 200);
  if (!alive()) return;
  if (emitResult) h.onResult({ ...r, receivedAt: now() });

  // 에이전트 검증
  h.onVerify({ id: doc, event: "start", text: "", phase: "searching", docs: 0 });
  await sleep(700);
  if (!alive()) return;
  h.onVerify({ id: doc, event: "progress", text: "과거 기록 검색 중", phase: "searching", docs: 2 });
  await sleep(700);
  if (!alive()) return;
  const cites = r.facts.flatMap((f) => f.citations).slice(0, 3);
  h.onTrace(traceFor(doc, "autorag-agent", "qwen3.7-plus", "검증 preliminary", 18300, [3200, 410]));
  h.onVerify({ id: doc, event: "preliminary", phase: "preliminary", docs: 3, text: `${r.vendor?.name ?? "거래처"} 과거 문서 ${cites.length}건을 찾았습니다.`, citations: cites.slice(0, 1) });
  await sleep(1600);
  if (!alive()) return;
  const reinforce = r.risk !== "green";
  if (reinforce) {
    h.onTrace(traceFor(doc, "autorag-agent", "qwen3.8-flash", "검증 revision", 21400, [2900, 380]));
    h.onVerify({ id: doc, event: "revision", phase: "verifying", docs: 5, text: "공문·카톡·대장까지 넓혀 다시 찾았습니다.", citations: cites });
    await sleep(1400);
    if (!alive()) return;
  }
  h.onTrace(traceFor(doc, "autorag-agent", "qwen3.7-plus", "검증 complete", 9100, [1800, 290]));
  h.onVerify({ id: doc, event: "complete", phase: "complete", docs: reinforce ? 6 : 3, text: agentConclusion(r), citations: cites, ms: jitter(48800) });
}

/** 목업 스트림 시작. 처음엔 3건을 차례로 '받고', 그 뒤로는 trace만 천천히 반복 */
export function startMockStream(h: StreamHandlers): () => void {
  let on = true;
  const alive = () => on;
  (async () => {
    await sleep(400);
    for (const r of MOCK_RESULTS) {
      if (!on) return;
      await replayDoc(r, h, alive, true);
      await sleep(300);
    }
    while (on) {
      await sleep(9000);
      if (!on) return;
      const r = MOCK_RESULTS[Math.floor(Math.random() * MOCK_RESULTS.length)];
      h.onTrace(traceFor(r.id, "autorag-lite", null, "검색 이력 (재확인)", 290));
    }
  })();
  return () => {
    on = false;
  };
}

export function mockSource(c: Citation): SourceDoc {
  return { file: c.file, kind: sourceKindOf(c.file), text: c.quote };
}

/** 목업 '근거 더 보기': 가짜 단계 3개 */
export async function mockAsk(
  r: CheckResult,
  onLine: (l: AskLine) => void,
  onTrace: (t: Trace) => void,
  signal?: AbortSignal,
): Promise<void> {
  const cites = r.facts.flatMap((f) => f.citations);
  const steps: [number, AskLine, Trace][] = [
    [
      1500,
      { event: "preliminary", text: `${r.vendor?.name ?? "이 거래처"} 관련 메일·송장·공문을 찾는 중입니다.`, citations: cites.slice(0, 1) },
      traceFor(r.id, "autorag-agent", "qwen3.7-plus", "근거 질문 preliminary", 17800, [3100, 380]),
    ],
    [
      1800,
      { event: "revision", text: "질문을 나눠 계좌 이력과 변경 안내를 따로 찾았습니다.", citations: cites.slice(0, 2) },
      traceFor(r.id, "autorag-agent", "qwen3.8-flash", "근거 질문 revision", 20500, [2700, 350]),
    ],
    [
      1500,
      { event: "complete", text: agentConclusion(r), citations: cites },
      traceFor(r.id, "autorag-agent", "qwen3.7-plus", "근거 질문 complete", 8900, [1900, 300]),
    ],
  ];
  for (const [wait, line, t] of steps) {
    await sleep(wait);
    if (signal?.aborted) return;
    onTrace({ ...t, ts: now() });
    onLine(line);
  }
}

/** 목업 비교 토글: Qwen만=놓침(초록), 일반 RAG=애매(노랑) */
export async function mockCompare(r: CheckResult, mode: "llm_only" | "naive_rag", onTrace: (t: Trace) => void): Promise<ModeVerdict> {
  await sleep(mode === "llm_only" ? 1100 : 1700);
  if (mode === "naive_rag") onTrace(traceFor(r.id, "autorag-lite", null, "기준선 검색 상위 5문단", 320));
  onTrace(traceFor(r.id, "qwen", "qwen3.7-plus", mode === "llm_only" ? "기준선 판정 (Qwen만)" : "기준선 판정 (일반 RAG)", 1500, [mode === "llm_only" ? 900 : 2600, 120]));
  return mode === "llm_only"
    ? { risk: "green", headline: "문서 안에서는 이상한 점이 보이지 않습니다.", timing_ms: jitter(1900) }
    : { risk: "yellow", headline: "과거 문단과 일부 다르지만 어느 값이 맞는지 확신하기 어렵습니다.", timing_ms: jitter(3600) };
}
