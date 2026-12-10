// 경고 카드 본문 블록: 숫자 비교(계좌·단가) / 요구한 것 목록 / 지금 할 일. 판정은 바꾸지 않는다(보여 주기만).
import { useState } from "react";
import type { CheckResult, Fact } from "../types";
import { baseName, fieldLabel, fmtValue, scrub, type ChannelKey } from "../labels";

const digitsOf = (v: unknown) => String(v ?? "").replace(/\D/g, "");

/** 공백·하이픈은 무시하고 숫자 자리끼리 비교해 다른 자리만 강조 */
function DiffNumber({ value, other, tone }: { value: unknown; other: unknown; tone: "bad" | "good" }) {
  const s = String(value ?? "");
  const mine = digitsOf(s);
  const theirs = digitsOf(other);
  let di = 0;
  const color = tone === "bad" ? "text-red" : "text-[#00a05e]";
  return (
    <span className={`font-mono text-[17px] tracking-tight tabular-nums ${color}`}>
      {[...s].map((c, i) => {
        if (!/\d/.test(c)) return <span key={i}>{c}</span>;
        const diff = mine[di] !== theirs[di];
        di++;
        return diff && tone === "bad" ? (
          <span key={i} className="font-extrabold underline decoration-2 underline-offset-4">
            {c}
          </span>
        ) : (
          <span key={i} className={tone === "good" ? "font-semibold" : ""}>
            {c}
          </span>
        );
      })}
    </span>
  );
}

/** 확인된 계좌의 근거: timeline에서 같은 값의 가장 최근 줄 → 없으면 첫 인용 파일(날짜 없이) */
function accountEvidence(r: CheckResult, f: Fact): string | null {
  const want = digitsOf(f.expected);
  const hits = (r.timeline ?? []).filter((t) => t.field === "bank.account" && digitsOf(t.value) === want);
  if (hits.length) {
    const last = [...hits].sort((a, b) => a.date.localeCompare(b.date)).pop()!;
    return `${last.date} · ${baseName(last.file)}`;
  }
  const c = f.citations[0];
  return c ? baseName(c.file) : null;
}

export function DiffBlock({ r }: { r: CheckResult }) {
  const acct = r.facts.find((f) => f.field === "bank.account" && f.status === "mismatch");
  const prices = r.facts.filter((f) => /^items\[\d+\]\.unit_price$/.test(f.field) && f.status === "mismatch");
  if (!acct && !prices.length) return null;
  return (
    <section aria-label="숫자 비교" className="rounded-[16px] bg-soft px-5 py-4">
      {acct ? (
        <div>
          <div className="grid grid-cols-[5.5rem_1fr] items-baseline gap-x-3 gap-y-1.5">
            <span className="text-[13px] text-muted">이번 문서</span>
            <DiffNumber value={acct.value} other={acct.expected} tone="bad" />
            <span className="text-[13px] text-muted">확인된 계좌</span>
            <span className="flex flex-wrap items-baseline gap-x-3">
              <DiffNumber value={acct.expected} other={acct.value} tone="good" />
              {accountEvidence(r, acct) ? <span className="text-[12px] text-muted">근거: {accountEvidence(r, acct)}</span> : null}
            </span>
          </div>
        </div>
      ) : null}
      {prices.length ? (
        <ul className={`space-y-1 ${acct ? "mt-3 border-t border-rule pt-3" : ""}`}>
          {prices.map((f) => {
            const now = Number(f.value);
            const was = Number(f.expected);
            const pct = isFinite(now) && isFinite(was) && was ? Math.round(((now - was) / was) * 100) : null;
            const src = f.citations[0] ? baseName(f.citations[0].file) : null;
            return (
              <li key={f.field} className="flex flex-wrap items-baseline gap-x-2 text-[15px]">
                <span className="w-[6.5rem] text-[13px] text-muted">{fieldLabel(f.field)}</span>
                <span className="text-muted">이번</span>
                <span className="font-mono font-bold tabular-nums text-red">{fmtValue(f.value)}</span>
                <span className="text-muted">/ 이력</span>
                <span className="font-mono font-semibold tabular-nums text-ink">{fmtValue(f.expected)}</span>
                {pct !== null ? (
                  <span className={`rounded-[6px] px-1.5 text-[12px] font-bold ${pct > 0 ? "bg-red-wash text-red" : "bg-paper text-ink-soft"}`}>
                    {pct > 0 ? "+" : ""}
                    {pct}%
                  </span>
                ) : null}
                {src ? <span className="text-[12px] text-muted">근거: {src}</span> : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}

const HOT = /계좌|송금|변경|자회사|긴급|은행|수취인/;

export function ClaimsList({ claims, ch }: { claims?: string[]; ch: ChannelKey }) {
  if (!claims?.length) return null;
  const who = ch === "email" ? "메일이" : ch === "kakao" || ch === "whatsapp" || ch === "messenger" ? "메시지가" : "문서가";
  return (
    <section aria-label="요구한 것">
      <h3 className="text-[14px] font-bold text-ink">
        {who} 요구한 것 {claims.length}가지
      </h3>
      <ul className="mt-2 space-y-1.5">
        {claims.map((c, i) => (
          <li key={i} className="flex gap-2.5 text-[14px] leading-5 text-ink-soft">
            <span className={`mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full ${HOT.test(c) ? "bg-red" : "bg-[#b0b8c1]"}`} aria-hidden />
            <span>{scrub(c)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function TodoList({ r }: { r: CheckResult }) {
  const evidence = r.facts.reduce((n, f) => n + f.citations.length, 0);
  const items =
    r.risk === "red"
      ? ["이 송장 송금 보류", "거래처 대장에 등록된 번호로 전화해 계좌 확인(메일·메시지에 적힌 번호 말고)", "맞다면 변경 공문을 받아 대장 갱신"]
      : r.risk === "yellow"
        ? ["단가 조정 공문 요청", "확인 전 부분 송금 보류"]
        : r.risk === "green"
          ? [`평소대로 송금해도 돼요 (근거 ${evidence}건)`]
          : [];
  const [done, setDone] = useState<boolean[]>([]);
  if (!items.length) return null;
  return (
    <section aria-label="지금 할 일">
      <h3 className="text-[14px] font-bold text-ink">지금 할 일</h3>
      <ol className="mt-2 space-y-1.5">
        {items.map((t, i) => (
          <li key={i}>
            <label className="flex cursor-pointer gap-2.5 text-[14px] leading-5 text-ink">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#3182f6]"
                checked={!!done[i]}
                onChange={() => setDone((d) => Object.assign([...d], { [i]: !d[i] }))}
              />
              <span className={done[i] ? "text-muted line-through" : ""}>
                {items.length > 1 ? <span className="mr-1 font-bold text-blue">{i + 1}</span> : null}
                {t}
              </span>
            </label>
          </li>
        ))}
      </ol>
    </section>
  );
}
