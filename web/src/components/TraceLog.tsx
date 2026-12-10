import type { Trace } from "../types";
import { fmtClock, fmtMs, scrub } from "../labels";

const KIND: Record<string, { label: string; chip: string }> = {
  qwen: { label: "Qwen", chip: "bg-violet-wash text-violet" },
  "autorag-lite": { label: "AutoRAG 검색", chip: "bg-blue-wash text-blue" },
  "autorag-agent": { label: "AutoRAG 에이전트", chip: "bg-green-wash text-[#00a05e]" },
  "autorag-automate": { label: "폴더 감시", chip: "bg-paper text-ink-soft" },
};

export interface TraceRow extends Trace {
  seq: number;
}

export function TraceLog({ rows, mock }: { rows: TraceRow[]; mock: boolean }) {
  const qwen = rows.filter((t) => t.kind === "qwen").length;
  const autorag = rows.length - qwen;
  return (
    <section aria-label="실행 기록" className="card flex min-h-0 flex-col overflow-hidden">
      <div className="flex items-end gap-6 px-5 pb-3 pt-5">
        <h2 className="text-[17px] font-bold text-ink">실행 기록</h2>
        <p className="ml-auto text-right">
          <span className="block text-[12px] text-muted">Qwen</span>
          <span className="text-[22px] font-extrabold leading-none text-ink">{qwen}</span>
          <span className="ml-0.5 text-[13px] text-muted">회</span>
        </p>
        <p className="text-right">
          <span className="block text-[12px] text-muted">AutoRAG</span>
          <span className="text-[22px] font-extrabold leading-none text-ink">{autorag}</span>
          <span className="ml-0.5 text-[13px] text-muted">회</span>
        </p>
      </div>
      {mock ? <p className="-mt-1 px-5 pb-2 text-[12px] text-muted">목업 기록이에요</p> : null}
      {rows.length === 0 ? (
        <p className="px-5 pb-5 text-[14px] leading-6 text-muted">모델과 AutoRAG를 부를 때마다 여기에 한 줄씩 남아요.</p>
      ) : (
        <ol className="min-h-0 flex-1 overflow-y-auto px-2 pb-2" aria-live="polite">
          {rows.map((t) => {
            const k = KIND[t.kind] ?? { label: t.kind, chip: "bg-paper text-ink-soft" };
            const err = t.status === "error";
            return (
              <li key={t.seq} className="trace-new grid grid-cols-[3.7rem_auto_1fr_auto] items-center gap-x-2.5 rounded-[10px] px-3 py-1.5 text-[13px]">
                <time className="text-[12px] text-muted">{fmtClock(t.ts)}</time>
                <span className={`whitespace-nowrap rounded-[6px] px-1.5 py-0.5 text-[11px] font-bold ${k.chip}`}>{k.label}</span>
                <span className="min-w-0 truncate">
                  {t.model ? <span className="font-semibold text-ink">{t.model} </span> : null}
                  <span className="text-ink-soft">{scrub(t.purpose)}</span>
                  {t.doc ? <span className="text-muted"> · {t.doc}</span> : null}
                  {t.tokens ? (
                    <span className="text-muted">
                      {" "}
                      · {t.tokens.in.toLocaleString()}→{t.tokens.out.toLocaleString()} tok
                    </span>
                  ) : t.count != null ? (
                    <span className="text-muted"> · {t.count}건</span>
                  ) : null}
                </span>
                <span className={`text-right ${err ? "font-semibold text-red" : "text-ink-soft"}`}>{err ? "실패" : fmtMs(t.ms)}</span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
