// server/kakaowatch.ts — 실제 카카오톡 연결(macOS, lazykatok https://github.com/changeroa/lazykatok). KAKAO_ROOM 한 방만,
// 30초마다 `lazykatok watch --once`(카톡 앱 DB → 아카이브 sync + 그 방 스냅샷)로 시작 시점 이후 새 메시지만 골라
// 카톡 내보내기 형식('[이름] [오전 9:40] 내용')으로 inbox/kakao_<시각>.txt 저장 → 기존 폴더 감시(AutoRAG autorag automate)가 검사.
// 대화 원문은 inbox 파일에만 남기고, 로그에는 개수만 찍는다(방 목록·방 이름·메시지 본문 미출력). 판정 코드(core/)와 서버에는 영향 없음.
// (C의 초안을 A가 마무리: 30초마다 바로 저장, INBOX_DIR, .part → 이름 바꾸기, 로그에서 방 이름 제거, 시험용 KAKAO_SOURCE/KAKAO_FIXTURE)
import "dotenv/config";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const run = promisify(execFile);
const BIN = process.env.LAZYKATOK_BIN || "lazykatok";
const SOURCE = process.env.KAKAO_SOURCE || "macos";         // 시험: fixture
const FIXTURE = process.env.KAKAO_FIXTURE || "";            // fixture JSONL 경로(시험용)
const DATA_DIR = process.env.KAKAO_DATA_DIR || "";          // lazykatok --data-dir(시험용, 기본은 lazykatok 설정)
const POLL_MS = 30_000;
const SEEN_CAP = 5000;

export type Msg = { chat_id: string; message_id: string; sender_nickname?: string | null; timestamp: string; text?: string | null; message_type?: string };
export type State = { chatId: string; since: string; seen: string[] };

function say(msg: string) { console.log(`[kakaowatch] ${msg}`); }

async function lk(args: string[], timeout = 120_000): Promise<string> {
  const pre = DATA_DIR ? ["--data-dir", DATA_DIR] : [];
  const post = SOURCE === "fixture" && FIXTURE ? [FIXTURE] : [];
  const { stdout } = await run(BIN, [...pre, ...args, ...post], { timeout, maxBuffer: 256 * 1024 * 1024 });
  return stdout;
}

// ---- KST 포맷(카톡 내보내기 형식) ----
const KST = (d: Date) => new Date(d.getTime() + 9 * 3600_000); // UTC 필드로 읽음
const pad = (n: number) => String(n).padStart(2, "0");
const DOW = ["일", "월", "화", "수", "목", "금", "토"];
function stamp(d: Date) { const k = KST(d); return `${k.getUTCFullYear()}-${pad(k.getUTCMonth() + 1)}-${pad(k.getUTCDate())} ${pad(k.getUTCHours())}:${pad(k.getUTCMinutes())}:${pad(k.getUTCSeconds())}`; }
export function fileStamp(d: Date) { return stamp(d).replace(/[-: ]/g, "").replace(/^(\d{8})/, "$1_"); }
function dayLine(d: Date) { const k = KST(d); return `--------------- ${k.getUTCFullYear()}년 ${k.getUTCMonth() + 1}월 ${k.getUTCDate()}일 ${DOW[k.getUTCDay()]}요일 ---------------`; }
function clock(d: Date) { const k = KST(d); const h = k.getUTCHours(); return `[${h < 12 ? "오전" : "오후"} ${h % 12 === 0 ? 12 : h % 12}:${pad(k.getUTCMinutes())}]`; }

/** 카톡 '대화 내보내기' 형식으로(core/ingest.ts의 카카오톡 파서가 읽는 모양) */
export function render(room: string, msgs: Msg[], now = new Date()): string {
  const out = [`${room} 님과 카카오톡 대화`, `저장한 날짜 : ${stamp(now)}`, ""];
  let day = "";
  for (const m of [...msgs].sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))) {
    const d = new Date(m.timestamp);
    const dl = dayLine(d);
    if (dl !== day) { out.push(dl); day = dl; }
    const body = (m.text ?? "").replace(/\s*\n\s*/g, " ").trim() || `(${m.message_type ?? "메시지"})`;
    out.push(`[${m.sender_nickname || "알 수 없음"}] ${clock(d)} ${body}`);
  }
  return out.join("\n") + "\n";
}

/** watch --format jsonl 출력에서 이 방의, 시작 시점 이후, 아직 안 본 메시지만 */
export function selectNew(jsonl: string, chatId: string, sinceMs: number, seen: Set<string>): Msg[] {
  const fresh: Msg[] = [];
  for (const line of jsonl.split("\n")) {
    if (!line.startsWith("{")) continue;
    let ev: any; try { ev = JSON.parse(line); } catch { continue; }
    const m: Msg | undefined = ev?.type === "message" ? ev.message : undefined;
    if (!m || m.chat_id !== chatId || seen.has(m.message_id)) continue;
    if (!(Date.parse(m.timestamp) >= sinceMs)) continue;
    seen.add(m.message_id);
    fresh.push(m);
  }
  return fresh;
}

export function loadState(dir: string): State | null {
  try { return JSON.parse(fs.readFileSync(path.join(dir, ".kakaowatch_state.json"), "utf8")); } catch { return null; }
}
export function saveState(dir: string, s: State) {
  s.seen = s.seen.slice(-SEEN_CAP);
  const p = path.join(dir, ".kakaowatch_state.json");
  fs.writeFileSync(p + ".part", JSON.stringify(s));
  fs.renameSync(p + ".part", p);
}

/** 새 메시지를 파일 하나로 저장(.part로 쓰고 이름 바꿈 — 폴더 감시가 반쯤 쓴 파일을 안 읽게). 반환: 파일 이름 */
export function writeBatch(dir: string, room: string, state: State, msgs: Msg[], now = new Date()): string {
  let name = `kakao_${fileStamp(now)}.txt`;
  for (let i = 2; fs.existsSync(path.join(dir, name)); i++) name = `kakao_${fileStamp(now)}_${i}.txt`;
  const tmp = path.join(dir, `.${name}.part`);
  fs.writeFileSync(tmp, render(room, msgs, now));
  fs.renameSync(tmp, path.join(dir, name));
  for (const m of msgs) state.seen.push(m.message_id);
  saveState(dir, state);
  return name;
}

async function resolveChat(room: string): Promise<string | null> {
  const chats: { chat_id: string; chat_name?: string }[] = JSON.parse(await lk(["source", "chats", "--source", SOURCE, "--json"]));
  let hit = chats.filter((c) => (c.chat_name ?? "").trim() === room);
  if (hit.length === 0) hit = chats.filter((c) => (c.chat_name ?? "").includes(room));
  if (hit.length !== 1) { say(hit.length ? `KAKAO_ROOM과 맞는 방이 ${hit.length}개입니다 — 정확한 방 이름으로 적어 주세요. 종료` : "KAKAO_ROOM 대화방을 찾지 못했습니다 — 카톡 앱의 방 이름 그대로 적어 주세요. 종료"); return null; }
  return hit[0].chat_id;
}

const firstLine = (e: any) => String(e?.code === "ETIMEDOUT" ? "시간 초과" : (e?.stderr || e?.message || e)).split("\n")[0].slice(0, 120);

export async function main(opts: { maxPolls?: number } = {}) {
  const room = (process.env.KAKAO_ROOM ?? "").trim();
  if (!room) { say("KAKAO_ROOM 없음 — 카톡 연결 꺼짐"); return; }
  try { await lk(["doctor", "--json"], 30_000); } catch (e: any) {
    if (e?.code === "ENOENT") { say("lazykatok 없음 — 카톡 연결 꺼짐 (설치: https://github.com/changeroa/lazykatok)"); return; }
    // doctor는 경고만 있어도 0이 아닌 코드로 끝날 수 있어 계속 진행
  }
  let chatId: string | null;
  try { chatId = await resolveChat(room); } catch (e) {
    say(`카톡 데이터를 읽지 못했습니다 — 터미널 앱에 '전체 디스크 접근 권한'을 주고 카카오톡을 켠 뒤 'lazykatok doctor --macos-probe'로 확인하세요 (${firstLine(e)}). 종료`);
    return;
  }
  if (!chatId) return;
  const dir = path.resolve(process.env.INBOX_DIR || path.join(process.cwd(), "inbox"));
  fs.mkdirSync(dir, { recursive: true });
  const prev = loadState(dir);
  const state: State = prev && prev.chatId === chatId ? prev : { chatId, since: new Date().toISOString(), seen: [] };
  saveState(dir, state);
  const seen = new Set(state.seen);
  const sinceMs = Date.parse(state.since);

  const poll = async () => {
    let out: string;
    try { out = await lk(["watch", "--source", SOURCE, "--chat", chatId!, "--once", "--replay-existing", "--format", "jsonl"]); }
    catch (e) { say(`sync 실패(다음 주기에 다시): ${firstLine(e)}`); return; }
    const fresh = selectNew(out, chatId!, sinceMs, seen);
    if (fresh.length) say(`새 카톡 ${fresh.length}개 저장: ${writeBatch(dir, room, state, fresh)}`);
  };

  say(`감시 시작: 지정한 방 1개, ${POLL_MS / 1000}초마다 (시작 이후 새 메시지만)`);
  let busy = false, polls = 0;
  const tick = async () => { if (busy) return; busy = true; try { await poll(); } finally { busy = false; polls++; } };
  await tick();
  if (opts.maxPolls && polls >= opts.maxPolls) return;
  const timer = setInterval(async () => { await tick(); if (opts.maxPolls && polls >= opts.maxPolls) clearInterval(timer); }, POLL_MS);
  const stop = () => { clearInterval(timer); process.exit(0); };
  process.on("SIGINT", stop); process.on("SIGTERM", stop);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main({ maxPolls: Number(process.env.KAKAO_MAX_POLLS) || undefined }).catch((e) => { say(`종료: ${firstLine(e)}`); process.exit(1); });
}
