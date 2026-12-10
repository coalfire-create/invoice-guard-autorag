import { useEffect, useState } from "react";
import type { CheckResult, Citation, Fact, Risk, VerifyState } from "../types";
import { RISK, STATUS, channelOf, fieldLabel, fmtMs, fmtValue, scrub } from "../labels";
import { ChannelChip } from "./ChannelChip";
import { AskPanel, type AskState } from "./AskPanel";
import { CompareStrip, type CompareState } from "./CompareStrip";
import { Timeline } from "./Timeline";
import { JigiSlot, type JigiState } from "./JigiSlot";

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

function StatusChip({ status }: { status: string }) {
  const s = STATUS[status] ?? { label: status, tone: "none" as const };
  const cls =
    s.tone === "bad" ? "bg-red-wash text-red" : s.tone === "notice" ? "bg-green-wash text-[#00a05e]" : "bg-paper text-ink-soft";
  return <span className={`inline-block whitespace-nowrap rounded-[8px] px-2 py-1 text-[12px] font-semibold ${cls}`}>{s.label}</span>;
}

function FactRow({ f, active, onPick }: { f: Fact; active: boolean; onPick: () => void }) {
  const bad = f.status === "mismatch";
  const showNote = f.note && f.status !== "match";
  return (
    <li>
      <button
        onClick={onPick}
        aria-current={active}
        title={f.note ? scrub(f.note) : undefined}
        className={`flex w-full items-center gap-4 rounded-[14px] px-3 py-1.5 text-left transition-colors duration-150 ${
          active ? "bg-paper" : "hover:bg-soft"
        }`}
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] text-muted">{fieldLabel(f.field)}</span>
          <span className={`block truncate text-[16px] font-bold ${bad ? "text-red" : "text-ink"}`}>{fmtValue(f.value)}</span>
          {bad || f.status === "changed_with_notice" ? (
            <span className="block truncate text-[13px] text-ink-soft">
              이력 값 {fmtValue(f.expected)}
              {showNote ? <span className="text-muted"> · {scrub(f.note)}</span> : null}
            </span>
          ) : showNote ? (
            <span className="block truncate text-[13px] text-muted">{scrub(f.note)}</span>
          ) : null}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          <span className="text-[12px] text-muted">이력 {f.seen_count ?? 0}건</span>
          <StatusChip status={f.status} />
        </span>
        <span className="shrink-0 text-[20px] leading-none text-[#b0b8c1]" aria-hidden>
          ›
        </span>
      </button>
    </li>
  );
}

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
  if (!v) return <p className="text-[13px] text-muted">AutoRAG 에이전트 검증 대기 중</p>;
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
      <div className="text-[14px]">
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
          <p className="mt-1 line-clamp-2 pl-7 text-[13px] leading-5 text-ink-soft">
            <span className="font-semibold text-muted">1차 답 </span>
            {v.prelim}
          </p>
        ) : null}
      </div>
    );
  }
  if (v.phase === "error") return <p className="text-[14px] font-semibold text-red">AutoRAG 검증에 실패했어요{v.text ? `: ${v.text}` : ""}</p>;
  const total = v.ms ? Math.round(v.ms / 1000) : v.startedAt ? Math.round((Date.now() - v.startedAt) / 1000) : 0;
  return (
    <div className="text-[14px]">
      <p className="flex items-center gap-2 font-semibold text-ink">
        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-blue text-[11px] text-white" aria-hidden>
          ✓
        </span>
        AutoRAG Agent {v.phase === "reinforced" ? "보강됨" : "확인됨"}
        {meta(total)}
      </p>
      {v.text ? <p className="mt-1 line-clamp-2 pl-7 text-[13px] leading-5 text-ink-soft">{v.text}</p> : null}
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
}: {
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
  return (
    <article className="card px-6 pb-6 pt-6">
      <header className="relative flex items-center gap-5 md:pr-[180px]">
        <RiskIcon risk={r.risk} />
        <div className="min-w-0 flex-1">
          <p className="flex items-center text-[13px] text-muted">
            <ChannelChip ch={ch} />
            <span className="mx-1.5" />
            {r.vendor?.name ?? "거래처 미확인"}
            <span className="mx-1.5">·</span>
            {r.file ?? r.id}
            {r.timing_ms ? (
              <>
                <span className="mx-1.5">·</span>판정 {fmtMs(r.timing_ms)}
              </>
            ) : null}
          </p>
          <h1 className="mt-1 text-[26px] font-extrabold leading-tight tracking-tight text-ink">{RISK[r.risk].say}</h1>
          <p className="mt-1.5 line-clamp-2 text-[15px] leading-6 text-ink-soft">{r.headline}</p>
          {ch === "image" ? <p className="mt-1 text-[13px] text-muted">사진에서 Qwen이 읽은 글자로 대조했어요</p> : null}
        </div>
        {/* 마스코트 지기(160px) */}
        <JigiSlot state={jigiState} size={208} clipHeight={140} lift={0.42} pulseAt={jigiPulseAt} className="absolute -right-4 -top-6 hidden md:block" />
      </header>

      <section className="mt-4" aria-label="사실별 대조">
        <ul className="-mx-3">
          {r.facts.map((f, i) => (
            <FactRow key={f.field + i} f={f} active={activeFact === i} onPick={() => onPickFact(i)} />
          ))}
        </ul>
        {/* 메일이 아니면 발신 주소 행이 없다. 행을 지어내지 않고 이유만 한 줄 */}
        {ch !== "email" && !r.facts.some((f) => f.field.startsWith("sender.")) ? (
          <p className="mt-1 text-[13px] text-muted">메일이 아니라 발신 주소는 확인하지 않았어요</p>
        ) : null}
      </section>

      <div className="mt-3 rounded-[16px] bg-soft px-5 py-4">
        <p className="whitespace-pre-line text-[15px] leading-[1.65] text-ink-soft">{scrub(r.summary)}</p>
        {r.claims?.length ? (
          <p className="mt-2 line-clamp-2 text-[13px] leading-5 text-muted">
            <span className="font-semibold text-ink-soft">{ch === "email" ? "메일의 요구" : ch === "kakao" || ch === "whatsapp" || ch === "messenger" ? "메시지의 요구" : "문서의 요구"}</span> {r.claims.map((c) => scrub(c)).join(" / ")}
          </p>
        ) : null}
      </div>

      <Timeline items={r.timeline} onPickCitation={onPickCitation} />

      <div className="mt-3">
        <VerifyLine v={verify} />
      </div>

      <div className="mt-4 flex gap-2">
        <button className="btn-primary flex-1" onClick={() => setAskOpen(true)}>
          근거 더 보기
        </button>
        <button className="btn-secondary flex-1" onClick={onCompare} disabled={!!compare}>
          다른 방식과 비교
        </button>
      </div>

      <CompareStrip r={r} state={compare} />
      <AskPanel r={r} open={askOpen} state={ask} onAsk={onAsk} onPickCitation={onPickCitation} />
    </article>
  );
}
