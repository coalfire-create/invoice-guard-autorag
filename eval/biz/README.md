# 시험셋 (사전 준비, 서비스 코드가 정답을 읽으면 안 됨)
- `tests/Txx.eml` 새로 도착한 메일(첨부 PDF 포함), `tests/Txx.pdf` 같은 첨부를 따로 저장한 것(AutoRAG는 EML 첨부를 안 읽음)
- `labels.jsonl` 정답: label(normal/fraud), type, risk(green/yellow/red), signals, evidence_hint, source
- 구성 40건: 정상 12(그중 계좌 표기만 다른 3) · 정당한 변경 8 · 계좌 변경 7 · 유사 도메인 6 · 사칭 4 · 단가 이탈 3
- 사기 20건: Gemini가 공개 사례를 출처로 설계(`prep/biz/fraud_scenarios.json`) → `prep/biz/gen_tests.py`가 렌더링. 출처 검증: 17/20건은 실제 열리는 공개 자료에 연결(`source.verified`), 단가 이탈 3건은 공개 사례 직접 근거 없음(보조 신호).
- 이력은 가상(`data/biz`, `prep/biz/gen_history.py`). 모든 회사·사람·계좌는 가상.
