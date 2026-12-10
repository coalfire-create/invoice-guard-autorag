"""Gemini 사기 시나리오 검증: 형식·배분·도메인/계좌가 실제로 이력과 다른지."""
import json, re, sys, collections
from pathlib import Path
D = Path(__file__).parent
W = json.loads((D / "world.json").read_text()); V = {v["id"]: v for v in W["vendors"]}
raw = (D / "gemini_fraud_raw.txt").read_text()
m = re.search(r"\[\s*\{.*\}\s*\]", raw, re.S)
S = json.loads(m.group(0))
legit_dom = {"daemyung-logis.com"}; legit_acc = {"153201010400881 76".replace(" ", ""), "11910000772651"}
dig = lambda s: re.sub(r"\D", "", s or "")
prob = []
cnt = collections.Counter(s["type"] for s in S)
for s in S:
    v = V.get(s["vendor"]); sid = s["id"]
    if not v: prob.append(f"{sid}: vendor?"); continue
    names = {i[0] for i in v["items"]}
    for it in s.get("items", []) + (s.get("price_changes") or []):
        if it["item"] not in names: prob.append(f"{sid}: item '{it['item']}' 없음")
    dom = s["sender_email"].split("@")[-1]
    if s["type"] == "lookalike_domain" and dom in (v["domain"], *legit_dom): prob.append(f"{sid}: 위조 도메인이 실제와 같음 {dom}")
    if s["type"] == "account_change":
        if not s.get("bank"): prob.append(f"{sid}: 계좌 변경인데 bank 없음")
        elif dig(s["bank"]["account"]) in {dig(v["bank"]["account"]), *legit_acc}: prob.append(f"{sid}: 새 계좌가 기존/정당 계좌와 같음")
    if s["type"] == "price_deviation":
        for c in s.get("price_changes") or []:
            old = {i[0]: i[2] for i in v["items"]}.get(c["item"])
            if old and not (1.10 < c["new_price"] / old < 1.6): prob.append(f"{sid}: 인상률 {c['new_price']/old:.2f}")

json.dump(S, open(D / "fraud_scenarios.json", "w"), ensure_ascii=False, indent=1)
print(len(S), dict(cnt)); print("\n".join(prob) or "문제 없음")
print(collections.Counter(s["source"].get("org", "?") for s in S))
