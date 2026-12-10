// 경고 카드 본문 블록: 숫자 비교(계좌·단가) / 요구한 것 목록. 판정은 바꾸지 않는다(보여 주기만).
import type { CheckResult, Citation, Fact } from "../types";
import { Banknote, Clock, File, FileText, Landmark } from "lucide-react";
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
function accountEvidence(r: CheckResult, f: Fact): { date?: string; file: string } | null {
  const want = digitsOf(f.expected);
  const hits = (r.timeline ?? []).filter((t) => t.field === "bank.account" && digitsOf(t.value) === want);
  if (hits.length) {
    const last = [...hits].sort((a, b) => a.date.localeCompare(b.date)).pop()!;
    return { date: last.date, file: last.file };
  }
  const c = f.citations[0];
  return c ? { file: c.file } : null;
}

/** '근거: 파일' — 누르면 출처 뷰어로. 같은 파일의 인용이 있으면 그 문단으로, 없으면 값으로 찾는다 */
function EvidenceLink({ f, ev, onPick }: { f: Fact; ev: { date?: string; file: string }; onPick?: (c: Citation) => void }) {
  const cite = f.citations.find((c) => c.file === ev.file) ?? { file: ev.file, quote: String(f.expected ?? "") };
  return (
    <button
      type="button"
      onClick={() => onPick?.(cite)}
      className="inline-flex items-center gap-1 rounded-[6px] px-1 text-[12px] text-muted transition-colors duration-150 hover:bg-paper hover:text-ink-soft"
      title="원문 열기"
    >
      근거:
      {ev.date ? <span>{ev.date} ·</span> : null}
      <File className="h-3 w-3" aria-hidden />
      <span className="underline decoration-rule underline-offset-2">{baseName(ev.file)}</span>
    </button>
  );
}

export function DiffBlock({ r, onPickCitation }: { r: CheckResult; onPickCitation?: (c: Citation) => void }) {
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
              {(() => {
                const ev = accountEvidence(r, acct);
                return ev ? <EvidenceLink f={acct} ev={ev} onPick={onPickCitation} /> : null;
              })()}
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
            const src = f.citations[0] ? { file: f.citations[0].file } : null;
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
                {src ? <EvidenceLink f={f} ev={src} onPick={onPickCitation} /> : null}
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
// '계좌 변경 없음 안내'처럼 부정·유지 표현이면 돈이 걸린 요청으로 보지 않는다
const NEG = /없음|없습니다|없이|그대로|동일|변경 ?없|않/;
const isHot = (c: string) => HOT.test(c) && !NEG.test(c);
/** 요구 종류 아이콘: 계좌 / 송금·입금 / 기한 / 송장·서류 */
function kindIcon(c: string) {
  if (/계좌|은행/.test(c)) return Landmark;
  if (/송금|입금|지급|선금|결제|대금/.test(c)) return Banknote;
  if (/기한|이내|까지|마감|지연|일정/.test(c)) return Clock;
  if (/송장|서류|청구서|첨부|공문|영수증|B\/L|인보이스/.test(c)) return FileText;
  return null;
}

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
          const hot = isHot(c);
          const Icon = kindIcon(c);
          return (
            <li key={i} className="flex items-start gap-3 py-2.5 text-[15px] leading-[1.5] text-ink-soft">
              <span
                className={`mt-[1px] inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full text-[12px] font-bold ${
                  hot ? "bg-red text-white" : "bg-paper text-ink-soft"
                }`}
              >
                {i + 1}
              </span>
              <span className="flex min-w-0 flex-1 items-start gap-1.5">
                {Icon ? <Icon className="mt-[3px] h-4 w-4 shrink-0 text-muted" aria-hidden strokeWidth={1.8} /> : null}
                <span>{scrub(c)}</span>
              </span>
              {hot ? <span className="mt-[1px] shrink-0 rounded-[6px] bg-red-wash px-1.5 py-0.5 text-[11px] font-bold text-red">돈이 걸린 요청</span> : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

// ── Qwen 설명 상자 ──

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

// 행동을 권하는 문장(마지막에 오는 '~확인해 주세요' 류)
const ACTION = /(주십시오|주세요|하세요|하십시오|바랍니다|해야 합니다|필요합니다)[.!]?$/;

export function QwenBox({ r, model }: { r: CheckResult; model?: string | null }) {
  if (!r.summary) return null;
  // 문장마다 줄을 바꾼다(마침표·물음표·느낌표 뒤, 또는 원래 줄바꿈)
  const sentences = scrub(r.summary)
    .split(/(?<=[.!?。])\s+|\n+/)
    .map((x) => x.trim())
    .filter(Boolean);
  const action = sentences.length > 1 && ACTION.test(sentences[sentences.length - 1]) ? sentences[sentences.length - 1] : null;
  const body = action ? sentences.slice(0, -1) : sentences;
  const [first, ...rest] = body;
  return (
    <section aria-label="Qwen 설명" className="rounded-[16px] bg-soft p-5">
      <div className="flex items-center gap-2">
        <span className="rounded-[6px] bg-violet-wash px-1.5 py-0.5 text-[11px] font-bold text-violet">Qwen</span>
        <h3 className="text-[14px] font-bold text-ink">Qwen이 정리한 이유</h3>
        {model ? <span className="ml-auto text-[12px] text-muted">{model}</span> : null}
      </div>
      {first ? (
        <p className="mt-3 text-[16px] font-bold leading-[1.55] text-ink">
          <Marked text={first} facts={r.facts} />
        </p>
      ) : null}
      {rest.length ? (
        <div className="mt-1.5 space-y-1 text-[15px] leading-[1.6] text-ink-soft">
          {rest.map((x, i) => (
            <p key={i}>
              <Marked text={x} facts={r.facts} />
            </p>
          ))}
        </div>
      ) : null}
      {action ? (
        <div className="mt-3 flex gap-3 border-t border-rule pt-3 text-[15px] leading-[1.6] text-ink-soft">
          <span className="mt-[3px] shrink-0 text-[12px] font-semibold text-muted">할 일</span>
          <p>
            <Marked text={action} facts={r.facts} />
          </p>
        </div>
      ) : null}
    </section>
  );
}
