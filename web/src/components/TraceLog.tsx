import type { Trace } from "../types";
import { fmtClock, fmtMs, scrub } from "../labels";
import { AgentIcon, QwenIcon, SearchIcon, WatchIcon } from "./Icons";

const KIND: Record<string, { label: string; color: string; Icon: (p: { className?: string }) => React.ReactElement }> = {
  qwen: { label: "Qwen", color: "text-[#b9a4ff]", Icon: QwenIcon },
  "autorag-lite": { label: "AutoRAG 검색", color: "text-[#7fd1c0]", Icon: SearchIcon },
  "autorag-agent": { label: "AutoRAG 에이전트", color: "text-amber-ink", Icon: AgentIcon },
  "autorag-automate": { label: "AutoRAG 폴더 감시", color: "text-[#8fb8ff]", Icon: WatchIcon },
};

export interface TraceRow extends Trace {
  seq: number;
}

export function TraceLog({ rows, mock }: { rows: TraceRow[]; mock: boolean }) {
  const counts = rows.reduce<Record<string, number>>((a, t) => ((a[t.kind] = (a[t.kind] ?? 0) + 1), a), {});
  return (
    <section aria-label="실행 기록" className="flex min-h-0 flex-col bg-console text-console-text">
      <div className="flex items-baseline gap-3 border-b border-console-line px-4 py-2.5">
        <h2 className="text-sm font-bold text-white">실행 기록</h2>
        <span className="text-[11px] text-console-dim">
          Qwen {counts.qwen ?? 0}회 / AutoRAG {(counts["autorag-lite"] ?? 0) + (counts["autorag-agent"] ?? 0) + (counts["autorag-automate"] ?? 0)}회
        </span>
        {mock ? <span className="ml-auto rounded-sm bg-console-line px-1.5 py-0.5 text-[10px] text-console-dim">목업 기록</span> : null}
      </div>
      {rows.length === 0 ? (
        <p className="px-4 py-4 text-xs leading-5 text-console-dim">모델과 AutoRAG를 부를 때마다 여기에 한 줄씩 남습니다.</p>
      ) : (
        <ol className="min-h-0 flex-1 overflow-y-auto" aria-live="polite">
          {rows.map((t) => {
            const k = KIND[t.kind] ?? { label: t.kind, color: "text-console-dim", Icon: SearchIcon };
            const err = t.status === "error";
            return (
              <li
                key={t.seq}
                className={`grid grid-cols-[3.6rem_1.1rem_1fr_auto] items-start gap-x-2 border-b border-console-line/60 px-4 py-1.5 text-xs trace-new`}
              >
                <time className="pt-px text-console-dim">{fmtClock(t.ts)}</time>
                <k.Icon className={`mt-px h-3.5 w-3.5 ${k.color}`} />
                <div className="min-w-0">
                  <p className="truncate">
                    <span className={`font-semibold ${k.color}`}>{k.label}</span>
                    {t.model ? <span className="ml-1.5 text-white">{t.model}</span> : null}
                    <span className="ml-1.5 text-console-text/90">{scrub(t.purpose)}</span>
                  </p>
                  <p className="text-[11px] text-console-dim">
                    {t.doc ? <span className="mr-2">{t.doc}</span> : null}
                    {t.tokens ? (
                      <span>
                        토큰 {t.tokens.in.toLocaleString()} → {t.tokens.out.toLocaleString()}
                      </span>
                    ) : t.count != null ? (
                      <span>결과 {t.count}건</span>
                    ) : null}
                    {err ? <span className="ml-2 font-semibold text-[#ff8a80]">실패</span> : null}
                  </p>
                </div>
                <span className={`pt-px text-right ${err ? "text-[#ff8a80]" : "text-console-text"}`}>{fmtMs(t.ms)}</span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
