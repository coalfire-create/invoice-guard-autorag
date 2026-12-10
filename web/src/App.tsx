import { scrub } from "./labels";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AskLine, CheckResult, Citation, Trace, VerifyEvent, VerifyState } from "./types";
import { askStream, checkWithMode, fetchTraces, openEvents, probeServer } from "./api";
import { mockAsk, mockCompare, startMockStream } from "./mock";
import type { CompareSlot, CompareState } from "./components/CompareStrip";
import { Inbox } from "./components/Inbox";
import { AlertCard } from "./components/AlertCard";
import type { AskState } from "./components/AskPanel";
import { SourceViewer } from "./components/SourceViewer";
import { TraceLog, type TraceRow } from "./components/TraceLog";
import { EvalView } from "./components/EvalView";
import { JigiSlot, type JigiState } from "./components/JigiSlot";

type Conn = "checking" | "live" | "mock";
const MAX_TRACES = 300;

function reduceVerify(prev: VerifyState | undefined, v: VerifyEvent): VerifyState {
  const fresh = (): VerifyState => ({ phase: "running", text: "", citations: [], revisions: 0, startedAt: Date.now(), stage: "searching" });
  const base: VerifyState = prev ?? fresh();
  // 모든 이벤트에서 단계·문서 수·도구 수는 늘 최신으로(없으면 그대로)
  const counts = {
    stage: v.phase ?? base.stage,
    docs: typeof v.docs === "number" ? v.docs : base.docs,
    tools: typeof v.tools === "number" ? v.tools : base.tools,
  };
  const done = base.phase !== "running";
  switch (v.event) {
    case "start":
      return { ...fresh(), ...counts, stage: v.phase ?? "searching" };
    case "preliminary":
      return { ...base, ...counts, phase: "running", stage: v.phase ?? "preliminary", prelim: v.text || base.prelim, text: v.text ?? base.text, citations: v.citations ?? base.citations };
    case "revision":
      return { ...base, ...counts, phase: "running", text: v.text ?? base.text, citations: v.citations ?? base.citations, revisions: base.revisions + 1 };
    case "complete":
      return {
        ...base,
        ...counts,
        stage: "complete",
        phase: base.revisions > 0 || base.stage === "verifying" ? "reinforced" : "confirmed",
        text: v.text ?? base.text,
        citations: v.citations ?? base.citations,
        ms: v.ms,
      };
    case "error":
      return { ...base, ...counts, phase: "error", text: v.text ?? "검증 중 오류가 났습니다." };
    default:
      // progress·모르는 이벤트: 숫자와 단계만 갱신(본문·인용은 건드리지 않음). 이미 끝났으면 그대로
      return done ? base : { ...base, ...counts };
  }
}

export default function App() {
  const [conn, setConn] = useState<Conn>("checking");
  const [results, setResults] = useState<CheckResult[]>([]);
  const [selected, setSelected] = useState<string | null>(() => new URLSearchParams(location.search).get("doc"));
  const [activeFact, setActiveFact] = useState<number | null>(null);
  const [citation, setCitation] = useState<Citation | null>(null);
  const [traces, setTraces] = useState<TraceRow[]>([]);
  const [verify, setVerify] = useState<Record<string, VerifyState>>({});
  const [asks, setAsks] = useState<Record<string, AskState>>({});
  const [view, setView] = useState<"alerts" | "eval">(() => (location.hash === "#eval" ? "eval" : "alerts"));
  useEffect(() => {
    const on = () => setView(location.hash === "#eval" ? "eval" : "alerts");
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const [compares, setCompares] = useState<Record<string, CompareState>>({});
  // 마스코트 상태용: 문서별 마지막 trace 시각. 2초 뒤 다시 그리도록 tick
  const lastTraceAt = useRef<Record<string, number>>({});
  const [tick, setTick] = useState(0);
  // 문서별 마지막 결과 도착 시각(지기 깡총용)
  const [resultAt, setResultAt] = useState<Record<string, number>>({});
  const seq = useRef(0);
  // 사용자가 최근(1.5초 안)에 직접 고른 경우만 새 문서로 자동 이동하지 않는다
  const lastUserPick = useRef(0);

  const pushTrace = useCallback((t: Trace) => {
    seq.current += 1;
    const row = { ...t, ts: t.ts ?? new Date().toISOString(), seq: seq.current };
    setTraces((xs) => [row, ...xs].slice(0, MAX_TRACES));
    if (t.doc) {
      lastTraceAt.current[t.doc] = Date.now();
      setTick((n) => n + 1);
      setTimeout(() => setTick((n) => n + 1), 2100);
    }
  }, []);

  const onResult = useCallback((r: CheckResult) => {
    const row = { ...r, receivedAt: r.receivedAt ?? new Date().toISOString() };
    setResults((xs) => [row, ...xs.filter((x) => x.id !== r.id)]);
    setResultAt((m) => ({ ...m, [r.id]: Date.now() }));
    if (Date.now() - lastUserPick.current > 1500) {
      setSelected(r.id);
      setActiveFact(null);
      setCitation(null);
    }
  }, []);

  const onVerify = useCallback((v: VerifyEvent) => {
    const clean = { ...v, text: v.text === undefined ? undefined : scrub(v.text) };
    setVerify((m) => ({ ...m, [v.id]: reduceVerify(m[v.id], clean) }));
  }, []);

  // 서버 확인 → 실시간 / 목업
  useEffect(() => {
    let stop: (() => void) | null = null;
    let cancelled = false;
    probeServer().then((list) => {
      if (cancelled) return;
      const handlers = { onResult, onTrace: pushTrace, onVerify };
      if (list) {
        setConn("live");
        setResults(list);
        if (list[0]) setSelected((cur) => cur ?? list[0].id);
        stop = openEvents(handlers);
        // 새로고침해도 실행 기록이 0회로 시작하지 않게: 서버에 /api/traces가 있으면 최근 기록을 먼저 채운다
        fetchTraces().then((old) => {
          if (cancelled || !old?.length) return;
          const sorted = [...old].sort((x, y) => String(y.ts).localeCompare(String(x.ts))).slice(0, MAX_TRACES);
          // 실시간으로 이미 들어온 줄 뒤(더 오래된 쪽)에 붙인다. seq는 음수로 겹치지 않게
          const rows = sorted.map((t, i) => ({ ...t, seq: -1 - i }));
          setTraces((xs) => [...xs, ...rows].slice(0, MAX_TRACES));
        });
      } else {
        setConn("mock");
        stop = startMockStream(handlers);
      }
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [onResult, pushTrace, onVerify]);

  // 고른 문서가 목록에 없으면(주소의 ?doc= 가 틀린 경우 등) 가장 최근 문서를 보여 준다
  const current = useMemo(() => results.find((r) => r.id === selected) ?? results[0] ?? null, [results, selected]);
  const jigiState: JigiState = useMemo(() => {
    if (!current) return "idle";
    const recent = Date.now() - (lastTraceAt.current[current.id] ?? 0) < 2000;
    const busy = recent || verify[current.id]?.phase === "running" || asks[current.id]?.running;
    return busy ? "inspecting" : current.risk;
    // tick: 2초가 지나면 다시 계산
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, verify, asks, tick]);
  const fact = current && activeFact !== null ? (current.facts[activeFact] ?? null) : null;

  const select = (id: string) => {
    lastUserPick.current = Date.now();
    setSelected(id);
    setActiveFact(null);
    setCitation(null);
  };

  const pickFact = (i: number) => {
    if (!current) return;
    setActiveFact(i);
    setCitation(current.facts[i]?.citations[0] ?? null);
  };

  const pickCitation = (c: Citation) => {
    if (!current) return;
    // 카드의 사실 행에 있는 인용이면 그 행을 함께 고른다
    const i = current.facts.findIndex((f) => f.citations.some((x) => x.file === c.file && x.quote === c.quote));
    if (i >= 0) {
      setActiveFact(i);
      setCitation(current.facts[i].citations.find((x) => x.file === c.file && x.quote === c.quote) ?? c);
    } else {
      setActiveFact(null);
      setCitation(c);
    }
  };

  const ask = async (question: string) => {
    if (!current) return;
    const id = current.id;
    const add = (raw: AskLine) => {
      const l = { ...raw, text: scrub(raw.text) };
      setAsks((m) => ({ ...m, [id]: { ...m[id], lines: [...(m[id]?.lines ?? []), l] } }));
    };
    setAsks((m) => ({ ...m, [id]: { question, running: true, lines: [] } }));
    try {
      if (conn === "live") await askStream(id, question, add);
      else await mockAsk(current, add, pushTrace);
      setAsks((m) => ({ ...m, [id]: { ...m[id], running: false } }));
    } catch (e) {
      setAsks((m) => ({ ...m, [id]: { ...m[id], running: false, error: scrub((e as Error).message) } }));
    }
  };

  // 비교 토글: 버튼을 누를 때만, 문서마다 한 번(캐시)
  const compare = () => {
    if (!current || compares[current.id]) return;
    const r = current;
    const example = conn !== "live";
    setCompares((m) => ({ ...m, [r.id]: { example, llm_only: { status: "loading" }, naive_rag: { status: "loading" } } }));
    for (const mode of ["naive_rag", "llm_only"] as const) {
      const run = example ? mockCompare(r, mode, pushTrace) : checkWithMode(r, mode);
      run
        .then((v): CompareSlot => ({ status: "done", v }))
        .catch((e: Error): CompareSlot => ({ status: "error", error: scrub(e.message) }))
        .then((slot) => setCompares((m) => ({ ...m, [r.id]: { ...m[r.id], [mode]: slot } })));
    }
  };

  // 사실 행 밖에서 고른 인용(에이전트 답변)도 출처 뷰어에 보여 준다
  const viewerFact = fact ?? (citation ? { field: "에이전트 인용", value: null, status: "match", citations: [citation] } : null);

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-8 border-b border-rule bg-sheet px-6 py-3.5">
        <p className="whitespace-nowrap text-[19px] font-extrabold tracking-tight text-ink">송금지기</p>
        <nav className="flex gap-5 text-[15px]" aria-label="화면">
          {(
            [
              ["alerts", "경고", "#"],
              ["eval", "성능 표", "#eval"],
            ] as const
          ).map(([k, label, href]) => (
            <a
              key={k}
              href={href}
              aria-current={view === k ? "page" : undefined}
              className={`font-semibold transition-colors duration-150 ${view === k ? "text-ink" : "text-muted hover:text-ink-soft"}`}
            >
              {label}
            </a>
          ))}
        </nav>
        <p className="ml-auto flex items-center gap-2 text-[13px] text-muted">
          <span className={`h-1.5 w-1.5 rounded-full ${conn === "live" ? "bg-green" : conn === "mock" ? "bg-amber-ink" : "bg-gray"}`} />
          {conn === "live" ? "inbox 폴더 감시 중" : conn === "mock" ? "목업 모드 · 서버가 꺼져 있어 예시 3건" : "서버 확인 중"}
        </p>
      </header>

      <div
        className={`grid min-h-0 flex-1 grid-cols-1 gap-4 p-4 ${
          view === "eval" ? "lg:grid-cols-[minmax(0,1fr)_340px] 2xl:grid-cols-[minmax(0,1fr)_420px]" : "lg:grid-cols-[256px_minmax(0,1fr)_340px] 2xl:grid-cols-[296px_minmax(0,1fr)_420px]"
        }`}
      >
        {view === "eval" ? null : <Inbox items={results} selected={selected} onSelect={select} verify={verify} />}

        <main className="min-h-0 overflow-y-auto rounded-[20px]">
          {view === "eval" ? (
            <EvalView />
          ) : current ? (
            <AlertCard
              r={current}
              activeFact={activeFact}
              onPickFact={pickFact}
              verify={verify[current.id]}
              ask={asks[current.id]}
              onAsk={ask}
              onPickCitation={pickCitation}
              compare={compares[current.id]}
              onCompare={compare}
              jigiState={jigiState}
              jigiPulseAt={resultAt[current.id]}
              explainModel={
                (current as { explain_model?: string }).explain_model ??
                traces.find((t) => t.doc === current.id && t.kind === "qwen" && /설명/.test(t.purpose ?? ""))?.model ??
                null
              }
            />
          ) : conn !== "checking" && results.length === 0 ? (
            <div className="card flex h-full flex-col items-center justify-center gap-5 text-center">
              <JigiSlot state="idle" size={340} />
              <p className="text-[20px] font-bold text-ink">송장이 들어오면 지기가 먼저 확인해요</p>
            </div>
          ) : (
            <div className="card flex h-full items-center justify-center text-[15px] text-muted">
              {conn === "checking" ? "서버를 확인하고 있어요" : "왼쪽에서 문서를 고르면 경고 카드가 열려요"}
            </div>
          )}
        </main>

        <div className={`grid min-h-0 gap-4 ${view === "eval" ? "grid-rows-[minmax(0,1fr)]" : "grid-rows-[minmax(0,1fr)_minmax(0,47%)]"}`}>
          {view === "eval" ? null : <SourceViewer fact={viewerFact} citation={citation} onPickCitation={pickCitation} mock={conn === "mock"} />}
          <TraceLog rows={traces} mock={conn === "mock"} />
        </div>
      </div>
    </div>
  );
}
