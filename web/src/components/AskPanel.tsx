import { useState } from "react";
import type { AskLine, CheckResult, Citation } from "../types";
import { SOURCE_KIND, baseName, sourceKindOf } from "../labels";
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
      className="inline-flex max-w-full items-center gap-1.5 rounded-sm border border-rule bg-sheet px-2 py-1 text-xs text-ink-soft hover:border-ink-soft"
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
  state,
  onAsk,
  onPickCitation,
}: {
  r: CheckResult;
  state?: AskState;
  onAsk: (q: string) => void;
  onPickCitation: (c: Citation) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const show = open || !!state;
  const question = q || defaultQuestion(r);

  if (!show) {
    return (
      <div className="border-t border-rule px-5 py-3">
        <button
          onClick={() => setOpen(true)}
          className="rounded-sm bg-ink px-3.5 py-2 text-sm font-semibold text-sheet hover:bg-ink-soft"
        >
          근거 더 보기
        </button>
        <span className="ml-3 text-xs text-muted">AutoRAG 에이전트가 과거 메일·송장·공문을 다시 찾아 답합니다. 1분쯤 걸립니다.</span>
      </div>
    );
  }

  return (
    <section className="border-t border-rule bg-paper/50 px-5 py-4" aria-label="근거 더 보기">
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
          className="min-w-0 flex-1 rounded-sm border border-rule bg-sheet px-3 py-2 text-sm placeholder:text-ink-soft/70 focus:border-ink focus:outline-none"
        />
        <button
          type="submit"
          disabled={state?.running}
          className="shrink-0 rounded-sm bg-ink px-3.5 py-2 text-sm font-semibold text-sheet hover:bg-ink-soft disabled:opacity-50"
        >
          {state?.running ? "찾는 중…" : "AutoRAG에 묻기"}
        </button>
      </form>

      {state ? (
        <ol className="mt-4 space-y-3">
          {state.lines.map((l, i) => (
            <li key={i} className="grid grid-cols-[3rem_1fr] gap-3 text-sm leading-6">
              <span className={`pt-0.5 text-xs font-semibold ${l.event === "error" ? "text-red" : l.event === "complete" ? "text-green" : "text-muted"}`}>
                {STAGE[l.event] ?? l.event}
              </span>
              <div className="min-w-0">
                <p className={l.event === "complete" ? "font-medium" : "text-ink-soft"}>{l.text}</p>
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
            <li className="grid grid-cols-[3rem_1fr] gap-3 text-sm text-muted">
              <span className="pulse-dot pt-0.5 text-xs">…</span>
              <span>AutoRAG 에이전트가 문서를 찾고 있습니다.</span>
            </li>
          ) : null}
          {state.error ? <li className="text-sm text-red">{state.error}</li> : null}
        </ol>
      ) : null}
    </section>
  );
}
