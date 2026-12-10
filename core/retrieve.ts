// core/retrieve.ts — 사실마다 과거 기록 검색. AutoRAG createAutoRAGLite → retrieve (하이브리드: 키워드 BM25 + sparse + 로컬 Qwen3-Embedding-0.6B). 인용마다 검색 방법(method) 표시.
import "dotenv/config";
import path from "node:path";
import { createAutoRAGLite, type AutoRAGLite } from "@autorag/librarian";
import { traced } from "./trace.js";

export const BIZ_DATA_DIR = path.resolve(process.env.BIZ_DATA_DIR || path.join(process.cwd(), "data/biz"));

export type Method = "keyword" | "semantic" | "sparse" | "grep" | "hybrid";
export interface Hit {
  file: string;        // data/biz/... (인용 표시용)
  source: string;      // 원본 절대경로
  content: string;     // 검색 결과 문단(파일 머리 경로 줄 제거)
  score: number;
  method: Method;
  rawMethod: string;
}

let lite: AutoRAGLite | null = null;
export function getLite(): AutoRAGLite {
  if (!lite) lite = createAutoRAGLite({ flags: { "search-paths": BIZ_DATA_DIR } });
  return lite;
}
/** 색인 저장 위치(설정의 workspacePath 아래 .autorag). 작업 트리마다 따로 생기지 않는다. */
export function indexLocation(): string {
  const ws = (getLite().config as any).workspacePath as string | undefined;
  return ws ? path.join(ws, ".autorag") : "(unknown)";
}

export function toMethod(raw: string | undefined): Method {
  const m = (raw || "").toLowerCase();
  if (!m) return "hybrid";
  if (m.includes("hybrid")) return "hybrid";
  if (m.includes("bm25") || m.includes("keyword") || m.includes("lexical")) return "keyword";
  if (m.includes("sparse")) return "sparse";
  if (m.includes("grep") || m.includes("posix") || m.includes("lightfind") || m.includes("ripgrep")) return "grep";
  if (m.includes("dense") || m.includes("vector") || m.includes("semantic") || m.includes("embed")) return "semantic";
  return "hybrid";
}

/** data/biz 밖(예: 예전 전역 색인의 사본)은 버리고, 같은 파일·같은 문단 중복을 없앤다. */
function normalizeHits(results: { content: string; source: string; score: number; metadata: Record<string, unknown> }[], fallbackMethod?: string): Hit[] {
  const out: Hit[] = []; const seen = new Set<string>();
  for (const r of results) {
    const src = path.resolve(r.source);
    if (!src.startsWith(BIZ_DATA_DIR + path.sep)) continue;
    const rel = path.relative(BIZ_DATA_DIR, src).split(path.sep).join("/");
    const content = String(r.content ?? "").replace(/^files\/\S+\.md\s+/, "");
    const key = rel + "\u0000" + content.slice(0, 200);
    if (seen.has(key)) continue; seen.add(key);
    const rawMethod = String((r.metadata as any)?.method ?? fallbackMethod ?? "");
    out.push({ file: `data/biz/${rel}`, source: src, content, score: r.score, method: toMethod(rawMethod), rawMethod });
  }
  return out;
}

export interface SearchOpts { doc: string | null; purpose: string; topK?: number }

/**
 * 검색 1회. retrieveByMethod로 방법별 결과를 먼저 받고, 방법이 "hybrid" 하나뿐이면(현재 minsync 설정)
 * 결과마다 붙은 metadata.method(minsync-bm25 / minsync-sparse …)가 있는 retrieve()를 쓴다. 둘 다 없으면 "hybrid".
 */
let byMethodUseful: boolean | null = null;
export async function search(query: string, o: SearchOpts): Promise<Hit[]> {
  const topK = o.topK ?? 10;
  const want = topK * 3; // data/biz 밖 사본이 섞여 있어 넉넉히 받고 거른다
  const l = getLite();
  return traced("autorag-lite", { doc: o.doc, model: null, purpose: `검색 ${o.purpose}` }, async () => {
    if (byMethodUseful !== false) {
      const b = await l.retrieveByMethod(query, { topK: want });
      const keys = [...b.byMethod.keys()];
      byMethodUseful = keys.some((k) => toMethod(k) !== "hybrid");
      if (byMethodUseful) {
        const merged: Hit[] = [];
        for (const [k, v] of b.byMethod) merged.push(...normalizeHits(v as any, k));
        merged.sort((a, b2) => b2.score - a.score);
        return dedupe(merged).slice(0, topK);
      }
    }
    const r = await l.retrieve(query, { topK: want });
    return normalizeHits(r.results as any).slice(0, topK);
  }, (hits) => ({ count: hits.length }));
}
function dedupe(h: Hit[]) { const s = new Set<string>(); return h.filter((x) => { const k = x.file + x.content.slice(0, 200); if (s.has(k)) return false; s.add(k); return true; }); }

/** 서버 시작 때 한 번: refresh + 데우기 질의. */
export async function initRetrieval(): Promise<void> {
  const l = getLite();
  await traced("autorag-lite", { doc: null, model: null, purpose: "색인 refresh" }, () => l.refresh(),
    (r: any) => ({ count: r?.scanned }));
  await search("거래처 계좌번호 Account No", { doc: null, purpose: "데우기", topK: 3 });
}
