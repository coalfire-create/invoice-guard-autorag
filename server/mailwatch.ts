// server/mailwatch.ts — 실제 메일 계정 연결(IMAP, imapflow). 시작 이후 새로 온 메일 원문을 inbox/mail_<uid>.eml로 저장 → 기존 폴더 감시(AutoRAG autorag automate)가 /api/check를 부른다. 판정 코드(core/)와 서버에는 영향 없음.
// 실행: npm run mailwatch   (환경변수 MAIL_IMAP_HOST·MAIL_IMAP_USER·MAIL_IMAP_PASS·MAIL_IMAP_BOX, 선택 INBOX_DIR)
// 비밀번호·메일 주소는 로그 어디에도 찍지 않는다.
import "dotenv/config";
import path from "node:path";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

/** 저장 상태: 이미 저장한 uid와 처음 시작 때의 uidNext(그 이전 메일은 무시). 메일함이 바뀌면(uidValidity) 새로 시작. */
export interface MailState { uidValidity: string | null; startUid: number | null; saved: number[] }

/** 테스트에서 흉내 낼 수 있게 imapflow에서 쓰는 부분만 */
export interface ImapLike {
  connect(): Promise<void>;
  getMailboxLock(box: string): Promise<{ release(): void }>;
  mailbox: false | { uidNext: number; uidValidity: bigint | number | string; exists: number };
  fetch(range: string, query: { uid: true; source: true }, options: { uid: true }): AsyncIterable<{ uid: number; source?: Buffer }>;
  idle?(): Promise<unknown>;
  on(ev: "exists" | "error" | "close", fn: (...a: any[]) => void): unknown;
  logout(): Promise<void>;
}

export const stateFile = (dir: string) => path.join(dir, ".mailwatch_state.json");

export async function loadState(dir: string): Promise<MailState> {
  try {
    const s = JSON.parse(await readFile(stateFile(dir), "utf8"));
    return { uidValidity: s.uidValidity ?? null, startUid: s.startUid ?? null, saved: Array.isArray(s.saved) ? s.saved : [] };
  } catch { return { uidValidity: null, startUid: null, saved: [] }; }
}
async function saveState(dir: string, s: MailState) {
  const tmp = stateFile(dir) + ".part";
  await writeFile(tmp, JSON.stringify({ ...s, saved: s.saved.slice(-2000) }));
  await rename(tmp, stateFile(dir));
}

/**
 * 메일 1통 저장. 원문(RFC822)을 그대로 mail_<uid>.eml로. 다 쓴 뒤 이름을 바꿔(.part → .eml) 폴더 감시가 반쯤 쓴 파일을 읽지 않게 한다.
 * 이미 저장한 uid면 false.
 */
export async function saveMessage(dir: string, state: MailState, uid: number, raw: Buffer): Promise<boolean> {
  if (state.saved.includes(uid)) return false;
  const name = `mail_${uid}.eml`;
  const tmp = path.join(dir, `.${name}.part`);
  await writeFile(tmp, raw);
  await rename(tmp, path.join(dir, name));
  state.saved.push(uid);
  await saveState(dir, state);
  console.log(`[mailwatch] 새 메일 1통 저장: ${name}`);
  return true;
}

/** 시작 시점(startUid) 이후의 새 메일만 가져와 저장. 반환: 새로 저장한 수 */
export async function pullNew(client: ImapLike, dir: string, state: MailState): Promise<number> {
  if (!client.mailbox || state.startUid == null) return 0;
  const from = Math.max(state.startUid, (state.saved.length ? Math.max(...state.saved) + 1 : state.startUid));
  if (client.mailbox.uidNext <= from) return 0; // 새 메일 없음
  let n = 0;
  for await (const msg of client.fetch(`${from}:*`, { uid: true, source: true }, { uid: true })) {
    // "N:*"는 N보다 큰 uid가 없으면 마지막 메일을 돌려줄 수 있어 다시 거른다
    if (msg.uid < from || !msg.source) continue;
    if (await saveMessage(dir, state, msg.uid, msg.source)) n++;
  }
  return n;
}

/** 메일함을 열고 시작 기준(uidNext)을 정한다. 메일함이 바뀌었으면(uidValidity) 상태를 새로. */
export async function openBox(client: ImapLike, box: string, dir: string): Promise<{ state: MailState; release: () => void }> {
  const lock = await client.getMailboxLock(box);
  const mb = client.mailbox;
  if (!mb) throw new Error("메일함을 열지 못했습니다");
  let state = await loadState(dir);
  const v = String(mb.uidValidity);
  if (state.uidValidity !== v || state.startUid == null) {
    state = { uidValidity: v, startUid: mb.uidNext, saved: [] }; // 시작 시점 이후 새로 온 메일만
    await saveState(dir, state);
  }
  return { state, release: () => lock.release() };
}

const errText = (e: unknown) => {
  const x = e as { code?: string; responseStatus?: string; authenticationFailed?: boolean };
  if (x?.authenticationFailed) return "로그인 실패(앱 비밀번호 확인)";
  return x?.code || x?.responseStatus || "연결 오류"; // 메시지 본문에 주소가 섞일 수 있어 코드만
};

export async function main() {
  const host = process.env.MAIL_IMAP_HOST || "imap.gmail.com";
  const user = process.env.MAIL_IMAP_USER;
  const pass = process.env.MAIL_IMAP_PASS;
  const box = process.env.MAIL_IMAP_BOX || "INBOX";
  if (!user) { console.log("[mailwatch] MAIL_IMAP_USER 없음 — 메일 연결 꺼짐"); return; }
  if (!pass) { console.log("[mailwatch] MAIL_IMAP_PASS 없음 — 메일 연결 꺼짐"); return; }
  const dir = path.resolve(process.env.INBOX_DIR || path.join(process.cwd(), "inbox"));
  await mkdir(dir, { recursive: true });

  const { ImapFlow } = await import("imapflow");
  const client = new ImapFlow({ host, port: 993, secure: true, auth: { user, pass }, logger: false }) as unknown as ImapLike;
  client.on("error", (e: unknown) => console.log(`[mailwatch] 오류: ${errText(e)}`));
  try { await client.connect(); }
  catch (e) { console.log(`[mailwatch] 연결 실패: ${errText(e)} — 메일 연결 꺼짐`); return; }
  const { state, release } = await openBox(client, box, dir);
  console.log(`[mailwatch] 연결됨(${box}) — 지금 이후 새 메일을 ${path.basename(dir)}/ 에 저장합니다`);

  let busy = false;
  const tick = async () => {
    if (busy) return; busy = true;
    try { await pullNew(client, dir, state); } catch (e) { console.log(`[mailwatch] 가져오기 오류: ${errText(e)}`); }
    finally { busy = false; }
  };
  client.on("exists", () => { void tick(); }); // IDLE 중 새 메일 알림
  const timer = setInterval(() => { void tick(); }, 30_000); // 30초 폴링(IDLE을 못 받는 서버 대비)
  const stop = async () => { clearInterval(timer); try { release(); await client.logout(); } catch { /* 무시 */ } process.exit(0); };
  process.on("SIGINT", stop); process.on("SIGTERM", stop);
  await new Promise<void>((resolve) => client.on("close", () => { clearInterval(timer); console.log("[mailwatch] 연결 끊김"); resolve(); }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.log(`[mailwatch] 종료: ${errText(e)}`); process.exit(1); });
}
