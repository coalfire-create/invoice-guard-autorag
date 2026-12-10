import type { CheckResult, Risk, VerifyState } from "../types";
import { RISK, fmtClock } from "../labels";

const BAR: Record<Risk, string> = {
  red: "bg-red",
  yellow: "bg-amber-ink",
  green: "bg-green",
  gray: "bg-gray",
};
const TEXT: Record<Risk, string> = {
  red: "text-red",
  yellow: "text-amber",
  green: "text-green",
  gray: "text-gray",
};

export function Inbox({
  items,
  selected,
  onSelect,
  verify,
}: {
  items: CheckResult[];
  selected: string | null;
  onSelect: (id: string) => void;
  verify: Record<string, VerifyState>;
}) {
  const counts = items.reduce<Record<string, number>>((a, r) => ((a[r.risk] = (a[r.risk] ?? 0) + 1), a), {});
  return (
    <aside className="flex min-h-0 flex-col border-r border-rule bg-sheet/60">
      <div className="flex items-baseline justify-between px-4 pb-2 pt-4">
        <h2 className="text-[15px] font-bold">받은 문서</h2>
        <span className="text-xs text-muted">
          {items.length}건
          {counts.red ? <b className="ml-2 font-semibold text-red">보류 {counts.red}</b> : null}
          {counts.yellow ? <b className="ml-2 font-semibold text-amber">확인 {counts.yellow}</b> : null}
        </span>
      </div>
      {items.length === 0 ? (
        <p className="px-4 py-6 text-sm leading-6 text-muted">
          아직 받은 문서가 없습니다. 메일이나 송장을 <b className="text-ink">inbox</b> 폴더에 넣으면 여기에 바로 나타납니다.
        </p>
      ) : (
        <ul className="min-h-0 flex-1 overflow-y-auto pb-4">
          {items.map((r) => {
            const on = r.id === selected;
            const v = verify[r.id];
            return (
              <li key={r.id}>
                <button
                  onClick={() => onSelect(r.id)}
                  aria-current={on}
                  className={`relative flex w-full gap-3 border-b border-rule-soft px-4 py-3 text-left transition-colors ${
                    on ? "bg-sheet" : "hover:bg-sheet/70"
                  }`}
                >
                  <span className={`absolute inset-y-0 left-0 w-1 ${BAR[r.risk]} ${on ? "" : "opacity-70"}`} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span className={`text-[13px] font-bold ${TEXT[r.risk]}`}>{RISK[r.risk].stamp}</span>
                      <span className="text-xs text-muted">{r.file ?? r.id}</span>
                      <span className="ml-auto text-[11px] text-muted">{fmtClock(r.receivedAt)}</span>
                    </span>
                    <span className="mt-0.5 block truncate text-sm font-semibold">{r.vendor?.name ?? "거래처 미확인"}</span>
                    <span className="mt-0.5 line-clamp-2 text-[13px] leading-5 text-ink-soft">{r.headline}</span>
                    {v ? (
                      <span className="mt-1 block text-[11px] text-muted">
                        {v.phase === "running" ? "AutoRAG 검증 중…" : v.phase === "confirmed" ? "AutoRAG 확인됨" : v.phase === "reinforced" ? "AutoRAG 보강됨" : "검증 실패"}
                      </span>
                    ) : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}
