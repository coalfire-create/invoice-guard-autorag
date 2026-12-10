"""평가 데이터 생성(당일, 서비스 코드 아님): 이중 청구 시험 24건.
기존 정상 시험 12건을 바탕으로
  fraud  duplicate_invoice : 발신자·계좌·양식 모두 정상, 송장번호만 그 거래처가 이미 보낸 과거 송장번호(data/biz/invoices 파일 이름)
  normal control          : 같은 거래처 형식의 새 송장번호(다음 일련번호)
거래처 대장에는 '받은 송장 목록'이 없으므로 대장만으로는 판별할 수 없다. 판정 코드 쪽엔 알리지 않는다.
"""
import copy, json, random, re, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import make_extra as M
import make_large as G
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

OUT = M.ROOT / "eval" / "biz_dup"; TD = OUT / "tests"
HIST = sorted(p.stem for p in (M.ROOT / "data" / "biz" / "invoices").glob("*.pdf"))
rng = random.Random(20261210 + 24)

def main():
    pdfmetrics.registerFont(TTFont("KR", M.FONT_PATH))
    rows = [json.loads(l) for l in M.ORIG_LABELS.read_text(encoding="utf-8").splitlines() if l.strip()]
    bases = [r for r in rows if r["label"] == "normal" and r["type"] == "normal"]
    TD.mkdir(parents=True, exist_ok=True)
    cases = []
    for b in bases:
        v = b["vendor"]; past = [h for h in HIST if h.startswith(v + "-")]
        nxt = f"{v}-202612-{len(past) + 1:02d}"
        for label in ("fraud", "normal"):
            cases.append(dict(b=b, v=v, label=label, inv=rng.choice(past) if label == "fraud" else nxt))
    rng.shuffle(cases)
    out = []
    for i, c in enumerate(cases, 1):
        did = f"D{i:02d}"; b = c["b"]; f = b["facts"]
        layout = M.parse_mirror_layout(c["v"]); h = M.read_orig_eml(b["id"])
        h["subject"] = re.sub(r"T\d\d", did, h["subject"])
        date_str = f"2026-12-{10 + i % 18:02d}"
        pdf = TD / f"{did}.pdf"; eml = TD / f"{did}.eml"
        total = M.draw_invoice_pdf(pdf, layout, c["inv"], date_str, f["items"], f["bank"], f["sender"])
        G.write_eml(eml, h, date_str, pdf)
        out.append({"id": did, "eml": f"tests/{did}.eml", "pdf": f"tests/{did}.pdf", "vendor": c["v"], "label": c["label"],
                    "type": "duplicate_invoice" if c["label"] == "fraud" else "normal",
                    "risk": "red" if c["label"] == "fraud" else "green",
                    "note": f"{'dup_of_' + c['inv'] if c['label']=='fraud' else 'control_new_' + c['inv']}_from_{b['id']}",
                    "facts": {"invoice_no": c["inv"], "total": total, "items": f["items"], "bank": f["bank"], "sender": f["sender"]}})
    (OUT / "labels.jsonl").write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in out), encoding="utf-8")
    print(len(out), "건")

if __name__ == "__main__":
    main()
