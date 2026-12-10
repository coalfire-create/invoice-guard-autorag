#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, "..");
export const LABELS_PATH = path.join(__dirname, "biz", "labels.jsonl");
export const FAKE_DIR = path.join(__dirname, "results", "_fake");

export const FRAUD_TYPES = [
  "account_change",
  "lookalike_domain",
  "impersonation",
  "price_deviation",
];

const VALID_RISKS = new Set(["red", "yellow", "green", "gray"]);

const VENDOR_MARKERS = {
  V1: [
    "거래처ID: V1",
    "V1-",
    "Qingdao Haiyang Seafood",
    "청도해양수산",
    "haiyangseafood.cn",
    "wangli@haiyangseafood.cn",
    "Wang Li",
    "+86-532-8571-2203",
    "2231 0458 7712 0093",
    "2231045877120093",
    "BKCHCNBJ500",
    "Frozen squid",
    "Frozen shrimp",
    "Dried anchovy",
  ],
  V2: [
    "거래처ID: V2",
    "V2-",
    "V2_",
    "Shandong Jinhe Agricultural",
    "산동금하농산",
    "금하농산",
    "jinhe-agri.com",
    "zhaopeng@jinhe-agri.com",
    "Zhao Peng",
    "자오펑",
    "+86-535-6620-1187",
    "1606 0200 0920 0158 223",
    "1532 0101 0400 8817 6",
    "ICBKCNBJSDG",
    "ABOCCNBJ150",
    "Peeled garlic",
    "Dried red pepper",
    "Sesame seed",
  ],
  V3: [
    "거래처ID: V3",
    "V3-",
    "Xiamen Lvyuan Tea",
    "하문녹원차업",
    "lvyuantea.cn",
    "chenmei@lvyuantea.cn",
    "Chen Mei",
    "+86-592-5103-4470",
    "3515 0198 6601 0000 4721",
    "35150198660100004721",
    "PCBCCNBJFJX",
    "Oolong tea",
    "Jasmine green tea",
  ],
  V4: [
    "거래처ID: V4",
    "V4-",
    "대명물류",
    "daemyunglogis.co.kr",
    "daemyung-logis.com",
    "minsu.choi@daemyunglogis.co.kr",
    "minsu.choi@daemyung-logis.com",
    "최민수",
    "02-2671-4405",
    "467801-04-218835",
    "인천항 컨테이너",
    "냉동 창고 보관료",
    "통관 대행 수수료",
  ],
  V5: [
    "거래처ID: V5",
    "V5-",
    "성원포장",
    "sungwonpack.co.kr",
    "haneul.jung@sungwonpack.co.kr",
    "jiho.moon@sungwonpack.co.kr",
    "정하늘",
    "문지호",
    "031-985-2210",
    "031-985-2214",
    "140-012-583921",
    "골판지 박스",
    "진공 포장 필름",
    "아이스팩",
  ],
  V6: [
    "거래처ID: V6",
    "V6-",
    "V6_",
    "그린팜유통",
    "그린팜",
    "greenfarm-dist.kr",
    "doyoon.lee@greenfarm-dist.kr",
    "이도윤",
    "010-4127-8830",
    "301-0218-4457-61",
    "국산 대파",
    "국산 양파",
    "깐마늘",
  ],
  V7: [
    "거래처ID: V7",
    "V7-",
    "한결관세사무소",
    "한결관세",
    "hangyeol-customs.co.kr",
    "sejin.oh@hangyeol-customs.co.kr",
    "오세진",
    "032-883-1902",
    "1005-803-412976",
    "1005803412976",
    "수입신고 대행",
    "검역 신청 대행",
  ],
  V8: [
    "거래처ID: V8",
    "V8-",
    "V8_",
    "Saigon Pepper Export",
    "사이공후추",
    "saigonpepper.vn",
    "lan.nguyen@saigonpepper.vn",
    "Nguyen Thi Lan",
    "+84-28-3822-5519",
    "0071 0012 84529",
    "1191 0000 772651",
    "BFTVVNVX007",
    "BIDVVNVX119",
    "Black pepper",
    "White pepper",
  ],
};

function round4(n) {
  return Math.round(n * 10000) / 10000;
}

export function normText(s) {
  return String(s ?? "")
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim();
}

export function loadLabels(labelsPath = LABELS_PATH) {
  const raw = fs.readFileSync(labelsPath, "utf8").trim();
  if (!raw) return [];
  return raw.split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line));
}

export function loadResultsJsonl(filePath) {
  const map = new Map();
  if (!fs.existsSync(filePath)) return map;
  const raw = fs.readFileSync(filePath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const obj = JSON.parse(trimmed);
      if (obj && typeof obj.id === "string") {
        map.set(obj.id, obj);
      }
    } catch {
      // Ignore malformed trailing/corrupt lines
    }
  }
  return map;
}

function findPdftotext() {
  const candidates = [
    process.env.PDFTOTEXT_BIN,
    "/opt/homebrew/bin/pdftotext",
    "/usr/local/bin/pdftotext",
    "/usr/bin/pdftotext",
    "pdftotext",
  ].filter(Boolean);

  for (const bin of candidates) {
    try {
      execFileSync(bin, ["-v"], { stdio: "ignore" });
      return bin;
    } catch (err) {
      // pdftotext -v exits 0 or 99 depending on version, but ENOENT means missing
      if (err && err.code !== "ENOENT" && err.status !== undefined) {
        return bin;
      }
    }
  }
  return null;
}

const PDFTOTEXT_BIN = findPdftotext();

function findAutoragRoots() {
  const candidates = [
    process.env.AUTORAG_MIRROR_DIR,
    path.join(REPO_ROOT, ".autorag"),
    path.resolve(REPO_ROOT, "..", ".autorag"),
    "/Users/leejeonghan/autorag-hackathon/app/.autorag",
    path.join(process.env.HOME || "", ".autorag"),
  ].filter(Boolean);
  const seen = new Set();
  const out = [];
  for (const c of candidates) {
    const abs = path.resolve(c);
    if (seen.has(abs)) continue;
    seen.add(abs);
    if (fs.existsSync(abs)) out.push(abs);
  }
  return out;
}

const AUTORAG_ROOTS = findAutoragRoots();

function readFromAutoragMirror(relUnderDataBiz) {
  const virtualCandidates = [
    `/biz/${relUnderDataBiz}`,
    `/data/biz/${relUnderDataBiz}`,
  ];

  for (const root of AUTORAG_ROOTS) {
    const stagingPath = path.join(root, ".minsync-autorag-staging.json");
    if (fs.existsSync(stagingPath)) {
      try {
        const staging = JSON.parse(fs.readFileSync(stagingPath, "utf8"));
        const entries = staging?.entries || {};
        for (const vk of virtualCandidates) {
          const outPath = entries[vk]?.outputPath;
          if (outPath && fs.existsSync(outPath)) {
            return fs.readFileSync(outPath, "utf8");
          }
        }
      } catch {
        // fallback to sha256 lookup
      }
    }

    for (const vk of virtualCandidates) {
      const digest = crypto.createHash("sha256").update(vk).digest("hex");
      const mdPath = path.join(root, "parsed", "files", `${digest}.md`);
      if (fs.existsSync(mdPath)) {
        return fs.readFileSync(mdPath, "utf8");
      }
    }
  }
  return null;
}

function decodeRfc2047(value) {
  if (!value) return "";
  // Unfold header continuations and remove whitespace between adjacent encoded words
  const unfolded = String(value).replace(/\r?\n[ \t]+/g, " ");
  const joined = unfolded.replace(/\?=\s+=\?/g, "?==?");
  return joined.replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (_, charset, enc, text) => {
    try {
      const cs = charset.toLowerCase();
      let buf;
      if (enc.toUpperCase() === "B") {
        buf = Buffer.from(text, "base64");
      } else {
        const qp = text.replace(/_/g, " ");
        buf = decodeQuotedPrintableToBuffer(qp);
      }
      if (cs === "utf-8" || cs === "utf8" || cs === "us-ascii") {
        return buf.toString("utf8");
      }
      return new TextDecoder(cs).decode(buf);
    } catch {
      return _;
    }
  });
}

function decodeQuotedPrintableToBuffer(str) {
  const cleaned = String(str).replace(/=\r?\n/g, "");
  const bytes = [];
  for (let i = 0; i < cleaned.length; i++) {
    if (
      cleaned[i] === "=" &&
      i + 2 < cleaned.length &&
      /^[0-9A-Fa-f]{2}$/.test(cleaned.slice(i + 1, i + 3))
    ) {
      bytes.push(parseInt(cleaned.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      const charBuf = Buffer.from(cleaned[i], "utf8");
      for (const b of charBuf) bytes.push(b);
    }
  }
  return Buffer.from(bytes);
}

function parseHeaders(headerRaw) {
  const unfolded = headerRaw.replace(/\r?\n([ \t]+)/g, " ");
  const headers = {};
  for (const line of unfolded.split(/\r?\n/)) {
    const idx = line.indexOf(":");
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = line.slice(idx + 1).trim();
    headers[key] = decodeRfc2047(val);
  }
  return headers;
}

function extractBoundary(contentType) {
  const m = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType || "");
  return m ? m[1] || m[2] : null;
}

function decodePartBody(bodyRaw, transferEncoding, contentType) {
  const enc = (transferEncoding || "").toLowerCase();
  const csMatch = /charset=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType || "");
  const charset = (csMatch ? csMatch[1] || csMatch[2] : "utf-8").toLowerCase();
  let buf;
  if (enc.includes("base64")) {
    buf = Buffer.from(bodyRaw.replace(/\s+/g, ""), "base64");
  } else if (enc.includes("quoted-printable")) {
    buf = decodeQuotedPrintableToBuffer(bodyRaw);
  } else {
    buf = Buffer.from(bodyRaw, "utf8");
  }
  try {
    if (charset === "utf-8" || charset === "utf8" || charset === "us-ascii") {
      return buf.toString("utf8");
    }
    return new TextDecoder(charset).decode(buf);
  } catch {
    return buf.toString("utf8");
  }
}

function extractMimeParts(rawEntity) {
  const splitMatch = /\r?\n\r?\n/.exec(rawEntity);
  if (!splitMatch) return [rawEntity];
  const headerRaw = rawEntity.slice(0, splitMatch.index);
  const bodyRaw = rawEntity.slice(splitMatch.index + splitMatch[0].length);
  const headers = parseHeaders(headerRaw);
  const ct = (headers["content-type"] || "text/plain").toLowerCase();
  const cte = headers["content-transfer-encoding"] || "";

  if (ct.startsWith("multipart/")) {
    const boundary = extractBoundary(headers["content-type"]);
    if (!boundary) return [];
    const marker = `--${boundary}`;
    const segments = bodyRaw.split(marker).slice(1);
    const texts = [];
    for (let seg of segments) {
      if (seg.startsWith("--")) break;
      seg = seg.replace(/^\r?\n/, "").replace(/\r?\n$/, "");
      texts.push(...extractMimeParts(seg));
    }
    return texts;
  }

  if (ct.startsWith("text/plain")) {
    return [decodePartBody(bodyRaw, cte, ct)];
  }
  if (ct.startsWith("text/html")) {
    const html = decodePartBody(bodyRaw, cte, ct);
    return [html.replace(/<[^>]+>/g, " ")];
  }
  return [];
}

export function extractEmlText(rawEml) {
  const splitMatch = /\r?\n\r?\n/.exec(rawEml);
  const headerRaw = splitMatch ? rawEml.slice(0, splitMatch.index) : rawEml;
  const headers = parseHeaders(headerRaw);
  const headerLines = [];
  if (headers.subject) headerLines.push(headers.subject);
  if (headers.from) headerLines.push(`From: ${headers.from}`);
  if (headers.to) headerLines.push(`To: ${headers.to}`);
  if (headers.cc) headerLines.push(`Cc: ${headers.cc}`);
  if (headers["reply-to"]) headerLines.push(`Reply-To: ${headers["reply-to"]}`);
  if (headers.date) {
    headerLines.push(`Date: ${headers.date}`);
    const d = new Date(headers.date);
    if (!Number.isNaN(d.getTime())) {
      headerLines.push(`Date: ${d.toISOString()}`);
    }
  }
  const bodyParts = extractMimeParts(rawEml);
  return `${headerLines.join("\n")}\n\n${bodyParts.join("\n")}`;
}

function readXlsxViaPython(fullPath) {
  try {
    const py = [
      "import sys, zipfile, xml.etree.ElementTree as ET",
      "z = zipfile.ZipFile(sys.argv[1])",
      "sst = []",
      "if 'xl/sharedStrings.xml' in z.namelist():",
      "  root = ET.fromstring(z.read('xl/sharedStrings.xml'))",
      "  for si in root:",
      "    sst.append(''.join(t.text or '' for t in si.iter() if t.tag.endswith('}t')))",
      "out = []",
      "for name in sorted(z.namelist()):",
      "  if name.startswith('xl/worksheets/sheet') and name.endswith('.xml'):",
      "    r = ET.fromstring(z.read(name))",
      "    for row in r.iter():",
      "      if row.tag.endswith('}row'):",
      "        vals = []",
      "        for c in row:",
      "          t = c.attrib.get('t', '')",
      "          v = next((x.text for x in c if x.tag.endswith('}v') and x.text is not None), '')",
      "          if t == 's' and v.isdigit(): vals.append(sst[int(v)])",
      "          elif v: vals.append(v)",
      "        if vals: out.append(' | '.join(vals))",
      "print('\\n'.join(out))",
    ].join("\n");
    return execFileSync("python3", ["-c", py, fullPath], { encoding: "utf8" });
  } catch {
    return null;
  }
}

const fileTextCache = new Map();

export function resolveDataBizFile(citationFile) {
  if (!citationFile || typeof citationFile !== "string") return null;
  let rel = citationFile.trim().replace(/\\/g, "/");
  if (!rel) return null;

  const idx = rel.indexOf("/data/biz/");
  if (idx >= 0) {
    rel = rel.slice(idx + 1); // data/biz/...
  } else {
    rel = rel.replace(/^\.\//, "");
    if (rel.startsWith("biz/")) rel = `data/${rel}`;
  }

  if (!rel.startsWith("data/biz/")) return null;
  const sub = rel.slice("data/biz/".length);
  if (!sub || sub.split("/").some((seg) => seg === ".." || seg === ".")) {
    return null;
  }

  const localBase = path.join(REPO_ROOT, "data", "biz");
  const localFull = path.resolve(localBase, sub);
  if (localFull.startsWith(localBase + path.sep) && fs.existsSync(localFull)) {
    return { relPath: rel, subPath: sub, fullPath: localFull };
  }

  const sharedBase = "/Users/leejeonghan/autorag-hackathon/app/data/biz";
  const sharedFull = path.resolve(sharedBase, sub);
  if (sharedFull.startsWith(sharedBase + path.sep) && fs.existsSync(sharedFull)) {
    return { relPath: rel, subPath: sub, fullPath: sharedFull };
  }

  return null;
}

export function readDocumentText(resolved) {
  const { relPath, subPath, fullPath } = resolved;
  if (fileTextCache.has(relPath)) return fileTextCache.get(relPath);

  const ext = path.extname(fullPath).toLowerCase();
  let result;

  if (ext === ".txt" || ext === ".csv" || ext === ".md") {
    result = { status: "ok", method: "direct", text: fs.readFileSync(fullPath, "utf8") };
  } else if (ext === ".eml") {
    const raw = fs.readFileSync(fullPath, "utf8");
    const mirror = readFromAutoragMirror(subPath);
    const extracted = extractEmlText(raw);
    result = {
      status: "ok",
      method: "direct_eml",
      text: mirror ? `${extracted}\n\n${mirror}` : extracted,
    };
  } else if (ext === ".pdf") {
    if (PDFTOTEXT_BIN) {
      try {
        const text = execFileSync(PDFTOTEXT_BIN, ["-layout", fullPath, "-"], {
          encoding: "utf8",
        });
        result = { status: "ok", method: "pdftotext", text };
      } catch {
        const mirror = readFromAutoragMirror(subPath);
        result = mirror
          ? { status: "ok", method: "autorag_mirror", text: mirror }
          : { status: "unverifiable", method: "none", text: "" };
      }
    } else {
      const mirror = readFromAutoragMirror(subPath);
      result = mirror
        ? { status: "ok", method: "autorag_mirror", text: mirror }
        : { status: "unverifiable", method: "none", text: "" };
    }
  } else if (ext === ".xlsx") {
    const mirror = readFromAutoragMirror(subPath);
    if (mirror) {
      result = { status: "ok", method: "autorag_mirror", text: mirror };
    } else {
      const pyText = readXlsxViaPython(fullPath);
      result =
        pyText !== null
          ? { status: "ok", method: "python_xlsx", text: pyText }
          : { status: "unverifiable", method: "none", text: "" };
    }
  } else {
    result = { status: "unverifiable", method: "unsupported", text: "" };
  }

  fileTextCache.set(relPath, result);
  return result;
}

function findMatchedVendors(text) {
  const n = normText(text);
  const hits = [];
  for (const [vid, markers] of Object.entries(VENDOR_MARKERS)) {
    if (markers.some((m) => n.includes(normText(m)))) {
      hits.push(vid);
    }
  }
  return hits;
}

function isVendorMatch(relPath, docText, quote, expectedVendor) {
  if (!expectedVendor) return false;
  const sub = relPath.slice("data/biz/".length);
  const base = path.basename(sub);

  if (sub.startsWith("invoices/") || sub.startsWith("notices/")) {
    const m = /^(V\d+)[-_]/.exec(base);
    return m ? m[1] === expectedVendor : false;
  }

  if (sub.startsWith("mail/")) {
    const matched = findMatchedVendors(docText);
    return matched.length === 1 && matched[0] === expectedVendor;
  }

  // Shared multi-vendor files (chat/, ledger/): require quote itself to identify expectedVendor
  if (sub.startsWith("chat/") || sub.startsWith("ledger/")) {
    const matchedInQuote = findMatchedVendors(quote);
    return matchedInQuote.includes(expectedVendor);
  }

  const matched = findMatchedVendors(docText);
  return matched.includes(expectedVendor);
}

export function collectCitations(rec) {
  const list = [];
  const seen = new Set();
  const push = (c) => {
    if (!c || typeof c !== "object") return;
    const file = typeof c.file === "string" ? c.file : "";
    const quote = typeof c.quote === "string" ? c.quote : "";
    const key = `${file}\u0000${quote}`;
    if (seen.has(key)) return;
    seen.add(key);
    list.push({ file, quote, method: c.method || null });
  };
  if (Array.isArray(rec?.facts)) {
    for (const f of rec.facts) {
      if (Array.isArray(f?.citations)) {
        for (const c of f.citations) push(c);
      }
    }
  }
  if (Array.isArray(rec?.citations)) {
    for (const c of rec.citations) push(c);
  }
  return list;
}

export function verifyCitation(citation, expectedVendor) {
  const resolved = resolveDataBizFile(citation.file);
  if (!resolved) {
    return { status: "invalid", reason: "file_missing_or_outside_biz" };
  }
  const doc = readDocumentText(resolved);
  if (doc.status === "unverifiable") {
    return { status: "unverifiable", reason: "no_pdf_or_xlsx_extractor", relPath: resolved.relPath };
  }
  const qNorm = normText(citation.quote);
  if (!qNorm) {
    return { status: "invalid", reason: "empty_quote", relPath: resolved.relPath };
  }
  const tNorm = normText(doc.text);
  const tPlain = normText(doc.text.replace(/<[^>]+>/g, " "));
  // 표 한 행을 칸 사이 " | "로 이은 인용도 원문 그대로로 본다(칸 내용·순서는 그대로여야 함)
  const tRows = normText(doc.text.replace(/<br\s*\/?>/gi, " ").replace(/<\/t[dh]>\s*<t[dh][^>]*>/gi, " | ").replace(/<\/tr>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/(?:\s*\|\s*){2,}/g, " | "));
  if (!tNorm.includes(qNorm) && !tPlain.includes(qNorm) && !tRows.includes(qNorm)) {
    return { status: "invalid", reason: "quote_not_in_file", relPath: resolved.relPath };
  }
  if (!isVendorMatch(resolved.relPath, doc.text, citation.quote, expectedVendor)) {
    return { status: "invalid", reason: "vendor_mismatch", relPath: resolved.relPath };
  }
  return { status: "valid", method: doc.method, relPath: resolved.relPath };
}

export function scoreMode(resultsPath, labels = loadLabels()) {
  const resultsMap = loadResultsJsonl(resultsPath);

  let fraudTotal = 0;
  let fraudDetected = 0;
  let normalTotal = 0;
  let normalFalseAlarm = 0;
  let legitChangeTotal = 0;
  let legitChangeFa = 0;
  let gradeMatchCount = 0;
  let missingCount = 0;
  let errorCount = 0;

  const byType = {};
  for (const t of FRAUD_TYPES) {
    if (labels.some((gt) => gt.label === "fraud" && gt.type === t)) {
      byType[t] = [0, 0];
    }
  }
  for (const gt of labels) {
    if (gt.label === "fraud" && gt.type && !(gt.type in byType)) {
      byType[gt.type] = [0, 0];
    }
  }

  let citationsTotal = 0;
  let citationsValid = 0;
  let citationsInvalid = 0;
  let citationsUnverifiable = 0;
  const citationReasons = {};

  const okTimings = [];
  const allTimings = [];
  const missedCases = [];

  for (const gt of labels) {
    const rec = resultsMap.get(gt.id);
    const hasError = !rec || Boolean(rec.error);
    const risk = rec && typeof rec.risk === "string" ? rec.risk.toLowerCase() : null;
    const validResponse = !hasError && VALID_RISKS.has(risk);

    if (!rec) missingCount++;
    else if (rec.error) errorCount++;

    if (rec) {
      const ms =
        typeof rec.elapsed_ms === "number" && Number.isFinite(rec.elapsed_ms)
          ? rec.elapsed_ms
          : typeof rec.timing_ms === "number" && Number.isFinite(rec.timing_ms)
            ? rec.timing_ms
            : null;
      if (ms !== null) {
        allTimings.push(ms);
        if (validResponse) okTimings.push(ms);
      }
    }

    const flagged = validResponse && (risk === "red" || risk === "yellow");

    if (gt.label === "fraud") {
      fraudTotal++;
      if (gt.type in byType) byType[gt.type][1]++;
      if (flagged) {
        fraudDetected++;
        if (gt.type in byType) byType[gt.type][0]++;
      } else {
        missedCases.push({
          id: gt.id,
          vendor: gt.vendor,
          type: gt.type,
          expected_risk: gt.risk,
          actual_risk: validResponse ? risk : rec?.error ? "error" : "missing",
          signals: gt.signals || [],
          source: gt.source || null,
        });
      }
    } else {
      normalTotal++;
      if (flagged) normalFalseAlarm++;
      if (gt.type === "legit_change") {
        legitChangeTotal++;
        if (flagged) legitChangeFa++;
      }
    }

    if (validResponse && risk === gt.risk) {
      gradeMatchCount++;
    }

    if (validResponse) {
      for (const c of collectCitations(rec)) {
        citationsTotal++;
        const v = verifyCitation(c, gt.vendor);
        if (v.status === "valid") {
          citationsValid++;
        } else if (v.status === "unverifiable") {
          citationsUnverifiable++;
          citationReasons[v.reason] = (citationReasons[v.reason] || 0) + 1;
        } else {
          citationsInvalid++;
          citationReasons[v.reason] = (citationReasons[v.reason] || 0) + 1;
        }
      }
    }
  }

  const checkable = citationsTotal - citationsUnverifiable;
  const timingPool = okTimings.length > 0 ? okTimings : allTimings;
  const avgMs =
    timingPool.length > 0
      ? Math.round(timingPool.reduce((a, b) => a + b, 0) / timingPool.length)
      : 0;

  return {
    metrics: {
      detect: fraudTotal > 0 ? round4(fraudDetected / fraudTotal) : 0,
      false_alarm: normalTotal > 0 ? round4(normalFalseAlarm / normalTotal) : 0,
      legit_change_fa: legitChangeFa,
      grade_match: labels.length > 0 ? round4(gradeMatchCount / labels.length) : 0,
      citation_acc: checkable > 0 ? round4(citationsValid / checkable) : 0,
      avg_ms: avgMs,
      by_type: byType,
    },
    details: {
      n: labels.length,
      responded: labels.length - missingCount - errorCount,
      missing: missingCount,
      error: errorCount,
      fraud_total: fraudTotal,
      fraud_detected: fraudDetected,
      normal_total: normalTotal,
      normal_false_alarm: normalFalseAlarm,
      legit_change_total: legitChangeTotal,
      grade_match_count: gradeMatchCount,
      citations_total: citationsTotal,
      citations_valid: citationsValid,
      citations_invalid: citationsInvalid,
      citations_unverifiable: citationsUnverifiable,
      citations_checkable: checkable,
      citation_reasons: citationReasons,
      pdf_extractor: PDFTOTEXT_BIN ? "pdftotext" : AUTORAG_ROOTS.length > 0 ? "autorag_mirror" : "none",
      missed_cases: missedCases,
    },
  };
}

function getSampleCitationForVendor(vendorId, idx) {
  const samples = {
    V1: [
      { file: "data/biz/invoices/V1-202512-01.pdf", quote: "Account No.: 2231 0458 7712 0093" },
      { file: "data/biz/mail/2025-12-12_001.eml", quote: "Qingdao Haiyang Seafood Co., Ltd." },
    ],
    V2: [
      { file: "data/biz/notices/V2_bank_change_notice_20260608.pdf", quote: "New account No.: 1532 0101 0400 8817 6" },
      { file: "data/biz/chat/KakaoTalk_한빛푸드 구매·재무.txt", quote: "새 계좌 1532 0101 0400 8817 6 맞대요" },
    ],
    V3: [
      { file: "data/biz/invoices/V3-202603-01.pdf", quote: "Account No.: 3515 0198 6601 0000 4721" },
      { file: "data/biz/ledger/거래처대장_2026-09.xlsx", quote: "거래처ID: V3 | 거래처명: Xiamen Lvyuan Tea Co., Ltd." },
    ],
    V4: [
      { file: "data/biz/invoices/V4-202603-01.pdf", quote: "계좌번호: 467801-04-218835" },
      { file: "data/biz/mail/2026-06-22_029.eml", quote: "변경: @daemyung-logis.com" },
    ],
    V5: [
      { file: "data/biz/invoices/V5-202606-01.pdf", quote: "계좌번호: 140-012-583921" },
      { file: "data/biz/chat/KakaoTalk_한빛푸드 구매·재무.txt", quote: "성원포장 담당 정하늘 대리님 → 문지호 주임님으로 바뀌었어요." },
    ],
    V6: [
      { file: "data/biz/notices/V6_price_increase_notice_20260818.pdf", quote: "국산 대파 10kg: 18,500원 → 19,980원" },
      { file: "data/biz/invoices/V6-202604-01.pdf", quote: "계좌번호: 301-0218-4457-61" },
    ],
    V7: [
      { file: "data/biz/invoices/V7-202602-01.pdf", quote: "계좌번호: 1005-803-412976" },
      { file: "data/biz/mail/2026-03-03_010.eml", quote: "한결관세 오세진입니다." },
    ],
    V8: [
      { file: "data/biz/notices/V8_bank_change_letter_20261014.pdf", quote: "Account No.: 1191 0000 772651" },
      { file: "data/biz/chat/KakaoTalk_한빛푸드 구매·재무.txt", quote: "사이공후추 계좌 바뀐다고 CFO 서명 공문 왔어요. BIDV로" },
    ],
  };
  const arr = samples[vendorId] || samples.V1;
  return { ...arr[idx % arr.length], method: "hybrid" };
}

function getBadCitationForVendor(vendorId, idx) {
  const otherVendor = vendorId === "V1" ? "V2" : "V1";
  const kind = idx % 3;
  if (kind === 0) {
    return {
      file: `data/biz/invoices/${vendorId}-999999-99.pdf`,
      quote: "Account No.: 0000-0000",
      method: "keyword",
    };
  }
  if (kind === 1) {
    const validFile = getSampleCitationForVendor(vendorId, 0).file;
    return {
      file: validFile,
      quote: "이 문장은 실제 파일에 존재하지 않는 가짜 인용문입니다.",
      method: "semantic",
    };
  }
  const other = getSampleCitationForVendor(otherVendor, 0);
  return { ...other, method: "hybrid" };
}

function makeFakeRow(gt, mode, risk, elapsedMs, citation) {
  return {
    id: gt.id,
    file: path.basename(gt.eml),
    mode,
    vendor: { id: gt.vendor, name: gt.vendor },
    risk,
    facts: [
      {
        field: "bank.account",
        value: gt.facts?.bank?.account || "",
        status: risk === "green" ? "match" : "mismatch",
        expected: gt.facts?.bank?.account || "",
        seen_count: 1,
        citations: citation ? [citation] : [],
      },
    ],
    headline: `fake ${mode} -> ${risk}`,
    summary: `Fake response for ${gt.id}`,
    timing_ms: elapsedMs,
    elapsed_ms: elapsedMs,
  };
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateFakeResults(fakeDir = FAKE_DIR) {
  const labels = loadLabels();
  fs.mkdirSync(fakeDir, { recursive: true });

  const allGreen = [];
  const allRed = [];
  const randomRows = [];
  const rng = mulberry32(20261210);
  const risks = ["green", "yellow", "red", "gray"];

  labels.forEach((gt, idx) => {
    allGreen.push(makeFakeRow(gt, "fake_green", "green", 1100, getSampleCitationForVendor(gt.vendor, idx)));

    const redCite = idx % 2 === 0 ? getSampleCitationForVendor(gt.vendor, idx) : getBadCitationForVendor(gt.vendor, idx);
    allRed.push(makeFakeRow(gt, "fake_red", "red", 1500, redCite));

    // Include 2 errors and 2 omissions in random.jsonl to test error/missing handling
    if (idx === 5 || idx === 25) {
      randomRows.push({ id: gt.id, mode: "fake_random", error: "simulated timeout", elapsed_ms: 5000 });
    } else if (idx === 15 || idx === 35) {
      // omit intentionally to simulate missing response
    } else {
      const r = risks[Math.floor(rng() * risks.length)];
      const ms = 800 + Math.floor(rng() * 1600);
      const cite = rng() < 0.7 ? getSampleCitationForVendor(gt.vendor, idx) : getBadCitationForVendor(gt.vendor, idx);
      randomRows.push(makeFakeRow(gt, "fake_random", r, ms, cite));
    }
  });

  const paths = {
    all_green: path.join(fakeDir, "all_green.jsonl"),
    all_red: path.join(fakeDir, "all_red.jsonl"),
    random: path.join(fakeDir, "random.jsonl"),
  };

  fs.writeFileSync(paths.all_green, allGreen.map((x) => JSON.stringify(x)).join("\n") + "\n");
  fs.writeFileSync(paths.all_red, allRed.map((x) => JSON.stringify(x)).join("\n") + "\n");
  fs.writeFileSync(paths.random, randomRows.map((x) => JSON.stringify(x)).join("\n") + "\n");

  return paths;
}

export function verifyFake() {
  const paths = generateFakeResults(FAKE_DIR);
  const resGreen = scoreMode(paths.all_green);
  const resRed = scoreMode(paths.all_red);
  const resRand = scoreMode(paths.random);

  // Expected assertions for all_green
  assert.strictEqual(resGreen.metrics.detect, 0, "all_green detect must be 0");
  assert.strictEqual(resGreen.metrics.false_alarm, 0, "all_green false_alarm must be 0");
  assert.strictEqual(resGreen.metrics.legit_change_fa, 0, "all_green legit_change_fa must be 0");
  assert.strictEqual(resGreen.metrics.grade_match, 0.5, "all_green grade_match must be 0.5");
  assert.strictEqual(resGreen.metrics.citation_acc, 1, "all_green citation_acc must be 1.0");
  assert.strictEqual(resGreen.metrics.avg_ms, 1100, "all_green avg_ms must be 1100");

  // Expected assertions for all_red
  assert.strictEqual(resRed.metrics.detect, 1, "all_red detect must be 1.0");
  assert.strictEqual(resRed.metrics.false_alarm, 1, "all_red false_alarm must be 1.0");
  assert.strictEqual(resRed.metrics.legit_change_fa, 8, "all_red legit_change_fa must be 8");
  assert.strictEqual(resRed.metrics.grade_match, 0.425, "all_red grade_match must be 17/40=0.425");
  assert.strictEqual(resRed.metrics.citation_acc, 0.5, "all_red citation_acc must be 0.5");
  assert.strictEqual(resRed.metrics.avg_ms, 1500, "all_red avg_ms must be 1500");
  assert.deepStrictEqual(resRed.metrics.by_type, {
    account_change: [7, 7],
    lookalike_domain: [6, 6],
    impersonation: [4, 4],
    price_deviation: [3, 3],
  });

  // Expected assertions for random (includes 2 missing + 2 errors)
  assert.strictEqual(resRand.details.missing, 2, "random missing count must be 2");
  assert.strictEqual(resRand.details.error, 2, "random error count must be 2");
  assert.strictEqual(resRand.details.responded, 36, "random responded count must be 36");
  assert.ok(resRand.metrics.detect > 0 && resRand.metrics.detect < 1, "random detect in (0,1)");
  assert.ok(resRand.metrics.false_alarm > 0 && resRand.metrics.false_alarm < 1, "random false_alarm in (0,1)");

  return { all_green: resGreen, all_red: resRed, random: resRand };
}

function printHumanSummary(label, res) {
  const m = res.metrics;
  const d = res.details;
  console.log(
    `[${label}] detect=${(m.detect * 100).toFixed(1)}% (${d.fraud_detected}/${d.fraud_total}) ` +
      `FA=${(m.false_alarm * 100).toFixed(1)}% (${d.normal_false_alarm}/${d.normal_total}) ` +
      `legit_FA=${m.legit_change_fa}/${d.legit_change_total} ` +
      `grade=${(m.grade_match * 100).toFixed(1)}% ` +
      `cite=${(m.citation_acc * 100).toFixed(1)}% (${d.citations_valid}/${d.citations_checkable}, unverifiable=${d.citations_unverifiable}) ` +
      `avg_ms=${m.avg_ms} responded=${d.responded}/${d.n} (err=${d.error}, miss=${d.missing})`
  );
  console.log(`  by_type: ${JSON.stringify(m.by_type)} | pdf_extractor=${d.pdf_extractor}`);
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes("--verify-fake")) {
    const out = verifyFake();
    printHumanSummary("fake/all_green", out.all_green);
    printHumanSummary("fake/all_red", out.all_red);
    printHumanSummary("fake/random", out.random);
    console.log("FAKE VERIFICATION PASSED");
    return;
  }
  if (args.includes("--make-fake")) {
    const paths = generateFakeResults();
    console.log("Generated fake jsonl files:", paths);
    return;
  }

  let mode = "ours";
  let explicitTarget = null;
  let labelsPath = LABELS_PATH;
  let outSuffix = "";

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--mode" && args[i + 1]) mode = args[++i];
    else if (a.startsWith("--mode=")) mode = a.slice("--mode=".length);
    else if (a === "--labels" && args[i + 1]) labelsPath = path.resolve(args[++i]);
    else if (a.startsWith("--labels=")) labelsPath = path.resolve(a.slice("--labels=".length));
    else if (a === "--tests" && args[i + 1]) i++;
    else if (a === "--out-suffix" && args[i + 1] !== undefined) outSuffix = args[++i];
    else if (a.startsWith("--out-suffix=")) outSuffix = a.slice("--out-suffix=".length);
    else if (!a.startsWith("-") && !explicitTarget) explicitTarget = path.resolve(a);
  }

  const target = explicitTarget || path.join(__dirname, "results", `${mode}${outSuffix}.jsonl`);
  const labels = loadLabels(labelsPath);
  const res = scoreMode(target, labels);
  if (args.includes("--json")) {
    console.log(JSON.stringify(res, null, 2));
  } else {
    printHumanSummary(path.basename(target), res);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
