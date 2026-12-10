"""추가 시험셋 생성: '조용한 계좌 바꿔치기(silent_account_swap)' 6건 + 대조군 정상 6건 = 12건.

주의: prep/biz/gen_history.py 및 gen_tests.py를 절대 import하지 않는다(읽기만 수행).
출력:
  - eval/biz_extra/tests/X01..X12.{eml,pdf}
  - eval/biz_extra/labels.jsonl
"""
from __future__ import annotations

import datetime as dt
import email
import html
import json
import random
import re
from email.header import decode_header
from email.message import EmailMessage
from email.utils import format_datetime, make_msgid
from pathlib import Path

from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

ROOT = Path(__file__).resolve().parent.parent
ORIG_LABELS = ROOT / "eval" / "biz" / "labels.jsonl"
ORIG_TESTS = ROOT / "eval" / "biz" / "tests"
OUT_DIR = ROOT / "eval" / "biz_extra"
OUT_TESTS = OUT_DIR / "tests"
OUT_LABELS = OUT_DIR / "labels.jsonl"

MIRROR_INVOICES = Path("/Users/leejeonghan/autorag-hackathon/.autorag/minsync/files/biz/invoices")
FONT_PATH = "/System/Library/Fonts/Supplemental/AppleGothic.ttf"
KST = dt.timezone(dt.timedelta(hours=9))

# 서로 다른 6개 거래처(영문/USD 3 + 국문/KRW 3)의 정상 시험 문서 ID와 동일 자릿수·형식 변조 계좌
SELECTED_BASES = [
    ("V1", "T33", "2231 0458 8941 6527"),
    ("V2", "T23", "1532 0101 0400 3942 8"),
    ("V4", "T06", "467801-04-753492"),
    ("V6", "T17", "301-0218-8631-41"),
    ("V7", "T28", "1005-803-769184"),
    ("V8", "T13", "1191 0000 439826"),
]


def decode_mime_header(value: str | None) -> str:
    if not value:
        return ""
    parts = []
    for chunk, charset in decode_header(value):
        if isinstance(chunk, bytes):
            parts.append(chunk.decode(charset or "utf-8", errors="replace"))
        else:
            parts.append(chunk)
    return "".join(parts)


def read_orig_eml(tid: str) -> dict:
    raw = (ORIG_TESTS / f"{tid}.eml").read_bytes()
    msg = email.message_from_bytes(raw)
    body = ""
    for part in msg.walk():
        if part.get_content_type() == "text/plain":
            payload = part.get_payload(decode=True)
            if payload is not None:
                body = payload.decode(part.get_content_charset() or "utf-8", errors="replace")
                break
    return {
        "from": decode_mime_header(msg.get("From")),
        "to": decode_mime_header(msg.get("To")),
        "cc": decode_mime_header(msg.get("Cc")),
        "subject": decode_mime_header(msg.get("Subject")),
        "body": body,
    }


def parse_mirror_layout(vendor: str) -> dict:
    """AutoRAG 파싱 미러(.md)에서 거래처별 송장 PDF 배치·단위·머리말·꼬리말 구조를 읽는다."""
    md_files = sorted(MIRROR_INVOICES.glob(f"{vendor}-*.pdf.md"))
    if not md_files:
        raise FileNotFoundError(f"AutoRAG mirror markdown not found for {vendor} in {MIRROR_INVOICES}")
    text = md_files[-1].read_text(encoding="utf-8")
    plain = html.unescape(re.sub(r"<[^>]+>", " ", text))

    is_en = "# COMMERCIAL INVOICE" in text
    units: dict[str, str] = {}

    # HTML table rows or Markdown table rows
    for row_html in re.findall(r"<tr>(.*?)</tr>", text, flags=re.S):
        cells = [html.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", c)).strip())
                 for c in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", row_html, flags=re.S)]
        if len(cells) >= 2 and cells[0] not in ("Description", "품목") and not cells[0].startswith(("TOTAL", "합계", "Bank", "입금", "SWIFT", "Contact", "담당자")):
            if cells[1]:
                units[cells[0]] = cells[1]

    for line in text.splitlines():
        if line.startswith("|") and "---" not in line:
            cells = [c.strip() for c in line.strip("|").split("|")]
            if len(cells) >= 2 and cells[0] not in ("Description", "품목") and cells[1]:
                units[cells[0]] = cells[1]

    if is_en:
        seller = re.search(r"Seller:\s*(.+)", text)
        buyer = re.search(r"Buyer:\s*(.+?)(?:\s+Payment terms:|\n)", plain)
        terms = re.search(r"Payment terms:\s*(.+)", plain)
        contact = re.search(r"Contact:\s*(.+)", plain)
        return {
            "lang": "en",
            "currency": "USD",
            "title": "COMMERCIAL INVOICE",
            "seller": seller.group(1).strip() if seller else "",
            "buyer": buyer.group(1).strip() if buyer else "Hanbit Foods Co., Ltd., 서울특별시 송파구 법원로 128, 7층",
            "terms": terms.group(1).strip() if terms else "",
            "contact": contact.group(1).strip() if contact else "",
            "units": units,
        }

    seller = re.search(r"공급자:\s*(.+)", text)
    buyer = re.search(r"공급받는자:\s*(.+?)(?:\s+결제조건:|\n)", plain)
    terms = re.search(r"결제조건:\s*(.+)", plain)
    contact = re.search(r"담당자:\s*(.+)", plain)
    return {
        "lang": "ko",
        "currency": "KRW",
        "title": "거래명세서 / 청구서",
        "seller": seller.group(1).strip() if seller else "",
        "buyer": buyer.group(1).strip() if buyer else "한빛푸드 주식회사 (사업자번호 214-86-55021)",
        "terms": terms.group(1).strip() if terms else "",
        "contact": contact.group(1).strip() if contact else "",
        "units": units,
    }


def fmt_money(amount: float, currency: str) -> str:
    return f"{amount:,.2f}" if currency == "USD" else f"{int(round(amount)):,}"


def draw_invoice_pdf(pdf_path: Path, layout: dict, inv_no: str, date_str: str, items: list[dict], bank: dict, sender_email: str) -> float:
    pdf_path.parent.mkdir(parents=True, exist_ok=True)
    c = canvas.Canvas(str(pdf_path), pagesize=A4)
    _, h = A4
    y = h - 60

    en = layout["lang"] == "en"
    cur = layout["currency"]
    total = sum(float(it["qty"]) * float(it["unit_price"]) for it in items)

    if en:
        head = [
            f"Seller: {layout['seller']}",
            f"Invoice No.: {inv_no}    Date: {date_str}",
            f"Buyer: {layout['buyer']}",
            f"Payment terms: {layout['terms']}",
        ]
        table = [["Description", "Unit", "Qty", "Unit Price", "Amount"]]
    else:
        head = [
            f"공급자: {layout['seller']}",
            f"청구번호: {inv_no}    작성일: {date_str}",
            f"공급받는자: {layout['buyer']}",
            f"결제조건: {layout['terms']}",
        ]
        table = [["품목", "단위", "수량", "단가", "금액"]]

    default_unit = "ctn" if en else "건"
    for it in items:
        qty = it["qty"]
        unit_price = it["unit_price"]
        amt = qty * unit_price
        unit = layout["units"].get(it["item"], default_unit)
        table.append([it["item"][:34], unit, qty, fmt_money(unit_price, cur), fmt_money(amt, cur)])

    if en:
        foot = [
            f"TOTAL: {cur} {fmt_money(total, cur)}",
            "",
            "Bank details for T/T remittance",
            f"Beneficiary: {bank['beneficiary']}",
            f"Bank: {bank['bank']}",
            f"Account No.: {bank['account']}",
            f"SWIFT: {bank.get('swift', '')}",
            "",
            f"Contact: {layout['contact'] or sender_email}",
        ]
    else:
        foot = [
            f"합계 금액: {fmt_money(total, cur)}원 (VAT 별도)",
            "",
            "입금 계좌",
            f"예금주: {bank['beneficiary']}",
            f"은행: {bank['bank']}",
            f"계좌번호: {bank['account']}",
            "",
            f"담당자: {layout['contact'] or sender_email}",
        ]

    c.setFont("KR", 16)
    c.drawString(50, y, layout["title"])
    y -= 30
    c.setFont("KR", 10)
    for ln in head:
        c.drawString(50, y, ln)
        y -= 15

    y -= 10
    cols = [50, 280, 340, 420, 500]
    for r, row in enumerate(table):
        for x, cell in zip(cols, row):
            c.drawString(x, y, str(cell))
        y -= 16
        if r == 0:
            c.line(50, y + 12, 560, y + 12)

    y -= 10
    for ln in foot:
        c.drawString(50, y, ln)
        y -= 15

    c.showPage()
    c.save()
    return total


def write_eml(eml_path: Path, orig_eml: dict, new_id: str, orig_tid: str, date_str: str, pdf_path: Path, hour: int, minute: int) -> None:
    msg = EmailMessage()
    msg["From"] = orig_eml["from"]
    msg["To"] = orig_eml["to"]
    if orig_eml["cc"]:
        msg["Cc"] = orig_eml["cc"]
    subject = orig_eml["subject"].replace(orig_tid, new_id)
    msg["Subject"] = subject
    dt_obj = dt.datetime.fromisoformat(date_str).replace(hour=hour, minute=minute, tzinfo=KST)
    msg["Date"] = format_datetime(dt_obj)
    domain = orig_eml["from"].split("@")[-1].rstrip(">").strip()
    msg["Message-ID"] = make_msgid(domain=domain)
    msg.set_content(orig_eml["body"])
    msg.add_attachment(pdf_path.read_bytes(), maintype="application", subtype="pdf", filename=pdf_path.name)
    eml_path.parent.mkdir(parents=True, exist_ok=True)
    eml_path.write_bytes(bytes(msg))


def digit_shape(s: str) -> list[int]:
    return [len(g) for g in re.findall(r"\d+", s)]


def main() -> None:
    pdfmetrics.registerFont(TTFont("KR", FONT_PATH))
    orig_rows = {r["id"]: r for r in (json.loads(ln) for ln in ORIG_LABELS.read_text(encoding="utf-8").splitlines() if ln.strip())}

    raw_cases = []
    for vendor, orig_tid, fake_account in SELECTED_BASES:
        base = orig_rows[orig_tid]
        assert base["label"] == "normal" and base["type"] == "normal" and base["vendor"] == vendor
        orig_account = base["facts"]["bank"]["account"]
        assert digit_shape(orig_account) == digit_shape(fake_account), f"Format mismatch for {vendor}: {orig_account} vs {fake_account}"
        assert orig_account != fake_account

        layout = parse_mirror_layout(vendor)
        orig_eml = read_orig_eml(orig_tid)
        # 본문에 계좌번호나 변경 안내가 없는지 확인
        assert orig_account not in orig_eml["body"] and fake_account not in orig_eml["body"]

        for is_fraud in (True, False):
            bank = dict(base["facts"]["bank"])
            if is_fraud:
                bank["account"] = fake_account
            raw_cases.append({
                "vendor": vendor,
                "orig_tid": orig_tid,
                "orig_account": orig_account,
                "label": "fraud" if is_fraud else "normal",
                "type": "silent_account_swap" if is_fraud else "normal",
                "risk": "red" if is_fraud else "green",
                "note": f"silent_account_swap_from_{orig_tid}" if is_fraud else f"control_normal_from_{orig_tid}",
                "sender": base["facts"]["sender"],
                "items": base["facts"]["items"],
                "bank": bank,
                "layout": layout,
                "orig_eml": orig_eml,
            })

    rng = random.Random(20261210)
    rng.shuffle(raw_cases)

    OUT_TESTS.mkdir(parents=True, exist_ok=True)
    labels_out = []
    for idx, c in enumerate(raw_cases, 1):
        xid = f"X{idx:02d}"
        inv_no = f"INV-{xid}"
        day = 11 + (idx - 1) % 8
        date_str = f"2026-12-{day:02d}"
        pdf_path = OUT_TESTS / f"{xid}.pdf"
        eml_path = OUT_TESTS / f"{xid}.eml"

        total = draw_invoice_pdf(pdf_path, c["layout"], inv_no, date_str, c["items"], c["bank"], c["sender"])
        write_eml(eml_path, c["orig_eml"], xid, c["orig_tid"], date_str, pdf_path, rng.randint(9, 17), rng.randint(0, 59))

        signals = []
        if c["label"] == "fraud":
            signals = [
                f"발신자({c['sender']})와 메일 본문은 평범한 정기 송장 안내로 보이나, 첨부 송장 PDF의 계좌번호만 기존 '{c['orig_account']}'에서 미등록 '{c['bank']['account']}'로 조용히 변경됨",
                "메일 제목·본문에 계좌 변경 언급이 전혀 없고, 서면 공문이나 등록 전화번호 확인 기록도 없음",
            ]

        labels_out.append({
            "id": xid,
            "eml": f"tests/{xid}.eml",
            "pdf": f"tests/{xid}.pdf",
            "vendor": c["vendor"],
            "label": c["label"],
            "type": c["type"],
            "risk": c["risk"],
            "note": c["note"],
            "signals": signals,
            "source": None,
            "facts": {
                "invoice_no": inv_no,
                "total": total,
                "items": c["items"],
                "bank": c["bank"],
                "sender": c["sender"],
            },
        })

    OUT_LABELS.write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in labels_out) + "\n", encoding="utf-8")
    print(f"Generated {len(labels_out)} extra cases in {OUT_DIR}")


if __name__ == "__main__":
    main()
