// server/index.ts — Hono 8787. /api/check(ours) · /api/events(SSE: result·trace·verify) · /api/results · /api/source · /api/eval. 외부 호출은 core/의 traced 래퍼(Qwen·AutoRAG Lite·autorag automate)로 기록.
import "dotenv/config";
import path from "node:path";
import { readFile, access } from "node:fs/promises";
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { serve } from "@hono/node-server";
import { simpleParser } from "mailparser";
import { bus, emitTrace, publish, safeError } from "../core/trace.js";
import { initRetrieval, BIZ_DATA_DIR, indexLocation } from "../core/retrieve.js";
import { checkOurs, type CheckResult } from "../core/check.js";
import { pdfText } from "../core/extract.js";
import { SUPPORTED } from "../core/ingest.js";
import { textify } from "../core/compare.js";
import { checkBaseline } from "../core/baselines.js";
import { runAgent, verifyQuestion } from "../core/agent.js";
import { stream } from "hono/streaming";

const PORT = Number(process.env.PORT || 8787);
const ROOT = process.cwd(); // 작업 트리 루트(npm run server 기준)
const app = new Hono();

// 서버 시작 때 색인 refresh + 데우기 1회. 검사 요청은 이게 끝날 때까지 기다린다.
const ready = initRetrieval().catch((e) => { console.error("[AutoRAG Lite] 초기화 실패:", safeError(e)); });

const results: CheckResult[] = []; // ours 결과(최신 먼저), 메모리에만

// 최근 trace 200개(새로고침해도 실행 기록 유지). trace에는 원래 키·URL이 없다(core/trace.ts).
const traces: unknown[] = [];
bus.on("event", (ev: any) => { if (ev?.type === "trace") { traces.push(ev); if (traces.length > 200) traces.shift(); } });

app.post("/api/check", async (c) => {
  let body: any;
  try { body = await c.req.json(); } catch { return c.json({ error: "JSON 본문이 필요합니다" }, 400); }
  const mode = body?.mode ?? "ours";
  // {file} 또는 예전 {eml}. .eml .pdf .png .jpg .jpeg .txt
  const fileArg = String(body?.file ?? body?.eml ?? "");
  if (!fileArg || !SUPPORTED.includes(path.extname(fileArg).toLowerCase()))
    return c.json({ error: `file 경로가 필요합니다(${SUPPORTED.join(" ")})` }, 400);
  const emlPath = path.isAbsolute(fileArg) ? fileArg : path.resolve(ROOT, fileArg);
  try { await access(emlPath); } catch { return c.json({ error: `파일이 없습니다: ${path.basename(emlPath)}` }, 404); }
  // 같은 폴더에 같은 이름 .eml이 있거나 1.5초 안에 생기면 그 PDF는 메일 첨부 → 건너뜀(데모가 Txx.pdf와 Txx.eml을 같이 넣음)
  if (/\.pdf$/i.test(emlPath)) {
    const sib = emlPath.replace(/\.pdf$/i, ".eml");
    let isAttachment = false;
    for (let t = 0; t <= 1500; t += 250) {
      try { await access(sib); isAttachment = true; break; } catch { /* 아직 없음 */ }
      if (t < 1500) await new Promise((r) => setTimeout(r, 250));
    }
    if (isAttachment) return c.json({ skipped: true, file: path.basename(emlPath), reason: `같은 이름의 메일(${path.basename(sib)})의 첨부로 보고 메일에서 함께 검사합니다` });
  }
  if (!["ours", "llm_only", "naive_rag", "rules_ledger"].includes(mode)) return c.json({ error: "mode는 ours | llm_only | naive_rag | rules_ledger" }, 400);

  const id = path.basename(emlPath).replace(/\.[^.]+$/, "");
  const fromInbox = body?.verify === true || body?.source === "automate";
  if (fromInbox) emitTrace("autorag-automate", { doc: id, model: null, purpose: `inbox ${path.basename(emlPath)}` });

  await ready;
  if (mode === "rules_ledger") {
    // 절제 실험: 규칙 동일, 근거=대장만. 결과 목록·SSE result에는 넣지 않음(ours만)
    try { return c.json(await checkOurs(emlPath, "rules_ledger")); }
    catch (e) { const msg = safeError(e); console.error(`[check rules_ledger] ${id} 실패: ${msg}`); return c.json({ error: msg, id }, 500); }
  }
  if (mode !== "ours") {
    try { return c.json(await checkBaseline(emlPath, mode)); }
    catch (e) { const msg = safeError(e); console.error(`[check ${mode}] ${id} 실패: ${msg}`); return c.json({ error: msg, id }, 500); }
  }
  try {
    const r = await checkOurs(emlPath);
    results.unshift(r);
    publish({ type: "result", ...r });
    // verify:true → 판정 직후 에이전트 검증을 백그라운드로(대기열, 등급은 안 바꿈)
    if (body?.verify === true) {
      void runAgent(r.id, verifyQuestion(r.vendor?.name ?? null, r.facts), "검증",
        (e) => publish({ type: "verify", id: r.id, ...e }));
    }
    return c.json(r);
  } catch (e) {
    const msg = safeError(e);
    console.error(`[check] ${id} 실패: ${msg}`);
    return c.json({ error: msg, id }, 500);
  }
});

app.post("/api/ask", async (c) => {
  let body: any;
  try { body = await c.req.json(); } catch { return c.json({ error: "JSON 본문이 필요합니다" }, 400); }
  const id = String(body?.id ?? ""); const question = String(body?.question ?? "").trim();
  if (!question) return c.json({ error: "question이 필요합니다" }, 400);
  const r = results.find((x) => x.id === id);
  const q = r?.vendor ? `${r.vendor.name}: ${question}` : question;
  c.header("content-type", "application/x-ndjson; charset=utf-8");
  return stream(c, async (s) => {
    await runAgent(id || "ask", q, "질문", (e) => {
      if (e.event === "start" || e.event === "progress") return;
      void s.write(JSON.stringify({ event: e.event, text: e.text, citations: e.citations, phase: e.phase, docs: e.docs }) + "\n");
    });
  });
});

app.get("/api/results", (c) => c.json(results));
app.get("/api/traces", (c) => c.json(traces));

app.get("/api/events", (c) =>
  streamSSE(c, async (stream) => {
    const onEvent = (ev: unknown) => { stream.writeSSE({ data: JSON.stringify(ev) }).catch(() => {}); };
    bus.on("event", onEvent);
    const ping = setInterval(() => { stream.writeSSE({ event: "ping", data: "{\"type\":\"ping\"}" }).catch(() => {}); }, 15000);
    await new Promise<void>((resolve) => stream.onAbort(() => resolve()));
    clearInterval(ping);
    bus.off("event", onEvent);
  }),
);

const KIND: Record<string, string> = { mail: "mail", invoices: "invoice", notices: "notice", chat: "chat", ledger: "ledger" };
app.get("/api/source", async (c) => {
  const file = c.req.query("file") ?? "";
  if (!file.startsWith("data/biz/") || file.includes("..") || file.includes("\0")) return c.json({ error: "data/biz/ 아래 파일만 열 수 있습니다" }, 400);
  const rel = file.slice("data/biz/".length);
  const abs = path.resolve(BIZ_DATA_DIR, rel);
  if (!abs.startsWith(BIZ_DATA_DIR + path.sep)) return c.json({ error: "data/biz/ 아래 파일만 열 수 있습니다" }, 400);
  try { await access(abs); } catch { return c.json({ error: "파일이 없습니다" }, 404); }
  const kind = KIND[rel.split("/")[0]] ?? "mail";
  let text = "";
  // AutoRAG가 만든 파싱 사본(markdown mirror)이 있으면 그걸 쓴다(검색 인용과 같은 본문)
  try { text = await readFile(path.join(indexLocation(), "minsync/files", path.basename(BIZ_DATA_DIR), rel + ".md"), "utf8"); } catch { /* 없음 */ }
  if (!text) {
    try {
      if (/\.eml$/i.test(abs)) {
        const m = await simpleParser(await readFile(abs));
        text = `# ${m.subject ?? ""}\n\nFrom: ${m.from?.text ?? ""}\nTo: ${(Array.isArray(m.to) ? m.to.map((x) => x.text).join(", ") : m.to?.text) ?? ""}\nDate: ${m.date?.toISOString() ?? ""}\n\n${m.text ?? ""}`;
      } else if (/\.pdf$/i.test(abs)) text = await pdfText(await readFile(abs));
      else if (/\.(txt|md|csv)$/i.test(abs)) text = await readFile(abs, "utf8");
    } catch (e) { return c.json({ error: safeError(e) }, 500); }
  }
  // 파싱 사본의 HTML 표(<table><tr><td>)는 행마다 한 줄, 칸은 " | " 로
  if (/<t(able|r|d)\b/i.test(text)) text = text.replace(/<table[\s\S]*?<\/table>/gi, (t) => t.split(/<\/tr>/i).map(textify).filter(Boolean).join("\n")).replace(/<[^>]+>/g, " ");
  return c.json({ file, kind, text });
});

app.get("/api/eval", async (c) => {
  try { return c.json(JSON.parse(await readFile(path.join(ROOT, "eval/results/summary.json"), "utf8"))); }
  catch { return c.json({ error: "summary.json 없음" }, 404); }
});

app.get("/api/health", (c) => c.json({ ok: true }));

serve({ fetch: app.fetch, port: PORT }, () => console.log(`송금지기 서버 http://localhost:${PORT}  (검색 경로 data/biz, 색인 ${indexLocation()})`));
