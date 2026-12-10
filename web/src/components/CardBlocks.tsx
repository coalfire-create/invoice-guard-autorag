// 경고 카드 본문 블록: 숫자 비교(계좌·단가) / 요구한 것 목록. 판정은 바꾸지 않는다(보여 주기만).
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

// 돈이 걸린 요청(UI 강조만, 판정과 무관)
const HOT = /계좌|송금|입금|변경|자회사|긴급/;

export function ClaimsList({ claims, ch }: { claims?: string[]; ch: ChannelKey }) {
  if (!claims?.length) return null;
  const who = ch === "email" ? "메일이" : ch === "kakao" || ch === "whatsapp" || ch === "messenger" ? "메시지가" : "문서가";
  return (
    <section aria-label="요구한 것" className="rounded-[16px] border border-rule bg-sheet px-5 py-4">
      <h3 className="text-[14px] font-bold text-ink">
        {who} 요구한 것 <span className="text-blue">{claims.length}</span>가지
      </h3>
      <ol className="mt-2 divide-y divide-rule-soft">
        {claims.map((c, i) => {
          const hot = HOT.test(c);
          return (
            <li key={i} className="flex items-start gap-3 py-2.5 text-[15px] leading-[1.5] text-ink-soft">
              <span
                className={`mt-[1px] inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full text-[12px] font-bold ${
                  hot ? "bg-red text-white" : "bg-paper text-ink-soft"
                }`}
              >
                {i + 1}
              </span>
              <span className="min-w-0 flex-1">{scrub(c)}</span>
              {hot ? <span className="mt-[1px] shrink-0 rounded-[6px] bg-red-wash px-1.5 py-0.5 text-[11px] font-bold text-red">돈이 걸린 요청</span> : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

// ── Qwen 설명 상자 ──
const TONE: Record<string, { bar: string; bg: string }> = {
  red: { bar: "bg-red", bg: "bg-[#FFF5F5]" },
  yellow: { bar: "bg-amber-ink", bg: "bg-[#FFFAEF]" },
  green: { bar: "bg-green", bg: "bg-[#F0FBF6]" },
  gray: { bar: "bg-gray", bg: "bg-soft" },
};

// 이메일 | 도메인 | 계좌·긴 숫자 | 금액·퍼센트·숫자
const TOKEN =
  /([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})|((?:[A-Za-z0-9-]+\.)+(?:com|net|org|cn|vn|kr|jp|th|id|in|co|io|biz|info|my|sg|hk|tw)\b)|(\d[\d -]{5,}\d)|((?:(?:USD|US\$|\$)\s?)?\d[\d,]*(?:\.\d+)?(?:\s?(?:%p|%|달러|원|USD))?)/g;

const norm = (v: unknown) => String(v ?? "").toLowerCase().replace(/[\s-]/g, "");
const numOf = (v: unknown) => {
  const n = Number(String(v ?? "").replace(/[^\d.]/g, ""));
  return isFinite(n) && String(v ?? "").match(/\d/) ? n : NaN;
};

/** 문장 속 값을 사실과 맞춰 본다: 이력 값과 같으면 초록, 이번 문서의 불일치 값과 같으면 빨강, 그 밖의 숫자는 굵게 */
function toneOf(tok: string, facts: Fact[]): "bad" | "good" | "plain" {
  const t = norm(tok);
  const tn = numOf(tok);
  const same = (v: unknown) => (norm(v) !== "" && norm(v) === t) || (!isNaN(tn) && !isNaN(numOf(v)) && numOf(v) === tn && /\d/.test(String(v)));
  for (const f of facts) {
    if (f.status === "mismatch" && same(f.value) && !same(f.expected)) return "bad";
  }
  for (const f of facts) {
    if (same(f.expected) || (f.status !== "mismatch" && same(f.value))) return "good";
  }
  return "plain";
}

function Marked({ text, facts }: { text: string; facts: Fact[] }) {
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const raw = m[0];
    const lead = raw.length - raw.trimStart().length;
    const tok = raw.trim();
    if (!tok || !/[\d@.]/.test(tok)) continue;
    const at = m.index! + lead;
    if (at > last) out.push(text.slice(last, at));
    const isPlainNumber = !m[1] && !m[2] && !m[3];
    const tone = toneOf(tok, facts);
    if (tone === "plain") {
      out.push(
        <b key={at} className={`font-semibold text-ink ${isPlainNumber ? "" : ""}`}>
          {tok}
        </b>,
      );
    } else {
      out.push(
        <span
          key={at}
          className={`mx-[1px] whitespace-nowrap rounded-[6px] px-1.5 py-[1px] font-mono text-[13.5px] font-semibold ${
            tone === "bad" ? "bg-red-wash text-red" : "bg-green-wash text-[#00a05e]"
          }`}
        >
          {tok}
        </span>,
      );
    }
    last = at + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}

export function QwenBox({ r, model }: { r: CheckResult; model?: string | null }) {
  if (!r.summary) return null;
  const tone = TONE[r.risk] ?? TONE.gray;
  // 문장마다 줄을 바꾼다(마침표·물음표·느낌표 뒤, 또는 원래 줄바꿈)
  const sentences = scrub(r.summary)
    .split(/(?<=[.!?。])\s+|\n+/)
    .map((x) => x.trim())
    .filter(Boolean);
  return (
    <section aria-label="Qwen 설명" className={`relative overflow-hidden rounded-[16px] ${tone.bg} py-4 pl-6 pr-5`}>
      <span className={`absolute inset-y-0 left-0 w-[3px] ${tone.bar}`} aria-hidden />
      <div className="flex items-center gap-2">
        <span className="rounded-[6px] bg-violet-wash px-1.5 py-0.5 text-[11px] font-bold text-violet">Qwen</span>
        <h3 className="text-[14px] font-bold text-ink">Qwen이 정리한 이유</h3>
        {model ? <span className="ml-auto text-[12px] text-muted">{model}</span> : null}
      </div>
      <div className="mt-2 space-y-1.5 text-[15px] leading-[1.6] text-[#333D4B]">
        {sentences.map((s, i) => (
          <p key={i}>
            <Marked text={s} facts={r.facts} />
          </p>
        ))}
      </div>
    </section>
  );
}
