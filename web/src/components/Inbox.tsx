import type { CheckResult, Risk, VerifyState } from "../types";
import { RISK, channelOf, fmtClock } from "../labels";
import { ChannelChip } from "./ChannelChip";

export const RISK_DOT: Record<Risk, string> = {
  red: "bg-red",
  yellow: "bg-amber-ink",
  green: "bg-green",
  gray: "bg-gray",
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
    <aside className="card flex min-h-0 flex-col overflow-hidden">
      <div className="px-5 pb-3 pt-5">
        <h2 className="text-[17px] font-bold text-ink">받은 문서</h2>
        <p className="mt-0.5 text-[13px] text-muted">
          {items.length}건
          {counts.red ? <span className="ml-2 font-semibold text-red">보류 {counts.red}</span> : null}
          {counts.yellow ? <span className="ml-2 font-semibold text-amber">확인 {counts.yellow}</span> : null}
        </p>
      </div>
      {items.length === 0 ? (
        <p className="px-5 py-4 text-[14px] leading-6 text-muted">
          아직 받은 문서가 없어요. 메일이나 송장을 inbox 폴더에 넣으면 바로 나타나요.
        </p>
      ) : (
        <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          {items.map((r) => {
            const on = r.id === selected;
            const v = verify[r.id];
            return (
              <li key={r.id}>
                <button
                  onClick={() => onSelect(r.id)}
                  aria-current={on}
                  className={`flex w-full items-start gap-3 rounded-[14px] px-3 py-3 text-left transition-colors duration-150 ${
                    on ? "bg-paper" : "hover:bg-soft"
                  }`}
                >
                  <span className={`mt-[7px] h-2 w-2 shrink-0 rounded-full ${RISK_DOT[r.risk]}`} aria-label={RISK[r.risk].desc} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span className="truncate text-[15px] font-semibold text-ink">{r.vendor?.name ?? "거래처 미확인"}</span>
                      <span className="ml-auto shrink-0 text-[12px] text-muted">{fmtClock(r.receivedAt)}</span>
                    </span>
                    <span className="mt-0.5 block truncate text-[13px] text-ink-soft">{r.headline}</span>
                    <span className="mt-1 flex items-center gap-1.5 text-[12px] text-muted">
                      <ChannelChip ch={channelOf(r)} />
                      {r.file ?? r.id}
                      {v ? (
                        <span className="ml-2">
                          {v.phase === "running" ? "AutoRAG 검증 중" : v.phase === "error" ? "검증 실패" : "AutoRAG 확인"}
                        </span>
                      ) : null}
                    </span>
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
