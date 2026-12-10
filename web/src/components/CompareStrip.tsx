import type { CheckResult, ModeVerdict, Risk } from "../types";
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

const TONE: Record<Risk, string> = {
  red: "text-red border-red",
  yellow: "text-amber border-amber",
  green: "text-green border-green",
  gray: "text-gray border-gray",
};

function Cell({ mode, slot, us }: { mode: "ours" | "naive_rag" | "llm_only"; slot: CompareSlot; us?: boolean }) {
  const v = slot.v;
  return (
    <li className={`min-w-0 px-4 py-3 ${us ? "bg-sheet" : ""}`}>
      <p className="text-xs text-muted">
        <span className={`text-[13px] ${us ? "font-black text-ink" : "font-semibold text-ink-soft"}`}>{MODE_LABEL[mode].name}</span>
        <span className="ml-1.5">{MODE_LABEL[mode].how}</span>
      </p>
      {slot.status === "loading" ? (
        <p className="mt-2 text-sm text-muted">
          <span className="pulse-dot mr-1.5 inline-block h-2 w-2 rounded-full bg-amber-ink" />
          판정 중…
        </p>
      ) : slot.status === "error" ? (
        <p className="mt-2 text-sm text-red">{slot.error}</p>
      ) : v ? (
        <>
          <p className="mt-2 flex items-center gap-2">
            <span className={`inline-block -rotate-2 border-2 px-2 py-0.5 text-[15px] font-black ${TONE[v.risk]}`}>{RISK[v.risk].stamp}</span>
            {v.timing_ms ? <span className="text-xs text-muted">{fmtMs(v.timing_ms)}</span> : null}
          </p>
          <p className="mt-1.5 line-clamp-3 text-[13px] leading-5 text-ink-soft">{v.headline}</p>
        </>
      ) : null}
    </li>
  );
}

export function CompareStrip({ r, state, onCompare }: { r: CheckResult; state?: CompareState; onCompare: () => void }) {
  if (!state) {
    return (
      <div className="flex items-center gap-3 border-t border-rule px-5 py-3">
        <button onClick={onCompare} className="rounded-sm border border-ink px-3 py-1.5 text-sm font-semibold text-ink hover:bg-paper">
          다른 방식과 비교
        </button>
        <span className="text-xs text-muted">같은 문서를 Qwen만, 일반 RAG로도 판정해 나란히 봅니다.</span>
      </div>
    );
  }
  return (
    <section className="border-t border-rule" aria-label="다른 방식과 비교">
      {state.example ? (
        <p className="border-b border-dashed border-amber bg-amber-wash px-5 py-1.5 text-xs font-semibold text-amber">
          예시: 서버가 꺼져 있어 기준선 판정은 가짜 값입니다.
        </p>
      ) : null}
      <ul className="grid divide-x divide-rule-soft sm:grid-cols-3">
        <Cell mode="ours" us slot={{ status: "done", v: { risk: r.risk, headline: r.headline, timing_ms: r.timing_ms } }} />
        <Cell mode="naive_rag" slot={state.naive_rag} />
        <Cell mode="llm_only" slot={state.llm_only} />
      </ul>
    </section>
  );
}
