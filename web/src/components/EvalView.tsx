import { useEffect, useState } from "react";
import type { EvalSummary, ModeName, ModeScore } from "../types";
import { fetchEval } from "../api";
import { fmtMs } from "../labels";

export const MODE_LABEL: Record<ModeName, { name: string; how: string }> = {
  ours: { name: "송금지기", how: "사실별 AutoRAG 대조 + 규칙 판정" },
  naive_rag: { name: "일반 RAG", how: "Qwen + 검색 상위 5문단" },
  llm_only: { name: "Qwen만", how: "문서만 보고 판정" },
};
const ORDER: ModeName[] = ["ours", "naive_rag", "llm_only"];

const TYPE_LABEL: Record<string, string> = {
  account_change: "계좌 변경",
  lookalike_domain: "유사 도메인",
  impersonation: "사칭",
  price_deviation: "단가 이탈",
};

/** 측정 전 화면용 가짜 숫자. 화면에 '예시'로 크게 표시한다 */
const EXAMPLE: EvalSummary = {
  n: 40,
  modes: {
    ours: { detect: 0.9, false_alarm: 0.1, legit_change_fa: 1, grade_match: 0.83, citation_acc: 0.95, avg_ms: 4100, by_type: { account_change: [7, 7], lookalike_domain: [6, 6], impersonation: [3, 4], price_deviation: [2, 3] } },
    naive_rag: { detect: 0.55, false_alarm: 0.3, legit_change_fa: 5, grade_match: 0.5, citation_acc: 0.7, avg_ms: 3600, by_type: { account_change: [4, 7], lookalike_domain: [2, 6], impersonation: [3, 4], price_deviation: [2, 3] } },
    llm_only: { detect: 0.35, false_alarm: 0.2, legit_change_fa: 4, grade_match: 0.42, citation_acc: 0, avg_ms: 1900, by_type: { account_change: [2, 7], lookalike_domain: [1, 6], impersonation: [3, 4], price_deviation: [1, 3] } },
  },
};

/** 0~1 비율 또는 0~100 퍼센트 → 0~1 */
const rate = (x: number | undefined) => (x === undefined || x === null || isNaN(x) ? NaN : x > 1 ? x / 100 : x);
const pct = (x: number | undefined) => {
  const r = rate(x);
  return isNaN(r) ? "–" : `${Math.round(r * 100)}%`;
};
/** by_type [x, n]: x가 개수인지 비율인지 */
function typeHit([x, n]: [number, number]): { hit: number; n: number } {
  const hit = Number.isInteger(x) ? x : Math.round(rate(x) * n);
  return { hit, n };
}

function Bar({ value, tone }: { value: number; tone: "ours" | "other" }) {
  return (
    <span className="relative block h-2 w-full bg-rule-soft">
      <span className={`absolute inset-y-0 left-0 ${tone === "ours" ? "bg-ink" : "bg-muted/60"}`} style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
    </span>
  );
}

export function EvalView() {
  const [data, setData] = useState<EvalSummary | null>(null);
  const [state, setState] = useState<"loading" | "live" | "example">("loading");

  useEffect(() => {
    fetchEval().then((d) => {
      if (d) {
        setData(d);
        setState("live");
      } else {
        setData(EXAMPLE);
        setState("example");
      }
    });
  }, []);

  if (state === "loading" || !data) return <p className="p-8 text-sm text-muted">성능 결과를 불러오고 있습니다.</p>;

  const modes = ORDER.filter((m) => data.modes[m]);
  const ours = data.modes.ours;
  const naive = data.modes.naive_rag;
  const delta = ours && naive ? Math.round((rate(ours.detect) - rate(naive.detect)) * 100) : null;
  const faDelta = ours && naive ? Math.round((rate(naive.false_alarm) - rate(ours.false_alarm)) * 100) : null;
  const example = state === "example";
  const types = Object.keys(ours?.by_type ?? naive?.by_type ?? {});

  const cols: { key: keyof ModeScore; label: string; note: string; fmt: (s: ModeScore) => string }[] = [
    { key: "detect", label: "탐지율", note: "사기 20건 중 경고", fmt: (s) => pct(s.detect) },
    { key: "false_alarm", label: "오경보율", note: "정상 20건 중 경고", fmt: (s) => pct(s.false_alarm) },
    { key: "legit_change_fa", label: "정당한 변경 오경보", note: "정당한 변경 8건 중", fmt: (s) => `${s.legit_change_fa ?? "–"} / 8` },
    { key: "grade_match", label: "등급 일치", note: "정답 등급과 같음", fmt: (s) => pct(s.grade_match) },
    { key: "citation_acc", label: "인용 정확도", note: "인용이 실제 문단", fmt: (s) => (s.citation_acc ? pct(s.citation_acc) : "인용 없음") },
    { key: "avg_ms", label: "문서당 시간", note: "평균", fmt: (s) => fmtMs(s.avg_ms) },
  ];

  return (
    <div className="mx-auto max-w-[1040px]">
      {example ? (
        <p role="status" className="mb-5 border-2 border-dashed border-amber bg-amber-wash px-4 py-3 text-sm font-semibold text-amber">
          측정 중입니다. 아래 숫자는 화면 모양을 보이려는 예시이며 실제 결과가 아닙니다. eval/results/summary.json이 생기면 바뀝니다.
        </p>
      ) : null}

      <section className={`grid gap-6 border-b border-rule pb-6 md:grid-cols-[auto_1fr] md:items-end ${example ? "opacity-70" : ""}`}>
        <p className={`text-[88px] font-black leading-[0.9] tracking-tight ${delta !== null && delta > 0 ? "text-green" : "text-ink"}`}>
          {delta === null ? "–" : `${delta > 0 ? "+" : ""}${delta}%p`}
        </p>
        <div className="pb-2">
          <p className="text-xl font-bold leading-snug">같은 Qwen 모델로, 일반 RAG보다 사기 문서를 {delta ?? "–"}%p 더 잡았습니다.</p>
          <p className="mt-1 text-sm text-muted">
            시험 {data.n ?? 40}건(사기 20, 정상 20). 오경보율은 일반 RAG보다 {faDelta === null ? "–" : Math.abs(faDelta)}%p {faDelta !== null && faDelta < 0 ? "높습니다" : "낮습니다"}.
            {data.generated_at ? ` 측정 ${new Date(data.generated_at).toLocaleString("ko-KR")}.` : ""}
            {example ? " (예시 숫자)" : ""}
          </p>
        </div>
      </section>

      <section className="mt-6">
        <h2 className="text-[15px] font-bold">세 방식 비교</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left">
            <thead>
              <tr className="border-b border-rule align-bottom text-xs text-muted">
                <th className="py-2 pr-4 font-medium">방식</th>
                {cols.map((c) => (
                  <th key={c.key} className="py-2 pr-4 text-right font-medium">
                    <span className="block text-[13px] font-semibold text-ink-soft">{c.label}</span>
                    {c.note}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {modes.map((m) => {
                const s = data.modes[m]!;
                const us = m === "ours";
                return (
                  <tr key={m} className={`border-b border-rule-soft ${us ? "bg-sheet" : ""}`}>
                    <th scope="row" className="py-3 pr-4 pl-2">
                      <span className={`block text-[15px] ${us ? "font-black" : "font-semibold"}`}>{MODE_LABEL[m].name}</span>
                      <span className="text-xs font-normal text-muted">{MODE_LABEL[m].how}</span>
                    </th>
                    {cols.map((c) => (
                      <td key={c.key} className={`py-3 pr-4 text-right text-[17px] ${us ? "font-bold" : "text-ink-soft"}`}>
                        {c.fmt(s)}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {types.length ? (
        <section className="mt-8">
          <h2 className="text-[15px] font-bold">사기 유형별 탐지</h2>
          <div className="mt-3 grid gap-x-8 gap-y-5 sm:grid-cols-2">
            {types.map((t) => (
              <div key={t}>
                <p className="mb-2 text-sm font-semibold">
                  {TYPE_LABEL[t] ?? t}
                  <span className="ml-2 text-xs font-normal text-muted">{(ours ?? naive)!.by_type[t]?.[1]}건</span>
                </p>
                <ul className="space-y-1.5">
                  {modes.map((m) => {
                    const v = data.modes[m]!.by_type[t];
                    if (!v) return null;
                    const { hit, n } = typeHit(v);
                    return (
                      <li key={m} className="grid grid-cols-[5.5rem_1fr_3rem] items-center gap-3 text-xs">
                        <span className={m === "ours" ? "font-bold" : "text-muted"}>{MODE_LABEL[m].name}</span>
                        <Bar value={n ? hit / n : 0} tone={m === "ours" ? "ours" : "other"} />
                        <span className="text-right">
                          {hit}/{n}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <p className="mt-8 text-xs leading-5 text-muted">
        세 방식 모두 같은 Qwen 모델(qwen3.7-plus)과 같은 응답 형식을 씁니다. 송금지기는 등급을 규칙으로 정하고, 모델은 사실 추출과 설명만 맡습니다.
      </p>
    </div>
  );
}
