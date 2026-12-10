// core/compare.ts — 사실마다 AutoRAG Lite 검색 결과(과거 메일·송장·공문·카톡·거래처 대장)와 대조. 모델 호출 없음(규칙·문자열 비교). 검색은 core/retrieve.ts(AutoRAG createAutoRAGLite → retrieve).
import { search, type Hit, type Method } from "./retrieve.js";
import type { Facts } from "./extract.js";

export type Status = "match" | "mismatch" | "changed_with_notice" | "no_history";
export interface Citation { file: string; quote: string; method: Method }
export interface FactResult {
  field: string; value: string | number | null; status: Status;
  expected: string | number | null; seen_count: number; citations: Citation[];
  note?: string; // 짧은 한국어 이유(화면 보조용)
}
export interface Vendor { id: string; name: string; domain: string | null; contact: string | null; contactEmail: string | null; account: string | null }
export interface TimelineEntry { date: string; field: string; value: string; file: string }
export interface CompareOutput { vendor: Vendor | null; facts: FactResult[]; timeline: TimelineEntry[]; hits: Hit[]; flags: { lookalike?: string; freeMail?: boolean } }

/** 우리 회사(구매자) 도메인 — 거래처 도메인 후보에서 뺀다. */
const BUYER_DOMAINS = ["hanbitfoods.co.kr"];
const FREE_MAIL = ["gmail.com", "naver.com", "daum.net", "hanmail.net", "outlook.com", "hotmail.com", "yahoo.com", "163.com", "126.com", "qq.com", "sina.com", "foxmail.com", "icloud.com", "proton.me", "protonmail.com", "kakao.com", "nate.com", "aol.com", "mail.com", "gmx.com", "yandex.com", "zoho.com"];

// ───────── 정규화·유틸 ─────────
export const digits = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");
export const normWS = (s: string) => s.replace(/\s+/g, " ").trim();
const lc = (s: string | null | undefined) => (s ?? "").toLowerCase();
const nameKey = (s: string | null | undefined) => lc(s).replace(/[\s.,·\-_()]/g, "");
const companyKey = (s: string | null | undefined) =>
  lc(s).replace(/co\.?,?\s*ltd\.?|company|limited|corporation|corp\.?|inc\.?|jsc|주식회사|\(주\)|㈜/g, "").replace(/[^a-z0-9가-힣]/g, "");

export function editDistance(a: string, b: string): number {
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
/** 도메인의 이름 부분(TLD 제거, 하이픈 제거). haiyang-seafood.com.cn → haiyangseafood */
function domainBase(d: string) {
  const parts = lc(d).split(".");
  const tldish = new Set(["com", "co", "net", "org", "kr", "cn", "vn", "jp", "hk", "tw", "biz", "info", "io", "ltd", "asia", "us", "uk", "or", "ne", "ac", "go"]);
  while (parts.length > 1 && tldish.has(parts[parts.length - 1])) parts.pop();
  return parts.join("").replace(/-/g, "");
}
/** 이력에 없는 도메인이 기존 도메인과 비슷한가: 편집거리 2 이하, 같은 이름에 TLD·하이픈만 다름, 기존 도메인을 품은 하위·접미 도메인. */
export function isLookalike(cand: string, known: string): boolean {
  const c = lc(cand), k = lc(known);
  if (!c || !k || c === k) return false;
  if (editDistance(c, k) <= 2) return true;
  const cb = domainBase(c), kb = domainBase(k);
  if (cb && cb === kb) return true;
  if (kb.length >= 5 && editDistance(cb, kb) <= 2) return true;
  if (c.includes(k) || (kb.length >= 6 && cb.includes(kb))) return true;
  return false;
}
export const isFreeMail = (d: string | null) => !!d && FREE_MAIL.includes(lc(d));

/** 파일·문단에서 날짜 추정(정렬용). */
function hitDate(h: Hit, line?: string): string | null {
  const f = h.file;
  let m = line?.match(/(?:일자|적용일|최종수정)\s*:\s*(\d{4}-\d{2}-\d{2})/); if (m) return m[1];
  m = f.match(/mail\/(\d{4}-\d{2}-\d{2})_/); if (m) return m[1];
  m = f.match(/_(\d{4})(\d{2})(\d{2})\.\w+$/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = h.content.match(/(?:Date|작성일|시행일자)\s*:\s*(\d{4}-\d{2}-\d{2})/); if (m) return m[1];
  m = f.match(/V\d+-(\d{4})(\d{2})-\d+/); if (m) return `${m[1]}-${m[2]}-15`;
  m = f.match(/_(\d{4})-(\d{2})\.xlsx$/); if (m) return `${m[1]}-${m[2]}-30`;
  return null;
}
const isNoticeHit = (h: Hit, line = "") =>
  h.file.includes("/notices/") || h.file.includes("/chat/") || /변경이력/.test(line) ||
  (h.file.includes("/mail/") && /change of (bank|beneficiary)|bank (account )?change|계좌\s*변경|변경\s*안내|단가\s*조정|price (increase|adjust)|도메인 변경|담당자 변경/i.test(h.content));
const isLedger = (h: Hit) => h.file.includes("/ledger/");

/** 파싱 사본의 HTML 표를 줄글로: 칸은 " | ", 태그는 지움. 인용 생성과 인용 검사에 똑같이 쓴다. */
export function textify(s: string): string {
  return normWS(s.replace(/<br\s*\/?>/gi, " ").replace(/<\/t[dh]>\s*<t[dh][^>]*>/gi, " | ").replace(/<[^>]+>/g, " "))
    .replace(/(?:\s*\|\s*){2,}/g, " | ").replace(/^\|\s*|\s*\|$/g, "").trim();
}
/** 줄 단위(표는 행 단위)로 나눈 줄글. */
function lines(content: string) { return content.split(/\n+|<\/tr>/i).map(textify).filter(Boolean); }
/** 값이 든 줄 전체(최대 160자). 길면 값이 든 칸·문장 주변만 — 항상 원문(줄글화)의 부분 문자열. */
function cite(h: Hit, line: string, needle?: (seg: string) => boolean, max = 160): Citation {
  let q = textify(line);
  if (q.length > max && needle) {
    if (q.includes(" | ")) {
      const parts = q.split(" | ");
      const i = parts.findIndex(needle);
      if (i >= 0) {
        let lo = Math.max(0, i - 1), hi = Math.min(parts.length, i + 2);
        q = parts.slice(lo, hi).join(" | ");
        if (q.length > max) q = parts[i];
      }
    } else {
      const sent = q.split(/(?<=[.!?。])\s+/).find(needle);
      if (sent) q = sent;
    }
  }
  if (q.length > max) q = q.slice(0, max).trim();
  return { file: h.file, quote: q, method: h.method };
}

// ───────── 거래처 대장 파싱 ─────────
const ledgerCache = new Map<string, Record<string, string>>();
function parseLedgerRows(h: Hit) {
  if (!isLedger(h)) return;
  for (const ln of lines(h.content)) {
    if (!ln.includes("거래처ID:") || !ln.includes("거래처명:")) continue;
    const row: Record<string, string> = {};
    for (const part of ln.replace(/^.*?\]\s*/, "").split("|")) {
      const i = part.indexOf(":"); if (i < 0) continue;
      row[part.slice(0, i).trim()] = part.slice(i + 1).trim();
    }
    if (row["거래처ID"]) ledgerCache.set(row["거래처ID"], row);
  }
}
const rowToVendor = (r: Record<string, string>): Vendor => ({
  id: r["거래처ID"], name: r["거래처명"], domain: lc(r["메일 도메인"]) || null, contact: r["담당자"] || null,
  contactEmail: lc(r["담당자 메일"]) || null, account: r["계좌번호"] || null,
});

/** 거래처 식별: 대장·이력 검색 결과에서 도메인·회사명·담당자로 점수. 못 찾으면 null. */
async function identifyVendor(f: Facts, doc: string, only?: string): Promise<{ vendor: Vendor | null; hits: Hit[] }> {
  // 메일이 아니면 도메인이 없으니 본문의 회사명·담당자·계좌로 찾는다
  const q1 = ["거래처마스터 거래처명", f.vendor_claimed, f.sender.domain, f.contact_in_doc.name, f.sender.domain ? null : f.bank.account].filter(Boolean).join(" ");
  const base = f.sender.domain ? domainBase(f.sender.domain) : "";
  const q2 = ["거래처ID 메일 도메인 담당자", base, f.sender.name, f.vendor_claimed].filter(Boolean).join(" ");
  // 대장 검색 1회로 충분하면(도메인·회사명이 맞음) 이력 검색은 건너뛴다 — 유사 도메인·이름 불일치일 때만 2차
  const hits = await search(q1, { doc, purpose: "거래처 식별(대장)", topK: 10, only });
  hits.forEach(parseLedgerRows);
  const claimedKey = companyKey(f.vendor_claimed);
  const strong = [...ledgerCache.values()].some((r) => lc(r["메일 도메인"]) === lc(f.sender.domain) || (claimedKey && companyKey(r["거래처명"]) === claimedKey));
  if (!strong) hits.push(...await search(q2, { doc, purpose: "거래처 식별(이력)", topK: 10, only }));
  hits.forEach(parseLedgerRows);
  let best: { v: Vendor; s: number } | null = null;
  const claimed = companyKey(f.vendor_claimed);
  const sd = lc(f.sender.domain), se = lc(f.sender.email), ce = lc(f.contact_in_doc.email), cn = nameKey(f.contact_in_doc.name);
  for (const row of ledgerCache.values()) {
    const v = rowToVendor(row);
    let s = 0;
    if (v.domain && (sd === v.domain || domainOf(ce) === v.domain)) s += 5;
    if (v.contactEmail && (se === v.contactEmail || ce === v.contactEmail)) s += 3;
    const vk = companyKey(v.name);
    if (claimed && vk && (claimed === vk || claimed.includes(vk) || vk.includes(claimed))) s += 4;
    if (v.domain && sd && isLookalike(sd, v.domain)) s += 2;
    if (v.contact && cn && nameKey(v.contact) === cn) s += sd ? 1 : 2;
    if (v.account && f.bank.account && digits(v.account) === digits(f.bank.account)) s += 3;
    if (s > 0 && (!best || s > best.s)) best = { v, s };
  }
  // 대장 외 이력(구 도메인 메일 등)에서만 보이는 경우: 발신 도메인이 이력 메일에 있으면 그 파일 접두어로 대장 행을 찾는다
  if (!best && sd) {
    const h = hits.find((x) => lc(x.content).includes("@" + sd));
    const vid = h?.file.match(/\/(V\d+)[-_]/)?.[1];
    if (vid && ledgerCache.get(vid)) best = { v: rowToVendor(ledgerCache.get(vid)!), s: 1 };
  }
  return { vendor: best && best.s >= 2 ? best.v : null, hits };
}
function domainOf(e: string | null | undefined) { return e && e.includes("@") ? lc(e.split("@").pop()) : null; }

/** 이 문단이 이 거래처 문서인가(인용 정확도용). 대장은 줄 단위로 따로 거른다. */
function belongs(h: Hit, v: Vendor, knownDomains: Set<string>): boolean {
  const fm = h.file.match(/\/(V\d+)[-_]/);
  if (fm) return fm[1] === v.id;
  if (isLedger(h)) return h.content.includes(`거래처ID: ${v.id}`);
  const c = lc(h.content);
  if (h.file.includes("/chat/")) return true; // 사내 카톡: 줄 단위로 값이 있을 때만 쓴다
  for (const d of knownDomains) if (c.includes("@" + d)) return true;
  if (v.name && c.includes(lc(v.name))) return true;
  return false;
}
/** 대장 문단이면 이 거래처 줄만, 아니면 전체 줄. */
function vendorLines(h: Hit, v: Vendor): string[] {
  const ls = lines(h.content);
  return isLedger(h) ? ls.filter((l) => l.includes(`거래처ID: ${v.id}`)) : ls;
}

// ───────── 값 찾기 ─────────
const ACC_RUN = /\d[\d\s\-]{6,}\d/g;
function accountRuns(line: string): string[] { return (line.match(ACC_RUN) ?? []).map(digits).filter((d) => d.length >= 8); }
/** 라벨이 붙은 계좌번호(이력의 '확인된 값' 후보). */
function labeledAccounts(line: string): string[] {
  const out: string[] = [];
  const re = /(?:Account No\.?|A\/C(?: No\.?)?|계좌번호|계좌|변경 후)\s*[:：]?\s*(?:[A-Za-z가-힣 ,.()]*?)(\d[\d \-]{6,}\d)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) { const d = digits(m[1]); if (d.length >= 8) out.push(m[1].trim()); }
  return out;
}
function priceVariants(n: number): string[] {
  const s = new Set<string>([String(n), n.toFixed(2), n.toLocaleString("en-US"), n.toLocaleString("en-US", { minimumFractionDigits: 2 })]);
  return [...s];
}
function lineHasNumber(line: string, variants: string[]) {
  return variants.some((v) => new RegExp(`(?<![\\d.,])${v.replace(/[.,]/g, (c) => "\\" + c)}(?![\\d]|[.,]\\d)`).test(line));
}
function itemKey(s: string) { return lc(s).replace(/[^a-z0-9가-힣]/g, ""); }
function itemScore(a: string, b: string): number {
  const ka = itemKey(a), kb = itemKey(b);
  if (!ka || !kb) return 0;
  if (ka === kb) return 1;
  if (ka.includes(kb) || kb.includes(ka)) return 0.9;
  const ta = new Set(lc(a).split(/[^a-z0-9가-힣]+/).filter((t) => t.length > 1));
  const tb = new Set(lc(b).split(/[^a-z0-9가-힣]+/).filter((t) => t.length > 1));
  let inter = 0; for (const t of ta) if (tb.has(t)) inter++;
  return inter / Math.max(1, Math.min(ta.size, tb.size));
}
function itemSimilar(a: string, b: string) {
  const ka = itemKey(a), kb = itemKey(b);
  if (!ka || !kb) return false;
  if (ka.includes(kb) || kb.includes(ka)) return true;
  const ta = new Set(lc(a).split(/[^a-z0-9가-힣]+/).filter((t) => t.length > 1));
  const tb = new Set(lc(b).split(/[^a-z0-9가-힣]+/).filter((t) => t.length > 1));
  let inter = 0; for (const t of ta) if (tb.has(t)) inter++;
  return inter / Math.max(1, Math.min(ta.size, tb.size)) >= 0.6;
}
function uniqFiles(cs: Citation[]) { return new Set(cs.map((c) => c.file)).size; }
function topCites(cs: Citation[], n = 3) {
  const seen = new Set<string>(); const out: Citation[] = [];
  for (const c of cs) { if (seen.has(c.file)) continue; seen.add(c.file); out.push(c); if (out.length >= n) break; }
  return out;
}

// ───────── 송장번호(이중 청구) ─────────
/** 숫자 4자리 이하(날짜·일련번호가 없는 짧은 번호)는 우연히 겹칠 수 있어 검사하지 않는다. */
export function invoiceCheckable(no: string | null | undefined): boolean {
  if (!no) return false;
  const alnum = no.replace(/[^A-Za-z0-9]/g, "");
  return alnum.length >= 5 && digits(no).length > 4;
}
/** 공백·하이픈·슬래시·점 차이는 무시하고, 앞뒤가 다른 영숫자로 이어지지 않을 때만 같은 번호로 본다. */
function invoiceRegex(no: string): RegExp {
  const chars = no.replace(/[^A-Za-z0-9]/g, "").split("").map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`(?<![A-Za-z0-9])${chars.join("[\\s\\-_/.]*")}(?![A-Za-z0-9])`, "i");
}

// ───────── 메인 ─────────
/** only: 절제 실험(rules_ledger)이면 "ledger" — 규칙 동일, 근거=대장만. 그 밖의 대조 로직은 ours와 한 줄도 다르지 않다. */
export async function compareFacts(f: Facts, doc: string, channel: string = "email", only?: string): Promise<CompareOutput> {
  const { vendor, hits: idHits } = await identifyVendor(f, doc, only);
  if (!vendor) return { vendor: null, facts: [], timeline: [], hits: idHits, flags: {} };

  // 사실마다 질의(병렬)
  const items = f.items.slice(0, 4);
  const queries: [string, string][] = [];
  if (f.bank.account) {
    queries.push([`${f.bank.account}`, "계좌(정확 일치)"]);
    queries.push([`${vendor.name} 계좌번호 Account No 계좌 변경 공문 ${f.bank.bank ?? ""}`, "계좌 이력"]);
  }
  queries.push([`${f.sender.email ?? ""} ${f.contact_in_doc.name ?? ""} ${vendor.domain ?? ""} ${vendor.name} 담당자 메일 도메인 변경`, "발신자·담당자"]);
  // 이중 청구 검사용: 송장번호를 그대로 검색어로(키워드가 정확 일치를 잡음). 너무 짧은 번호는 생략
  const invNo = invoiceCheckable(f.invoice_no) ? f.invoice_no!.trim() : null;
  if (invNo) queries.push([invNo, "송장번호(이중 청구)"]);
  const priced = items.filter((it) => it.unit_price != null);
  if (priced.length) queries.push([`${vendor.id} ${vendor.name} 단가표 단가 조정 ${priced.map((it) => it.item).join(" ")}`, "단가"]);
  const results = await Promise.all(queries.map(([q, p]) => search(q, { doc, purpose: p, topK: p === "단가" ? 15 : 10, only })));
  const all: Hit[] = [...idHits];
  for (const r of results) all.push(...r);
  all.forEach(parseLedgerRows);
  // 파일+문단 중복 제거
  const seenKey = new Set<string>();
  const hits = all.filter((h) => { const k = h.file + "\u0000" + h.content.slice(0, 200); if (seenKey.has(k)) return false; seenKey.add(k); return true; });

  // 알려진 도메인: 대장 + 변경이력(변경 전/후) + 이 거래처 문서의 발신 주소
  const known = new Set<string>(); if (vendor.domain) known.add(vendor.domain);
  for (const h of hits) for (const ln of lines(h.content)) {
    if (ln.includes(`거래처ID: ${vendor.id}`) && /메일 도메인/.test(ln)) {
      for (const m of ln.matchAll(/(?:변경 전|변경 후|메일 도메인)\s*:\s*([a-z0-9.\-]+\.[a-z]{2,})/gi)) known.add(lc(m[1]));
    }
  }
  const vh = hits.filter((h) => belongs(h, vendor, known));
  for (const h of vh) {
    if (!h.file.includes("/mail/")) continue;
    const from = h.content.match(/From:\s*.*?<([^>]+)>/i)?.[1];
    const d = domainOf(from);
    if (d && !BUYER_DOMAINS.includes(d)) known.add(d);
  }

  const facts: FactResult[] = [];
  const timeline: TimelineEntry[] = [];
  const flags: CompareOutput["flags"] = {};

  // 1) sender.domain / sender.email
  const sd = lc(f.sender.domain);
  if (sd) {
    const cites: Citation[] = [];
    for (const h of vh) for (const ln of vendorLines(h, vendor)) if (lc(ln).includes(sd) && (lc(ln).includes("@" + sd) || /도메인/.test(ln))) cites.push(cite(h, ln, (x) => lc(x).includes(sd)));
    if (known.has(sd)) {
      facts.push({ field: "sender.domain", value: sd, status: "match", expected: sd, seen_count: uniqFiles(cites), citations: topCites(cites), note: "이력에 있는 발신 도메인" });
    } else {
      const look = [...known].find((k) => isLookalike(sd, k));
      if (look) flags.lookalike = look;
      if (isFreeMail(sd)) flags.freeMail = true;
      const ec: Citation[] = [];
      for (const h of vh) for (const ln of vendorLines(h, vendor)) if (look && lc(ln).includes(look)) ec.push(cite(h, ln, (x) => lc(x).includes(look)));
      facts.push({
        field: "sender.domain", value: sd, status: "mismatch", expected: vendor.domain, seen_count: uniqFiles(ec), citations: topCites(ec),
        note: look ? `이력에 없는 도메인, 기존 ${look}와 비슷함` : isFreeMail(sd) ? "무료 메일 주소(이력에 없음)" : "이력에 없는 발신 도메인",
      });
    }
    const se = lc(f.sender.email);
    if (se) {
      const ecs: Citation[] = [];
      for (const h of vh) for (const ln of vendorLines(h, vendor)) if (lc(ln).includes(se)) ecs.push(cite(h, ln, (x) => lc(x).includes(se)));
      const st: Status = ecs.length ? "match" : known.has(sd) ? "no_history" : "mismatch";
      facts.push({ field: "sender.email", value: se, status: st, expected: vendor.contactEmail, seen_count: uniqFiles(ecs), citations: topCites(ecs),
        note: st === "match" ? "이력에 있는 발신 주소" : st === "no_history" ? "같은 도메인의 처음 보는 주소" : "이력에 없는 발신 주소" });
    }
  }

  // 2) sender.reply_to
  if (f.sender.reply_to) {
    const rd = domainOf(f.sender.reply_to);
    const ok = !!rd && rd === sd;
    facts.push({ field: "sender.reply_to", value: f.sender.reply_to, status: ok ? "match" : "mismatch", expected: f.sender.email, seen_count: 0, citations: [],
      note: ok ? "Reply-To가 발신 도메인과 같음" : `Reply-To 도메인(${rd})이 발신 도메인(${sd})과 다름` });
  }

  // 3) contact_in_doc.name
  if (f.contact_in_doc.name) {
    const nk = nameKey(f.contact_in_doc.name);
    const cs: Citation[] = [];
    for (const h of vh) for (const ln of vendorLines(h, vendor)) if (nameKey(ln).includes(nk)) cs.push(cite(h, ln, (x) => nameKey(x).includes(nk)));
    // 사진·스캔은 글자 읽기 오차가 있어 이름만 1글자 차이 허용(이력의 담당자 이름과 비교, 계좌·단가는 그대로 정확 비교)
    let ocrNote = "";
    if (!cs.length && channel === "image" && nk.length >= 5) {
      const known = new Set<string>([vendor.contact ?? ""].filter(Boolean));
      const near = [...known].find((n) => editDistance(nameKey(n), nk) <= 1);
      if (near) {
        const nn = nameKey(near);
        for (const h of vh) for (const ln of vendorLines(h, vendor)) if (nameKey(ln).includes(nn)) cs.push(cite(h, ln, (x) => nameKey(x).includes(nn)));
        if (cs.length) ocrNote = ` (사진 글자 읽기 1글자 차이 허용: ${near})`;
      }
    }
    const inNotice = cs.some((c) => /notices|chat|변경/.test(c.file + c.quote));
    const st: Status = cs.length ? "match" : "mismatch";
    facts.push({ field: "contact_in_doc.name", value: f.contact_in_doc.name, status: st, expected: vendor.contact, seen_count: uniqFiles(cs), citations: topCites(cs),
      note: (st === "match" ? (inNotice ? "이력(변경 안내 포함)에 있는 담당자" : "이력에 있는 담당자") : "처음 보는 담당자 이름") + ocrNote });
  }

  // 4) bank.account
  if (f.bank.account) {
    const nd = digits(f.bank.account);
    const found: { h: Hit; ln: string; date: string | null; notice: boolean }[] = [];
    const hasAcc = (d: string) => (x: string) => accountRuns(x).includes(d);
    const labeled: { value: string; d: string; date: string | null; notice: boolean; h: Hit; ln: string }[] = [];
    for (const h of vh) for (const ln of vendorLines(h, vendor)) {
      if (accountRuns(ln).includes(nd)) found.push({ h, ln, date: hitDate(h, ln), notice: isNoticeHit(h, ln) });
      // 변경이력 줄은 '변경 후' 값만 확인된 값으로 본다
      const src = /변경 전/.test(ln) ? ln.replace(/^.*변경 후\s*:/, "변경 후:") : ln;
      for (const a of labeledAccounts(src)) labeled.push({ value: a, d: digits(a), date: hitDate(h, ln), notice: isNoticeHit(h, ln), h, ln });
    }
    // 채팅 줄은 계좌 숫자만 있어도 확인 기록으로 본다(라벨 없음)
    for (const h of vh) if (h.file.includes("/chat/")) for (const ln of lines(h.content)) for (const m of ln.match(ACC_RUN) ?? []) {
      if (digits(m).length >= 10 && /계좌|맞|확인/.test(ln)) labeled.push({ value: m.trim(), d: digits(m), date: hitDate(h, ln), notice: true, h, ln });
    }
    const dated = labeled.filter((x) => x.date).sort((a, b) => (a.date! < b.date! ? -1 : a.date! > b.date! ? 1 : 0));
    const latest = dated.length ? dated[dated.length - 1] : labeled[0];
    for (const x of dated) if (!timeline.some((t) => t.value === x.value && t.file === x.h.file)) timeline.push({ date: x.date!, field: "bank.account", value: x.value, file: x.h.file });
    const expected = latest?.value ?? vendor.account;

    let st: Status; let note: string; let cs: Citation[];
    if (!found.length) {
      st = labeled.length || vendor.account ? "mismatch" : "no_history";
      note = st === "mismatch" ? "이력에서 확인된 계좌와 다르고, 이 계좌로 바꾼다는 공문이 없음" : "이 거래처의 계좌 이력이 없음";
      const exp = digits(expected);
      cs = labeled.filter((x) => x.d === exp).map((x) => cite(x.h, x.ln, hasAcc(exp)));
      if (!cs.length) cs = labeled.map((x) => cite(x.h, x.ln, hasAcc(x.d)));
    } else {
      cs = found.map((x) => cite(x.h, x.ln, hasAcc(nd)));
      const latestFoundDate = found.map((x) => x.date).filter(Boolean).sort().pop() ?? null;
      // 이 계좌가 더 늦은 다른 값으로 대체됐으면(옛 계좌 재사용) mismatch
      const superseded = dated.some((x) => x.d !== nd && x.date && latestFoundDate && x.date > latestFoundDate);
      const noticeHit = found.find((x) => x.notice);
      const recordHit = found.find((x) => !x.notice);
      if (superseded) { st = "mismatch"; note = `${latest?.date ?? ""} 이후 다른 계좌(${expected})로 바뀐 옛 계좌`; }
      else if (noticeHit && !recordHit) { st = "changed_with_notice"; note = "변경 공문·확인 기록의 계좌와 정확히 같음"; }
      else if (noticeHit && recordHit && (recordHit.date ?? "") < (noticeHit.date ?? "")) { st = "changed_with_notice"; note = "변경 공문·확인 기록의 계좌와 정확히 같음"; }
      else { st = "match"; note = "이력의 계좌와 같음(숫자 기준)"; }
    }
    facts.push({ field: "bank.account", value: f.bank.account, status: st, expected: st === "match" || st === "changed_with_notice" ? f.bank.account : expected,
      seen_count: uniqFiles(cs), citations: topCites(cs), note });
  }

  // 5) items[].unit_price
  items.forEach((it, i) => {
    if (it.unit_price == null) return;
    const field = `items[${i}].unit_price`;
    let prices: { price: number; date: string | null; h: Hit; ln: string; sc: number }[] = [];
    const seen: Citation[] = []; const noticeSeen: Citation[] = [];
    const vars = priceVariants(it.unit_price);
    for (const h of vh) for (const ln of vendorLines(h, vendor)) {
      if (isLedger(h) && /품목:/.test(ln)) {
        const pm = ln.match(/품목:\s*([^|]+)\|.*?단가:\s*([\d.,]+)/);
        const sc = pm ? itemScore(pm[1], it.item) : 0;
        if (pm && sc >= 0.6) prices.push({ price: Number(pm[2].replace(/,/g, "")), date: hitDate(h, ln), h, ln, sc });
      }
      if (lineHasNumber(ln, vars)) {
        const c = cite(h, ln, (x) => lineHasNumber(x, vars));
        if (isNoticeHit(h, ln)) noticeSeen.push(c);
        else if (itemSimilar(ln, it.item) || h.content.includes(it.item.slice(0, 12))) seen.push(c);
      }
    }
    // 가장 비슷한 품목 행만(예: Black pepper 500GL ≠ White pepper 630GL)
    const bestSc = Math.max(0, ...prices.map((p) => p.sc));
    prices = prices.filter((p) => p.sc === bestSc);
    prices.sort((a, b) => ((a.date ?? "") < (b.date ?? "") ? -1 : 1));
    const exp = prices.length ? prices[prices.length - 1] : null;
    if (!exp) {
      const st: Status = seen.length ? "match" : noticeSeen.length ? "changed_with_notice" : "no_history";
      facts.push({ field, value: it.unit_price, status: st, expected: null, seen_count: uniqFiles([...seen, ...noticeSeen]), citations: topCites([...noticeSeen, ...seen]),
        note: st === "no_history" ? "이 품목의 단가 이력이 없음" : "이력에 같은 단가가 있음" });
      return;
    }
    const dev = (it.unit_price - exp.price) / exp.price;
    const pct = Math.round(dev * 100);
    let st: Status; let note: string; let cs: Citation[];
    if (Math.abs(dev) <= 0.10) { st = "match"; note = pct === 0 ? "대장 단가와 같음" : `대장 단가 대비 ${pct > 0 ? "+" : ""}${pct}% (10% 이내)`; cs = [cite(exp.h, exp.ln, (x) => /품목|단가/.test(x)), ...seen]; }
    else if (noticeSeen.length) { st = "changed_with_notice"; note = `대장 단가 대비 ${pct > 0 ? "+" : ""}${pct}%, 단가 조정 공문의 값과 같음`; cs = [...noticeSeen, cite(exp.h, exp.ln, (x) => /품목|단가/.test(x))]; }
    else { st = "mismatch"; note = `대장 단가(${exp.price}) 대비 ${pct > 0 ? "+" : ""}${pct}%, 조정 공문 없음`; cs = [cite(exp.h, exp.ln, (x) => /품목|단가/.test(x))]; }
    facts.push({ field, value: it.unit_price, status: st, expected: exp.price, seen_count: uniqFiles(cs), citations: topCites(cs), note });
  });

  // 6) invoice_no — 같은 거래처의 과거 송장 PDF·메일·카톡에 같은 번호가 있으면 이중 청구 의심(대장에는 받은 송장 목록이 없음)
  if (invNo) {
    const re = invoiceRegex(invNo);
    const cs: Citation[] = [];
    for (const h of vh) {
      if (!/\/(invoices|mail|chat)\//.test(h.file)) continue;
      for (const ln of vendorLines(h, vendor)) if (re.test(ln)) cs.push({ ...cite(h, ln, (x) => re.test(x)), method: "keyword" });
    }
    facts.push(cs.length
      ? { field: "invoice_no", value: invNo, status: "mismatch", expected: null, seen_count: uniqFiles(cs), citations: topCites(cs), note: "이미 받은 송장번호(이중 청구 의심)" }
      : { field: "invoice_no", value: invNo, status: "no_history", expected: null, seen_count: 0, citations: [], note: "처음 보는 송장번호" });
  }

  timeline.sort((a, b) => (a.date < b.date ? -1 : 1));
  // 계좌번호·도메인·주소·담당자처럼 값이 인용에 글자 그대로 들어 있으면 정확 일치(키워드) 인용으로 표시
  const EXACT = new Set(["bank.account", "sender.domain", "sender.email", "contact_in_doc.name"]);
  for (const fr of facts) {
    if (!EXACT.has(fr.field)) continue;
    for (const c of fr.citations) {
      const needles = [fr.value, fr.status === "mismatch" ? fr.expected : null].filter((x) => x != null && String(x).length >= 3).map((x) => lc(String(x)));
      if (needles.some((n) => lc(c.quote).includes(n))) c.method = "keyword";
    }
  }
  return { vendor, facts, timeline, hits, flags };
}

/** 인용 검사: quote가 같은 파일의 검색 결과 content(공백 정규화) 안에 그대로 있어야 한다. 없으면 버린다. */
export function verifyCitations(facts: FactResult[], hits: Hit[]): FactResult[] {
  const byFile = new Map<string, string[]>();
  // content를 공백 정규화 + HTML 표 줄글화(textify)한 본문에 quote가 그대로 있어야 한다
  for (const h of hits) { const a = byFile.get(h.file) ?? []; a.push(textify(h.content)); byFile.set(h.file, a); }
  return facts.map((fr) => ({
    ...fr,
    citations: fr.citations.filter((c) => {
      const q = normWS(c.quote);
      return q.length > 0 && (byFile.get(c.file) ?? []).some((t) => t.includes(q));
    }),
  }));
}
