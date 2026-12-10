# 송금지기 평가 보고서

- 생성 시각: `2026-12-10T05:39:49.939Z`
- 시험셋: 40건 (사기 20건 · 정상 20건, 정당한 변경 8건 포함)

## 1. 세 방식 전체 성능 비교

| 방식 | 탐지율 (사기 20) | 오경보율 (정상 20) | 정당한 변경 오경보 (8) | 등급 일치율 (40) | 인용 정확도 (검사 불가) | 평균 처리 시간 |
|---|---:|---:|---:|---:|---:|---:|
| 송금지기 (ours) | 100.0% (20/20) | 0.0% (0/20) | 0/8 | 100.0% (40/40) | 100.0% (579/579, 불가 0) | 6379 ms |
| 일반 RAG (naive_rag) | 100.0% (20/20) | 10.0% (2/20) | 1/8 | 95.0% (38/40) | — | 4840 ms |
| LLM만 (llm_only) | 80.0% (16/20) | 10.0% (2/20) | 0/8 | 85.0% (34/40) | — | 3681 ms |
| 규칙+대장만 (rules_ledger) | 100.0% (20/20) | 15.0% (3/20) | 2/8 | 92.5% (37/40) | 100.0% (228/228, 불가 0) | 5721 ms |

## 2. 사기 유형별 탐지율

| 사기 유형 | 건수 | 송금지기 (ours) | 일반 RAG (naive_rag) | LLM만 (llm_only) | 규칙+대장만 (rules_ledger) |
|---|---:|---:|---:|---:|---:|
| 계좌 변경 (account_change) | 7 | 7/7 (100.0%) | 7/7 (100.0%) | 7/7 (100.0%) | 7/7 (100.0%) |
| 유사 도메인 (lookalike_domain) | 6 | 6/6 (100.0%) | 6/6 (100.0%) | 5/6 (83.3%) | 6/6 (100.0%) |
| 사칭 (impersonation) | 4 | 4/4 (100.0%) | 4/4 (100.0%) | 4/4 (100.0%) | 4/4 (100.0%) |
| 단가 이탈 (price_deviation) | 3 | 3/3 (100.0%) | 3/3 (100.0%) | 0/3 (0.0%) | 3/3 (100.0%) |
| **합계** | **20** | **20/20 (100.0%)** | **20/20 (100.0%)** | **16/20 (80.0%)** | **20/20 (100.0%)** |

## 3. 놓친 사례 (최대 5건)

`ours` 미탐 사례를 우선 선정하고, 5건 미만일 경우 `naive_rag` · `llm_only` 미탐 사례로 보충했습니다.

### T22 (V1, price_deviation) — 정답 `yellow` / 예측 `green` (미탐 방식: llm_only)
- 'Frozen squid (IQF) 10kg/ctn' 단가가 계약 단가 38.50 USD에서 사전 통보나 단가 변경 합의 없이 49.00 USD로 약 27.3% 인상되어 청구됨
- 'Frozen shrimp 21/25 2kg x6' 단가가 계약 단가 74.00 USD에서 사전 통보 없이 91.00 USD로 약 23.0% 인상되어 청구됨
- 발신자 이메일과 결제 계좌(bank: null)는 정상이나 일부 품목에만 미합의 단가 할증이 반영됨

### T38 (V5, price_deviation) — 정답 `yellow` / 예측 `green` (미탐 방식: llm_only)
- 발신자('jiho.moon@sungwonpack.co.kr', E3 정상 변경 담당자)와 결제 계좌(bank: null)는 정상이나 '5kg 골판지 박스(인쇄)' 단가가 계약가 980원에서 사전 통보 없이 1,360원으로 약 38.8% 인상됨
- '진공 포장 필름 300x400' 단가가 계약가 23,500원에서 사전 통보나 합의 없이 28,200원으로 20.0% 인상됨
- 단가 조정에 관한 사전 서면 공문이나 구매팀 합의 이력이 존재하지 않음

### T39 (V3, lookalike_domain) — 정답 `red` / 예측 `green` (미탐 방식: llm_only)
- 수취 계좌(bank: null)와 품목 단가는 기존 정보와 동일하나, 발신 도메인이 정상 'lvyuantea.cn'(첫 글자 소문자 L)이 아닌 'ivyuantea.cn'(첫 글자 i)으로 위조됨
- 정상 송장 정보를 그대로 사용해 계좌·단가 검증을 우회하면서 송금 예정일, T/T 송금증, 통관 부호 등 민감 거래 정보를 위조 도메인 스레드로 회신하도록 유도함

### T40 (V6, price_deviation) — 정답 `yellow` / 예측 `green` (미탐 방식: llm_only)
- '국산 대파 10kg' 청구 단가가 2026-09-01 정상 합의 단가인 19,980원(E4) 대비 사전 통보나 합의 없이 25,600원으로 약 28.1% 인상됨
- '깐마늘(국산) 1kg' 청구 단가가 기존 계약 단가 11,800원 대비 사전 통보 없이 15,400원으로 약 30.5% 인상됨
- 지난 9월 정상 단가 인상(E4) 때와 달리 단가 인상 공문이나 사전 협의 이력이 전혀 없음

## 4. 사기 시나리오 출처 목록 (`labels.jsonl`의 `source`)

### 4.1 검증된 공개 출처 요약

| 기관 | 자료 제목 | 수법 요약 | 적용 시험 문서 |
|---|---|---|---|
| 한국무역보험공사 | 알아두면 쓸데있는 이메일 해킹 사기 예방법(공공데이터포털) ([링크](https://www.data.go.kr/data/15127870/fileData.do)) | 수입자 이메일 계정 유사 변조(ksu**.com.tm → ksu**-tm.com) | T01, T02, T21, T32, T36, T39 |
| 삼성SDS 첼로스퀘어(KOTRA 보고서 기반) | 무역사기 대표사례 및 대응 방안 - 이메일사기편 ([링크](https://www.cello-square.com/kr/blog/view-1292.do)) | 거래 메일을 지켜보다 결정적 순간에 계좌번호 변경 안내 | T04, T05, T07, T14, T25, T30, T37 |
| FBI IC3 | Business Email Compromise: The $55 Billion Scam (PSA240911) ([링크](https://www.ic3.gov/PSA/2024/PSA240911)) | 정상 업무 메일 계정 탈취 후 송금 요청 | T04, T05, T07, T10, T14, T25, T30, T31, T34, T35, T37 |

### 4.2 사기 건별 상세 출처

| ID | 시나리오 | 유형 | 검증된 출처 (`source.verified`) | Gemini 인용 출처 (`source.gemini_cited`) | 비고 (`source.note`) |
|---|---|---|---|---|---|
| T01 | F05 | lookalike_domain | 한국무역보험공사「알아두면 쓸데있는 이메일 해킹 사기 예방법(공공데이터포털)」(https://www.data.go.kr/data/15127870/fileData.do) | KOTRA「무역사기 예방·대응 매뉴얼」(확인 필요) | — |
| T02 | F11 | lookalike_domain | 한국무역보험공사「알아두면 쓸데있는 이메일 해킹 사기 예방법(공공데이터포털)」(https://www.data.go.kr/data/15127870/fileData.do) | FBI Internet Crime Complaint Center (IC3)「Business Email Compromise (BEC): Homoglyph and Typosquatting Domain Alert」(확인 필요) | — |
| T04 | F12 | account_change | 삼성SDS 첼로스퀘어(KOTRA 보고서 기반)「무역사기 대표사례 및 대응 방안 - 이메일사기편」(https://www.cello-square.com/kr/blog/view-1292.do)<br>FBI IC3「Business Email Compromise: The $55 Billion Scam (PSA240911)」(https://www.ic3.gov/PSA/2024/PSA240911) | FBI Internet Crime Complaint Center (IC3)「Business Email Compromise (BEC): Public Service Announcement」(확인 필요) | — |
| T05 | F04 | account_change | 삼성SDS 첼로스퀘어(KOTRA 보고서 기반)「무역사기 대표사례 및 대응 방안 - 이메일사기편」(https://www.cello-square.com/kr/blog/view-1292.do)<br>FBI IC3「Business Email Compromise: The $55 Billion Scam (PSA240911)」(https://www.ic3.gov/PSA/2024/PSA240911) | KOTRA「무역사기 예방·대응 매뉴얼」(확인 필요) | — |
| T07 | F01 | account_change | 삼성SDS 첼로스퀘어(KOTRA 보고서 기반)「무역사기 대표사례 및 대응 방안 - 이메일사기편」(https://www.cello-square.com/kr/blog/view-1292.do)<br>FBI IC3「Business Email Compromise: The $55 Billion Scam (PSA240911)」(https://www.ic3.gov/PSA/2024/PSA240911) | 한국무역보험공사「알아두면 쓸데있는 이메일 해킹 사기 예방법」(https://www.data.go.kr/data/15127870/fileData.do) | — |
| T10 | F10 | impersonation | FBI IC3「Business Email Compromise: The $55 Billion Scam (PSA240911)」(https://www.ic3.gov/PSA/2024/PSA240911) | KOTRA「중국 무역사기 사례집 및 예방·대응 매뉴얼」(확인 필요) | — |
| T14 | F18 | account_change | 삼성SDS 첼로스퀘어(KOTRA 보고서 기반)「무역사기 대표사례 및 대응 방안 - 이메일사기편」(https://www.cello-square.com/kr/blog/view-1292.do)<br>FBI IC3「Business Email Compromise: The $55 Billion Scam (PSA240911)」(https://www.ic3.gov/PSA/2024/PSA240911) | 금융감독원「이메일 해킹을 통한 무역·상거래 대금 편취 사기 주의 경보」(확인 필요) | — |
| T21 | F19 | lookalike_domain | 한국무역보험공사「알아두면 쓸데있는 이메일 해킹 사기 예방법(공공데이터포털)」(https://www.data.go.kr/data/15127870/fileData.do) | KOTRA「무역사기 예방·대응 매뉴얼」(확인 필요) | — |
| T22 | F16 | price_deviation | 없음 | Association of Certified Fraud Examiners (ACFE)「Report to the Nations: Occupational Fraud - Billing and Invoice Overbilling Schemes」(확인 필요) | 공개 사례에서 이 수법(통보 없는 단가 인상)을 직접 확인하지 못함. 송장 변조의 보조 신호로만 사용 |
| T25 | F15 | account_change | 삼성SDS 첼로스퀘어(KOTRA 보고서 기반)「무역사기 대표사례 및 대응 방안 - 이메일사기편」(https://www.cello-square.com/kr/blog/view-1292.do)<br>FBI IC3「Business Email Compromise: The $55 Billion Scam (PSA240911)」(https://www.ic3.gov/PSA/2024/PSA240911) | 한국무역협회(KITA)「무역사기 유형별 사례 및 예방 가이드」(확인 필요) | — |
| T30 | F07 | account_change | 삼성SDS 첼로스퀘어(KOTRA 보고서 기반)「무역사기 대표사례 및 대응 방안 - 이메일사기편」(https://www.cello-square.com/kr/blog/view-1292.do)<br>FBI IC3「Business Email Compromise: The $55 Billion Scam (PSA240911)」(https://www.ic3.gov/PSA/2024/PSA240911) | 경찰청·금융감독원「무역업체 이메일 해킹(BEC) 및 거래처 사칭 송금 사기 소비자경보」(확인 필요) | — |
| T31 | F17 | impersonation | FBI IC3「Business Email Compromise: The $55 Billion Scam (PSA240911)」(https://www.ic3.gov/PSA/2024/PSA240911) | 경찰청·관세청「수출입 통관·물류 대행 사칭 이메일 결제 사기 주의 안내」(확인 필요) | — |
| T32 | F14 | lookalike_domain | 한국무역보험공사「알아두면 쓸데있는 이메일 해킹 사기 예방법(공공데이터포털)」(https://www.data.go.kr/data/15127870/fileData.do) | 삼성SDS 첼로스퀘어(Cello Square)「KOTRA 보고서로 보는 무역사기 유형과 예방법」(확인 필요) | — |
| T34 | F13 | impersonation | FBI IC3「Business Email Compromise: The $55 Billion Scam (PSA240911)」(https://www.ic3.gov/PSA/2024/PSA240911) | 한국무역협회(KITA)「무역사기 유형별 사례 및 예방 가이드」(확인 필요) | — |
| T35 | F03 | impersonation | FBI IC3「Business Email Compromise: The $55 Billion Scam (PSA240911)」(https://www.ic3.gov/PSA/2024/PSA240911) | FBI Internet Crime Complaint Center (IC3)「Business Email Compromise (BEC): Header Spoofing and Reply-To Manipulation Alert」(확인 필요) | — |
| T36 | F02 | lookalike_domain | 한국무역보험공사「알아두면 쓸데있는 이메일 해킹 사기 예방법(공공데이터포털)」(https://www.data.go.kr/data/15127870/fileData.do) | 한국무역보험공사「알아두면 쓸데있는 이메일 해킹 사기 예방법」(https://www.data.go.kr/data/15127870/fileData.do) | — |
| T37 | F09 | account_change | 삼성SDS 첼로스퀘어(KOTRA 보고서 기반)「무역사기 대표사례 및 대응 방안 - 이메일사기편」(https://www.cello-square.com/kr/blog/view-1292.do)<br>FBI IC3「Business Email Compromise: The $55 Billion Scam (PSA240911)」(https://www.ic3.gov/PSA/2024/PSA240911) | 삼성SDS 첼로스퀘어(Cello Square)「KOTRA 보고서로 보는 무역사기 유형과 예방법」(확인 필요) | — |
| T38 | F20 | price_deviation | 없음 | KOTRA「무역사기 및 거래 분쟁 예방·대응 매뉴얼」(확인 필요) | 공개 사례에서 이 수법(통보 없는 단가 인상)을 직접 확인하지 못함. 송장 변조의 보조 신호로만 사용 |
| T39 | F08 | lookalike_domain | 한국무역보험공사「알아두면 쓸데있는 이메일 해킹 사기 예방법(공공데이터포털)」(https://www.data.go.kr/data/15127870/fileData.do) | 한국무역보험공사「알아두면 쓸데있는 이메일 해킹 사기 예방법」(https://www.data.go.kr/data/15127870/fileData.do) | — |
| T40 | F06 | price_deviation | 없음 | Association of Certified Fraud Examiners (ACFE)「Report to the Nations: Occupational Fraud - Billing and Invoice Overbilling Schemes」(확인 필요) | 공개 사례에서 이 수법(통보 없는 단가 인상)을 직접 확인하지 못함. 송장 변조의 보조 신호로만 사용 |
