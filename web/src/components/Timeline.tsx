import type { Citation, TimelineItem } from "../types";
import { SOURCE_KIND, baseName, fieldLabel, fmtValue, sourceKindOf } from "../labels";

/** (선택) 응답에 timeline이 있을 때만. 같은 항목의 값이 바뀐 줄을 강조 */
export function Timeline({ items, onPickCitation }: { items?: TimelineItem[]; onPickCitation: (c: Citation) => void }) {
  if (!items?.length) return null;
  const sorted = [...items].sort((a, b) => a.date.localeCompare(b.date));
  const last: Record<string, string> = {};
  return (
    <details className="px-1">
      <summary className="cursor-pointer text-[15px] font-semibold text-ink-soft">이력 타임라인 {sorted.length}건</summary>
      <ol className="mt-2 divide-y divide-rule-soft">
        {sorted.map((t, i) => {
          const v = String(fmtValue(t.value));
          const changed = last[t.field] !== undefined && last[t.field] !== v;
          last[t.field] = v;
          const kind = sourceKindOf(t.file);
          return (
            <li key={i}>
              <button
                onClick={() => onPickCitation({ file: t.file, quote: String(t.value) })}
                className="grid w-full grid-cols-[7rem_6.5rem_1fr_auto] items-baseline gap-3 rounded-[8px] px-1 py-2 text-left text-[15px] transition-colors duration-150 hover:bg-soft"
              >
                <time className="text-muted">{t.date}</time>
                <span className="text-ink-soft">{fieldLabel(t.field)}</span>
                <span className={changed ? "font-bold text-red" : "font-medium"}>
                  {v}
                  {changed ? <span className="ml-1.5 text-[15px] font-semibold">바뀜</span> : null}
                </span>
                <span className="truncate text-[15px] text-muted" title={t.file}>
                  {SOURCE_KIND[kind]} {baseName(t.file)}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </details>
  );
}
