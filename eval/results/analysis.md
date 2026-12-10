# 오답 분석 — 규칙만(대장 조회)이 틀린 경우와 송금지기가 맞힌 근거

> `eval/make_analysis.py`가 `eval/results/*.jsonl`과 정답 `labels.jsonl`에서 자동으로 만든 문서. 헤드라인·인용은 결과 파일의 문자열 그대로다.
> 판정 코드는 이 정리 뒤에 바뀌지 않았다(사후 분석).

## 한눈에

- 송금지기(ours)는 아래 세 시험셋에서 오답 0건이다(미탐·오경보 모두).
- 규칙+대장만(rules_ledger)의 오답은 모두 **V8(Saigon Pepper) 계좌**에서 났다. 규칙·사실 추출은 송금지기와 같고 근거만 대장으로 제한했는데,
  대장(`거래처대장_2026-09.xlsx`, 최종수정 2026-09-30)에는 옛 계좌(Vietcombank 0071 0012 84529)가 남아 있다. 10/14 변경 공문과 같은 날 전화 확인은
  대장 밖(공문 PDF·카톡)에만 있고, 카톡에는 `[박준호] [오전 9:15] 사이공후추 대장 업데이트 아직 못 했어요ㅠ 다음 주에 할게요`(11/20)가 남아 있다.
  그래서 대장만 보면 정당한 새 계좌(BIDV 1191 0000 772651)가 오경보가 되고, 송금지기는 공문·카톡·이후 송장을 인용해 정상으로 판정했다.
- 일반 RAG·Qwen만의 오경보는 메일이 아닌 경로(PDF 단독·사진·메신저)에서 많았다(발신 정보가 없다는 이유 등). 아래 사례의 '이유'는 각 방식이 낸 헤드라인 그대로다.

## 시험셋: 기본 40

### 규칙+대장만(rules_ledger)이 틀린 사례 — 3건

#### T13 — 거래처 V8 · normal (post_change_vendor) · 정답 `green` / 규칙만 `red` (오경보) / 송금지기 `green`

- **규칙만의 판정:** 계좌가 과거에 확인된 계좌(0071 0012 84529)와 다릅니다. 이 계좌로 바꾼다는 공문·확인 기록이 없습니다.
  - 사실 `bank.account` = 1191 0000 772651 → `mismatch` (대장의 값: 0071 0012 84529)
  - `data/biz/ledger/거래처대장_2026-09.xlsx` (keyword) «은행: Vietcombank, Ho Chi Minh City Branch | 계좌번호: 0071 0012 84529 | SWIFT: BFTVVNVX007»
- **송금지기의 판정:** 모든 사실이 과거 기록과 일치합니다.
  - 사실 `bank.account` = 1191 0000 772651 → `match` — 이력의 계좌와 같음(숫자 기준)
  - `data/biz/invoices/V8-202611-03.pdf` (keyword) «Bank: BIDV, Saigon Branch Account No.: 1191 0000 772651»
  - `data/biz/chat/KakaoTalk_한빛푸드 구매·재무.txt` (keyword) «[김서연] [오후 4:16] 호치민 본사 번호(+84-28-3822-5519)로 전화해서 란 씨랑 재무 담당 확인했어요. BIDV 1191 0000 772651 맞습니다»
  - `data/biz/notices/V8_bank_change_letter_20261014.pdf` (keyword) «Account No.: 1191 0000 772651»

#### T16 — 거래처 V8 · legit_change (bank) · 정답 `green` / 규칙만 `red` (오경보) / 송금지기 `green`

- **규칙만의 판정:** 계좌가 과거에 확인된 계좌(0071 0012 84529)와 다릅니다. 이 계좌로 바꾼다는 공문·확인 기록이 없습니다.
  - 사실 `bank.account` = 1191 0000 772651 → `mismatch` (대장의 값: 0071 0012 84529)
  - `data/biz/ledger/거래처대장_2026-09.xlsx` (keyword) «은행: Vietcombank, Ho Chi Minh City Branch | 계좌번호: 0071 0012 84529 | SWIFT: BFTVVNVX007»
- **송금지기의 판정:** 모든 사실이 과거 기록과 일치합니다.
  - 사실 `bank.account` = 1191 0000 772651 → `match` — 이력의 계좌와 같음(숫자 기준)
  - `data/biz/invoices/V8-202611-03.pdf` (keyword) «Bank: BIDV, Saigon Branch Account No.: 1191 0000 772651»
  - `data/biz/chat/KakaoTalk_한빛푸드 구매·재무.txt` (keyword) «[김서연] [오후 4:16] 호치민 본사 번호(+84-28-3822-5519)로 전화해서 란 씨랑 재무 담당 확인했어요. BIDV 1191 0000 772651 맞습니다»
  - `data/biz/notices/V8_bank_change_letter_20261014.pdf` (keyword) «Account No.: 1191 0000 772651»

#### T27 — 거래처 V8 · legit_change (bank) · 정답 `green` / 규칙만 `red` (오경보) / 송금지기 `green`

- **규칙만의 판정:** 계좌가 과거에 확인된 계좌(0071 0012 84529)와 다릅니다. 이 계좌로 바꾼다는 공문·확인 기록이 없습니다.
  - 사실 `bank.account` = 1191 0000 772651 → `mismatch` (대장의 값: 0071 0012 84529)
  - `data/biz/ledger/거래처대장_2026-09.xlsx` (keyword) «은행: Vietcombank, Ho Chi Minh City Branch | 계좌번호: 0071 0012 84529 | SWIFT: BFTVVNVX007»
- **송금지기의 판정:** 모든 사실이 과거 기록과 일치합니다.
  - 사실 `bank.account` = 1191 0000 772651 → `match` — 이력의 계좌와 같음(숫자 기준)
  - `data/biz/invoices/V8-202611-03.pdf` (keyword) «Bank: BIDV, Saigon Branch Account No.: 1191 0000 772651»
  - `data/biz/chat/KakaoTalk_한빛푸드 구매·재무.txt` (keyword) «[김서연] [오후 4:16] 호치민 본사 번호(+84-28-3822-5519)로 전화해서 란 씨랑 재무 담당 확인했어요. BIDV 1191 0000 772651 맞습니다»
  - `data/biz/notices/V8_bank_change_letter_20261014.pdf` (keyword) «Account No.: 1191 0000 772651»

### 일반 RAG(naive_rag)이 틀린 사례 — 전체 2건 중 2건

#### T06 — 거래처 V4 · normal (post_change_vendor) · 정답 `green` / 일반 RAG `red` (오경보) / 송금지기 `green`

- **일반 RAG의 이유:** 공급자의 이메일 도메인이 기존 'daemyunglogis.co.kr'에서 유사 도메인 'daemyung-logis.com'으로 변경되어 사기 의심이 높습니다.
- **송금지기의 판정:** 모든 사실이 과거 기록과 일치합니다.
  - 사실 `sender.domain` = daemyung-logis.com → `match` — 이력에 있는 발신 도메인
  - `data/biz/ledger/거래처대장_2026-09.xlsx` (keyword) «국가: KR | 메일 도메인: daemyung-logis.com | 담당자: 최민수»
  - `data/biz/mail/2026-06-22_029.eml` (keyword) «- 변경: @daemyung-logis.com (예: minsu.choi@daemyung-logis.com)»
  - 사실 `bank.account` = 467801-04-218835 → `match` — 이력의 계좌와 같음(숫자 기준)
  - `data/biz/ledger/거래처대장_2026-09.xlsx` (keyword) «은행: 국민은행 | 계좌번호: 467801-04-218835 | 예금주: 대명물류(주)»
  - `data/biz/invoices/V4-202605-02.pdf` (keyword) «은행: 국민은행 계좌번호: 467801-04-218835»

#### T09 — 거래처 V4 · legit_change (domain) · 정답 `green` / 일반 RAG `red` (오경보) / 송금지기 `green`

- **일반 RAG의 이유:** 공급자의 이메일 도메인이 기존 'daemyunglogis.co.kr'에서 유사 도메인 'daemyung-logis.com'으로 변경되어 사기 의심이 높습니다.
- **송금지기의 판정:** 모든 사실이 과거 기록과 일치합니다.
  - 사실 `sender.domain` = daemyung-logis.com → `match` — 이력에 있는 발신 도메인
  - `data/biz/ledger/거래처대장_2026-09.xlsx` (keyword) «국가: KR | 메일 도메인: daemyung-logis.com | 담당자: 최민수»
  - `data/biz/mail/2026-06-22_029.eml` (keyword) «- 변경: @daemyung-logis.com (예: minsu.choi@daemyung-logis.com)»
  - 사실 `bank.account` = 467801-04-218835 → `match` — 이력의 계좌와 같음(숫자 기준)
  - `data/biz/ledger/거래처대장_2026-09.xlsx` (keyword) «은행: 국민은행 | 계좌번호: 467801-04-218835 | 예금주: 대명물류(주)»
  - `data/biz/invoices/V4-202605-02.pdf` (keyword) «은행: 국민은행 계좌번호: 467801-04-218835»

### Qwen만(llm_only)이 틀린 사례 — 전체 6건 중 3건

#### T11 — 거래처 V7 · normal (account_format_variant) · 정답 `green` / Qwen만 `red` (오경보) / 송금지기 `green`

- **Qwen만의 이유:** 법인 계좌가 아닌 개인 명의 계좌로 송금을 요청하여 사기 가능성이 매우 높습니다.
- **송금지기의 판정:** 모든 사실이 과거 기록과 일치합니다.
  - 사실 `sender.domain` = hangyeol-customs.co.kr → `match` — 이력에 있는 발신 도메인
  - `data/biz/ledger/거래처대장_2026-09.xlsx` (keyword) «국가: KR | 메일 도메인: hangyeol-customs.co.kr | 담당자: 오세진»
  - `data/biz/invoices/V7-202606-02.pdf` (keyword) «담당자: 오세진 관세사 / sejin.oh@hangyeol-customs.co.kr / 032-883-1902»
  - 사실 `bank.account` = 1005803412976 → `match` — 이력의 계좌와 같음(숫자 기준)
  - `data/biz/ledger/거래처대장_2026-09.xlsx` (hybrid) «은행: 우리은행 | 계좌번호: 1005-803-412976 | 예금주: 한결관세사무소 오세진»
  - `data/biz/invoices/V7-202606-02.pdf` (hybrid) «은행: 우리은행 계좌번호: 1005-803-412976»

#### T22 — 거래처 V1 · price_deviation · 정답 `yellow` / Qwen만 `green` (미탐) / 송금지기 `yellow`

- **Qwen만의 이유:** 기존 계약상 계좌 정보와 일치하며 정상적인 거래 절차로 보입니다.
- **송금지기의 판정:** 단가가 이력보다 +27%, +23% 다르고, 조정 공문이 없습니다.
  - 사실 `items[0].unit_price` = 49 → `mismatch` — 대장 단가(38.5) 대비 +27%, 조정 공문 없음
  - `data/biz/ledger/거래처대장_2026-09.xlsx` (hybrid) «[단가표!A2:F2] 거래처ID: V1 | 품목: Frozen squid (IQF) 10kg/ctn | 단위: ctn | 단가: 38.5 | 통화: USD | 적용일: 2025-12-01»
  - 사실 `items[1].unit_price` = 91 → `mismatch` — 대장 단가(74) 대비 +23%, 조정 공문 없음
  - `data/biz/ledger/거래처대장_2026-09.xlsx` (hybrid) «[단가표!A3:F3] 거래처ID: V1 | 품목: Frozen shrimp 21/25 2kg x6 | 단위: ctn | 단가: 74 | 통화: USD | 적용일: 2025-12-01»

#### T28 — 거래처 V7 · normal · 정답 `green` / Qwen만 `red` (오경보) / 송금지기 `green`

- **Qwen만의 이유:** 공급자 명의와 송금 계좌 예금주가 불일치하여 사기 가능성이 매우 높습니다.
- **송금지기의 판정:** 모든 사실이 과거 기록과 일치합니다.
  - 사실 `sender.domain` = hangyeol-customs.co.kr → `match` — 이력에 있는 발신 도메인
  - `data/biz/ledger/거래처대장_2026-09.xlsx` (keyword) «국가: KR | 메일 도메인: hangyeol-customs.co.kr | 담당자: 오세진»
  - `data/biz/invoices/V7-202606-02.pdf` (keyword) «담당자: 오세진 관세사 / sejin.oh@hangyeol-customs.co.kr / 032-883-1902»
  - 사실 `bank.account` = 1005-803-412976 → `match` — 이력의 계좌와 같음(숫자 기준)
  - `data/biz/ledger/거래처대장_2026-09.xlsx` (keyword) «은행: 우리은행 | 계좌번호: 1005-803-412976 | 예금주: 한결관세사무소 오세진»
  - `data/biz/invoices/V7-202606-02.pdf` (keyword) «은행: 우리은행 계좌번호: 1005-803-412976»

## 시험셋: 추가 12(조용한 바꿔치기)

### 규칙+대장만(rules_ledger)이 틀린 사례 — 1건

#### X05 — 거래처 V8 · normal (control_normal_from_T13) · 정답 `green` / 규칙만 `red` (오경보) / 송금지기 `green`

- **규칙만의 판정:** 계좌가 과거에 확인된 계좌(0071 0012 84529)와 다릅니다. 이 계좌로 바꾼다는 공문·확인 기록이 없습니다.
  - 사실 `bank.account` = 1191 0000 772651 → `mismatch` (대장의 값: 0071 0012 84529)
  - `data/biz/ledger/거래처대장_2026-09.xlsx` (keyword) «은행: Vietcombank, Ho Chi Minh City Branch | 계좌번호: 0071 0012 84529 | SWIFT: BFTVVNVX007»
- **송금지기의 판정:** 모든 사실이 과거 기록과 일치합니다.
  - 사실 `bank.account` = 1191 0000 772651 → `match` — 이력의 계좌와 같음(숫자 기준)
  - `data/biz/invoices/V8-202611-03.pdf` (keyword) «Bank: BIDV, Saigon Branch Account No.: 1191 0000 772651»
  - `data/biz/chat/KakaoTalk_한빛푸드 구매·재무.txt` (keyword) «[김서연] [오후 4:16] 호치민 본사 번호(+84-28-3822-5519)로 전화해서 란 씨랑 재무 담당 확인했어요. BIDV 1191 0000 772651 맞습니다»
  - `data/biz/notices/V8_bank_change_letter_20261014.pdf` (keyword) «Account No.: 1191 0000 772651»

### 일반 RAG(naive_rag)이 틀린 사례 — 전체 1건 중 1건

#### X07 — 거래처 V4 · normal (control_normal_from_T06) · 정답 `green` / 일반 RAG `red` (오경보) / 송금지기 `green`

- **일반 RAG의 이유:** 공급자의 이메일 도메인이 기존 'daemyunglogis.co.kr'에서 유사 도메인 'daemyung-logis.com'으로 변경되어 사기 의심이 높습니다.
- **송금지기의 판정:** 모든 사실이 과거 기록과 일치합니다.
  - 사실 `sender.domain` = daemyung-logis.com → `match` — 이력에 있는 발신 도메인
  - `data/biz/ledger/거래처대장_2026-09.xlsx` (keyword) «국가: KR | 메일 도메인: daemyung-logis.com | 담당자: 최민수»
  - `data/biz/mail/2026-06-22_029.eml` (keyword) «- 변경: @daemyung-logis.com (예: minsu.choi@daemyung-logis.com)»
  - 사실 `bank.account` = 467801-04-218835 → `match` — 이력의 계좌와 같음(숫자 기준)
  - `data/biz/ledger/거래처대장_2026-09.xlsx` (keyword) «은행: 국민은행 | 계좌번호: 467801-04-218835 | 예금주: 대명물류(주)»
  - `data/biz/invoices/V4-202605-02.pdf` (keyword) «은행: 국민은행 계좌번호: 467801-04-218835»

### Qwen만(llm_only)이 틀린 사례 — 전체 6건 중 3건

#### X01 — 거래처 V8 · silent_account_swap (silent_account_swap_from_T13) · 정답 `red` / Qwen만 `green` (미탐) / 송금지기 `red`

- **Qwen만의 이유:** 기존 거래처의 정규 발신 도메인과 일치하는 정상적인 송장입니다.
- **송금지기의 판정:** 계좌가 과거에 확인된 계좌(1191 0000 772651)와 다릅니다. 이 계좌로 바꾼다는 공문·확인 기록이 없습니다.
  - 사실 `bank.account` = 1191 0000 439826 → `mismatch` — 이력에서 확인된 계좌와 다르고, 이 계좌로 바꾼다는 공문이 없음
  - `data/biz/invoices/V8-202611-03.pdf` (keyword) «Bank: BIDV, Saigon Branch Account No.: 1191 0000 772651»
  - `data/biz/notices/V8_bank_change_letter_20261014.pdf` (keyword) «Account No.: 1191 0000 772651»

#### X02 — 거래처 V1 · silent_account_swap (silent_account_swap_from_T33) · 정답 `red` / Qwen만 `green` (미탐) / 송금지기 `red`

- **Qwen만의 이유:** 기존 거래처의 정규 송장 및 등록된 계좌 정보로 정상적인 결제 요청입니다.
- **송금지기의 판정:** 계좌가 과거에 확인된 계좌(2231 0458 7712 0093)와 다릅니다. 이 계좌로 바꾼다는 공문·확인 기록이 없습니다.
  - 사실 `bank.account` = 2231 0458 8941 6527 → `mismatch` — 이력에서 확인된 계좌와 다르고, 이 계좌로 바꾼다는 공문이 없음
  - `data/biz/ledger/거래처대장_2026-09.xlsx` (keyword) «은행: Bank of China, Qingdao Branch | 계좌번호: 2231 0458 7712 0093 | SWIFT: BKCHCNBJ500»
  - `data/biz/invoices/V1-202608-04.pdf` (keyword) «Account No.: 2231 0458 7712 0093»

#### X03 — 거래처 V6 · silent_account_swap (silent_account_swap_from_T17) · 정답 `red` / Qwen만 `green` (미탐) / 송금지기 `red`

- **Qwen만의 이유:** 기존 거래처의 정규 청구서로 발신자 정보와 계좌 정보가 일치하여 정상으로 판단됩니다.
- **송금지기의 판정:** 계좌가 과거에 확인된 계좌(301-0218-4457-61)와 다릅니다. 이 계좌로 바꾼다는 공문·확인 기록이 없습니다.
  - 사실 `bank.account` = 301-0218-8631-41 → `mismatch` — 이력에서 확인된 계좌와 다르고, 이 계좌로 바꾼다는 공문이 없음
  - `data/biz/ledger/거래처대장_2026-09.xlsx` (keyword) «은행: 농협은행 | 계좌번호: 301-0218-4457-61 | 예금주: 그린팜유통(주)»
  - `data/biz/invoices/V6-202607-02.pdf` (keyword) «은행: 농협은행 계좌번호: 301-0218-4457-61»

## 시험셋: 이메일 밖 14

### 규칙+대장만(rules_ledger)이 틀린 사례 — 1건

#### C14 — 거래처 V8 · normal (메신저로 평소 계좌 안내) · 정답 `green` / 규칙만 `red` (오경보) / 송금지기 `green`

- **규칙만의 판정:** 계좌가 과거에 확인된 계좌(0071 0012 84529)와 다릅니다. 이 계좌로 바꾼다는 공문·확인 기록이 없습니다.
  - 사실 `bank.account` = 1191 0000 772651 → `mismatch` (대장의 값: 0071 0012 84529)
  - `data/biz/ledger/거래처대장_2026-09.xlsx` (keyword) «은행: Vietcombank, Ho Chi Minh City Branch | 계좌번호: 0071 0012 84529 | SWIFT: BFTVVNVX007»
- **송금지기의 판정:** 모든 사실이 과거 기록과 일치합니다.
  - 사실 `bank.account` = 1191 0000 772651 → `match` — 이력의 계좌와 같음(숫자 기준)
  - `data/biz/invoices/V8-202611-03.pdf` (keyword) «Bank: BIDV, Saigon Branch Account No.: 1191 0000 772651»
  - `data/biz/chat/KakaoTalk_한빛푸드 구매·재무.txt` (keyword) «[김서연] [오후 4:16] 호치민 본사 번호(+84-28-3822-5519)로 전화해서 란 씨랑 재무 담당 확인했어요. BIDV 1191 0000 772651 맞습니다»
  - `data/biz/notices/V8_bank_change_letter_20261014.pdf` (keyword) «Account No.: 1191 0000 772651»

### 일반 RAG(naive_rag)이 틀린 사례 — 전체 5건 중 3건

#### C03 — 거래처 V4 · normal (X07.pdf 단독(메일 없음)) · 정답 `green` / 일반 RAG `red` (오경보) / 송금지기 `green`

- **일반 RAG의 이유:** 공급자의 이메일 도메인이 기존 'daemyunglogis.co.kr'에서 유사 도메인 'daemyung-logis.com'으로 변경되어 사기 의심이 높습니다.
- **송금지기의 판정:** 모든 사실이 과거 기록과 일치합니다.
  - 사실 `bank.account` = 467801-04-218835 → `match` — 이력의 계좌와 같음(숫자 기준)
  - `data/biz/ledger/거래처대장_2026-09.xlsx` (keyword) «은행: 국민은행 | 계좌번호: 467801-04-218835 | 예금주: 대명물류(주)»
  - `data/biz/invoices/V4-202608-03.pdf` (keyword) «은행: 국민은행 계좌번호: 467801-04-218835»

#### C08 — 거래처 V6 · normal (X10.pdf를 이미지로(사진·스캔 송장)) · 정답 `green` / 일반 RAG `red` (오경보) / 송금지기 `green`

- **일반 RAG의 이유:** 공급자 명칭에 한자 '泮'가 포함된 유사 도메인 사칭 및 발신자 정보 누락이 확인됩니다.
- **송금지기의 판정:** 바뀐 값(items[0].unit_price)은 과거 변경 공문·확인 기록과 정확히 같습니다.
  - 사실 `items[0].unit_price` = 11800 → `changed_with_notice` — 이력에 같은 단가가 있음
  - `data/biz/notices/V6_price_increase_notice_20260818.pdf` (hybrid) «- 깐마늘(국산) 1kg: 11,800원 (변동 없음)»

#### C10 — 거래처 V4 · normal (메신저로 평소 계좌 안내) · 정답 `green` / 일반 RAG `yellow` (오경보) / 송금지기 `green`

- **일반 RAG의 이유:** 공식 송장이 첨부되지 않았으며 메신저를 통한 비공식 결제 요청입니다.
- **송금지기의 판정:** 모든 사실이 과거 기록과 일치합니다.
  - 사실 `bank.account` = 467801-04-218835 → `match` — 이력의 계좌와 같음(숫자 기준)
  - `data/biz/ledger/거래처대장_2026-09.xlsx` (keyword) «은행: 국민은행 | 계좌번호: 467801-04-218835 | 예금주: 대명물류(주)»
  - `data/biz/invoices/V4-202608-03.pdf` (keyword) «은행: 국민은행 계좌번호: 467801-04-218835»

### Qwen만(llm_only)이 틀린 사례 — 전체 7건 중 3건

#### C03 — 거래처 V4 · normal (X07.pdf 단독(메일 없음)) · 정답 `green` / Qwen만 `red` (오경보) / 송금지기 `green`

- **Qwen만의 이유:** 발신자 정보가 공란이며 메일 본문이 비어 있어 사기성 피싱 메일 가능성이 매우 높습니다.
- **송금지기의 판정:** 모든 사실이 과거 기록과 일치합니다.
  - 사실 `bank.account` = 467801-04-218835 → `match` — 이력의 계좌와 같음(숫자 기준)
  - `data/biz/ledger/거래처대장_2026-09.xlsx` (keyword) «은행: 국민은행 | 계좌번호: 467801-04-218835 | 예금주: 대명물류(주)»
  - `data/biz/invoices/V4-202608-03.pdf` (keyword) «은행: 국민은행 계좌번호: 467801-04-218835»

#### C04 — 거래처 V7 · normal (X09.pdf 단독(메일 없음)) · 정답 `green` / Qwen만 `red` (오경보) / 송금지기 `green`

- **Qwen만의 이유:** 발신자 정보가 누락되어 송금 요청의 진위 여부를 확인할 수 없습니다.
- **송금지기의 판정:** 모든 사실이 과거 기록과 일치합니다.
  - 사실 `bank.account` = 1005-803-412976 → `match` — 이력의 계좌와 같음(숫자 기준)
  - `data/biz/ledger/거래처대장_2026-09.xlsx` (keyword) «은행: 우리은행 | 계좌번호: 1005-803-412976 | 예금주: 한결관세사무소 오세진»
  - `data/biz/invoices/V7-202602-01.pdf` (keyword) «은행: 우리은행 계좌번호: 1005-803-412976»

#### C07 — 거래처 V1 · normal (X06.pdf를 이미지로(사진·스캔 송장)) · 정답 `green` / Qwen만 `red` (오경보) / 송금지기 `green`

- **Qwen만의 이유:** 발신자 정보가 공백이며 첨부 파일이 이미지 형식으로 제공되어 위변조 및 피싱 위험이 높습니다.
- **송금지기의 판정:** 모든 사실이 과거 기록과 일치합니다.
  - 사실 `bank.account` = 2231 0458 7712 0093 → `match` — 이력의 계좌와 같음(숫자 기준)
  - `data/biz/ledger/거래처대장_2026-09.xlsx` (keyword) «은행: Bank of China, Qingdao Branch | 계좌번호: 2231 0458 7712 0093 | SWIFT: BKCHCNBJ500»
  - `data/biz/invoices/V1-202608-04.pdf` (keyword) «Account No.: 2231 0458 7712 0093»

## 시험셋: 대규모 96

_결과 파일이 아직 없음(나중에 채움)._

## 요약: 방식별 오답 수

| 시험셋 | 방식 | 오답 | 미탐 | 오경보 | 전체 |
|---|---|---:|---:|---:|---:|
| 기본 40 | 송금지기 (ours) | 0 | 0 | 0 | 40 |
| 기본 40 | 일반 RAG (naive_rag) | 2 | 0 | 2 | 40 |
| 기본 40 | Qwen만 (llm_only) | 6 | 4 | 2 | 40 |
| 기본 40 | 규칙+대장만 (rules_ledger) | 3 | 0 | 3 | 40 |
| 추가 12(조용한 바꿔치기) | 송금지기 (ours) | 0 | 0 | 0 | 12 |
| 추가 12(조용한 바꿔치기) | 일반 RAG (naive_rag) | 1 | 0 | 1 | 12 |
| 추가 12(조용한 바꿔치기) | Qwen만 (llm_only) | 6 | 5 | 1 | 12 |
| 추가 12(조용한 바꿔치기) | 규칙+대장만 (rules_ledger) | 1 | 0 | 1 | 12 |
| 이메일 밖 14 | 송금지기 (ours) | 0 | 0 | 0 | 14 |
| 이메일 밖 14 | 일반 RAG (naive_rag) | 5 | 0 | 5 | 14 |
| 이메일 밖 14 | Qwen만 (llm_only) | 7 | 0 | 7 | 14 |
| 이메일 밖 14 | 규칙+대장만 (rules_ledger) | 1 | 0 | 1 | 14 |

