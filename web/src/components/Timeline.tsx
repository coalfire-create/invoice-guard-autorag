import type { Citation, TimelineItem } from "../types";
import { SOURCE_KIND, baseName, fieldLabel, fmtValue, sourceKindOf } from "../labels";
import { SourceIcon } from "./Icons";

/** (선택) 응답에 timeline이 있을 때만. 같은 항목의 값이 바뀐 줄을 강조 */
export function Timeline({ items, onPickCitation }: { items?: TimelineItem[]; onPickCitation: (c: Citation) => void }) {
  if (!items?.length) return null;
  const sorted = [...items].sort((a, b) => a.date.localeCompare(b.date));
  const last: Record<string, string> = {};
  return (
    <details className="mt-3 rounded-[16px] px-1">
      <summary className="cursor-pointer text-[14px] font-semibold text-ink-soft">이력 타임라인 {sorted.length}건</summary>
      <ol className="mt-2 border-l-2 border-rule pl-4">
        {sorted.map((t, i) => {
          const v = String(fmtValue(t.value));
          const changed = last[t.field] !== undefined && last[t.field] !== v;
          last[t.field] = v;
          const kind = sourceKindOf(t.file);
          return (
            <li key={i} className="relative py-1.5">
              <span className={`absolute -left-[21px] top-3 h-2 w-2 rounded-full ${changed ? "bg-red" : "bg-rule"}`} />
              <button
                onClick={() => onPickCitation({ file: t.file, quote: String(t.value) })}
                className="grid w-full grid-cols-[6.5rem_6rem_1fr_auto] items-baseline gap-3 text-left text-[13px] rounded-[8px] transition-colors duration-150 hover:bg-soft"
              >
                <time className="text-muted">{t.date}</time>
                <span className="text-ink-soft">{fieldLabel(t.field)}</span>
                <span className={changed ? "font-bold text-red" : "font-medium"}>
                  {v}
                  {changed ? <span className="ml-1.5 text-xs font-semibold">바뀜</span> : null}
                </span>
                <span className="flex items-center gap-1 truncate text-xs text-muted" title={t.file}>
                  <SourceIcon kind={kind} className="h-3.5 w-3.5" />
                  <span className="sr-only">{SOURCE_KIND[kind]}</span>
                  {baseName(t.file)}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </details>
  );
}
