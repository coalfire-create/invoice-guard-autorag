"""사전 데이터 준비: 가상 수입업체 '한빛푸드'의 12개월 거래 이력 코퍼스 생성 (서비스 코드 아님).
출력: data/biz/{mail,invoices,notices,chat,ledger}
모든 회사·사람·계좌는 가상이다. world.json 참고.
"""
import json, random, copy, datetime as dt
from pathlib import Path
from email.message import EmailMessage
from email.utils import format_datetime, make_msgid
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
import openpyxl

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "data" / "biz"
W = json.loads((Path(__file__).parent / "world.json").read_text())
B = W["buyer"]; P = B["people"]
V = {v["id"]: v for v in W["vendors"]}
CH = {c["vendor"]: c for c in W["legit_changes"]}
pdfmetrics.registerFont(TTFont("KR", "/System/Library/Fonts/Supplemental/AppleGothic.ttf"))
rnd = random.Random(20261210)
KST = dt.timezone(dt.timedelta(hours=9))


def state(vid, date):
    """해당 날짜 기준 거래처의 유효한 도메인·담당자·계좌·단가."""
    v = copy.deepcopy(V[vid]); c = CH.get(vid)
    if c and date >= c["date"]:
        n = c["new"]
        if c["field"] == "bank":
            v["bank"].update(n)
        elif c["field"] == "domain":
            v["domain"] = n["domain"]; v["contact"]["email"] = n["email"]
        elif c["field"] == "contact":
            v["contact"] = dict(n)
        elif c["field"] == "price":
            v["items"] = [[i, u, n.get(i, p)] for i, u, p in v["items"]]
    return v


def money(x, cur):
    return f"{x:,.2f}" if cur == "USD" else f"{int(round(x)):,}"


def pdf(path, title, lines, table=None, foot=None):
    path.parent.mkdir(parents=True, exist_ok=True)
    c = canvas.Canvas(str(path), pagesize=A4); w, h = A4; y = h - 60
    c.setFont("KR", 16); c.drawString(50, y, title); y -= 30
    c.setFont("KR", 10)
    for ln in lines:
        c.drawString(50, y, ln); y -= 15
    if table:
        y -= 10; cols = [50, 280, 340, 420, 500]
        for r, row in enumerate(table):
            for x, cell in zip(cols, row):
                c.drawString(x, y, str(cell))
            y -= 16
            if r == 0:
                c.line(50, y + 12, 560, y + 12)
    if foot:
        y -= 10
        for ln in foot:
            c.drawString(50, y, ln); y -= 15
    c.showPage(); c.save()
    return path


MAILS = []


def mail(date, frm, to, subject, body, attach=None, cc=None, hour=None):
    m = EmailMessage()
    m["From"] = frm; m["To"] = to
    if cc: m["Cc"] = cc
    m["Subject"] = subject
    d = dt.datetime.fromisoformat(date).replace(hour=hour or rnd.randint(8, 18), minute=rnd.randint(0, 59), tzinfo=KST)
    m["Date"] = format_datetime(d); m["Message-ID"] = make_msgid(domain=frm.split("@")[-1].rstrip(">"))
    m.set_content(body)
    for a in attach or []:
        m.add_attachment(a.read_bytes(), maintype="application", subtype="pdf", filename=a.name)
    MAILS.append((date, subject, m))


def addr(name, email):
    return f"{name} <{email}>"


def buyer(role):
    return addr(P[role]["name"], P[role]["email"])


# ---------- 송장 30건 ----------
INV_PLAN = {"V1": ["2025-12-12", "2026-02-20", "2026-05-08", "2026-08-21", "2026-11-06"],
            "V2": ["2026-01-15", "2026-04-17", "2026-06-26", "2026-09-04", "2026-11-13"],
            "V3": ["2026-03-06", "2026-07-10", "2026-10-23"],
            "V4": ["2026-03-31", "2026-05-29", "2026-08-31", "2026-10-30"],
            "V5": ["2026-06-30", "2026-09-30", "2026-11-30"],
            "V6": ["2026-04-24", "2026-07-17", "2026-09-18", "2026-11-20"],
            "V7": ["2026-02-27", "2026-06-19", "2026-10-16"],
            "V8": ["2026-01-23", "2026-10-30", "2026-11-27"]}
INVOICES = []
for vid, dates in INV_PLAN.items():
    for k, date in enumerate(dates, 1):
        v = state(vid, date); cur = v["currency"]
        picks = rnd.sample(v["items"], k=min(len(v["items"]), rnd.choice([1, 2, 2, 3])))
        rows, total = [["Description" if v["lang"] == "en" else "품목", "Unit" if v["lang"] == "en" else "단위", "Qty" if v["lang"] == "en" else "수량", "Unit Price" if v["lang"] == "en" else "단가", "Amount" if v["lang"] == "en" else "금액"]], 0
        lines_items = []
        for item, unit, price in picks:
            qty = rnd.choice([40, 60, 80, 100, 120, 200, 300]) if cur == "USD" else rnd.choice([2, 4, 6, 10, 12, 20, 50, 200, 500])
            amt = qty * price; total += amt
            rows.append([item[:34], unit, qty, money(price, cur), money(amt, cur)])
            lines_items.append({"item": item, "unit": unit, "qty": qty, "unit_price": price, "amount": amt})
        no = f"{vid}-{date[:4]}{date[5:7]}-{k:02d}"
        b = v["bank"]; ct = v["contact"]
        if v["lang"] == "en":
            title = "COMMERCIAL INVOICE"
            head = [f"Seller: {v['name']}", f"Invoice No.: {no}    Date: {date}",
                    f"Buyer: {B['name_en']}, {B['address']}", f"Payment terms: {v['terms']}"]
            foot = [f"TOTAL: {cur} {money(total, cur)}", "", "Bank details for T/T remittance",
                    f"Beneficiary: {b['beneficiary']}", f"Bank: {b['bank']}", f"Account No.: {b['account']}",
                    f"SWIFT: {b['swift']}", "", f"Contact: {ct['name']} ({ct['title']}) {ct['email']} Tel {ct['phone']}"]
        else:
            title = "거래명세서 / 청구서"
            head = [f"공급자: {v['name']}", f"청구번호: {no}    작성일: {date}",
                    f"공급받는자: {B['name']} (사업자번호 {B['biz_no']})", f"결제조건: {v['terms']}"]
            foot = [f"합계 금액: {money(total, cur)}원 (VAT 별도)", "", "입금 계좌",
                    f"예금주: {b['beneficiary']}", f"은행: {b['bank']}", f"계좌번호: {b['account']}", "",
                    f"담당자: {ct['name']} {ct['title']} / {ct['email']} / {ct['phone']}"]
        p = pdf(OUT / "invoices" / f"{no}.pdf", title, head, rows, foot)
        INVOICES.append({"no": no, "vendor": vid, "date": date, "currency": cur, "total": total,
                         "items": lines_items, "bank": b, "contact": ct, "domain": v["domain"]})
        if v["lang"] == "en":
            body = (f"Dear Ms. Kim,\n\nPlease find attached our commercial invoice {no} for the recent order.\n"
                    f"Total amount is {cur} {money(total, cur)}. Payment terms: {v['terms']}.\n"
                    f"Kindly remit to our account as stated in the invoice.\n\nBest regards,\n{ct['name']}\n{ct['title']}\n{v['name']}\nTel {ct['phone']}")
            subj = f"Invoice {no} - {v['name']}"
        else:
            body = (f"김서연 과장님 안녕하세요.\n{v['name_ko']} {ct['name']}입니다.\n\n{date[5:7]}월 청구서({no}) 첨부드립니다.\n"
                    f"합계 {money(total, cur)}원(VAT 별도)이며, 결제조건은 {v['terms']}입니다.\n청구서 기재 계좌로 입금 부탁드립니다.\n\n"
                    f"{ct['name']} {ct['title']}\n{v['name']}\n{ct['phone']}")
            subj = f"[{v['name_ko']}] {date[5:7]}월 청구서 송부 ({no})"
        mail(date, addr(ct["name"], ct["email"]), buyer("purchasing"), subj, body, [p], cc=P["finance"]["email"])

# ---------- 송금 완료 (재무팀 내부 메일, 송장 중 12건) ----------
for inv in rnd.sample(INVOICES, 12):
    d = (dt.date.fromisoformat(inv["date"]) + dt.timedelta(days=rnd.randint(3, 9))).isoformat()
    b = inv["bank"]; v = V[inv["vendor"]]
    body = (f"구매팀 공유드립니다.\n\n{v['name']} 청구서 {inv['no']} 건 송금 완료했습니다.\n"
            f"- 금액: {inv['currency']} {money(inv['total'], inv['currency'])}\n- 입금 은행: {b['bank']}\n- 계좌번호: {b['account']}\n"
            f"- 예금주: {b['beneficiary']}\n\n등록된 거래처 계좌와 일치 확인 후 진행했습니다.\n\n박준호 드림")
    mail(d, buyer("finance"), buyer("purchasing"), f"[송금완료] {v['name_ko']} {inv['no']}", body)

# ---------- 정당한 변경 공문 5건 ----------
notice_files = {}
e = CH["V2"]; v = V["V2"]; n = e["new"]
p = pdf(OUT / "notices" / "V2_bank_change_notice_20260608.pdf", "NOTICE OF CHANGE OF BANK ACCOUNT",
        [f"Date: {e['date']}", f"To: {B['name_en']}", "", f"{v['name']} hereby notifies that, due to the consolidation of our",
         "corporate banking relationships, our receiving account will change for all invoices dated 15 June 2026 or later.", "",
         f"Previous: {v['bank']['bank']} / {v['bank']['account']}", f"New bank: {n['bank']}", f"New account No.: {n['account']}",
         f"New SWIFT: {n['swift']}", f"Beneficiary (unchanged): {v['bank']['beneficiary']}", "",
         "Please confirm by phone with our Export Director before the first remittance.", "",
         f"Zhao Peng, Export Director  (company seal)  Tel {v['contact']['phone']}"])
mail(e["date"], addr("Zhao Peng", v["contact"]["email"]), buyer("purchasing"), "Notice of change of bank account - Shandong Jinhe",
     "Dear Ms. Kim,\n\nPlease find attached our official notice of change of bank account, effective for invoices dated 15 June 2026 or later.\n"
     "The beneficiary name is unchanged. Please call me on my office number to confirm before the first payment.\n\nBest regards,\nZhao Peng\nExport Director",
     [p], cc=P["finance"]["email"])
mail("2026-06-09", buyer("purchasing"), addr("Zhao Peng", v["contact"]["email"]), "RE: Notice of change of bank account - Shandong Jinhe",
     "Dear Mr. Zhao,\n\nThank you. I called your office number (+86-535-6620-1187) this morning and confirmed the new account with you.\n"
     "We will update our vendor master accordingly.\n\nBest regards,\nSeoyeon Kim", cc=P["finance"]["email"])

e = CH["V4"]; v = V["V4"]
mail("2026-06-22", addr("최민수", v["contact"]["email"]), buyer("purchasing"), "[대명물류] 회사 이메일 도메인 변경 안내",
     "김서연 과장님 안녕하세요, 대명물류 최민수입니다.\n\n당사 메일 시스템 이전으로 7월 1일부터 이메일 도메인이 변경됩니다.\n"
     "- 기존: @daemyunglogis.co.kr\n- 변경: @daemyung-logis.com (예: minsu.choi@daemyung-logis.com)\n"
     "입금 계좌와 전화번호는 변경 없습니다. 기존 주소로 보내셔도 9월 말까지 전달됩니다.\n\n최민수 팀장 / 02-2671-4405", cc=P["logistics"]["email"])

e = CH["V5"]; v = V["V5"]; n = e["new"]
mail("2026-07-28", addr("정하늘", v["contact"]["email"]), buyer("purchasing"), "[성원포장] 담당자 변경 안내",
     f"김서연 과장님, 성원포장 정하늘입니다.\n\n제가 8월부터 생산관리팀으로 이동하게 되어, 8월 3일부터 한빛푸드 담당은 {n['name']} {n['title']}가 맡습니다.\n"
     f"- 연락처: {n['phone']} / {n['email']}\n입금 계좌({v['bank']['bank']} {v['bank']['account']})는 그대로입니다.\n그동안 감사했습니다.\n\n정하늘 드림",
     cc=n["email"])

e = CH["V6"]; v = V["V6"]; n = e["new"]
p = pdf(OUT / "notices" / "V6_price_increase_notice_20260818.pdf", "단가 조정 안내 공문",
        ["문서번호: 그린팜-2026-081", "수신: 한빛푸드 주식회사 구매팀", "발신: 그린팜유통 주식회사", "시행일자: 2026-08-18", "",
         "올해 여름 폭우와 산지 출하량 감소로 일부 품목 단가를 아래와 같이 조정합니다.", "적용일: 2026년 9월 1일 납품분부터", "",
         "- 국산 대파 10kg: 18,500원 → 19,980원 (8% 인상)", "- 국산 양파 20kg: 27,000원 → 29,160원 (8% 인상)",
         "- 깐마늘(국산) 1kg: 11,800원 (변동 없음)", "", "입금 계좌는 변동 없습니다.", "", "그린팜유통 주식회사 대표이사 (직인)"])
mail("2026-08-18", addr("이도윤", v["contact"]["email"]), buyer("purchasing"), "[그린팜유통] 9월 납품분 단가 조정 공문",
     "김서연 과장님, 그린팜유통 이도윤입니다.\n\n지난주 통화로 말씀드린 단가 조정 건 공문 첨부드립니다.\n대파·양파 두 품목만 8% 조정되고, 깐마늘은 그대로입니다.\n\n이도윤 과장 드림", [p])

e = CH["V8"]; v = V["V8"]; n = e["new"]
p = pdf(OUT / "notices" / "V8_bank_change_letter_20261014.pdf", "LETTER OF CHANGE OF BENEFICIARY BANK",
        [f"Date: {e['date']}", f"To: {B['name_en']}", "", "Following the renewal of our trade finance facility, please remit all payments",
         "for invoices issued from 20 October 2026 to the account below.", "", f"Bank: {n['bank']}", f"Account No.: {n['account']}",
         f"SWIFT: {n['swift']}", f"Beneficiary: {v['bank']['beneficiary']}", "", "Signed: Tran Van Minh, Chief Financial Officer (company stamp)",
         f"For confirmation please call our head office: {v['contact']['phone']}"])
mail(e["date"], addr("Nguyen Thi Lan", v["contact"]["email"]), buyer("purchasing"), "Change of beneficiary bank - Saigon Pepper",
     "Dear Ms. Kim,\n\nPlease find attached the signed letter from our CFO about the change of our beneficiary bank from 20 October 2026.\n"
     "You are welcome to call our head office to confirm.\n\nBest regards,\nNguyen Thi Lan", [p], cc=P["finance"]["email"])

# ---------- 견적·발주·선적 (16건) ----------
for vid in ["V1", "V2", "V3", "V8", "V6", "V5", "V1", "V2"]:
    d = f"2026-{rnd.randint(1, 11):02d}-{rnd.randint(1, 26):02d}"; v = state(vid, d); ct = v["contact"]
    item, unit, price = rnd.choice(v["items"])
    if v["lang"] == "en":
        mail(d, addr(ct["name"], ct["email"]), buyer("purchasing"), f"Quotation - {item}",
             f"Dear Ms. Kim,\n\nAs requested, our price for {item} is {v['currency']} {money(price, v['currency'])} per {unit}, FOB.\n"
             f"Payment terms: {v['terms']}. Lead time about 3 weeks.\n\nBest regards,\n{ct['name']}\n{ct['title']}, {v['name']}")
    else:
        mail(d, addr(ct["name"], ct["email"]), buyer("purchasing"), f"[{v['name_ko']}] {item} 견적",
             f"김서연 과장님, {v['name_ko']} {ct['name']}입니다.\n요청하신 {item} 단가는 {unit}당 {money(price, v['currency'])}원(VAT 별도)입니다.\n결제조건: {v['terms']}\n\n{ct['name']} 드림")
for vid in ["V1", "V2", "V3", "V8", "V1", "V2", "V8", "V3"]:
    d = f"2026-{rnd.randint(1, 11):02d}-{rnd.randint(1, 26):02d}"; v = state(vid, d); ct = v["contact"]
    mail(d, addr(ct["name"], ct["email"]), buyer("purchasing"), f"Shipping advice - {v['name']}",
         f"Dear Ms. Kim,\n\nYour goods were loaded on vessel {rnd.choice(['SITC HAKATA', 'PANCON SUCCESS', 'DONGJIN VENUS', 'KMTC PUSAN'])} "
         f"V.{rnd.randint(2601, 2648)}, ETD {d}, ETA Incheon in {rnd.randint(3, 12)} days.\nB/L No. {vid}BL{rnd.randint(100000, 999999)}. Copy of B/L attached in our system.\n\n"
         f"Best regards,\n{ct['name']}", cc=P["logistics"]["email"])

# ---------- 관세사·내부 (나머지) ----------
v = V["V7"]
for d in ["2026-03-03", "2026-07-07"]:
    mail(d, addr("오세진", v["contact"]["email"]), buyer("logistics"), "[한결관세] 수입신고 수리 안내",
         f"한다은 주임님, 한결관세 오세진입니다.\n금번 수입신고가 수리되었습니다. 수수료 청구서는 별도 송부드리며 입금은 우리은행 {v['bank']['account']}(예금주 {v['bank']['beneficiary']})로 부탁드립니다.\n\n오세진 관세사")
mail("2026-04-02", buyer("finance"), "구매팀 <purchase@hanbitfoods.co.kr>", "[공지] 거래처 계좌 변경 처리 원칙",
     "구매·재무 공지입니다.\n\n최근 무역업계 이메일 해킹 사기가 늘어 다음 원칙을 다시 공유합니다.\n"
     "1. 계좌 변경은 서면 공문을 받은 뒤, 메일에 적힌 번호가 아닌 거래처 대장에 등록된 기존 전화번호로 확인합니다.\n"
     "2. 확인 내용은 단톡방과 거래처 대장 변경이력에 남깁니다.\n3. 확인 전에는 송금하지 않습니다.\n\n재무팀 박준호")

MAILS.sort(key=lambda x: x[0])
(OUT / "mail").mkdir(parents=True, exist_ok=True)
for i, (date, subj, m) in enumerate(MAILS, 1):
    (OUT / "mail" / f"{date}_{i:03d}.eml").write_bytes(bytes(m))

# ---------- 내부 단톡 (카카오톡 PC 내보내기 형식) ----------
WD = "월화수목금토일"
def kday(d):
    x = dt.date.fromisoformat(d); return f"--------------- {x.year}년 {x.month}월 {x.day}일 {WD[x.weekday()]}요일 ---------------"
CHAT = [
    ("2026-01-15", [("김서연", "오후 3:02", "금하농산 1월 인보이스 왔어요. 계좌 공상은행 그대로입니다"), ("박준호", "오후 3:10", "넵 대장이랑 대조했어요")]),
    ("2026-04-02", [("박준호", "오전 9:40", "계좌 변경 처리 원칙 메일로 공지했어요. 꼭 대장 등록 번호로 전화 확인 부탁드려요")]),
    ("2026-06-09", [("김서연", "오전 10:12", "금하농산 계좌 변경 공문 왔어요. 농업은행으로 바뀐대요"),
                    ("김서연", "오전 10:31", "대장에 있는 자오펑 실장 사무실 번호(+86-535-6620-1187)로 전화해서 본인 확인했습니다. 새 계좌 1532 0101 0400 8817 6 맞대요"),
                    ("박준호", "오전 10:35", "확인 감사합니다. 대장 변경이력에 반영할게요")]),
    ("2026-07-01", [("한다은", "오후 1:20", "대명물류 오늘부터 메일이 daemyung-logis.com 으로 와요. 지난달 안내 메일 받은 그거예요")]),
    ("2026-08-04", [("김서연", "오후 4:05", "성원포장 담당 정하늘 대리님 → 문지호 주임님으로 바뀌었어요. 계좌는 그대로")]),
    ("2026-08-12", [("김서연", "오전 11:50", "그린팜 이도윤 과장님이 9월부터 대파 양파 8% 올린대요. 폭우 때문이라고"),
                    ("박준호", "오전 11:58", "공문으로 받아 주세요. 깐마늘은요?"), ("김서연", "오후 12:03", "깐마늘은 그대로래요")]),
    ("2026-08-18", [("김서연", "오후 5:20", "그린팜 단가 조정 공문 받았습니다. 대파 19,980 / 양파 29,160 9월 납품분부터")]),
    ("2026-10-14", [("김서연", "오후 2:44", "사이공후추 계좌 바뀐다고 CFO 서명 공문 왔어요. BIDV로"),
                    ("박준호", "오후 2:50", "대장 번호로 확인 부탁해요"),
                    ("김서연", "오후 4:16", "호치민 본사 번호(+84-28-3822-5519)로 전화해서 란 씨랑 재무 담당 확인했어요. BIDV 1191 0000 772651 맞습니다"),
                    ("박준호", "오후 4:20", "오케이 대장은 월말에 한꺼번에 업데이트할게요")]),
    ("2026-11-20", [("박준호", "오전 9:15", "사이공후추 대장 업데이트 아직 못 했어요ㅠ 다음 주에 할게요")]),
]
lines = ["한빛푸드 구매·재무 님과 카카오톡 대화", "저장한 날짜 : 2026-12-09 22:41:07", ""]
for d, msgs in CHAT:
    lines.append(kday(d))
    lines += [f"[{who}] [{t}] {m}" for who, t, m in msgs]
(OUT / "chat").mkdir(parents=True, exist_ok=True)
(OUT / "chat" / "KakaoTalk_한빛푸드 구매·재무.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")

# ---------- 거래처 대장 (2026-09 기준, 사이공후추 변경 미반영) ----------
wb = openpyxl.Workbook(); ws = wb.active; ws.title = "거래처마스터"
ws.append(["거래처ID", "거래처명", "국가", "메일 도메인", "담당자", "담당자 메일", "등록 전화번호", "은행", "계좌번호", "SWIFT", "예금주", "결제조건", "최종수정"])
for vid in V:
    s = state(vid, "2026-09-30") if vid != "V8" else state(vid, "2026-09-30")
    ws.append([vid, s["name"], s["country"], s["domain"], s["contact"]["name"], s["contact"]["email"], V[vid]["contact"]["phone"],
               s["bank"]["bank"], s["bank"]["account"], s["bank"]["swift"], s["bank"]["beneficiary"], s["terms"], "2026-09-30"])
ws2 = wb.create_sheet("단가표")
ws2.append(["거래처ID", "품목", "단위", "단가", "통화", "적용일"])
for vid in V:
    for item, unit, price in V[vid]["items"]:
        ws2.append([vid, item, unit, price, V[vid]["currency"], "2025-12-01"])
for item, price in CH["V6"]["new"].items():
    ws2.append(["V6", item, "박스" if "대파" in item else "망", price, "KRW", "2026-09-01"])
ws3 = wb.create_sheet("변경이력")
ws3.append(["일자", "거래처ID", "항목", "변경 전", "변경 후", "확인 방법", "확인자"])
ws3.append(["2026-06-09", "V2", "계좌", f"{V['V2']['bank']['bank']} {V['V2']['bank']['account']}", f"{CH['V2']['new']['bank']} {CH['V2']['new']['account']}", "공문 접수 + 대장 등록번호로 전화 확인", "김서연"])
ws3.append(["2026-07-01", "V4", "메일 도메인", "daemyunglogis.co.kr", "daemyung-logis.com", "안내 메일(구 도메인 발신) + 전화 확인", "한다은"])
ws3.append(["2026-08-03", "V5", "담당자", "정하늘 haneul.jung@sungwonpack.co.kr", "문지호 jiho.moon@sungwonpack.co.kr", "전 담당자 메일 안내", "김서연"])
ws3.append(["2026-09-01", "V6", "단가", "대파 18,500 / 양파 27,000", "대파 19,980 / 양파 29,160", "공문 접수", "김서연"])
(OUT / "ledger").mkdir(parents=True, exist_ok=True)
wb.save(OUT / "ledger" / "거래처대장_2026-09.xlsx")

(Path(__file__).parent / "history_index.json").write_text(json.dumps(INVOICES, ensure_ascii=False, indent=1, default=str))
print("mails", len(MAILS), "invoices", len(INVOICES), "notices", len(list((OUT / "notices").glob("*.pdf"))))
