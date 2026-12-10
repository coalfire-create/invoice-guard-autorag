import { useEffect, useRef, useState } from "react";
import type { CheckResult, Citation, Fact, Risk, VerifyState } from "../types";
import { RISK, STATUS, channelOf, fieldLabel, fmtMs, fmtValue, scrub } from "../labels";
import { cleanAgentText } from "../lib/cleanAgentText";
import { AskPanel, type AskState } from "./AskPanel";
import { CompareStrip, type CompareState } from "./CompareStrip";
import { Timeline } from "./Timeline";
import { JigiSlot, type JigiState } from "./JigiSlot";
import { ClaimsList, DiffNumber, QwenToggle } from "./CardBlocks";
import { shortReason } from "../labels";

export const RISK_CIRCLE: Record<Risk, string> = {
  red: "bg-red",
  yellow: "bg-amber-ink",
  green: "bg-green",
  gray: "bg-gray",
};

export function RiskIcon({ risk, size = 56 }: { risk: Risk; size?: number }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-extrabold leading-none text-white ${RISK_CIRCLE[risk]}`}
      style={{ width: size, height: size, fontSize: size * 0.48 }}
      aria-hidden
    >
      {RISK[risk].glyph}
    </span>
  );
}

function StatusChip({ status, risk }: { status: string; risk: Risk }) {
  const s = STATUS[status] ?? { label: status, tone: "none" as const };
  const cls =
    s.tone === "bad"
      ? risk === "yellow"
        ? "bg-amber-wash text-amber"
        : "bg-red-wash text-red"
      : s.tone === "ok" || s.tone === "notice"
        ? "bg-green-wash text-[#00a05e]"
        : "bg-paper text-ink-soft";
  return <span className={`inline-block whitespace-nowrap rounded-[8px] px-2.5 py-1 text-[15px] font-semibold ${cls}`}>{s.label}</span>;
}

const isAccount = (f: Fact) => f.field === "bank.account";

function FactRow({ f, risk, active, onPick }: { f: Fact; risk: Risk; active: boolean; onPick: () => void }) {
  const bad = f.status === "mismatch";
  const changed = f.status === "changed_with_notice";
  return (
    <li>
      <button
        onClick={onPick}
        aria-current={active}
        className={`flex w-full items-center gap-4 rounded-[14px] px-3 py-2.5 text-left transition-colors duration-150 ${
          active ? "bg-paper" : "hover:bg-soft"
        }`}
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] text-muted">{fieldLabel(f.field)}</span>
          {bad ? (
            // 불일치: 이번 값과 이력 값을 한 줄 안에서 바로 비교(바뀐 자리만 빨강 굵게)
            <span className="mt-0.5 grid grid-cols-[3.2rem_1fr] items-baseline gap-x-2 gap-y-0.5">
              <span className="text-[15px] text-muted">이번</span>
              {isAccount(f) ? (
                <DiffNumber value={f.value} other={f.expected} tone="bad" />
              ) : (
                <span className="truncate text-[17px] font-bold text-red">{fmtValue(f.value)}</span>
              )}
              <span className="text-[15px] text-muted">이력</span>
              {isAccount(f) ? (
                <DiffNumber value={f.expected} other={f.value} tone="good" />
              ) : (
                <span className="truncate text-[17px] font-semibold text-ink">{fmtValue(f.expected)}</span>
              )}
            </span>
          ) : (
            <span className="block truncate text-[17px] font-bold text-ink">{fmtValue(f.value)}</span>
          )}
          {changed ? <span className="block text-[15px] text-ink-soft">변경 공문과 같은 값</span> : null}
        </span>
        <span className="flex shrink-0 items-center gap-2.5">
          <span className="text-[15px] text-muted">이력 {f.seen_count ?? 0}건</span>
          <StatusChip status={f.status} risk={risk} />
        </span>
      </button>
    </li>
  );
}

// 불일치 → 공문으로 변경 → 일치 → 이력 없음 순
const ORDER_OF: Record<string, number> = { mismatch: 0, changed_with_notice: 1, match: 2, no_history: 3 };

function useElapsed(since: number | undefined, running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running]);
  return since ? Math.max(0, Math.floor((now - since) / 1000)) : 0;
}

function VerifyLine({ v }: { v?: VerifyState }) {
  const sec = useElapsed(v?.startedAt, v?.phase === "running");
  if (!v) return <p className="text-[15px] text-muted">AutoRAG 에이전트 검증 대기 중</p>;
  const docs = v.docs ?? v.citations.length;
  const meta = (s: number) => (
    <span className="font-normal tabular-nums text-muted">
      문서 {docs}개 · {s}초
    </span>
  );
  if (v.phase === "running") {
    const title =
      v.stage === "verifying"
        ? "공문·카톡 원문으로 다시 대조하는 중"
        : v.stage === "preliminary"
          ? "1차 답을 먼저 찾았어요, 계속 확인하는 중"
          : "AutoRAG Agent가 과거 문서를 찾는 중";
    return (
      <div className="text-[15px]">
        <p className="flex items-center gap-2 font-semibold text-ink-soft">
          <span className="flex gap-1" aria-hidden>
            <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-blue" />
            <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-blue" />
            <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-blue" />
          </span>
          {title}
          {meta(sec)}
        </p>
        {v.prelim ? (
          <p className="mt-1 line-clamp-2 pl-7 text-[15px] leading-6 text-ink-soft">
            <span className="font-semibold text-muted">1차 답 </span>
            {cleanAgentText(v.prelim)}
          </p>
        ) : null}
      </div>
    );
  }
  if (v.phase === "error") return <p className="text-[15px] font-semibold text-red">AutoRAG 검증에 실패했어요{v.text ? `: ${cleanAgentText(v.text)}` : ""}</p>;
  const total = v.ms ? Math.round(v.ms / 1000) : v.startedAt ? Math.round((Date.now() - v.startedAt) / 1000) : 0;
  return (
    <div className="text-[15px]">
      <p className="flex items-center gap-2 font-semibold text-ink">
        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-blue text-[11px] text-white" aria-hidden>
          ✓
        </span>
        AutoRAG Agent {v.phase === "reinforced" ? "보강됨" : "확인됨"}
        {meta(total)}
      </p>
      {v.text ? <p className="mt-1 line-clamp-2 pl-7 text-[15px] leading-6 text-ink-soft">{cleanAgentText(v.text)}</p> : null}
    </div>
  );
}

export function AlertCard({
  r,
  activeFact,
  onPickFact,
  verify,
  ask,
  onAsk,
  onPickCitation,
  compare,
  onCompare,
  jigiState,
  jigiPulseAt,
  explainModel,
}: {
  /** 이 문서의 설명을 쓴 Qwen 모델(실행 기록에서, 없으면 생략) */
  explainModel?: string | null;
  jigiState: JigiState;
  jigiPulseAt?: number;
  compare?: CompareState;
  onCompare: () => void;
  r: CheckResult;
  activeFact: number | null;
  onPickFact: (i: number) => void;
  verify?: VerifyState;
  ask?: AskState;
  onAsk: (question: string) => void;
  onPickCitation: (c: Citation) => void;
}) {
  const [askOpen, setAskOpen] = useState(false);
  const ch = channelOf(r);
  const wide = useWide();
  const bodyRef = useRef<HTMLDivElement>(null);
  // 카드는 문서가 바뀌어도 그대로 두고(지기 캔버스를 다시 만들지 않게) 내용만 바꾼다
  useEffect(() => {
    setAskOpen(false);
    bodyRef.current?.scrollTo({ top: 0 });
  }, [r.id]);
  // 비교·근거 패널을 열면 본문 맨 아래(패널 위치)로 스크롤
  useEffect(() => {
    if (compare || askOpen) bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight, behavior: "smooth" });
  }, [!!compare, askOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  const jigi = wide ? { size: 208, clip: 140, pad: "md:pr-[196px]" } : { size: 160, clip: 112, pad: "md:pr-[150px]" };
  return (
    <article className="card flex h-full min-h-0 flex-col overflow-hidden">
      <header className={`relative flex shrink-0 items-center gap-5 px-6 pb-4 pt-6 ${jigi.pad}`}>
        <RiskIcon risk={r.risk} />
        <div key={r.id} className="card-in min-w-0 flex-1">
          <p className="truncate text-[18px] font-bold text-ink">{r.vendor?.name ?? "거래처 미확인"}</p>
          <h1 className="mt-0.5 text-[26px] font-extrabold leading-tight tracking-tight text-ink">{RISK[r.risk].say}</h1>
          <p className="mt-1 truncate text-[17px] text-ink-soft">{shortReason(r)}</p>
        </div>
        {/* 마스코트 지기: 카드 안 오른쪽 위(잘리지 않게 카드 테두리 안에 둔다) */}
        <JigiSlot
          state={jigiState}
          size={jigi.size}
          clipHeight={jigi.clip}
          lift={0.42}
          pulseAt={jigiPulseAt}
          className="absolute right-3 top-3 hidden md:block"
        />
      </header>

      <div ref={bodyRef} key={r.id} className="card-in min-h-0 flex-1 space-y-3 overflow-y-auto overflow-x-hidden px-6 pb-4">
        <section aria-label="사실별 대조">
          <ul className="-mx-3">
            {r.facts
              .map((f, i) => ({ f, i }))
              .sort((a, b) => (ORDER_OF[a.f.status] ?? 9) - (ORDER_OF[b.f.status] ?? 9))
              .map(({ f, i }) => (
                <FactRow key={f.field + i} f={f} risk={r.risk} active={activeFact === i} onPick={() => onPickFact(i)} />
              ))}
          </ul>
          {/* 메일이 아니면 발신 주소 행이 없다. 행을 지어내지 않고 이유만 한 줄 */}
          {ch !== "email" && !r.facts.some((f) => f.field.startsWith("sender.")) ? (
            <p className="mt-1 text-[15px] text-muted">메일이 아니라 발신 주소는 확인하지 않았어요</p>
          ) : null}
        </section>

        <ClaimsList claims={r.claims} ch={ch} />

        <Timeline items={r.timeline} onPickCitation={onPickCitation} />

        {/* Qwen 설명은 기본 숨김. 누를 때만 평문으로 */}
        <QwenToggle text={r.summary} />

        <CompareStrip r={r} state={compare} />
        <AskPanel r={r} open={askOpen} state={ask} onAsk={onAsk} onPickCitation={onPickCitation} />
      </div>

      <footer className="shrink-0 border-t border-rule-soft px-6 pb-5 pt-3 shadow-[0_-10px_14px_-14px_rgba(0,29,58,0.25)]">
        <VerifyLine v={verify} />
        <div className="mt-3 flex gap-2">
          <button className="btn-primary flex-1" onClick={() => setAskOpen(true)}>
            근거 더 보기
          </button>
          <button className="btn-secondary flex-1" onClick={onCompare} disabled={!!compare}>
            다른 방식과 비교
          </button>
        </div>
      </footer>
    </article>
  );
}

/** 넓은 화면(1536px 이상)이면 지기를 크게 */
function useWide(): boolean {
  const q = "(min-width: 1536px)";
  const [wide, setWide] = useState(() => (typeof window !== "undefined" ? window.matchMedia(q).matches : true));
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setWide(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return wide;
}
