import { scrub } from "./labels";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AskLine, CheckResult, Citation, Trace, VerifyEvent, VerifyState } from "./types";
import { askStream, checkWithMode, openEvents, probeServer } from "./api";
import { mockAsk, mockCompare, startMockStream } from "./mock";
import type { CompareSlot, CompareState } from "./components/CompareStrip";
import { Inbox } from "./components/Inbox";
import { AlertCard } from "./components/AlertCard";
import type { AskState } from "./components/AskPanel";
import { SourceViewer } from "./components/SourceViewer";
import { TraceLog, type TraceRow } from "./components/TraceLog";
import { EvalView } from "./components/EvalView";
import { BokiSlot, type BokiState } from "./components/BokiSlot";

type Conn = "checking" | "live" | "mock";
const MAX_TRACES = 300;

function reduceVerify(prev: VerifyState | undefined, v: VerifyEvent): VerifyState {
  const base: VerifyState = prev ?? { phase: "running", text: "", citations: [], revisions: 0 };
  switch (v.event) {
    case "start":
      return { phase: "running", text: "", citations: [], revisions: 0 };
    case "preliminary":
      return { ...base, phase: "running", text: v.text ?? base.text, citations: v.citations ?? base.citations };
    case "revision":
      return { ...base, phase: "running", text: v.text ?? base.text, citations: v.citations ?? base.citations, revisions: base.revisions + 1 };
    case "complete":
      return {
        ...base,
        phase: base.revisions > 0 ? "reinforced" : "confirmed",
        text: v.text ?? base.text,
        citations: v.citations ?? base.citations,
        ms: v.ms,
      };
    case "error":
      return { ...base, phase: "error", text: v.text ?? "검증 중 오류가 났습니다." };
    default:
      return base;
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
  const seq = useRef(0);
  const pinned = useRef(selected !== null);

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
    if (!pinned.current) {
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
        if (!pinned.current && list[0]) setSelected(list[0].id);
        stop = openEvents(handlers);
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

  const current = useMemo(() => results.find((r) => r.id === selected) ?? null, [results, selected]);
  const bokiState: BokiState = useMemo(() => {
    if (!current) return "idle";
    const recent = Date.now() - (lastTraceAt.current[current.id] ?? 0) < 2000;
    const busy = recent || verify[current.id]?.phase === "running" || asks[current.id]?.running;
    return busy ? "inspecting" : current.risk;
    // tick: 2초가 지나면 다시 계산
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, verify, asks, tick]);
  const fact = current && activeFact !== null ? (current.facts[activeFact] ?? null) : null;

  const select = (id: string) => {
    pinned.current = true;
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
      <header className="weave flex items-center gap-4 px-5 py-3 text-sheet">
        <p className="whitespace-nowrap text-lg font-black tracking-tight">송금지기</p>
        <p className="hidden text-sm text-sheet/75 xl:block">송금 전에, 과거 메일·송장·공문과 먼저 대조합니다</p>
        <nav className="ml-2 flex gap-1 text-sm" aria-label="화면">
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
              className={`rounded-sm px-3 py-1 font-semibold ${view === k ? "bg-sheet text-ink" : "text-sheet/80 hover:text-sheet"}`}
            >
              {label}
            </a>
          ))}
        </nav>
        <p className="ml-auto flex items-center gap-2 text-xs">
          {conn === "live" ? (
            <>
              <span className="h-2 w-2 rounded-full bg-[#7fd1c0]" />
              서버 연결됨, inbox 폴더 감시 중
            </>
          ) : conn === "mock" ? (
            <>
              <span className="h-2 w-2 rounded-full bg-amber-ink" />
              목업 모드: 서버가 꺼져 있어 예시 3건으로 보여 줍니다
            </>
          ) : (
            <>서버 확인 중…</>
          )}
        </p>
      </header>

      <div className={`grid min-h-0 flex-1 grid-cols-1 ${view === "eval" ? "lg:grid-cols-[minmax(0,1fr)_440px]" : "lg:grid-cols-[300px_minmax(0,1fr)_440px]"}`}>
        {view === "eval" ? null : <Inbox items={results} selected={selected} onSelect={select} verify={verify} />}

        <main className="min-h-0 overflow-y-auto px-6 py-6">
          {view === "eval" ? (
            <EvalView />
          ) : current ? (
            <div className="mx-auto max-w-[860px]">
              <AlertCard
                key={current.id}
                r={current}
                activeFact={activeFact}
                onPickFact={pickFact}
                verify={verify[current.id]}
                ask={asks[current.id]}
                onAsk={ask}
                onPickCitation={pickCitation}
                compare={compares[current.id]}
                onCompare={compare}
                bokiState={bokiState}
              />
            </div>
          ) : conn !== "checking" && results.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
              <BokiSlot state="idle" size={280} />
              <p className="text-lg font-semibold text-ink-soft">송장이 들어오면 복이가 먼저 확인해요</p>
            </div>
          ) : (
            <div className="mx-auto mt-16 max-w-md text-center text-sm leading-6 text-muted">
              {conn === "checking" ? "서버를 확인하고 있습니다." : "왼쪽에서 문서를 고르면 경고 카드가 열립니다."}
            </div>
          )}
        </main>

        <div className={`grid min-h-0 border-l border-rule ${view === "eval" ? "grid-rows-[minmax(0,1fr)]" : "grid-rows-[minmax(0,1fr)_minmax(0,44vh)]"}`}>
          {view === "eval" ? null : <SourceViewer fact={viewerFact} citation={citation} onPickCitation={pickCitation} mock={conn === "mock"} />}
          <TraceLog rows={traces} mock={conn === "mock"} />
        </div>
      </div>
    </div>
  );
}
