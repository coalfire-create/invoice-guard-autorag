# 송금지기 데이터 문서

이 문서는 송금지기가 색인한 회사 기록, 평가에 쓴 시험셋 5종, 사기 시나리오의 공개 출처, 신뢰성 장치, 가상 데이터의 한계를 정리한다. 모든 건수는 저장소 파일에서 직접 집계했다.

---

## 1. 한눈에 보기

| 구분 | 항목 | 규모 | 비고 |
|---|---|---:|---|
| **색인한 회사 기록** (`data/biz/`) | 이메일 (`.eml`) | 67건 | `2025-12-12` ~ `2026-12-03` (첨부 포함 33건) |
| | 송장 PDF (`.pdf`) | 30건 | `2025-12-12` ~ `2026-11-30` (`prep/biz/history_index.json` 기준) |
| | 공문 PDF (`.pdf`) | 3건 | 계좌 변경 2건(V2·V8), 단가 조정 1건(V6) |
| | 카카오톡 대화 (`.txt`) | 1건 | 29줄, 메시지 17개 (`2026-01-15` ~ `2026-11-20`) |
| | 거래처 대장 (`.xlsx`) | 1건 | 3개 시트 (`2026-09-30` 기준 스냅샷) |
| | **색인 코퍼스 합계** | **102건** | 가상 수입업체 1곳(한빛푸드), 거래처 8곳, 12개월 |
| **시험셋 5종** (비색인) | 기본 (`eval/biz/`) | 40건 | 사기 20 (`red` 17 · `yellow` 3) · 정상 20 (정당한 변경 8 포함) |
| | 추가 (`eval/biz_extra/`) | 12건 | 사기 6 (`red`) · 정상 6 |
| | 메일 밖 (`eval/biz_channels/`) | 14건 | 사기 7 (`red`) · 정상 7 (PDF 4 · 이미지 4 · 카톡 4 · WhatsApp 2) |
| | 대규모 (`eval/biz_large/`) | 96건 | 사기 72 (`red` 60 · `yellow` 12) · 정상 24 |
| | 이중 청구 (`eval/biz_dup/`) | 24건 | 사기 12 (`red`) · 정상 12 |
| | **시험셋 합계** | **186건** | **사기 117건 · 정상 69건** |
| **측정 규모** | 4방식 × 186건 | **744회** | `ours`, `naive_rag`, `llm_only`, `rules_ledger` |
| **인용 원문 검사** | `ours` 인용 문장 합계 | **2,679건** | 기본 579 + 추가 184 + 메일 밖 126 + 대규모 1,391 + 이중 청구 399 (전건 원문 일치, 불가 0건) |

> 참고: 절제 실험(`rules_ledger`)의 인용 문장 합계는 1,037건(228 + 72 + 44 + 549 + 144, 전건 원문 일치, 불가 0건)이다. `naive_rag`와 `llm_only`는 구조화된 인용 필드를 출력하지 않는다.

### 가상 회사 및 거래처 목록 (`prep/biz/world.json`, `prep/biz/history_index.json`)

- **수입업체(발주사)**: 한빛푸드 주식회사 (`Hanbit Foods Co., Ltd.`, 도메인 `hanbitfoods.co.kr`, 서울 송파구). 구매(김서연)·재무(박준호)·물류(한다은)·대표이사(이정우) 4명.
- **기록 기간**: 12개월 (`2025-12-12` ~ `2026-12-03`, 송장 발행일 기준 `2025-12-12` ~ `2026-11-30`).

| ID | 거래처명 | 국가 | 통화 | 도메인 (최종 기준) | 송장 PDF 수 | 이력 내 정당한 변경 |
|---|---|---|---:|---|---:|---|
| `V1` | 청도해양수산 (`Qingdao Haiyang Seafood Co., Ltd.`) | CN | USD | `haiyangseafood.cn` | 5 | — |
| `V2` | 산동금하농산 (`Shandong Jinhe Agricultural Products Co., Ltd.`) | CN | USD | `jinhe-agri.com` | 5 | `E1` 계좌 변경 (`2026-06-08`) |
| `V3` | 하문녹원차업 (`Xiamen Lvyuan Tea Co., Ltd.`) | CN | USD | `lvyuantea.cn` | 3 | — |
| `V4` | 대명물류 주식회사 | KR | KRW | `daemyung-logis.com` | 4 | `E2` 도메인 변경 (`2026-07-01`) |
| `V5` | 성원포장 주식회사 | KR | KRW | `sungwonpack.co.kr` | 3 | `E3` 담당자 변경 (`2026-08-03`) |
| `V6` | 그린팜유통 주식회사 | KR | KRW | `greenfarm-dist.kr` | 4 | `E4` 단가 8% 인상 (`2026-09-01`) |
| `V7` | 한결관세사무소 | KR | KRW | `hangyeol-customs.co.kr` | 3 | — |
| `V8` | 사이공후추 (`Saigon Pepper Export JSC`) | VN | USD | `saigonpepper.vn` | 3 | `E5` 계좌 변경 (`2026-10-14`, 대장 미반영) |

---

## 2. 데이터별 상세

### 2.1 제작 시점과 생성 방식

| 구분 | 대상 | 건수 | 시점 | 제작자·도구 | 생성 방식 |
|---|---|---:|---|---|---|
| 회사 기록 코퍼스 | `data/biz/` | 102 | 행사 전(사전 데이터 준비) | `prep/biz/gen_history.py` (시드 `20261210`) | `prep/biz/world.json`의 거래처 8곳·변경 5건을 바탕으로 EML·PDF·카톡·XLSX 생성 및 `prep/biz/history_index.json`(30건) 기록 |
| 기본 시험셋 | `eval/biz/` | 40 | 행사 전(사전 데이터 준비) | `prep/biz/gen_tests.py` (시드 `777`) + Gemini | 정상 20건은 `world.json`에서 생성. 사기 20건은 판정 코드와 별개로 Gemini가 공개 사례만 보고 설계한 `prep/biz/fraud_scenarios.json`을 그대로 렌더링 |
| 추가 시험셋 | `eval/biz_extra/` | 12 | 해커톤 당일 | `eval/make_extra.py` | 기본 시험셋 정상 문서에서 첨부 송장 PDF의 계좌번호 한 줄만 바꾼 사기 6건 + 원본 대조군 6건 |
| 메일 밖 경로 | `eval/biz_channels/` | 14 | 해커톤 당일 | `eval/make_channels.py` | 추가셋 송장을 메일 헤더 없는 PDF 단독 4 · 1600px PNG 이미지 4 · 카카오톡 텍스트 4 · WhatsApp 텍스트 2로 변환 |
| 대규모 시험셋 | `eval/biz_large/` | 96 | 해커톤 당일 | `eval/make_large.py` (시드 `20261210+96`) | 기본 정상 12건마다 사기 변형 6종(각 12건) + 정상 대조 2건(24건) 생성 |
| 이중 청구 시험셋 | `eval/biz_dup/` | 24 | 해커톤 당일 | `eval/make_dup.py` (시드 `20261210+24`) | 기본 정상 12건의 발신자·계좌·양식을 유지한 채 과거 `data/biz/invoices/` 송장번호를 재사용한 사기 12건 + 신규 일련번호 정상 12건 |

- 당일 생성 스크립트 4종(`eval/make_*.py`)은 `prep/biz/gen_history.py`를 import하지 않고, 기존 기본 시험 문서와 `data/biz/invoices/` 파일명만 읽어 독립적으로 생성한다.
- AutoRAG 색인 파이프라인은 `.eml` 내부 base64 첨부 PDF를 직접 파싱하지 않으므로, 송장·공문 PDF를 `data/biz/invoices/`·`data/biz/notices/` 및 각 시험 폴더에 같은 이름의 `.pdf` 파일로 함께 두었다.

### 2.2 코퍼스 내부 구성 (`data/biz/`, 102건)

- **이메일 (`data/biz/mail/`, 67건)**:
  - 송장 발송 메일 30건(각각 송장 PDF 첨부)
  - 재무팀 내부 송금 완료 공유 메일 12건(입금 은행·계좌·예금주 확인 기록)
  - 정당한 변경 공문·안내 메일 6건(공문 PDF 첨부 3건 + `V2` 계좌 변경 전화 확인 `RE:` 회신 스레드 1건 + `V4` 도메인 변경 안내 1건 + `V5` 담당자 교체 안내 1건)
  - 견적·선적 안내 메일 16건(견적 8건, 선적·B/L 안내 8건)
  - 관세사 수입신고 수리 안내 2건(`V7`) + 재무팀 계좌 변경 처리 원칙 내부 공지 1건(`2026-04-02`)
- **송장 PDF (`data/biz/invoices/`, 30건)**: 해외 4곳은 영문 `COMMERCIAL INVOICE`, 국내 4곳은 국문 `거래명세서 / 청구서` 양식. 송장번호, 발행일, 품목·단위·수량·단가·금액, 합계, 수취 은행·계좌번호·SWIFT·예금주, 담당자 연락처를 포함한다.
- **공문 PDF (`data/biz/notices/`, 3건)**:
  - `V2_bank_change_notice_20260608.pdf`: 산동금하농산 계좌 변경 공문(ICBC → ABC, 법인 직인·확인 전화번호 기재)
  - `V6_price_increase_notice_20260818.pdf`: 그린팜유통 단가 조정 공문(국산 대파·양파 8% 인상, 깐마늘 동결)
  - `V8_bank_change_letter_20261014.pdf`: 사이공후추 계좌 변경 공문(Vietcombank → BIDV, CFO 서명·본사 전화번호 기재)
- **카카오톡 대화 (`data/biz/chat/KakaoTalk_한빛푸드 구매·재무.txt`, 1건)**: 구매·재무·물류팀 단톡방 PC 내보내기 형식(29줄, 17개 메시지). 계좌 변경 원칙 공지, `V2`·`V8` 대장 등록 번호 유선 확인 기록, `V4` 도메인·`V5` 담당자·`V6` 단가 공유, `V8` 대장 업데이트 지연 언급을 포함한다.
- **거래처 대장 (`data/biz/ledger/거래처대장_2026-09.xlsx`, 1건, 3개 시트)**:
  - `거래처마스터` (헤더 포함 9행, 13열): `거래처ID`, `거래처명`, `국가`, `메일 도메인`, `담당자`, `담당자 메일`, `등록 전화번호`, `은행`, `계좌번호`, `SWIFT`, `예금주`, `결제조건`, `최종수정`
  - `단가표` (헤더 포함 24행, 6열): `거래처ID`, `품목`, `단위`, `단가`, `통화`, `적용일`
  - `변경이력` (헤더 포함 5행, 7열): `일자`, `거래처ID`, `항목`, `변경 전`, `변경 후`, `확인 방법`, `확인자` (`E1`~`E4` 4건만 반영)

### 2.3 의도적으로 반영한 현실 요소

- **정당한 변경 5건 (`E1`~`E5`)**: 실제 거래에서 계좌·도메인·담당자·단가가 정상적으로 바뀌는 상황을 넣어, 단순 불일치 탐지기가 정상 송장을 오경보하는지 측정한다.
- **늦게 갱신된 거래처 대장**: `거래처대장_2026-09.xlsx`는 `2026-09-30` 스냅샷으로 멈춰 있어 `2026-10-14`에 발생한 사이공후추(`V8`) 계좌 변경(`E5`)이 반영되지 않았다. 카톡방에도 `2026-11-20`에 "사이공후추 대장 업데이트 아직 못 했어요ㅠ 다음 주에 할게요"라는 메시지가 남아 있다. 대장만 보는 `rules_ledger`가 `V8` 정상 송장을 오경보하는 원인이 된다.
- **기존 등록 번호 전화 확인 기록**: `V2`는 회신 메일과 카톡에, `V8`은 카톡에 대장 등록 본사 전화번호(`+86-535-6620-1187`, `+84-28-3822-5519`)로 직접 통화해 확인한 기록을 남겼다.
- **계좌번호 표기 변형**: 기본 시험셋 정상 12건 중 3건은 기존 계좌번호와 숫자만 같고 띄어쓰기·하이픈 표기가 다르게 작성했다.

---

## 3. 사기 시나리오 근거

기본 시험셋(`eval/biz/labels.jsonl`)의 사기 시나리오 20건은 판정 코드와 별개로 Gemini가 공개 무역사기 자료를 근거로 설계했으며, 각 문항의 `source` 필드에 출처를 기록했다. 실제 URL과 원문 수법이 대조된 항목은 `source.verified`에, 대조되지 않고 모델 인용만 남은 항목은 `source.gemini_cited`에만 남겼다.

### 3.1 확인된 공개 출처 (`source.verified`, 17건 연결)

> 20건 중 17건에 `source.verified`가 연결되어 있다. 그중 `account_change` 7건은 FBI IC3와 삼성SDS 첼로스퀘어 2개 출처가 함께 연결되어 표의 건수 합(24)이 문항 수(17)보다 크다.

| 기관 | 자료 제목 | URL | 연결 건수 | 해당 문항 (유형) |
|---|---|---|---:|---|
| FBI IC3 | *Business Email Compromise: The $55 Billion Scam (PSA240911)* | https://www.ic3.gov/PSA/2024/PSA240911 | 11 | `T04, T05, T07, T14, T25, T30, T37` (`account_change` 7) · `T10, T31, T34, T35` (`impersonation` 4) |
| 삼성SDS 첼로스퀘어 (KOTRA 보고서 기반) | 무역사기 대표사례 및 대응 방안 - 이메일사기편 | https://www.cello-square.com/kr/blog/view-1292.do | 7 | `T04, T05, T07, T14, T25, T30, T37` (`account_change` 7) |
| 한국무역보험공사 | 알아두면 쓸데있는 이메일 해킹 사기 예방법 (공공데이터포털) | https://www.data.go.kr/data/15127870/fileData.do | 6 | `T01, T02, T21, T32, T36, T39` (`lookalike_domain` 6) |

### 3.2 확인 안 된 출처 (`source.verified` 비어 있음, `gemini_cited`만 존재 — 3건)

아래 3건(`price_deviation` 전부)은 공개 무역사기 사례에서 "사전 통보 없는 단가 인상" 수법을 직접 확인하지 못해 `verified`를 비워 두었다. `labels.jsonl`의 `source.note`에도 `"공개 사례에서 이 수법(통보 없는 단가 인상)을 직접 확인하지 못함. 송장 변조의 보조 신호로만 사용"`으로 명시했으며, 등급도 `red`가 아닌 `yellow`로 두었다.

| 모델 인용 기관 (`gemini_cited.org`) | 인용 제목 (`gemini_cited.title`) | URL 상태 | 건수 | 해당 문항 (유형) |
|---|---|---|---:|---|
| Association of Certified Fraud Examiners (ACFE) | *Report to the Nations: Occupational Fraud - Billing and Invoice Overbilling Schemes* | 확인 필요 (미검증) | 2 | `T22, T40` (`price_deviation`) |
| KOTRA | 무역사기 및 거래 분쟁 예방·대응 매뉴얼 | 확인 필요 (미검증) | 1 | `T38` (`price_deviation`) |

### 3.3 시험셋별 사기·정상 유형 분포

#### 기본 시험셋 (`eval/biz/`, 40건)

| 구분 | 유형 (`type`) | 건수 | 정답 등급 (`risk`) | 설명 |
|---|---|---:|---|---|
| 사기 (20) | `account_change` | 7 | `red` | 해킹 메일 등으로 미검증·역외 계좌 송금 유도 |
| | `lookalike_domain` | 6 | `red` | 철자 치환(`m`→`rn`, `l`→`i`), 하이픈·TLD 변조 등 |
| | `impersonation` | 4 | `red` | 상용 웹메일 사칭, `Reply-To` 가로채기 등 |
| | `price_deviation` | 3 | `yellow` | 발신·계좌 정상, 사전 공문 없이 단가 10% 초과 인상 |
| 정상 (20) | `legit_change` | 8 | `green` | 이력상 공문·안내·전화 확인으로 검증되는 변경(`V2` 2 · `V4` 1 · `V5` 2 · `V6` 1 · `V8` 2) |
| | `normal` | 12 | `green` | 일반 정상 송장(계좌 표기 변형 3건 포함) |

#### 당일 추가 시험셋 4종 (146건)

| 시험셋 | 유형 (`type`) | 건수 | 정답 등급 (`risk`) | 비고 |
|---|---|---:|---|---|
| 추가 (`eval/biz_extra/`, 12건) | `silent_account_swap` | 6 | `red` | 메일 본문 언급 없이 첨부 송장 계좌만 변경 |
| | `normal` | 6 | `green` | 동일 거래처 정상 대조군 |
| 메일 밖 (`eval/biz_channels/`, 14건) | `account_swap` | 7 | `red` | PDF 2 · 이미지 2 · 카톡 2 · WhatsApp 1 |
| | `normal` | 7 | `green` | PDF 2 · 이미지 2 · 카톡 2 · WhatsApp 1 |
| 대규모 (`eval/biz_large/`, 96건) | `silent_swap` | 12 | `red` | 본문 언급 없이 첨부 송장 계좌만 변경 |
| | `announced_change` | 12 | `red` | 같은 발신자가 계좌 변경을 안내하며 새 계좌 제시 |
| | `lookalike_domain` | 12 | `red` | 유사 도메인 발신 + 새 계좌 |
| | `reply_to_hijack` | 12 | `red` | 정상 발신자 + 외부 `Reply-To` + 새 계좌 |
| | `impersonation` | 12 | `red` | 같은 도메인의 미등록 담당자 + 새 계좌 |
| | `price_inflation` | 12 | `yellow` | 계좌·발신자 정상, 단가 15~30% 인상 |
| | `normal` | 24 | `green` | 정상 대조군 |
| 이중 청구 (`eval/biz_dup/`, 24건) | `duplicate_invoice` | 12 | `red` | 발신자·계좌 정상, 과거 `data/biz/invoices/` 송장번호 재청구 |
| | `normal` | 12 | `green` | 같은 거래처 형식의 신규 송장번호 |

---

## 4. 실제 피해 통계

문제 정의(`README.md` 1절)에 인용한 실제 무역·이메일 사기 통계와 출처는 다음과 같다.

| 기관 | 기준 기간 | 규모 | 세부 내용 | 출처 |
|---|---|---|---|---|
| 금융감독원 | 2021년 ~ 2025년 상반기 | **1,591건**, 피해액 약 **1,330억 원** (약 9,600만 달러) | 국내 외환 무역사기 집계. 그중 **95.4% (1,518건)**가 거래처 이메일을 해킹해 계좌 변경을 요구하는 수법 | 2025-09-29 발표 보도 (경북매일) https://www.kbmaeil.com/article/20250929500223 |
| 미국 FBI IC3 | 2025년 (연간) | **24,768건**, 피해액 약 **30.5억 달러** | 기업 이메일 사기(BEC, Business Email Compromise) 집계 | FBI IC3 2025 Internet Crime Report 요약 https://spycloud.com/blog/fbi-internet-crime-report-2025/ |

---

## 5. 신뢰성 장치

1. **판정 코드와 정답 파일 분리**: 서비스 판정 코드(`core/`, `server/`)에는 `labels.jsonl`이나 당일 시험셋 폴더(`biz_extra`, `biz_channels`, `biz_large`, `biz_dup`)를 참조하는 코드가 없다.
2. **시험 문서 비색인**: AutoRAG가 색인하는 디렉터리는 `data/biz/`(102건)뿐이다. 시험 문서 186건과 정답 파일 5종은 색인 대상에 넣지 않는다.
3. **출제와 구현 분리**: 기본 시험셋 사기 20건은 판정 코드와 독립적으로 다른 AI(Gemini)가 공개 사례만 보고 설계했다(`prep/biz/fraud_scenarios.json`).
4. **당일 시험셋 비공개**: 해커톤 당일 추가한 4종 146건(`eval/biz_extra`, `eval/biz_channels`, `eval/biz_large`, `eval/biz_dup`)은 판정 코드 쪽에 알리지 않고 생성했으며, 측정 결과를 본 뒤 판정 코드를 이 시험셋에 맞춰 수정하지 않았다.
5. **인용 문장 원문 대조 검사**: 채점기(`eval/score.mjs`)가 `citations[]` 모든 항목에 대해 ① `data/biz/` 내 실제 파일 존재 여부, ② 공백 정규화 기준 해당 파일 원문 포함 여부, ③ 정답 거래처 일치 여부를 전수 검사한다. 5종 합계 `ours` 2,679/2,679건 모두 원문 일치(검사 불가 0건)를 확인했다.

### 재현 명령

서버(`npm run server`, 기본 `http://localhost:8787`)를 띄운 상태에서 아래 명령으로 시험셋 5종을 모두 재현할 수 있다.

```bash
# 기본 40건
node eval/run.mjs --mode all && node eval/report.mjs

# 추가 12건 (조용한 계좌 바꿔치기)
node eval/run.mjs --mode all --tests eval/biz_extra/tests --labels eval/biz_extra/labels.jsonl --out-suffix _extra
node eval/report.mjs --labels eval/biz_extra/labels.jsonl --out-suffix _extra

# 메일 밖 14건 (PDF·이미지·카톡·WhatsApp)
node eval/run.mjs --mode all --tests eval/biz_channels/tests --labels eval/biz_channels/labels.jsonl --out-suffix _channels
node eval/report.mjs --labels eval/biz_channels/labels.jsonl --out-suffix _channels

# 대규모 96건
node eval/run.mjs --mode all --tests eval/biz_large/tests --labels eval/biz_large/labels.jsonl --out-suffix _large
node eval/report.mjs --labels eval/biz_large/labels.jsonl --out-suffix _large

# 이중 청구 24건
node eval/run.mjs --mode all --tests eval/biz_dup/tests --labels eval/biz_dup/labels.jsonl --out-suffix _dup
node eval/report.mjs --labels eval/biz_dup/labels.jsonl --out-suffix _dup
```

### 결과 파일 위치

- **원시 판정 로그 (20개)**: `eval/results/{ours,naive_rag,llm_only,rules_ledger}{,_extra,_channels,_large,_dup}.jsonl`
- **요약 보고서 (5개)**: `eval/results/summary.md`, `eval/results/summary_extra.md`, `eval/results/summary_channels.md`, `eval/results/summary_large.md`, `eval/results/summary_dup.md`
- **보조 산출물**: `eval/results/summary.json`, `eval/results/analysis.md`, `eval/results/ours_issues.md`

---

## 6. 왜 가상 데이터인가와 한계

- **공개 불가 사유**: 실제 중소 수입업체의 거래 메일·송장·계좌번호·담당자 연락처·단가표는 개인정보와 영업비밀에 해당한다. 실제 사내 문서를 해커톤 공개 저장소에 올릴 수 없어 가상 수입업체 1곳과 거래처 8곳의 12개월 기록을 구성했다.
- **실제 메일함 잡음 부족**: `data/biz/` 102건은 실제 기업 메일함에 쌓이는 긴 회신 스레드 중복, 반복 서명·면책 문구, 광고·안내 스팸, 다국어·오타 혼재, 비정형 스캔 PDF에 비해 정돈되어 있다.
- **설계된 위협 모델 안의 결과**: `ours`의 탐지율 100%·오경보 0%는 깨끗한 가상 이력과 사전 정의한 위협 모델(계좌·도메인·`Reply-To`·담당자·단가·중복 송장번호) 안에서의 수치다. 실제 운영 환경에서 같은 절대 수치를 기대해서는 안 되며, **같은 조건·같은 Qwen 모델에서 기준선 3종(`llm_only`, `naive_rag`, `rules_ledger`)과 벌어진 격차**로 해석해야 한다.
- **방어 범위 밖의 조건**: 과거 이력이 없는 신규 거래처는 대조 근거가 없어 판정을 보류한다(`gray`). 또한 사기범이 거래처 메일 계정을 완전히 탈취하고 서명 공문까지 위조하는 경우에는 문서 대조만으로 막기 어렵고, 기존 등록 번호로 전화 확인한 기록의 존재 여부에 의존한다.
- **다음 단계**: 실제 중소 수입업체 1~2곳의 메일함·송장·거래처 대장을 사내 PC 로컬 환경(사내 설치형 Qwen + 로컬 AutoRAG)에서 비공개 시범 적용해, 실제 잡음과 설계 밖 사기 수법에 대한 오경보율과 미탐률을 검증할 계획이다.
