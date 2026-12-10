// core/qwen.ts — 주최 측 Qwen API(OpenAI 호환) 공용 호출기. 모든 호출에 enable_thinking:false, traced("qwen")로 기록. 키·URL은 출력하지 않는다.
import "dotenv/config";
import OpenAI from "openai";
import { traced } from "./trace.js";

export const QWEN_MODEL = process.env.QWEN_MODEL || "qwen3.7-plus";
export const QWEN_FAST_MODEL = process.env.QWEN_FAST_MODEL || "qwen3.8-flash";

let client: OpenAI | null = null;
function getClient() {
  if (!client) {
    if (!process.env.QWEN_API_KEY || !process.env.QWEN_BASE_URL) throw new Error("QWEN_API_KEY / QWEN_BASE_URL 이 .env 에 없습니다");
    client = new OpenAI({ apiKey: process.env.QWEN_API_KEY, baseURL: process.env.QWEN_BASE_URL, timeout: 60_000, maxRetries: 1 });
  }
  return client;
}

export interface ChatOpts { model?: string; json?: boolean; doc: string | null; purpose: string; temperature?: number; maxTokens?: number; timeoutMs?: number; retries?: number }

/** 문자열 응답. json=true면 response_format json_object. */
export async function chat(messages: { role: "system" | "user" | "assistant"; content: string }[], o: ChatOpts): Promise<string> {
  const model = o.model ?? QWEN_MODEL;
  const body: Record<string, unknown> = {
    model, messages, temperature: o.temperature ?? 0, enable_thinking: false,
    ...(o.maxTokens ? { max_tokens: o.maxTokens } : {}),
    ...(o.json ? { response_format: { type: "json_object" } } : {}),
  };
  // timeoutMs가 있으면 그 시간에 끊고 retries번 다시(동시 호출이 몰려 한 건만 느려질 때 판정이 묶이지 않게)
  const tries = 1 + (o.timeoutMs ? (o.retries ?? 1) : 0);
  let res: any;
  for (let i = 0; i < tries; i++) {
    try {
      res = await traced("qwen", { doc: o.doc, model, purpose: i ? `${o.purpose} (재시도)` : o.purpose },
        () => getClient().chat.completions.create(body as any, o.timeoutMs ? { timeout: o.timeoutMs, maxRetries: 0 } : undefined) as Promise<any>);
      break;
    } catch (e) { if (i === tries - 1) throw e; }
  }
  return String(res?.choices?.[0]?.message?.content ?? "");
}

/** JSON 객체 응답. 배열로 오면 첫 원소, 코드펜스는 벗긴다. */
export async function chatJson<T = any>(messages: { role: "system" | "user" | "assistant"; content: string }[], o: Omit<ChatOpts, "json">): Promise<T> {
  const text = await chat(messages, { ...o, json: true });
  return parseJsonLoose<T>(text);
}

export function parseJsonLoose<T = any>(text: string): T {
  let t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  let v: any;
  try { v = JSON.parse(t); } catch {
    const m = t.match(/[\[{][\s\S]*[\]}]/);
    if (!m) throw new Error("Qwen 응답이 JSON이 아닙니다");
    v = JSON.parse(m[0]);
  }
  if (Array.isArray(v)) v = v[0] ?? {};
  return v as T;
}
