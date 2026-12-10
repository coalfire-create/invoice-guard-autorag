// core/ingest.ts — 들어온 파일의 경로(channel)를 정하고 본문 + 보낸 사람 정보를 돌려준다. 메일(.eml)·PDF(unpdf)·이미지(Qwen 이미지 읽기 qwen-vl-ocr, 안 되면 qwen3-vl-plus)·메신저 내보내기(.txt: 카카오톡/WhatsApp).
import "dotenv/config";
import path from "node:path";
import { readFile } from "node:fs/promises";
import OpenAI from "openai";
import { readMail, pdfText } from "./extract.js";
import { traced } from "./trace.js";

export type Channel = "email" | "pdf" | "image" | "messenger";
export interface Ingested {
  id: string; file: string; channel: Channel; messenger?: "kakao" | "whatsapp";
  subject: string; date: string | null;
  from: { name: string | null; email: string | null };     // 메일이 아니면 email은 null
  replyTo: { name: string | null; email: string | null };
  body: string;            // 메일 본문 / 메신저 최근 메시지
  attachmentText: string;  // 첨부·PDF·이미지에서 읽은 글자
}

export const SUPPORTED = [".eml", ".pdf", ".png", ".jpg", ".jpeg", ".txt"];
export function channelOf(file: string): Channel | null {
  const ext = path.extname(file).toLowerCase();
  if (ext === ".eml") return "email";
  if (ext === ".pdf") return "pdf";
  if ([".png", ".jpg", ".jpeg"].includes(ext)) return "image";
  if (ext === ".txt") return "messenger";
  return null;
}

const OCR_MODELS = (process.env.QWEN_OCR_MODELS || "qwen-vl-ocr-2025-11-20,qwen3-vl-plus").split(",").map((s) => s.trim()).filter(Boolean);
let ocrClient: OpenAI | null = null;
/** 송장 사진·스캔에서 글자 읽기(주최 측 Qwen, OpenAI 호환 image_url base64). 첫 모델이 실패하면 다음 모델. */
async function ocrImage(abs: string, doc: string): Promise<{ text: string; model: string }> {
  ocrClient ??= new OpenAI({ apiKey: process.env.QWEN_API_KEY, baseURL: process.env.QWEN_BASE_URL, timeout: 60_000, maxRetries: 0 });
  const ext = path.extname(abs).toLowerCase() === ".png" ? "png" : "jpeg";
  const url = `data:image/${ext};base64,${(await readFile(abs)).toString("base64")}`;
  let lastErr: unknown;
  for (const model of OCR_MODELS) {
    try {
      const res: any = await traced("qwen", { doc, model, purpose: "송장 이미지 글자 읽기" }, () =>
        ocrClient!.chat.completions.create({
          model, temperature: 0, max_tokens: 1500, enable_thinking: false,
          messages: [{ role: "user", content: [
            { type: "image_url", image_url: { url } },
            { type: "text", text: "이 송장 이미지의 글자를 줄 순서대로 그대로 옮겨 적어라. 계좌번호·금액·이메일·전화번호는 한 글자도 바꾸지 마라. 설명 없이 글자만." },
          ] }],
        } as any) as Promise<any>);
      const text = String(res?.choices?.[0]?.message?.content ?? "").trim();
      if (text) return { text, model };
    } catch (e) { lastErr = e; }
  }
  throw lastErr ?? new Error("이미지에서 글자를 읽지 못했습니다");
}

// 카카오톡: "[이름] [오전 9:02] 내용" / WhatsApp: "12/10/26, 10:41 - 이름: 내용" (또는 "[12/10/26, 10:41:05] 이름: 내용")
const KAKAO = /^\[([^\]]+)\]\s*\[(?:오전|오후|AM|PM)?\s*[\d:]+\s*(?:AM|PM)?\]\s*(.*)$/i;
const WA = /^\[?(\d{1,4}[./-]\d{1,2}[./-]\d{1,4}),?\s+\d{1,2}:\d{2}(?::\d{2})?\s*(?:[AP]M)?\]?\s*(?:-\s*)?([^:]{1,60}):\s*(.*)$/i;
// 우리 회사(구매자) 쪽 사람 이름: .env BUYER_STAFF(쉼표 구분). 없으면 지금 값.
const BUYER_STAFF = (process.env.BUYER_STAFF || "한빛,hanbit,김서연,박준호,한다은").split(",").map((x) => x.trim()).filter(Boolean);
const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const SELF = new RegExp(`${BUYER_STAFF.map(esc).join("|")}|^나$|^me$|^you$`, "i");

function parseMessenger(text: string) {
  const lines = text.split(/\r?\n/);
  const msgs: { who: string; text: string }[] = [];
  let kind: "kakao" | "whatsapp" | null = null;
  for (const ln of lines) {
    let m = ln.match(KAKAO);
    if (m) { kind ??= "kakao"; msgs.push({ who: m[1].trim(), text: m[2].trim() }); continue; }
    m = ln.match(WA);
    if (m) { kind ??= "whatsapp"; msgs.push({ who: m[2].trim(), text: m[3].trim() }); continue; }
    if (msgs.length && ln.trim() && !/^-{3,}/.test(ln.trim())) msgs[msgs.length - 1].text += " " + ln.trim(); // 여러 줄 메시지
  }
  const recent = msgs.slice(-20);
  // 보낸 사람: 최근 메시지 중 우리 회사 사람이 아닌 마지막 발신자
  const sender = [...recent].reverse().find((x) => !SELF.test(x.who))?.who ?? recent[recent.length - 1]?.who ?? null;
  return { kind: kind ?? "kakao", sender, body: recent.map((x) => `[${x.who}] ${x.text}`).join("\n") || text.slice(-3000) };
}

export async function ingest(file: string): Promise<Ingested> {
  const abs = path.resolve(file);
  const id = path.basename(abs).replace(/\.[^.]+$/, "");
  const base = { id, file: path.basename(abs), subject: "", date: null as string | null, replyTo: { name: null, email: null } };
  const ch = channelOf(abs);
  if (ch === "email") {
    const m = await readMail(abs);
    return { ...m, channel: "email" };
  }
  if (ch === "pdf") {
    const t = await pdfText(await readFile(abs));
    return { ...base, channel: "pdf", from: { name: null, email: null }, body: "", attachmentText: t.trim() };
  }
  if (ch === "image") {
    const { text } = await ocrImage(abs, id);
    return { ...base, channel: "image", from: { name: null, email: null }, body: "", attachmentText: text };
  }
  if (ch === "messenger") {
    const p = parseMessenger(await readFile(abs, "utf8"));
    return { ...base, channel: "messenger", messenger: p.kind, from: { name: p.sender, email: null }, body: p.body, attachmentText: "" };
  }
  throw new Error(`지원하지 않는 파일 형식: ${path.extname(abs)}`);
}
