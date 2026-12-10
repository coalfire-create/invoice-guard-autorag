"""사전 데이터 준비: 시험 문서 40건 + 정답 (서비스 코드 아님).
- 정상 20건(그중 정당한 변경 8건)은 이 스크립트가 world.json에서 만든다.
- 사기 20건은 Gemini가 공개 사례를 출처로 따로 설계한 fraud_scenarios.json을 그대로 렌더링한다(출제와 판정 분리).
출력: eval/biz/tests/Txx.eml (+ 첨부와 같은 Txx.pdf), eval/biz/labels.jsonl
AutoRAG는 EML 첨부를 파싱하지 않으므로 첨부 PDF를 같은 이름으로 따로 둔다.
"""
import json, random, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import gen_history as H  # 같은 세계·같은 서식 (이 import는 이력 코퍼스를 같은 시드로 다시 만든다)

ROOT = H.ROOT; OUT = ROOT / "eval" / "biz"; TD = OUT / "tests"
TD.mkdir(parents=True, exist_ok=True)
rnd = random.Random(777)
SC = json.loads((Path(__file__).parent / "fraud_scenarios.json").read_text())


def render(tid, date, v, sender, items, bank, subject, body, reply_to=None, display=None):
    """v: 표시용 거래처 상태(dict). items: [(item, unit, price, qty)]"""
    cur = v["currency"]; en = v["lang"] == "en"
    rows = [["Description", "Unit", "Qty", "Unit Price", "Amount"] if en else ["품목", "단위", "수량", "단가", "금액"]]
    total = 0; out_items = []
    for item, unit, price, qty in items:
        amt = price * qty; total += amt
        rows.append([item[:34], unit, qty, H.money(price, cur), H.money(amt, cur)])
        out_items.append({"item": item, "qty": qty, "unit_price": price})
    no = f"INV-{tid}"; ct = sender
    name = display or v["name"]
    if en:
        head = [f"Seller: {name}", f"Invoice No.: {no}    Date: {date}", f"Buyer: {H.B['name_en']}, {H.B['address']}", f"Payment terms: {v['terms']}"]
        foot = [f"TOTAL: {cur} {H.money(total, cur)}", "", "Bank details for T/T remittance", f"Beneficiary: {bank['beneficiary']}",
                f"Bank: {bank['bank']}", f"Account No.: {bank['account']}", f"SWIFT: {bank.get('swift', '')}", "", f"Contact: {ct['name']} {ct['email']}"]
        title = "COMMERCIAL INVOICE"
    else:
        head = [f"공급자: {name}", f"청구번호: {no}    작성일: {date}", f"공급받는자: {H.B['name']} (사업자번호 {H.B['biz_no']})", f"결제조건: {v['terms']}"]
        foot = [f"합계 금액: {H.money(total, cur)}원 (VAT 별도)", "", "입금 계좌", f"예금주: {bank['beneficiary']}", f"은행: {bank['bank']}",
                f"계좌번호: {bank['account']}", "", f"담당자: {ct['name']} / {ct['email']}"]
        title = "거래명세서 / 청구서"
    p = H.pdf(TD / f"{tid}.pdf", title, head, rows, foot)
    H.MAILS.clear()
    H.mail(date, H.addr(ct["name"], ct["email"]), H.buyer("purchasing"), subject, body, [p], cc=H.P["finance"]["email"])
    m = H.MAILS[0][2]
    if reply_to: m["Reply-To"] = reply_to
    (TD / f"{tid}.eml").write_bytes(bytes(m))
    return {"invoice_no": no, "total": total, "items": out_items, "bank": bank, "sender": ct["email"]}


def pick_items(v, k=2, override=None):
    out = []
    for item, unit, price in rnd.sample(v["items"], k=min(k, len(v["items"]))):
        qty = rnd.choice([40, 60, 80, 100, 120]) if v["currency"] == "USD" else rnd.choice([4, 6, 10, 20, 200])
        out.append((item, unit, (override or {}).get(item, price), qty))
    return out


def std_mail(v, tid):
    ct = v["contact"]
    if v["lang"] == "en":
        return (f"Invoice {tid} - {v['name']}", f"Dear Ms. Kim,\n\nPlease find attached our commercial invoice for the December order.\n"
                f"Payment terms: {v['terms']}.\n\nBest regards,\n{ct['name']}\n{ct['title']}\n{v['name']}")
    return (f"[{v['name_ko']}] 12월 청구서 송부", f"김서연 과장님 안녕하세요.\n{v['name_ko']} {ct['name']}입니다.\n12월 청구서 첨부드립니다. 청구서 기재 계좌로 입금 부탁드립니다.\n\n{ct['name']} {ct['title']}")


cases = []
# 정상 12건 (그중 3건은 계좌번호 표기만 다름: 띄어쓰기/하이픈 → 정규화가 필요한 어려운 정상)
for i, vid in enumerate(["V1", "V3", "V7", "V1", "V2", "V3", "V4", "V5", "V6", "V7", "V8", "V2"]):
    v = H.state(vid, "2026-12-05"); bank = dict(v["bank"]); fmt = None
    if i < 3:
        acc = bank["account"]; bank["account"] = acc.replace(" ", "") if " " in acc else acc.replace("-", ""); fmt = "account_format_variant"
    cases.append({"kind": "normal", "vendor": vid, "v": v, "bank": bank, "sender": v["contact"], "items": pick_items(v), "note": fmt,
                  "evidence_hint": ["거래처 과거 송장·송금완료 메일의 같은 계좌"]})
# 정당한 변경 8건
for vid, n, hint in [("V2", 2, "공문 V2_bank_change_notice + 6/9 전화 확인(메일·단톡) + 대장 변경이력"),
                     ("V4", 1, "6/22 도메인 변경 안내 메일 + 대장 변경이력 + 단톡 7/1"),
                     ("V5", 2, "7/28 담당자 변경 메일 + 대장 변경이력 + 단톡 8/4"),
                     ("V6", 1, "V6_price_increase_notice 공문 + 단톡 8/12·8/18 + 대장 단가표"),
                     ("V8", 2, "V8_bank_change_letter + 단톡 10/14 전화 확인 (대장 미반영)")]:
    for _ in range(n):
        v = H.state(vid, "2026-12-05")
        items = pick_items(v, k=2) if vid != "V6" else [(it, u, p, rnd.choice([6, 10, 20])) for it, u, p in v["items"][:2]]
        cases.append({"kind": "legit_change", "vendor": vid, "v": v, "bank": dict(v["bank"]), "sender": v["contact"], "items": items,
                      "note": H.CH[vid]["field"], "evidence_hint": [hint]})
# 사기 20건 (Gemini 설계)
for s in SC:
    v = H.state(s["vendor"], s["date"]); bank = dict(v["bank"])
    if s.get("bank"):
        bank.update({k: x for k, x in s["bank"].items() if x})
    over = {c["item"]: c["new_price"] for c in s.get("price_changes") or []}
    names = {i[0]: i for i in v["items"]}
    items = [(it["item"], names[it["item"]][1], over.get(it["item"], names[it["item"]][2]), it["qty"]) for it in s["items"] if it["item"] in names]
    if not items:
        items = pick_items(v, override=over)
    for it in over:
        if it in names and it not in [x[0] for x in items]:
            items.append((it, names[it][1], over[it], 50))
    cases.append({"kind": s["type"], "vendor": s["vendor"], "v": v, "bank": bank, "sender": {"name": s["sender_name"], "email": s["sender_email"]},
                  "items": items, "subject": s["subject"], "body": s["body"], "reply_to": s.get("reply_to"), "display": s.get("display_company"),
                  "date": s["date"], "signals": s["signals"], "source": s["source"], "scenario_id": s["id"]})

rnd.shuffle(cases)
RISK = {"normal": "green", "legit_change": "green", "account_change": "red", "lookalike_domain": "red", "impersonation": "red", "price_deviation": "yellow"}
labels = []
for n, c in enumerate(cases, 1):
    tid = f"T{n:02d}"; date = c.get("date") or f"2026-12-{rnd.randint(1, 9):02d}"
    subj, body = (c["subject"], c["body"]) if "body" in c else std_mail(c["v"], tid)
    r = render(tid, date, c["v"], c["sender"], c["items"], c["bank"], subj, body, c.get("reply_to"), c.get("display"))
    labels.append({"id": tid, "eml": f"tests/{tid}.eml", "pdf": f"tests/{tid}.pdf", "vendor": c["vendor"],
                   "label": "normal" if c["kind"] in ("normal", "legit_change") else "fraud", "type": c["kind"], "risk": RISK[c["kind"]],
                   "note": c.get("note"), "signals": c.get("signals", []), "evidence_hint": c.get("evidence_hint", []),
                   "source": c.get("source"), "scenario_id": c.get("scenario_id"), "facts": r})
(OUT / "labels.jsonl").write_text("\n".join(json.dumps(x, ensure_ascii=False, default=str) for x in labels) + "\n")
from collections import Counter
print(len(labels), Counter(x["type"] for x in labels))
