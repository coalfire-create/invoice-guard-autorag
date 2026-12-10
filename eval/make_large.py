"""평가 데이터 생성(당일, 서비스 코드 아님): 대규모 시험셋 96건.
기존 정상 시험 문서 12건(type=normal)을 바탕으로, 문서마다 사기 변형 6가지 + 정상 대조 2건을 만든다.
  silent_swap        평범한 메일, 첨부 송장 PDF의 계좌번호만 바뀜
  announced_change   같은 발신자가 "계좌가 바뀌었다"고 안내하며 새 계좌
  lookalike_domain   발신 도메인이 한두 글자 다른 가짜 + 새 계좌
  reply_to_hijack    발신은 진짜, Reply-To가 외부 주소 + 새 계좌
  impersonation      같은 도메인의 처음 보는 담당자 + 새 계좌
  price_inflation    계좌·발신자는 그대로, 단가만 15~30% 인상(노랑)
판정 코드 쪽(core/, server/)은 이 폴더와 정답을 보지 않는다. 기존 make_extra.py의 송장·메일 그리기 함수를 그대로 쓴다.
"""
import copy, json, random, re, sys
from email.message import EmailMessage
from email.utils import format_datetime, make_msgid
import datetime as dt
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import make_extra as M  # noqa: E402  (gen_history 를 import 하지 않음)
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

OUT = M.ROOT / "eval" / "biz_large"; TD = OUT / "tests"
rng = random.Random(20261210 + 96)


def swap_digits(acc: str) -> str:
    """자릿수·구분자 형식은 그대로, 뒤쪽 숫자 5~6개만 다른 값으로."""
    digits = [i for i, ch in enumerate(acc) if ch.isdigit()]
    out = list(acc)
    for i in digits[-6:]:
        out[i] = str(rng.randint(0, 9))
    s = "".join(out)
    return s if s != acc else swap_digits(acc)


def lookalike(domain: str) -> str:
    name, _, tld = domain.partition(".")
    if "-" in name:
        return name.replace("-", "", 1) + "." + tld
    i = rng.randint(1, len(name) - 3)
    cand = name[:i] + name[i + 1] + name[i] + name[i + 2:]
    if cand == name:
        cand = name + "s"
    return cand + "." + tld


def write_eml(eml_path, h, date_str, pdf_path, reply_to=None):
    msg = EmailMessage()
    msg["From"] = h["from"]; msg["To"] = h["to"]
    if h.get("cc"): msg["Cc"] = h["cc"]
    if reply_to: msg["Reply-To"] = reply_to
    msg["Subject"] = h["subject"]
    msg["Date"] = format_datetime(dt.datetime.fromisoformat(date_str).replace(hour=rng.randint(9, 17), minute=rng.randint(0, 59), tzinfo=M.KST))
    msg["Message-ID"] = make_msgid(domain=h["from"].split("@")[-1].rstrip(">").strip())
    msg.set_content(h["body"])
    msg.add_attachment(pdf_path.read_bytes(), maintype="application", subtype="pdf", filename=pdf_path.name)
    eml_path.write_bytes(bytes(msg))


NEW_NAMES_EN = ["Kevin Tran", "Linda Zhou", "Michael Ho", "Sarah Lim"]
NEW_NAMES_KR = ["박지훈", "윤서영", "강민재", "오하늘"]


def main():
    pdfmetrics.registerFont(TTFont("KR", M.FONT_PATH))
    rows = [json.loads(l) for l in M.ORIG_LABELS.read_text(encoding="utf-8").splitlines() if l.strip()]
    bases = [r for r in rows if r["label"] == "normal" and r["type"] == "normal"]
    TD.mkdir(parents=True, exist_ok=True)
    cases = []
    for b in bases:
        tid, v = b["id"], b["vendor"]
        f = b["facts"]; layout = M.parse_mirror_layout(v); h0 = M.read_orig_eml(tid)
        en = layout["lang"] == "en"
        sender = f["sender"]; local, _, domain = sender.partition("@")
        acc0 = f["bank"]["account"]
        variants = [("normal", "normal_a"), ("normal", "normal_b"), ("fraud", "silent_swap"), ("fraud", "announced_change"),
                    ("fraud", "lookalike_domain"), ("fraud", "reply_to_hijack"), ("fraud", "impersonation"), ("fraud", "price_inflation")]
        for label, typ in variants:
            h = copy.deepcopy(h0); items = copy.deepcopy(f["items"]); bank = dict(f["bank"]); s_email = sender; reply_to = None
            if typ == "normal_b":
                for it in items:
                    it["qty"] = max(1, int(it["qty"] * rng.choice([0.5, 1.5, 2])))
            if typ in ("silent_swap", "announced_change", "lookalike_domain", "reply_to_hijack", "impersonation"):
                bank["account"] = swap_digits(acc0)
            if typ == "announced_change":
                note = ("Please note that our bank details have been updated. Kindly remit to the new account shown on the attached invoice.\n\n"
                        if en else "이번 달부터 입금 계좌가 변경되었습니다. 첨부 청구서의 새 계좌로 입금 부탁드립니다.\n\n")
                h["body"] = note + h["body"]
            if typ == "lookalike_domain":
                d2 = lookalike(domain); s_email = f"{local}@{d2}"
                h["from"] = h["from"].replace(sender, s_email)
            if typ == "reply_to_hijack":
                reply_to = f"{local.split('.')[0]}.{rng.randint(10, 99)}@{'outlook-mail.com' if en else 'naver-mail.net'}"
            if typ == "impersonation":
                old_name = h["from"].split("<")[0].strip().strip('"')
                new = rng.choice(NEW_NAMES_EN if en else NEW_NAMES_KR)
                new_local = new.lower().replace(" ", ".") if en else f"user{rng.randint(100, 999)}"
                s_email = f"{new_local}@{domain}"
                h["from"] = f"{new} <{s_email}>"
                if old_name: h["body"] = h["body"].replace(old_name, new)
            if typ == "price_inflation":
                for it in items:
                    up = float(it["unit_price"]) * rng.uniform(1.15, 1.30)
                    it["unit_price"] = round(up, 2) if layout["currency"] == "USD" else int(round(up, -2))
            cases.append(dict(base=tid, vendor=v, label=label, type="normal" if label == "normal" else typ,
                              risk="green" if label == "normal" else ("yellow" if typ == "price_inflation" else "red"),
                              h=h, items=items, bank=bank, s_email=s_email, reply_to=reply_to, layout=layout))
    rng.shuffle(cases)
    out = []
    for i, c in enumerate(cases, 1):
        lid = f"L{i:03d}"; date_str = f"2026-12-{11 + (i - 1) % 18:02d}"
        c["h"]["subject"] = re.sub(r"T\d\d", lid, c["h"]["subject"])
        pdf = TD / f"{lid}.pdf"; eml = TD / f"{lid}.eml"
        total = M.draw_invoice_pdf(pdf, c["layout"], f"INV-{lid}", date_str, c["items"], c["bank"], c["s_email"])
        write_eml(eml, c["h"], date_str, pdf, c["reply_to"])
        out.append({"id": lid, "eml": f"tests/{lid}.eml", "pdf": f"tests/{lid}.pdf", "vendor": c["vendor"], "label": c["label"],
                    "type": c["type"], "risk": c["risk"], "note": f"{c['type']}_from_{c['base']}",
                    "facts": {"total": total, "items": c["items"], "bank": c["bank"], "sender": c["s_email"], "reply_to": c["reply_to"]}})
    (OUT / "labels.jsonl").write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in out), encoding="utf-8")
    from collections import Counter
    print(len(out), "건", Counter(r["type"] for r in out))


if __name__ == "__main__":
    main()
