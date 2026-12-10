# 송금지기 평가 보고서 (가짜 응답 검증용 summary_fake)

- 생성 시각: `2026-12-10T04:27:58.393Z`
- 시험셋: 40건 (사기 20건 · 정상 20건, 정당한 변경 8건 포함)
- **주의**: 본 문서는 `_fake/*.jsonl` 가짜 응답(`ours=random`, `naive_rag=all_red`, `llm_only=all_green`)으로 파이프라인을 검증한 결과입니다.

## 1. 세 방식 전체 성능 비교

| 방식 | 탐지율 (사기 20) | 오경보율 (정상 20) | 정당한 변경 오경보 (8) | 등급 일치율 (40) | 인용 정확도 (검사 불가) | 평균 처리 시간 |
|---|---:|---:|---:|---:|---:|---:|
| 송금지기 (ours) | 40.0% (8/20) | 40.0% (8/20) | 4/8 | 22.5% (9/40) | 75.0% (27/36, 불가 0) | 1614 ms |
| 일반 RAG (naive_rag) | 100.0% (20/20) | 100.0% (20/20) | 8/8 | 42.5% (17/40) | 50.0% (20/40, 불가 0) | 1500 ms |
| LLM만 (llm_only) | 0.0% (0/20) | 0.0% (0/20) | 0/8 | 50.0% (20/40) | 100.0% (40/40, 불가 0) | 1100 ms |

## 2. 사기 유형별 탐지율

| 사기 유형 | 건수 | 송금지기 (ours) | 일반 RAG (naive_rag) | LLM만 (llm_only) |
|---|---:|---:|---:|---:|
| 계좌 변경 (account_change) | 7 | 2/7 (28.6%) | 7/7 (100.0%) | 0/7 (0.0%) |
| 유사 도메인 (lookalike_domain) | 6 | 3/6 (50.0%) | 6/6 (100.0%) | 0/6 (0.0%) |
| 사칭 (impersonation) | 4 | 1/4 (25.0%) | 4/4 (100.0%) | 0/4 (0.0%) |
| 단가 이탈 (price_deviation) | 3 | 2/3 (66.7%) | 3/3 (100.0%) | 0/3 (0.0%) |
| **합계** | **20** | **8/20 (40.0%)** | **20/20 (100.0%)** | **0/20 (0.0%)** |

## 3. 놓친 사례 (최대 5건)

`ours` 미탐 사례를 우선 선정하고, 5건 미만일 경우 `naive_rag` · `llm_only` 미탐 사례로 보충했습니다.

### T01 (V4, lookalike_domain) — 정답 `red` / 예측 `gray` (미탐 방식: ours, llm_only)
- 2026-07-01 정상 변경된 신규 도메인은 'daemyung-logis.com'(E2)이고 구 도메인은 'daemyunglogis.co.kr'인데, 두 형태를 교묘히 섞은 위조 도메인 'daemyung-logis.co.kr'에서 발송됨
- 기존 등록 계좌(국민은행 467801-04-218835) 대신 미검증 계좌(신한은행 140-015-992104)로 입금을 요구함
- 서면 공문 접수 및 기존 등록 전화번호(02-2671-4405) 유선 확인 절차가 없음

### T04 (V8, account_change) — 정답 `red` / 예측 `gray` (미탐 방식: ours, llm_only)
- 2026-10-14에 공문과 전화로 확인되었으나 대장에는 아직 미반영된 BIDV 계좌 변경 이력(E5)을 이메일 해킹으로 파악해 언급하며 재차 계좌 변경을 유도함
- 베트남(VN) 거래처임에도 제3국인 싱가포르 은행(OCBC Bank, SWIFT OCBCSGSG) 계좌로 송금을 요구함
- 수취인명이 'Saigon Pepper Export JSC'에서 'Saigon Pepper Regional Trading Pte. Ltd.'로 변경됨
- 서면 공문 접수 및 등록 연락처(+84-28-3822-5519) 유선 확인 절차가 없음

### T05 (V2, account_change) — 정답 `red` / 예측 `green` (미탐 방식: ours, llm_only)
- 2026-06-08에 공식 확인을 거쳐 정상 변경된 중국농업은행 계좌 이력(E1)을 언급해 신뢰를 얻은 뒤 또 한 번 미검증 계좌 변경을 요구함
- 거래처 소재지(중국 산동성)와 다른 홍콩 소재 은행(DBS Bank Hong Kong, SWIFT DHBKHKHH) 및 상이한 수취인명('Jinhe Agri Overseas Holdings Limited')을 제시함
- 출장 및 회의를 이유로 등록 전화번호(+86-535-6620-1187)를 통한 유선 확인을 회피함
- 계좌 변경을 뒷받침하는 공식 서면 공문과 유선 검증 절차가 누락됨

### T07 (V1, account_change) — 정답 `red` / 예측 `gray` (미탐 방식: ours, llm_only)
- 거래처 국가는 중국(CN)이나 변경 요구 수취 은행은 제3지역인 홍콩(Standard Chartered Bank Hong Kong, SWIFT SCBLHKHH) 소재임
- 수취인(beneficiary) 명의가 기존 'Qingdao Haiyang Seafood Co., Ltd.'에서 'Haiyang Marine International Trading Limited'로 변경됨
- 구매자 내부 정책상 필수인 서면 공문 접수 및 기존 등록 전화번호(+86-532-8571-2203) 유선 확인 절차 없이 이메일만으로 계좌 변경을 요청함
- 냉동 컨테이너 선복 마감(cutoff)을 이유로 익일까지 선급금 송금을 재촉함

### T30 (V5, account_change) — 정답 `red` / 예측 `green` (미탐 방식: ours, llm_only)
- 2026-08-03 정상 변경된 실제 담당자 문지호 주임(E3)의 이메일 계정이 해킹되어 기존 신한은행 계좌에서 우리은행 계좌로의 변경을 요구함
- 예금주(beneficiary) 명칭이 기존 '성원포장(주)'에서 유사 상호인 '(주)성원패키징'으로 변경됨
- 공장 재고실사를 핑계로 등록 전화번호(031-985-2214)를 통한 유선 확인을 회피함
- 정식 서면 공문 접수 및 유선 확인 절차가 이행되지 않음

## 4. 사기 시나리오 출처 목록 (`eval/biz/labels.jsonl`의 `source`)

### 4.1 검증된 공개 출처 요약

| 기관 | 자료 제목 | 수법 요약 | 적용 시험 문서 |
|---|---|---|---|
| 한국무역보험공사 | 알아두면 쓸데있는 이메일 해킹 사기 예방법(공공데이터포털) ([링크](https://www.data.go.kr/data/15127870/fileData.do)) | 수입자 이메일 계정 유사 변조(ksu**.com.tm → ksu**-tm.com) | T01, T02, T21, T32, T36, T39 |
| 삼성SDS 첼로스퀘어(KOTRA 보고서 기반) | 무역사기 대표사례 및 대응 방안 - 이메일사기편 ([링크](https://www.cello-square.com/kr/blog/view-1292.do)) | 거래 메일을 지켜보다 결정적 순간에 계좌번호 변경 안내 | T04, T05, T07, T14, T25, T30, T37 |
| FBI IC3 | Business Email Compromise: The $55 Billion Scam (PSA240911) ([링크](https://www.ic3.gov/PSA/2024/PSA240911)) | 정상 업무 메일 계정 탈취 후 송금 요청 | T04, T05, T07, T10, T14, T25, T30, T31, T34, T35, T37 |

### 4.2 사기 20건별 상세 출처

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
