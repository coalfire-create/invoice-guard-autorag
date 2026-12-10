import { useEffect, useMemo, useRef, useState } from "react";
import type { Citation, Fact, SourceDoc } from "../types";
import { SOURCE_KIND, baseName, fieldLabel, methodLabel, sourceKindOf } from "../labels";
import { fetchSource } from "../api";
import { mockSource } from "../mock";
import { SourceIcon } from "./Icons";

type Range = [number, number, "q" | "acct" | "dom"];

/** 파싱된 PDF 표가 HTML(<table><tr><td>)로 올 때 읽기 좋은 줄글로. 칸 사이는 공백이라 인용(공백 정규화) 찾기에 지장 없음 */
export function readableText(text: string): string {
  if (!/<\/?(table|tr|td|th)\b/i.test(text)) return text;
  return text
    .replace(/<\/(td|th)>\s*<(td|th)[^>]*>/gi, "   ")
    .replace(/<\/tr>\s*/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\n{3,}/g, "\n\n");
}

/** 공백을 정규화해 quote 위치를 원문 인덱스로 찾는다 */
function findQuote(text: string, quote: string): [number, number] | null {
  if (!quote) return null;
  const direct = text.indexOf(quote);
  if (direct >= 0) return [direct, direct + quote.length];
  const map: number[] = [];
  let norm = "";
  let prevSpace = false;
  for (let i = 0; i < text.length; i++) {
    const sp = /\s/.test(text[i]);
    if (sp) {
      if (!prevSpace) {
        norm += " ";
        map.push(i);
      }
    } else {
      norm += text[i];
      map.push(i);
    }
    prevSpace = sp;
  }
  const q = quote.replace(/\s+/g, " ").trim();
  const at = norm.indexOf(q);
  if (at < 0) return null;
  return [map[at], map[at + q.length - 1] + 1];
}

const ACCT = /\d[\d\- ]{6,}\d/g;
const DOMAIN = /\b[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:com|net|org|cn|vn|kr|jp|th|id|in|co|io|biz|info|my|sg|hk|tw)\b/gi;

function ranges(text: string, quote: string): { list: Range[]; quoteAt: [number, number] | null } {
  const list: Range[] = [];
  const quoteAt = findQuote(text, quote);
  if (quoteAt) list.push([quoteAt[0], quoteAt[1], "q"]);
  for (const m of text.matchAll(ACCT)) {
    const digits = m[0].replace(/\D/g, "");
    // 전화번호(+84-…)는 계좌가 아님
    if (m.index! > 0 && text[m.index! - 1] === "+") continue;
    if (digits.length >= 8 && !/^20\d{6}$/.test(digits)) list.push([m.index!, m.index! + m[0].length, "acct"]);
  }
  for (const m of text.matchAll(DOMAIN)) list.push([m.index!, m.index! + m[0].length, "dom"]);
  return { list, quoteAt };
}

function Highlighted({ text, quote, scrollKey }: { text: string; quote: string; scrollKey: string }) {
  const firstRef = useRef<HTMLElement | null>(null);
  const { pieces } = useMemo(() => {
    const { list } = ranges(text, quote);
    const cuts = new Set<number>([0, text.length]);
    for (const [a, b] of list) {
      cuts.add(a);
      cuts.add(b);
    }
    const pts = [...cuts].sort((x, y) => x - y);
    const pieces: { s: string; cls: Set<string> }[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const cls = new Set<string>();
      for (const [ra, rb, c] of list) if (ra <= a && b <= rb) cls.add(c);
      pieces.push({ s: text.slice(a, b), cls });
    }
    return { pieces };
  }, [text, quote]);

  useEffect(() => {
    firstRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [scrollKey]);

  let placed = false;
  return (
    <pre className="whitespace-pre-wrap break-words font-sans text-[14px] leading-[1.75] text-ink-soft">
      {pieces.map((p, i) => {
        const inner = p.cls.has("acct") ? <span className="acct">{p.s}</span> : p.cls.has("dom") ? <span className="dom">{p.s}</span> : p.s;
        if (p.cls.has("q")) {
          const ref = !placed
            ? (el: HTMLElement | null) => {
                firstRef.current = el;
              }
            : undefined;
          placed = true;
          return (
            <mark key={i} ref={ref} className="q">
              {inner}
            </mark>
          );
        }
        return <span key={i}>{inner}</span>;
      })}
    </pre>
  );
}

export function MethodBadge({ m }: { m?: string }) {
  return (
    <span className="inline-block whitespace-nowrap rounded-[8px] bg-blue-wash px-2 py-0.5 text-[12px] font-semibold text-blue" title="이 인용을 찾은 검색 방법">
      {methodLabel(m)}
    </span>
  );
}

export function SourceViewer({
  fact,
  citation,
  onPickCitation,
  mock,
}: {
  fact: Fact | null;
  citation: Citation | null;
  onPickCitation: (c: Citation) => void;
  mock: boolean;
}) {
  const [doc, setDoc] = useState<SourceDoc | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setErr(null);
    if (!citation) {
      setDoc(null);
      return;
    }
    if (mock) {
      setDoc(mockSource(citation));
      return;
    }
    let live = true;
    setLoading(true);
    fetchSource(citation.file)
      .then((d) => live && setDoc(d))
      .catch((e: Error) => {
        if (!live) return;
        setErr(e.message);
        setDoc(mockSource(citation));
      })
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [citation, mock]);

  const cites = fact?.citations ?? [];

  return (
    <section aria-label="출처" className="card flex min-h-0 flex-col overflow-hidden">
      <div className="px-5 pb-2 pt-5">
        <h2 className="text-[17px] font-bold text-ink">
          출처{fact ? <span className="ml-2 text-[14px] font-medium text-muted">{fieldLabel(fact.field)}</span> : null}
        </h2>
      </div>

      {!fact ? (
        <p className="px-5 pb-5 text-[14px] leading-6 text-muted">카드의 항목을 누르면 그 값을 대조한 과거 메일·송장·공문 원문이 여기에 열려요.</p>
      ) : cites.length === 0 ? (
        <p className="px-5 pb-5 text-[14px] leading-6 text-muted">이 항목에는 붙은 인용이 없어요. 이력 {fact.seen_count ?? 0}건과 대조했어요.</p>
      ) : (
        <>
          <ul className="px-2">
            {cites.map((c, i) => {
              const kind = sourceKindOf(c.file);
              const on = citation === c;
              return (
                <li key={i}>
                  <button
                    onClick={() => onPickCitation(c)}
                    aria-current={on}
                    className={`grid w-full grid-cols-[2rem_1fr_auto] items-center gap-2.5 rounded-[12px] px-3 py-2 text-left transition-colors duration-150 ${
                      on ? "bg-paper" : "hover:bg-soft"
                    }`}
                  >
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-paper text-ink-soft">
                      <SourceIcon kind={kind} className="h-4 w-4" title={SOURCE_KIND[kind]} />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[14px] font-semibold text-ink">{baseName(c.file)}</span>
                      <span className="block truncate text-[12px] text-muted">
                        {SOURCE_KIND[kind]} · “{c.quote}”
                      </span>
                    </span>
                    <MethodBadge m={c.method} />
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="mx-5 mt-2 border-t border-rule-soft" />
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            {citation && doc ? (
              <>
                <p className="mb-2 truncate text-[12px] text-muted">
                  {doc.file}
                  {loading ? " 불러오는 중" : ""}
                </p>
                {err ? <p className="mb-2 text-[12px] text-red">{err}. 인용 문단만 보여 줘요.</p> : null}
                {mock ? <p className="mb-2 text-[12px] text-muted">목업 모드라 인용 문단만 보여 줘요.</p> : null}
                <Highlighted text={readableText(doc.text)} quote={citation.quote} scrollKey={citation.file + citation.quote} />
              </>
            ) : null}
          </div>
        </>
      )}
    </section>
  );
}
