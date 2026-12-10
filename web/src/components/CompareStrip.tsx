import type { CheckResult, ModeVerdict } from "../types";
import { RiskIcon } from "./AlertCard";
import { RISK, fmtMs } from "../labels";
import { MODE_LABEL } from "./EvalView";

export interface CompareSlot {
  status: "loading" | "done" | "error";
  v?: ModeVerdict;
  error?: string;
}
export interface CompareState {
  example: boolean;
  llm_only: CompareSlot;
  naive_rag: CompareSlot;
}

function Cell({ mode, slot, us }: { mode: "ours" | "naive_rag" | "llm_only"; slot: CompareSlot; us?: boolean }) {
  const v = slot.v;
  return (
    <li className={`min-w-0 rounded-[14px] p-3.5 ${us ? "bg-blue-wash" : "bg-soft"}`}>
      <p className="text-[13px]">
        <span className={`font-bold ${us ? "text-blue" : "text-ink"}`}>{MODE_LABEL[mode].name}</span>
        <span className="ml-1.5 text-muted">{MODE_LABEL[mode].how}</span>
      </p>
      {slot.status === "loading" ? (
        <p className="mt-2 flex items-center gap-1 text-[14px] text-muted">
          <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-blue" />
          <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-blue" />
          <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-blue" />
          <span className="ml-1">판정 중</span>
        </p>
      ) : slot.status === "error" ? (
        <p className="mt-2 text-[14px] text-red">{slot.error}</p>
      ) : v ? (
        <>
          <p className="mt-2 flex items-center gap-2">
            <RiskIcon risk={v.risk} size={22} />
            <span className="text-[15px] font-bold text-ink">{RISK[v.risk].stamp}</span>
            {v.timing_ms ? <span className="ml-auto text-[12px] text-muted">{fmtMs(v.timing_ms)}</span> : null}
          </p>
          <p className="mt-1.5 line-clamp-2 text-[13px] leading-5 text-ink-soft">{v.headline}</p>
        </>
      ) : null}
    </li>
  );
}

export function CompareStrip({ r, state }: { r: CheckResult; state?: CompareState }) {
  if (!state) return null;
  return (
    <section className="mt-4" aria-label="다른 방식과 비교">
      {state.example ? <p className="mb-2 text-[12px] font-semibold text-amber">예시 · 서버가 꺼져 있어 기준선 판정은 가짜 값이에요</p> : null}
      <ul className="grid gap-2 sm:grid-cols-3">
        <Cell mode="ours" us slot={{ status: "done", v: { risk: r.risk, headline: r.headline, timing_ms: r.timing_ms } }} />
        <Cell mode="naive_rag" slot={state.naive_rag} />
        <Cell mode="llm_only" slot={state.llm_only} />
      </ul>
    </section>
  );
}
