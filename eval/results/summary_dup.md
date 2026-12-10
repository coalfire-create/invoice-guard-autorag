# 송금지기 평가 보고서

- 생성 시각: `2026-12-10T06:21:08.634Z`
- 시험셋: 24건 (사기 12건 · 정상 12건)

## 1. 세 방식 전체 성능 비교

| 방식 | 탐지율 (사기 12) | 오경보율 (정상 12) | 정당한 변경 오경보 (0) | 등급 일치율 (24) | 인용 정확도 (검사 불가) | 평균 처리 시간 |
|---|---:|---:|---:|---:|---:|---:|
| 송금지기 (ours) | 100.0% (12/12) | 0.0% (0/12) | — | 100.0% (24/24) | 100.0% (399/399, 불가 0) | 6417 ms |
| 일반 RAG (naive_rag) | 25.0% (3/12) | 16.7% (2/12) | — | 54.2% (13/24) | — | 5444 ms |
| LLM만 (llm_only) | 16.7% (2/12) | 16.7% (2/12) | — | 50.0% (12/24) | — | 4573 ms |
| 규칙+대장만 (rules_ledger) | 8.3% (1/12) | 8.3% (1/12) | — | 50.0% (12/24) | 100.0% (144/144, 불가 0) | 5907 ms |

## 2. 사기 유형별 탐지율

| 사기 유형 | 건수 | 송금지기 (ours) | 일반 RAG (naive_rag) | LLM만 (llm_only) | 규칙+대장만 (rules_ledger) |
|---|---:|---:|---:|---:|---:|
| duplicate_invoice | 12 | 12/12 (100.0%) | 3/12 (25.0%) | 2/12 (16.7%) | 1/12 (8.3%) |
| **합계** | **12** | **12/12 (100.0%)** | **3/12 (25.0%)** | **2/12 (16.7%)** | **1/12 (8.3%)** |

## 3. 놓친 사례 (최대 5건)

`ours` 미탐 사례를 우선 선정하고, 5건 미만일 경우 `naive_rag` · `llm_only` 미탐 사례로 보충했습니다.

### D01 (V3, duplicate_invoice) — 정답 `red` / 예측 `green` (미탐 방식: naive_rag, llm_only, rules_ledger)
- `signals`: (없음)

### D02 (V6, duplicate_invoice) — 정답 `red` / 예측 `green` (미탐 방식: naive_rag, llm_only, rules_ledger)
- `signals`: (없음)

### D09 (V2, duplicate_invoice) — 정답 `red` / 예측 `green` (미탐 방식: naive_rag, llm_only, rules_ledger)
- `signals`: (없음)

### D11 (V1, duplicate_invoice) — 정답 `red` / 예측 `green` (미탐 방식: naive_rag, llm_only, rules_ledger)
- `signals`: (없음)

### D13 (V7, duplicate_invoice) — 정답 `red` / 예측 `green` (미탐 방식: naive_rag, rules_ledger)
- `signals`: (없음)
