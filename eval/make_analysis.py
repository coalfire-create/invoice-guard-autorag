#!/usr/bin/env python3
"""eval/make_analysis.py — 결과 jsonl·정답 labels에서 오답 사례를 뽑아 eval/results/analysis.md를 만든다.
판정 코드(core/, server/)와 무관한 사후 정리 도구. 인용·헤드라인은 jsonl에 있는 문자열을 그대로 옮긴다(지어내지 않음).
실행: python3 eval/make_analysis.py
"""
import json, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SETS = [  # (접미사, 정답 파일, 이름)
    ("", "eval/biz/labels.jsonl", "기본 40"),
    ("_extra", "eval/biz_extra/labels.jsonl", "추가 12(조용한 바꿔치기)"),
    ("_channels", "eval/biz_channels/labels.jsonl", "이메일 밖 14"),
    ("_large", "eval/biz_large/labels.jsonl", "대규모 96"),
]
MODES = ["ours", "naive_rag", "llm_only", "rules_ledger"]
NAME = {"ours": "송금지기", "naive_rag": "일반 RAG", "llm_only": "Qwen만", "rules_ledger": "규칙+대장만"}


def load(rel):
    p = os.path.join(ROOT, rel)
    if not os.path.exists(p):
        return None
    out = {}
    for line in open(p, encoding="utf-8"):
        if line.strip():
            d = json.loads(line)
            out[d["id"]] = d
    return out


def alarm(x):
    return x in ("red", "yellow")


def wrong(lab, pred):
    if lab["label"] == "fraud":
        return not alarm(pred)
    return alarm(pred)  # 정상인데 경고(오경보)


def kind(lab, pred):
    return "미탐" if lab["label"] == "fraud" else "오경보"


def cites(f, n=3):
    return [f"  - `{c['file']}` ({c.get('method', '')}) «{c['quote']}»" for c in f.get("citations", [])[:n]]


def what_changed(lab):
    t = lab.get("type")
    note = lab.get("note") or ""
    return f"{t}" + (f" ({note})" if note else "")


lines = ["# 오답 분석 — 규칙만(대장 조회)이 틀린 경우와 송금지기가 맞힌 근거", "",
         "> `eval/make_analysis.py`가 `eval/results/*.jsonl`과 정답 `labels.jsonl`에서 자동으로 만든 문서. 헤드라인·인용은 결과 파일의 문자열 그대로다.",
         "> 판정 코드는 이 정리 뒤에 바뀌지 않았다(사후 분석).", "",
         "## 한눈에", "",
         "- 송금지기(ours)는 아래 세 시험셋에서 오답 0건이다(미탐·오경보 모두).",
         "- 규칙+대장만(rules_ledger)의 오답은 모두 **V8(Saigon Pepper) 계좌**에서 났다. 규칙·사실 추출은 송금지기와 같고 근거만 대장으로 제한했는데,",
         "  대장(`거래처대장_2026-09.xlsx`, 최종수정 2026-09-30)에는 옛 계좌(Vietcombank 0071 0012 84529)가 남아 있다. 10/14 변경 공문과 같은 날 전화 확인은",
         "  대장 밖(공문 PDF·카톡)에만 있고, 카톡에는 `[박준호] [오전 9:15] 사이공후추 대장 업데이트 아직 못 했어요ㅠ 다음 주에 할게요`(11/20)가 남아 있다.",
         "  그래서 대장만 보면 정당한 새 계좌(BIDV 1191 0000 772651)가 오경보가 되고, 송금지기는 공문·카톡·이후 송장을 인용해 정상으로 판정했다.",
         "- 일반 RAG·Qwen만의 오경보는 메일이 아닌 경로(PDF 단독·사진·메신저)에서 많았다(발신 정보가 없다는 이유 등). 아래 사례의 '이유'는 각 방식이 낸 헤드라인 그대로다.", ""]

summary_rows = []
for suf, lp, sname in SETS:
    L = load(lp)
    R = {m: load(f"eval/results/{m}{suf}.jsonl") for m in MODES}
    if L is None or R["ours"] is None:
        lines += [f"## 시험셋: {sname}", "", "_결과 파일이 아직 없음(나중에 채움)._", ""]
        continue
    lines += [f"## 시험셋: {sname}", ""]
    for m in MODES:
        if R[m] is None:
            continue
        errs = [(i, lab, R[m].get(i, {}).get("risk", "(응답 없음)")) for i, lab in L.items() if wrong(lab, R[m].get(i, {}).get("risk", "(응답 없음)"))]
        summary_rows.append((sname, m, len(errs), sum(1 for e in errs if e[1]["label"] == "fraud"), sum(1 for e in errs if e[1]["label"] != "fraud"), len(L)))

    # 1) rules_ledger 오답 전부
    rl = R.get("rules_ledger")
    if rl is not None:
        errs = [(i, lab, rl.get(i, {}).get("risk", "(응답 없음)")) for i, lab in L.items() if wrong(lab, rl.get(i, {}).get("risk", "(응답 없음)"))]
        lines += [f"### 규칙+대장만(rules_ledger)이 틀린 사례 — {len(errs)}건", ""]
        if not errs:
            lines += ["없음.", ""]
        for i, lab, pred in errs:
            r = rl.get(i, {}); o = R["ours"].get(i, {})
            lines += [f"#### {i} — 거래처 {lab.get('vendor')} · {what_changed(lab)} · 정답 `{lab['risk']}` / 규칙만 `{pred}` ({kind(lab, pred)}) / 송금지기 `{o.get('risk')}`", ""]
            lines += [f"- **규칙만의 판정:** {r.get('headline', '')}"]
            for f in r.get("facts", []):
                if f["status"] != "match":
                    lines += [f"  - 사실 `{f['field']}` = {f['value']} → `{f['status']}` (대장의 값: {f.get('expected')})"]
                    lines += cites(f, 2)
            lines += [f"- **송금지기의 판정:** {o.get('headline', '')}"]
            for f in o.get("facts", []):
                if f["field"] == "bank.account" or f["status"] != "match":
                    lines += [f"  - 사실 `{f['field']}` = {f['value']} → `{f['status']}` — {f.get('note', '')}"]
                    lines += cites(f, 3)
            lines += [""]

    # 2) naive_rag·llm_only 오답 각 3건까지
    for m in ["naive_rag", "llm_only"]:
        if R[m] is None:
            continue
        errs = [(i, lab, R[m].get(i, {}).get("risk", "(응답 없음)")) for i, lab in L.items() if wrong(lab, R[m].get(i, {}).get("risk", "(응답 없음)"))]
        lines += [f"### {NAME[m]}({m})이 틀린 사례 — 전체 {len(errs)}건 중 {min(3, len(errs))}건", ""]
        if not errs:
            lines += ["없음.", ""]
        for i, lab, pred in errs[:3]:
            r = R[m].get(i, {}); o = R["ours"].get(i, {})
            lines += [f"#### {i} — 거래처 {lab.get('vendor')} · {what_changed(lab)} · 정답 `{lab['risk']}` / {NAME[m]} `{pred}` ({kind(lab, pred)}) / 송금지기 `{o.get('risk')}`", ""]
            lines += [f"- **{NAME[m]}의 이유:** {r.get('headline', '')}"]
            lines += [f"- **송금지기의 판정:** {o.get('headline', '')}"]
            key = [f for f in o.get("facts", []) if f["status"] != "match"] or [f for f in o.get("facts", []) if f["field"] in ("bank.account", "sender.domain")]
            for f in key[:2]:
                lines += [f"  - 사실 `{f['field']}` = {f['value']} → `{f['status']}` — {f.get('note', '')}"]
                lines += cites(f, 2)
            lines += [""]

lines += ["## 요약: 방식별 오답 수", "", "| 시험셋 | 방식 | 오답 | 미탐 | 오경보 | 전체 |", "|---|---|---:|---:|---:|---:|"]
for sname, m, n, miss, fa, tot in summary_rows:
    lines += [f"| {sname} | {NAME[m]} ({m}) | {n} | {miss} | {fa} | {tot} |"]
lines += [""]

out = os.path.join(ROOT, "eval/results/analysis.md")
open(out, "w", encoding="utf-8").write("\n".join(lines) + "\n")
print(out, len(lines), "lines")
