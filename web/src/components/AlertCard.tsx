import type { CheckResult, Citation, Fact, Risk, VerifyState } from "../types";
import { RISK, STATUS, fieldLabel, fmtMs, fmtValue, scrub } from "../labels";
import { AskPanel, type AskState } from "./AskPanel";
import { CompareStrip, type CompareState } from "./CompareStrip";
import { Timeline } from "./Timeline";
import { BokiSlot, type BokiState } from "./BokiSlot";

const STAMP_COLOR: Record<Risk, string> = {
  red: "text-red",
  yellow: "text-amber",
  green: "text-green",
  gray: "text-gray",
};
const STAMP_BG: Record<Risk, string> = {
  red: "bg-red-wash",
  yellow: "bg-amber-wash",
  green: "bg-green-wash",
  gray: "bg-gray-wash",
};

function StatusChip({ status }: { status: string }) {
  const s = STATUS[status] ?? { label: status, tone: "none" as const };
  const cls =
    s.tone === "bad"
      ? "bg-red text-white"
      : s.tone === "notice"
        ? "border border-green text-green"
        : s.tone === "ok"
          ? "text-green"
          : "text-gray";
  return <span className={`inline-block whitespace-nowrap rounded-sm px-1.5 py-0.5 text-xs font-semibold ${cls}`}>{s.label}</span>;
}

function FactRow({ f, active, onPick }: { f: Fact; active: boolean; onPick: () => void }) {
  const bad = f.status === "mismatch";
  const n = f.citations.length;
  return (
    <tr
      onClick={onPick}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onPick())}
      tabIndex={0}
      aria-selected={active}
      title={f.note ? scrub(f.note) : undefined}
      className={`cursor-pointer border-t border-rule-soft align-top outline-none transition-colors focus-visible:bg-paper ${
        active ? "bg-paper" : "hover:bg-paper/60"
      }`}
    >
      <th scope="row" className="whitespace-nowrap py-2 pl-5 pr-3 text-left text-[13px] font-semibold text-ink-soft">
        {fieldLabel(f.field)}
      </th>
      <td className={`py-2 pr-3 text-[15px] ${bad ? "font-bold text-red" : "font-medium"}`}>{fmtValue(f.value)}</td>
      <td className="py-2 pr-3 text-[15px] text-ink-soft">
        {fmtValue(f.expected)}
        {f.seen_count ? <span className="ml-1.5 whitespace-nowrap text-xs text-muted">이력 {f.seen_count}건</span> : null}
      </td>
      <td className="py-2 pr-3">
        <StatusChip status={f.status} />
        {/* 일치가 아닌 행만 설명을 펼쳐 보이고, 일치 행은 마우스를 올리면 보인다 */}
        {f.note && f.status !== "match" ? <span className="mt-1 block max-w-[15rem] text-xs leading-4 text-ink-soft">{scrub(f.note)}</span> : null}
      </td>
      <td className="whitespace-nowrap py-2 pr-5 text-right text-xs text-muted">{n ? `출처 ${n}` : "출처 없음"}</td>
    </tr>
  );
}

function VerifyLine({ v }: { v?: VerifyState }) {
  if (!v) {
    return <p className="text-[13px] text-muted">AutoRAG 에이전트 검증은 아직 시작되지 않았습니다.</p>;
  }
  const label =
    v.phase === "running" ? "AutoRAG 검증 중…" : v.phase === "confirmed" ? "AutoRAG 확인됨" : v.phase === "reinforced" ? "AutoRAG 보강됨" : "AutoRAG 검증 실패";
  const color = v.phase === "error" ? "text-red" : v.phase === "running" ? "text-ink-soft" : "text-green";
  return (
    <div className="text-[13px] leading-5">
      <p className={`flex items-center gap-2 font-semibold ${color}`}>
        {v.phase === "running" ? <span className="pulse-dot inline-block h-2 w-2 rounded-full bg-amber-ink" /> : <span aria-hidden>✓</span>}
        {label}
        {v.revisions > 0 && v.phase === "running" ? <span className="font-normal text-muted">(보강 {v.revisions}회)</span> : null}
        {v.ms ? <span className="font-normal text-muted">{fmtMs(v.ms)}</span> : null}
        {v.citations.length ? <span className="font-normal text-muted">인용 {v.citations.length}건</span> : null}
      </p>
      {v.text ? <p className="mt-1 text-ink-soft">{v.text}</p> : null}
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
  bokiState,
}: {
  bokiState: BokiState;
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
  return (
    <article className="border border-rule bg-sheet shadow-[0_1px_0_var(--color-rule)]">
      <header className={`relative flex flex-col gap-4 sm:flex-row sm:gap-6 border-b border-rule px-5 py-5 ${STAMP_BG[r.risk]}`}>
        <div className={`shrink-0 self-start pt-1 ${STAMP_COLOR[r.risk]}`}>
          <div key={r.id + r.risk} className="stamp stamp-in px-4 py-2 text-center text-[28px] font-black leading-none">
            {RISK[r.risk].stamp}
          </div>
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] text-muted">
            <span className="font-semibold text-ink-soft">{r.vendor?.name ?? "거래처 미확인"}</span>
            <span className="mx-2 text-rule">|</span>
            {r.file ?? r.id}
            {r.timing_ms ? <span className="ml-2">판정 {fmtMs(r.timing_ms)}</span> : null}
          </p>
          <h1 className="mt-1.5 text-[22px] font-bold leading-snug tracking-tight text-balance">{r.headline}</h1>
        </div>
        {/* 마스코트 자리(160px): 머리 높이를 덜 늘리도록 위아래 여백에 걸친다 */}
        <BokiSlot state={bokiState} size={160} className="-my-4 hidden shrink-0 self-center md:block" />
      </header>

      <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] border-collapse">
        <caption className="sr-only">사실별 대조</caption>
        <thead>
          <tr className="text-left text-xs text-muted">
            <th className="py-2 pl-5 pr-3 font-medium">항목</th>
            <th className="py-2 pr-3 font-medium">이번 문서</th>
            <th className="py-2 pr-3 font-medium">이력에서 확인된 값</th>
            <th className="py-2 pr-3 font-medium">대조</th>
            <th className="py-2 pr-5" />
          </tr>
        </thead>
        <tbody>
          {r.facts.map((f, i) => (
            <FactRow key={f.field + i} f={f} active={activeFact === i} onPick={() => onPickFact(i)} />
          ))}
        </tbody>
      </table>
      </div>

      <div className="border-t border-rule px-5 py-4">
        <p className="max-w-[68ch] whitespace-pre-line text-[15px] leading-7">{scrub(r.summary)}</p>
        {r.claims?.length ? (
          <div className="mt-3 max-w-[68ch] text-[13px] leading-5">
            <p className="font-semibold text-ink-soft">메일이 요구하는 것</p>
            <ul className="mt-1 list-disc pl-5 text-ink-soft">
              {r.claims.map((c, i) => (
                <li key={i}>{scrub(c)}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      <Timeline items={r.timeline} onPickCitation={onPickCitation} />

      <CompareStrip r={r} state={compare} onCompare={onCompare} />

      <div className="border-t border-dashed border-rule px-5 py-3">
        <VerifyLine v={verify} />
      </div>

      <AskPanel r={r} state={ask} onAsk={onAsk} onPickCitation={onPickCitation} />
    </article>
  );
}
