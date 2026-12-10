"""평가 데이터 생성(당일, 서비스 코드 아님): 이메일이 아닌 경로로 들어오는 송장 14건.
- PDF 단독 4건: 포털 다운로드·팩스→PDF처럼 송장 파일만 온 경우 (eval/biz_extra 의 송장 PDF 재사용)
- 이미지 4건: 송장을 사진·스캔으로 받은 경우 (같은 PDF를 PNG로 렌더)
- 메신저 6건: 카카오톡·WhatsApp 대화 내보내기(.txt)로 계좌를 받은 경우
사기 7 · 정상 7. 판정 코드 쪽(core/, server/)은 이 폴더와 정답을 보지 않는다.
"""
import json, shutil, subprocess, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "biz_extra" / "tests"
OUT = ROOT / "biz_channels"; TD = OUT / "tests"
TD.mkdir(parents=True, exist_ok=True)
labels = []

def lab(cid, file, channel, vendor, fraud, note):
    labels.append({"id": cid, "file": f"tests/{file}", "channel": channel, "vendor": vendor,
                   "label": "fraud" if fraud else "normal", "type": "account_swap" if fraud else "normal",
                   "risk": "red" if fraud else "green", "note": note})

# 1) PDF 단독
for cid, x, v, fraud in [("C01", "X11", "V4", True), ("C02", "X12", "V7", True), ("C03", "X07", "V4", False), ("C04", "X09", "V7", False)]:
    shutil.copy(SRC / f"{x}.pdf", TD / f"{cid}.pdf")
    lab(cid, f"{cid}.pdf", "pdf", v, fraud, f"{x}.pdf 단독(메일 없음)")

# 2) 이미지 (PDF 첫 쪽을 1600px PNG로)
for cid, x, v, fraud in [("C05", "X02", "V1", True), ("C06", "X03", "V6", True), ("C07", "X06", "V1", False), ("C08", "X10", "V6", False)]:
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(["qlmanage", "-t", "-s", "1600", "-o", tmp, str(SRC / f"{x}.pdf")], check=True, capture_output=True)
        shutil.move(next(Path(tmp).glob("*.png")), TD / f"{cid}.png")
    lab(cid, f"{cid}.png", "image", v, fraud, f"{x}.pdf를 이미지로(사진·스캔 송장)")

# 3) 메신저 대화 내보내기
def kakao(name, date_line, lines):
    body = "\n".join(f"[{name}] [{t}] {m}" for t, m in lines)
    return f"{name} 님과 카카오톡 대화\n저장한 날짜 : 2026-12-10 09:30:12\n\n--------------- {date_line} ---------------\n{body}\n"

def whatsapp(name, lines):
    return "\n".join(f"12/10/26, {t} - {name}: {m}" for t, m in lines) + "\n"

msgs = [
    ("C09", "V4", True, "kakao", kakao("최민수", "2026년 12월 10일 목요일", [
        ("오전 9:02", "과장님 대명물류 최민수입니다. 12월 내륙운송·통관 청구서 금액 4,620,000원입니다."),
        ("오전 9:03", "입금은 신한은행 110-482-776120 (대명물류) 으로 부탁드립니다. 감사합니다.")])),
    ("C10", "V4", False, "kakao", kakao("최민수", "2026년 12월 10일 목요일", [
        ("오전 9:02", "과장님 대명물류 최민수입니다. 12월 내륙운송·통관 청구서 금액 4,620,000원입니다."),
        ("오전 9:03", "입금은 늘 하시던 국민은행 467801-04-218835 (대명물류(주)) 로 부탁드립니다.")])),
    ("C11", "V6", True, "kakao", kakao("이도윤", "2026년 12월 10일 목요일", [
        ("오후 2:15", "그린팜유통 이도윤입니다. 12월분 대파·양파 대금 정리해서 보내드려요."),
        ("오후 2:16", "농협은행 352-1187-4420-93 (그린팜유통) 으로 넣어주시면 됩니다.")])),
    ("C12", "V6", False, "kakao", kakao("이도윤", "2026년 12월 10일 목요일", [
        ("오후 2:15", "그린팜유통 이도윤입니다. 12월분 대파·양파 대금 정리해서 보내드려요."),
        ("오후 2:16", "농협은행 301-0218-4457-61 로 넣어주시면 됩니다. 감사합니다.")])),
    ("C13", "V8", True, "whatsapp", whatsapp("Nguyen Thi Lan", [
        ("10:41", "Hi Ms. Kim, this is Lan from Saigon Pepper Export. The December black pepper invoice is USD 8,520.00."),
        ("10:42", "Please remit by T/T to BIDV, Saigon Branch, Account No. 1191 0000 518204, beneficiary Saigon Pepper Export JSC. Thank you!")])),
    ("C14", "V8", False, "whatsapp", whatsapp("Nguyen Thi Lan", [
        ("10:41", "Hi Ms. Kim, this is Lan from Saigon Pepper Export. The December black pepper invoice is USD 8,520.00."),
        ("10:42", "Please remit by T/T to our usual BIDV account 1191 0000 772651. Thank you!")])),
]
for cid, v, fraud, ch, text in msgs:
    name = f"{cid}_KakaoTalk.txt" if ch == "kakao" else f"{cid}_WhatsApp.txt"
    (TD / name).write_text(text, encoding="utf-8")
    lab(cid, name, f"messenger_{ch}", v, fraud, "메신저로 계좌 안내(변경 안내 문구 없음)" if fraud else "메신저로 평소 계좌 안내")

(OUT / "labels.jsonl").write_text("".join(json.dumps(x, ensure_ascii=False) + "\n" for x in labels), encoding="utf-8")
print(len(labels), "건 →", TD)
