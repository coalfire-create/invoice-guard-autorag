import { useState } from "react";
import type { AskLine, CheckResult, Citation } from "../types";
import { SOURCE_KIND, baseName, sourceKindOf } from "../labels";
import { cleanAgentText } from "../lib/cleanAgentText";
import { SourceIcon } from "./Icons";

export interface AskState {
  question: string;
  running: boolean;
  lines: AskLine[];
  error?: string;
}

const STAGE: Record<string, string> = {
  preliminary: "초안",
  revision: "보강",
  complete: "답변",
  error: "오류",
};

function defaultQuestion(r: CheckResult): string {
  const name = r.vendor?.name ?? "이 거래처";
  const bad = r.facts.find((f) => f.status === "mismatch" || f.status === "changed_with_notice");
  if (bad?.field === "bank.account") return `${name}의 입금 계좌는 언제, 왜 바뀌었나?`;
  if (bad?.field.includes("unit_price")) return `${name}의 단가는 그동안 얼마였고, 인상 안내가 있었나?`;
  if (bad?.field.startsWith("sender")) return `${name}은 평소 어떤 주소로 메일을 보냈나?`;
  return `${name}과의 최근 거래에서 바뀐 점이 있었나?`;
}

export function CitationChip({ c, onPick }: { c: Citation; onPick: (c: Citation) => void }) {
  const kind = sourceKindOf(c.file);
  return (
    <button
      onClick={() => onPick(c)}
      className="inline-flex max-w-full items-center gap-1.5 rounded-[8px] bg-sheet px-2 py-1 text-[12px] text-ink-soft transition-colors duration-150 hover:bg-paper"
      title={c.quote}
    >
      <SourceIcon kind={kind} className="h-3.5 w-3.5 shrink-0" />
      <span className="sr-only">{SOURCE_KIND[kind]}</span>
      <span className="truncate">{baseName(c.file)}</span>
    </button>
  );
}

export function AskPanel({
  r,
  open,
  state,
  onAsk,
  onPickCitation,
}: {
  r: CheckResult;
  open: boolean;
  state?: AskState;
  onAsk: (q: string) => void;
  onPickCitation: (c: Citation) => void;
}) {
  const [q, setQ] = useState("");
  if (!open && !state) return null;
  const question = q || defaultQuestion(r);

  return (
    <section className="mt-4 rounded-[16px] bg-soft p-4" aria-label="근거 더 보기">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!state?.running) onAsk(question);
        }}
      >
        <label className="sr-only" htmlFor="ask-q">
          질문
        </label>
        <input
          id="ask-q"
          value={q}
          placeholder={defaultQuestion(r)}
          onChange={(e) => setQ(e.target.value)}
          className="min-w-0 flex-1 rounded-[12px] bg-sheet px-4 py-2.5 text-[15px] text-ink placeholder:text-muted focus:outline-2 focus:outline-blue"
        />
        <button type="submit" disabled={state?.running} className="btn-primary shrink-0">
          {state?.running ? "찾는 중" : "AutoRAG에 묻기"}
        </button>
      </form>
      <p className="mt-2 px-1 text-[12px] text-muted">AutoRAG 에이전트가 과거 메일·송장·공문을 다시 찾아 답해요. 1분쯤 걸려요.</p>

      {state ? (
        <ol className="mt-3 space-y-3">
          {state.lines.map((l, i) => (
            <li key={i} className="grid grid-cols-[2.5rem_1fr] gap-3 text-[14px] leading-6">
              <span className={`pt-0.5 text-[12px] font-semibold ${l.event === "error" ? "text-red" : l.event === "complete" ? "text-blue" : "text-muted"}`}>
                {STAGE[l.event] ?? l.event}
              </span>
              <div className="min-w-0">
                <p className={l.event === "complete" ? "font-semibold text-ink" : "text-ink-soft"}>{cleanAgentText(l.text)}</p>
                {l.citations?.length ? (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {l.citations.map((c, j) => (
                      <CitationChip key={j} c={c} onPick={onPickCitation} />
                    ))}
                  </div>
                ) : null}
              </div>
            </li>
          ))}
          {state.running ? (
            <li className="grid grid-cols-[2.5rem_1fr] gap-3 text-[14px] text-muted">
              <span className="flex items-center gap-1" aria-hidden>
                <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-blue" />
                <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-blue" />
                <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-blue" />
              </span>
              <span>AutoRAG 에이전트가 문서를 찾고 있어요</span>
            </li>
          ) : null}
          {state.error ? <li className="text-[14px] text-red">{cleanAgentText(state.error)}</li> : null}
        </ol>
      ) : null}
    </section>
  );
}
