// core/retrieve.ts — 사실마다 과거 기록 검색. AutoRAG createAutoRAGLite → retrieve (하이브리드: 키워드 BM25 + sparse + 로컬 Qwen3-Embedding-0.6B, 재정렬 안 씀 rerank:false). 인용마다 검색 방법(method) 표시.
import "dotenv/config";
import path from "node:path";
import { realpathSync } from "node:fs";
import { createAutoRAGLite, type AutoRAGLite } from "@autorag/librarian";
import { traced } from "./trace.js";

// 실제 경로로(macOS /tmp → /private/tmp 처럼 심볼릭 링크를 거치면 검색 결과 source와 앞부분이 달라 전부 걸러지던 문제)
const bizRaw = path.resolve(process.env.BIZ_DATA_DIR || path.join(process.cwd(), "data/biz"));
export const BIZ_DATA_DIR = (() => { try { return realpathSync(bizRaw); } catch { return bizRaw; } })();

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

export interface SearchOpts {
  doc: string | null; purpose: string; topK?: number;
  /** 절제 실험(rules_ledger)용: 근거를 이 하위 폴더(data/biz/<only>/)로만 제한. 같은 검색기로 넉넉히 받아 거른다. */
  only?: string;
}

/**
 * 검색 1회 = lite.retrieve(rerank:false) 한 번. 결과마다 metadata.method(minsync-bm25 / minsync-sparse / minsync)가 붙는다.
 * 전역 config의 원격 재정렬(Dazzi)을 켜면 질의당 3~7초라 끈다(재정렬 없이 0.4초 안팎).
 * 같은 질의는 메모리 캐시(색인은 서버 시작 때 한 번만 refresh).
 */
const cache = new Map<string, Promise<Hit[]>>();
export async function search(query: string, o: SearchOpts): Promise<Hit[]> {
  const topK = o.topK ?? 10;
  const key = `${topK}\u0000${o.only ?? ""}\u0000${query}`;
  const l = getLite();
  let p = cache.get(key);
  const cached = !!p;
  if (!p) {
    const prefix = o.only ? `data/biz/${o.only.replace(/^\/+|\/+$/g, "")}/` : null;
    p = l.retrieve(query, { topK: topK * (prefix ? 10 : 3), rerank: false }) // data/biz 밖 사본(·대장 밖 문서)을 거르려고 넉넉히
      .then((r) => normalizeHits(r.results as any).filter((h) => !prefix || h.file.startsWith(prefix)).slice(0, topK));
    cache.set(key, p);
    p.catch(() => cache.delete(key));
  }
  const pp = p;
  return traced("autorag-lite", { doc: o.doc, model: null, purpose: `검색 ${o.purpose}${o.only ? ` [${o.only}만]` : ""}${cached ? " (캐시)" : ""}` }, () => pp, (hits) => ({ count: hits.length }));
}

/** 서버 시작 때 한 번: refresh + 데우기 질의. */
export async function initRetrieval(): Promise<void> {
  const l = getLite();
  await traced("autorag-lite", { doc: null, model: null, purpose: "색인 refresh" }, () => l.refresh(),
    (r: any) => ({ count: r?.scanned }));
  await search("거래처 계좌번호 Account No", { doc: null, purpose: "데우기", topK: 3 });
}
