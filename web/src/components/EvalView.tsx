import { useEffect, useState } from "react";
import type { EvalSummary, ModeName, ModeScore } from "../types";
import { fetchEval } from "../api";
import { fmtMs } from "../labels";

export const MODE_LABEL: Record<ModeName, { name: string; how: string }> = {
  ours: { name: "송금지기", how: "사실별 AutoRAG 대조 + 규칙 판정" },
  naive_rag: { name: "Qwen+일반 RAG", how: "Qwen + 검색 상위 5문단" },
  llm_only: { name: "Qwen만", how: "문서만 보고 판정" },
  rules_ledger: { name: "규칙만 (대장 조회, RAG 없음)", how: "같은 Qwen 추출·같은 규칙, 근거는 거래처 대장만" },
};
// 표 순서: 약한 쪽 → 송금지기(맨 아래). 데이터에 없는 방식은 행을 숨긴다
const ORDER: ModeName[] = ["llm_only", "naive_rag", "rules_ledger", "ours"];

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
    <span className="relative block h-2 w-full overflow-hidden rounded-full bg-paper">
      <span className={`absolute inset-y-0 left-0 rounded-full ${tone === "ours" ? "bg-blue" : "bg-[#c9d0d8]"}`} style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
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

  if (state === "loading" || !data) return <p className="card p-8 text-[15px] text-muted">성능 결과를 불러오고 있어요</p>;

  const modes = ORDER.filter((m) => data.modes[m]);
  const ours = data.modes.ours;
  const naive = data.modes.naive_rag;
  const example = state === "example";
  // 추가 시험: extra.modes 또는 extra.{ours,naive_rag,llm_only}
  const extra = (() => {
    const e = data.extra;
    if (!e || typeof e !== "object") return null;
    const rows = (e.modes ?? { ours: e.ours, naive_rag: e.naive_rag, llm_only: e.llm_only, rules_ledger: e.rules_ledger }) as Partial<Record<ModeName, Partial<ModeScore>>>;
    return ORDER.some((m) => rows[m]) ? { n: e.n, rows } : null;
  })();
  // 대규모 시험: extra와 같은 구조
  const large = (() => {
    const e = data.large;
    if (!e || typeof e !== "object") return null;
    const rows = (e.modes ?? { ours: e.ours, naive_rag: e.naive_rag, llm_only: e.llm_only, rules_ledger: e.rules_ledger }) as Partial<Record<ModeName, Partial<ModeScore>>>;
    return ORDER.some((m) => rows[m]) ? { n: e.n, rows } : null;
  })();
  // 이메일 밖 경로: extra와 같은 구조 + by_channel(방식별 또는 최상위)
  const channels = (() => {
    const c = data.channels;
    if (!c || typeof c !== "object") return null;
    const rows = (c.modes ?? { ours: c.ours, naive_rag: c.naive_rag, llm_only: c.llm_only, rules_ledger: c.rules_ledger }) as Partial<Record<ModeName, Partial<ModeScore>>>;
    if (!ORDER.some((m) => rows[m])) return null;
    const byChannel: Partial<Record<ModeName, Record<string, [number, number]>>> = {};
    for (const m of ORDER) {
      const own = (rows[m] as { by_channel?: Record<string, [number, number]> } | undefined)?.by_channel;
      const top = (c.by_channel as Record<string, Record<string, [number, number]>> | undefined)?.[m];
      if (own || top) byChannel[m] = (own ?? top)!;
    }
    return { n: c.n, rows, byChannel };
  })();
  const types = Object.keys(ours?.by_type ?? naive?.by_type ?? {});

  const cols: { key: keyof ModeScore; label: string; note: string; fmt: (s: ModeScore) => string }[] = [
    { key: "detect", label: "탐지율", note: "사기 20건 중 경고", fmt: (s) => pct(s.detect) },
    { key: "false_alarm", label: "오경보율", note: "정상 20건 중 경고", fmt: (s) => pct(s.false_alarm) },
    { key: "legit_change_fa", label: "정당한 변경 오경보", note: "정당한 변경 8건 중", fmt: (s) => `${s.legit_change_fa ?? "–"} / 8` },
    { key: "grade_match", label: "등급 일치", note: "정답 등급과 같음", fmt: (s) => pct(s.grade_match) },
    { key: "citation_acc", label: "인용 정확도", note: "인용이 실제 문단", fmt: (s) => (s.citation_acc ? pct(s.citation_acc) : "인용 없음") },
    { key: "avg_ms", label: "문서당 시간", note: "평균", fmt: (s) => fmtMs(s.avg_ms) },
  ];

  // 큰 숫자 카드: 세 번째는 추가 시험(계좌 한 줄만 바뀐 송장)이 있으면 그 탐지, 없으면 오경보율.
  // 세 번째가 오경보율이면 두 번째는 겹치지 않게 등급 일치로.
  const extraFraud = (data.extra as { n_fraud?: number } | undefined)?.n_fraud ?? 6;
  const hitsOf = (m: ModeName) => {
    const d = extra?.rows[m]?.detect;
    return d === undefined ? "–" : `${Math.round(rate(d) * extraFraud)}/${extraFraud}`;
  };
  // 정상 문서 중 잘못 경고한 수: false_alarm × 정상 건수(n - 사기 건수) 반올림
  const extraNormal = Math.max(1, (extra?.n ?? extraFraud * 2) - extraFraud);
  const faOf = (m: ModeName) => {
    const f = extra?.rows[m]?.false_alarm;
    return f === undefined ? "–" : `${Math.round(rate(f) * extraNormal)}/${extraNormal}`;
  };
  const third = extra
    ? {
        label: "계좌 한 줄만 바뀐 송장",
        value: hitsOf("ours"),
        sub: `Qwen만 ${hitsOf("llm_only")} · 일반 RAG ${hitsOf("naive_rag")} (정상 오경보 ${faOf("naive_rag")}) · 송금지기 ${hitsOf("ours")} (오경보 ${faOf("ours")})`,
        tone: "text-blue",
      }
    : {
        label: "오경보",
        value: ours ? pct(ours.false_alarm) : "–",
        sub: `정상 20건 중 잘못 경고 · 일반 RAG ${naive ? pct(naive.false_alarm) : "–"}`,
        tone: "text-blue",
      };
  const second = extra
    ? { label: "오경보율", value: ours ? pct(ours.false_alarm) : "–", sub: `정상 20건 중 잘못 경고 · 일반 RAG ${naive ? pct(naive.false_alarm) : "–"}` }
    : { label: "등급 일치", value: ours ? pct(ours.grade_match) : "–", sub: `정답 등급과 같음 · 일반 RAG ${naive ? pct(naive.grade_match) : "–"}` };
  const big: { label: string; value: string; sub: string; tone?: string }[] = [
    { label: "탐지율", value: ours ? pct(ours.detect) : "–", sub: `사기 20건 중 경고한 비율 · 일반 RAG ${naive ? pct(naive.detect) : "–"}` },
    second,
    third,
  ];

  return (
    <div className="space-y-4">
      {example ? (
        <p role="status" className="card px-6 py-4 text-[14px] font-semibold text-amber">
          측정 중이에요. 아래 숫자는 화면 모양을 보이려는 예시이며 실제 결과가 아니에요.
        </p>
      ) : null}

      <section className={`grid gap-4 md:grid-cols-3 ${large ? "2xl:grid-cols-[1fr_1fr_1fr_1.6fr]" : ""}`} aria-label="핵심 숫자">
        {big.map((b) => (
          <div key={b.label} className="card px-6 py-5">
            <p className="text-[14px] font-semibold text-ink-soft">{b.label}</p>
            <p className={`mt-2 text-[44px] font-extrabold leading-none tracking-tight ${b.tone ?? "text-ink"}`}>
              {b.value}
              {example ? <span className="ml-2 align-middle text-[13px] font-semibold text-amber">예시</span> : null}
            </p>
            <p className="mt-3 text-[13px] leading-5 text-muted">{b.sub}</p>
          </div>
        ))}
        {large ? (
          <div className="card px-5 py-5 md:col-span-3 2xl:col-span-1" aria-label="대규모 시험">
            <p className="text-[14px] font-semibold text-ink-soft">대규모 시험 {large.n ?? 96}건</p>
            <table className="mt-2 w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="text-[11px] text-muted">
                  <th className="pb-1 font-medium">방식</th>
                  <th className="pb-1 text-right font-medium">탐지</th>
                  <th className="pb-1 text-right font-medium">오경보</th>
                  <th className="pb-1 text-right font-medium">등급</th>
                </tr>
              </thead>
              <tbody>
                {ORDER.filter((m) => large.rows[m]).map((m) => {
                  const r = large.rows[m]!;
                  const us = m === "ours";
                  const c = `py-[3px] text-right tabular-nums ${us ? "font-bold text-ink" : "text-ink-soft"}`;
                  return (
                    <tr key={m}>
                      <th scope="row" className={`truncate py-[3px] pr-2 ${us ? "font-bold text-blue" : "font-medium text-ink-soft"}`}>
                        {MODE_LABEL[m].name.replace(" (대장 조회, RAG 없음)", "")}
                      </th>
                      <td className={c}>{r.detect === undefined ? "–" : pct(r.detect)}</td>
                      <td className={c}>{r.false_alarm === undefined ? "–" : pct(r.false_alarm)}</td>
                      <td className={c}>{r.grade_match === undefined ? "–" : pct(r.grade_match)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      <section className="card px-6 py-5">
        <h2 className="text-[17px] font-bold text-ink">{modes.length === 4 ? "네" : "세"} 방식 비교</h2>
        <p className="mt-0.5 text-[13px] text-muted">
          시험 {data.n ?? 40}건(사기 20, 정상 20)
          {data.generated_at ? ` · 측정 ${new Date(data.generated_at).toLocaleString("ko-KR")}` : ""}
        </p>
        <p className="mt-1.5 max-w-[62ch] text-[13px] leading-5 text-ink-soft">
          같은 Qwen 추출, 같은 규칙. 규칙만은 근거를 거래처 대장에서만 찾고, 송금지기는 메일·공문·카톡까지 AutoRAG로 찾습니다.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left">
            <thead>
              <tr className="text-[12px] text-muted">
                <th className="pb-2 pr-4 font-medium">방식</th>
                {cols.map((c) => (
                  <th key={c.key} className="pb-2 pr-2 text-right font-medium" title={c.note}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {modes.map((m) => {
                const s = data.modes[m]!;
                const us = m === "ours";
                return (
                  <tr key={m}>
                    <th scope="row" className="py-2 pr-4">
                      <span className="flex items-center gap-2">
                        <span className={`h-2 w-2 rounded-full ${us ? "bg-blue" : "bg-transparent"}`} />
                        <span>
                          <span className={`block text-[15px] ${us ? "font-bold text-ink" : "font-medium text-ink-soft"}`}>{MODE_LABEL[m].name}</span>
                          <span className="text-[12px] font-normal text-muted">{MODE_LABEL[m].how}</span>
                        </span>
                      </span>
                    </th>
                    {cols.map((c) => (
                      <td key={c.key} className={`py-2 pr-2 text-right text-[16px] ${us ? "font-bold text-ink" : "text-ink-soft"}`}>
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

      <p className="-mt-1 px-2 text-[13px] text-muted">
        가상 이력 40건(사기 20은 다른 AI가 공개 사례로 출제). 절대 수치보다 같은 Qwen에서의 차이를 보세요.
      </p>

      <div className={`grid gap-4 ${extra && channels ? "min-[1800px]:grid-cols-2" : ""}`}>
      {extra ? (
        <ModeTable
          label="추가 시험"
          title="추가 시험 — 평소와 똑같은 송장, 계좌번호 한 줄만 바뀐 경우"
          sub={`조용한 계좌 바꿔치기 ${extra.n ?? 12}건`}
          rows={extra.rows}
        />
      ) : null}

      {channels ? (
        <ModeTable
          label="이메일 밖 경로"
          title={`이메일 밖 경로 ${channels.n ?? 14}건 — PDF·사진·카카오톡/WhatsApp으로 들어온 송장`}
          sub="메일 헤더가 없어 발신 주소는 대조하지 않고, 사진은 Qwen이 읽은 글자로 대조"
          rows={channels.rows}
          byChannel={channels.byChannel}
        />
      ) : null}
      </div>

      {types.length ? (
        <details className="card px-6 py-4">
          <summary className="cursor-pointer text-[15px] font-bold text-ink">사기 유형별 탐지 보기</summary>
          <div className="mt-4 grid gap-x-10 gap-y-6 sm:grid-cols-2">
            {types.map((t) => (
              <div key={t}>
                <p className="mb-2 text-[14px] font-semibold text-ink">
                  {TYPE_LABEL[t] ?? t}
                  <span className="ml-2 text-[12px] font-normal text-muted">{(ours ?? naive)!.by_type[t]?.[1]}건</span>
                </p>
                <ul className="space-y-2">
                  {modes.map((m) => {
                    const v = data.modes[m]!.by_type[t];
                    if (!v) return null;
                    const { hit, n } = typeHit(v);
                    return (
                      <li key={m} className="grid grid-cols-[5.5rem_1fr_3rem] items-center gap-3 text-[13px]">
                        <span className={m === "ours" ? "font-bold text-ink" : "text-muted"}>{MODE_LABEL[m].name}</span>
                        <Bar value={n ? hit / n : 0} tone={m === "ours" ? "ours" : "other"} />
                        <span className="text-right text-ink-soft">
                          {hit}/{n}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
          <p className="mt-6 text-[12px] leading-5 text-muted">
            모든 방식이 같은 Qwen 모델(qwen3.7-plus)을 써요. 송금지기는 등급을 규칙으로 정하고, 모델은 사실 추출과 설명만 맡아요.
          </p>
        </details>
      ) : null}
    </div>
  );
}

const CHANNEL_LABEL: Record<string, string> = {
  pdf: "PDF",
  image: "사진",
  messenger: "메신저",
  kakao: "카카오톡",
  whatsapp: "WhatsApp",
  email: "메일",
};

/** 세 방식 작은 표(추가 시험·이메일 밖 경로 공용) */
function ModeTable({
  label,
  title,
  sub,
  rows,
  byChannel,
}: {
  label: string;
  title: string;
  sub: string;
  rows: Partial<Record<ModeName, Partial<ModeScore>>>;
  byChannel?: Partial<Record<ModeName, Record<string, [number, number]>>>;
}) {
  const chKeys = byChannel ? [...new Set(ORDER.flatMap((m) => Object.keys(byChannel[m] ?? {})))] : [];
  return (
    <section className="card px-6 py-5" aria-label={label}>
      <h2 className="text-[17px] font-bold text-ink">{title}</h2>
      <p className="mt-0.5 text-[13px] text-muted">{sub}</p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse text-left">
          <thead>
            <tr className="text-[12px] text-muted">
              <th className="pb-2 pr-4 font-medium">방식</th>
              <th className="pb-2 pr-2 text-right font-medium">탐지율</th>
              <th className="pb-2 pr-2 text-right font-medium">오경보율</th>
              <th className="pb-2 pr-2 text-right font-medium">등급 일치</th>
              <th className="pb-2 pr-2 text-right font-medium">문서당 시간</th>
              {chKeys.map((k) => (
                <th key={k} className="pb-2 pr-2 text-right font-medium">
                  {CHANNEL_LABEL[k] ?? k} 탐지
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ORDER.filter((m) => rows[m]).map((m) => {
              const s = rows[m]!;
              const us = m === "ours";
              const cell = `py-2 pr-2 text-right text-[16px] ${us ? "font-bold text-ink" : "text-ink-soft"}`;
              return (
                <tr key={m}>
                  <th scope="row" className="py-2 pr-4">
                    <span className="flex items-center gap-2">
                      <span className={`h-2 w-2 rounded-full ${us ? "bg-blue" : "bg-transparent"}`} />
                      <span className={`text-[15px] ${us ? "font-bold text-ink" : "font-medium text-ink-soft"}`}>{MODE_LABEL[m].name}</span>
                    </span>
                  </th>
                  <td className={cell}>{s.detect === undefined ? "–" : pct(s.detect)}</td>
                  <td className={cell}>{s.false_alarm === undefined ? "–" : pct(s.false_alarm)}</td>
                  <td className={cell}>{s.grade_match === undefined ? "–" : pct(s.grade_match)}</td>
                  <td className={cell}>{s.avg_ms === undefined ? "–" : fmtMs(s.avg_ms)}</td>
                  {chKeys.map((k) => {
                    const v = byChannel?.[m]?.[k];
                    if (!v) return <td key={k} className={cell}>–</td>;
                    const { hit, n } = typeHit(v);
                    return (
                      <td key={k} className={cell}>
                        {hit}/{n}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
