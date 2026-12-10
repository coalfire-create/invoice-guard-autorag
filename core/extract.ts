// core/extract.ts — 메일·송장에서 사실 JSON 추출. 발신자·Reply-To는 메일 헤더에서 코드로, 첨부 PDF는 unpdf로 읽고, 나머지 사실은 Qwen qwen3.8-flash(enable_thinking:false, JSON 모드, max_tokens 700; EXTRACT_MODEL로 바꿀 수 있음).
import { readFile, access } from "node:fs/promises";
import path from "node:path";
import { simpleParser, type AddressObject } from "mailparser";
import { extractText, getDocumentProxy } from "unpdf";
import { chatJson, QWEN_FAST_MODEL } from "./qwen.js";
import { ingest, type Channel } from "./ingest.js";

export interface Facts {
  vendor_claimed: string | null;
  sender: { name: string | null; email: string | null; domain: string | null; reply_to: string | null };
  contact_in_doc: { name: string | null; email: string | null };
  bank: { bank: string | null; account: string | null; swift: string | null; beneficiary: string | null };
  items: { item: string; unit_price: number | null; qty: number | null }[];
  currency: string | null; total: number | null; invoice_no: string | null; date: string | null;
  claims: string[];
}

export interface ParsedDoc {
  channel: Channel; messenger?: "kakao" | "whatsapp";
  id: string; file: string; subject: string; date: string | null;
  body: string; attachmentText: string; facts: Facts;
}

export async function pdfText(buf: Uint8Array): Promise<string> {
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const { text } = await extractText(pdf, { mergePages: true });
  return Array.isArray(text) ? text.join("\n") : text;
}

function firstAddr(a: AddressObject | AddressObject[] | undefined) {
  const obj = Array.isArray(a) ? a[0] : a;
  const v = obj?.value?.[0];
  return v ? { name: v.name || null, email: (v.address || "").toLowerCase() || null } : { name: null, email: null };
}
export const domainOf = (email: string | null | undefined) => (email && email.includes("@") ? email.split("@").pop()!.toLowerCase().trim() : null);

/** 메일 원문만 읽는다(헤더·본문·첨부). Qwen 호출 없음 — 기준선도 이걸 쓴다. */
export async function readMail(emlPath: string) {
  const raw = await readFile(emlPath);
  const mail = await simpleParser(raw);
  const id = path.basename(emlPath).replace(/\.[^.]+$/, "");
  const from = firstAddr(mail.from);
  const replyTo = firstAddr(mail.replyTo);
  const body = (mail.text || (typeof mail.html === "string" ? mail.html.replace(/<[^>]+>/g, " ") : "") || "").trim();

  // 첨부: eml 안 PDF 우선, 없으면 옆의 Txx.pdf
  const texts: string[] = [];
  for (const att of mail.attachments ?? []) {
    if (/pdf/i.test(att.contentType) || /\.pdf$/i.test(att.filename ?? "")) {
      try { texts.push(await pdfText(att.content)); } catch { /* 깨진 첨부는 건너뜀 */ }
    } else if (/^text\//i.test(att.contentType)) texts.push(att.content.toString("utf8"));
  }
  if (!texts.length) {
    const side = emlPath.replace(/\.eml$/i, ".pdf");
    try { await access(side); texts.push(await pdfText(await readFile(side))); } catch { /* 없음 */ }
  }
  return {
    id, file: path.basename(emlPath), subject: mail.subject ?? "", date: mail.date ? mail.date.toISOString() : null,
    from, replyTo, body, attachmentText: texts.join("\n\n").trim(),
  };
}

const SYSTEM = `너는 기업 구매·재무팀의 송장 검토 보조다. 메일과 첨부 송장에서 사실만 뽑아 JSON 객체 하나로 답한다. 추측하지 말고 문서에 없으면 null.
반드시 아래 키 이름 그대로, 객체 하나(배열 금지):
{"vendor_claimed": 문서가 주장하는 거래처(판매자) 회사명,
 "contact_in_doc": {"name": 송장/메일 서명에 적힌 거래처 담당자 이름, "email": 그 담당자 메일},
 "bank": {"bank": 은행명, "account": 계좌번호(문서 표기 그대로), "swift": SWIFT, "beneficiary": 예금주},
 "items": [{"item": 품목명(문서 표기 그대로), "unit_price": 숫자, "qty": 숫자}],
 "currency": "USD"|"KRW"|..., "total": 숫자, "invoice_no": 송장번호, "date": "YYYY-MM-DD",
 "claims": [메일 본문의 주요 주장을 한국어 짧은 문장으로. 예: "계좌 변경 안내", "긴급 송금 요청", "담당자 변경 안내"]}
숫자는 쉼표 없이 숫자형으로. 구매자(한빛푸드, Hanbit Foods)는 거래처가 아니다.`;

/** 공백·빈 줄을 줄이고 앞부분만(프롬프트 크기 = 추출 시간). */
function compact(s: string, max: number) { return s.replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim().slice(0, max); }

/** 파일 하나(.eml .pdf .png .jpg .txt)에서 사실 추출. 메일이 아니면 발신 주소·Reply-To 사실은 만들지 않는다. */
export async function extractFacts(filePath: string): Promise<ParsedDoc> {
  const m = await ingest(filePath);
  const user = m.channel === "email"
    ? `[메일 제목] ${m.subject}\n[발신] ${m.from.name ?? ""} <${m.from.email ?? ""}>\n[본문]\n${compact(m.body, 2000)}\n\n[첨부 송장 텍스트]\n${compact(m.attachmentText, 3000) || "(없음)"}`
    : m.channel === "messenger"
      ? `[메신저 대화(${m.messenger === "whatsapp" ? "WhatsApp" : "카카오톡"}) — 보낸 사람: ${m.from.name ?? "알 수 없음"}]\n${compact(m.body, 4000)}`
      : `[${m.channel === "image" ? "송장 사진·스캔에서 읽은 글자" : "단독 PDF 송장(포털·팩스)"}]\n${compact(m.attachmentText, 5000)}`;
  const q = await chatJson<any>([{ role: "system", content: SYSTEM }, { role: "user", content: user }],
    { model: process.env.EXTRACT_MODEL || QWEN_FAST_MODEL, doc: m.id, purpose: "사실 추출", maxTokens: 700, timeoutMs: 12_000, retries: 1 });

  const num = (v: unknown) => {
    if (v == null || v === "") return null;
    const n = typeof v === "number" ? v : Number(String(v).replace(/[^0-9.\-]/g, ""));
    return Number.isFinite(n) ? n : null;
  };
  const str = (v: unknown) => (v == null || v === "" ? null : String(v).trim());
  const facts: Facts = {
    vendor_claimed: str(q.vendor_claimed),
    // 발신자·Reply-To는 메일 헤더에서 코드로(Qwen에게 맡기지 않음). 메일이 아니면 없음(지어내지 않음)
    sender: m.channel === "email" ? {
      name: m.from.name, email: m.from.email, domain: domainOf(m.from.email),
      reply_to: m.replyTo.email && m.replyTo.email !== m.from.email ? m.replyTo.email : null,
    } : { name: m.from.name, email: null, domain: null, reply_to: null },
    // 메신저는 보낸 사람 이름을 담당자 이름으로 대조
    contact_in_doc: {
      name: m.channel === "messenger" && m.from.name ? m.from.name : str(q.contact_in_doc?.name),
      email: str(q.contact_in_doc?.email)?.toLowerCase() ?? null,
    },
    bank: { bank: str(q.bank?.bank), account: str(q.bank?.account), swift: str(q.bank?.swift), beneficiary: str(q.bank?.beneficiary) },
    items: (Array.isArray(q.items) ? q.items : []).filter((x: any) => x && x.item).map((x: any) => ({
      item: String(x.item), unit_price: num(x.unit_price), qty: num(x.qty),
    })),
    currency: str(q.currency), total: num(q.total), invoice_no: str(q.invoice_no), date: str(q.date),
    claims: Array.isArray(q.claims) ? q.claims.map(String).slice(0, 6) : [],
  };
  return { channel: m.channel, ...(m.messenger ? { messenger: m.messenger } : {}), id: m.id, file: m.file, subject: m.subject, date: m.date, body: m.body, attachmentText: m.attachmentText, facts };
}
