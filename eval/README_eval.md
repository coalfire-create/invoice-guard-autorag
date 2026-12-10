# 평가 방법 및 시험셋

## 0. 한눈에: 시험셋 5종 · 방식 4종

| 시험셋 | 폴더 | 건수 | 만든 때·방법 | 노리는 것 |
|---|---|---:|---|---|
| 기본 | `eval/biz/` | 40 (사기 20 · 정상 20, 정당한 변경 8) | 행사 전 사전 데이터 준비(`prep/biz/`), 사기 시나리오는 공개 사례 출처(`labels.jsonl`의 `source`) | 계좌 변경·유사 도메인·사칭·단가 이탈, 정당한 변경을 오경보 없이 통과 |
| 추가: 조용한 바꿔치기 | `eval/biz_extra/` | 12 (사기 6 · 정상 6) | **당일**, `eval/make_extra.py` — 기본 정상 문서에서 첨부 송장의 계좌 한 줄만 바꾼 사기 6 + 그대로 둔 대조군 6 | 메일 본문에는 변경 언급이 없고 송장 계좌만 다른 경우 |
| 이메일 밖 경로 | `eval/biz_channels/` | 14 (사기 7 · 정상 7) | **당일**, `eval/make_channels.py` — 추가셋 송장을 PDF 단독 4 · 사진/스캔 PNG 4 · 카카오톡 4 · WhatsApp 2로 | 메일 헤더가 없는 포털·팩스 PDF, 사진, 메신저로 온 계좌 |
| 대규모 | `eval/biz_large/` | 96 (사기 72 · 정상 24) | **당일**, `eval/make_large.py` — 기본 정상 12건마다 사기 변형 6가지(silent_swap · lookalike_domain · reply_to_hijack · impersonation · announced_change · price_inflation) + 정상 대조 2 | 같은 거래처·같은 문서에서 변형별로 고르게 |
| 이중 청구 | `eval/biz_dup/` | 24 (사기 12 · 정상 12) | **당일**, `eval/make_dup.py` — 같은 거래처의 과거 송장번호를 다시 쓴 사기 12 + 새 번호를 쓴 대조군 12 | 계좌·주소·단가는 모두 같고 "이미 받은 송장"인지만 다른 경우(대장에는 없는 정보) |

- **당일 추가한 시험셋 4종(추가 12 · 이메일 밖 14 · 대규모 96 · 이중 청구 24)은 판정 코드 쪽(작업자 A의 `core/`·`server/`)에 알리지 않고 만들었다.** 판정 코드는 이 시험 문서·정답을 열지 않으며(정답 경로 문자열도 코드에 없음), 결과를 본 뒤 판정 코드를 이 시험셋에 맞춰 고치지 않았다. 오답 분석(`eval/results/analysis.md`)은 판정 코드 동결 뒤의 사후 정리다.
- 모든 시험 문서는 AutoRAG 색인(`data/biz/`)에 넣지 않는다.

| 방식 | 하는 일 | 모델 |
|---|---|---|
| `llm_only` (Qwen만) | 과거 기록 없이 들어온 문서만 보고 등급 판정 | Qwen `qwen3.7-plus` |
| `naive_rag` (일반 RAG) | 문서 본문 앞부분을 검색어로 AutoRAG 상위 5개 문단을 붙여 판정 | Qwen `qwen3.7-plus` + AutoRAG Lite |
| `rules_ledger` (규칙+대장만, 절제 실험) | 송금지기와 **같은** 사실 추출·대조·등급 규칙, 근거 검색만 거래처 대장(`data/biz/ledger/`)으로 제한 | 송금지기와 같음 |
| `ours` (송금지기) | 사실 추출(Qwen) → 사실마다 AutoRAG 하이브리드 검색(메일·송장·공문·카톡·대장) → 대조 → 규칙 등급 | 추출 `qwen3.8-flash`, 설명 `qwen3.8-flash`, AutoRAG Lite |

- `rules_ledger`는 "규칙만 있으면 RAG 없이도 되지 않나?"에 답하는 절제 실험이다. 규칙은 같고 근거만 다르다.
- 결과 파일: `eval/results/{mode}{,_extra,_channels,_large,_dup}.jsonl`, 보고서 `summary{,_extra,_channels,_large,_dup}.md`.
- 채점: `node eval/score.mjs --mode <m> [--labels eval/biz_X/labels.jsonl --out-suffix _X]`, 보고서: `node eval/report.mjs [--labels ... --out-suffix ...]`, 오답 분석: `python3 eval/make_analysis.py`.

### 결과 요약 (각 summary*.md에서 옮김)

| 시험셋 | 송금지기 | 일반 RAG | Qwen만 | 규칙+대장만 |
|---|---|---|---|---|
| 기본 40: 탐지 / 오경보 / 정당한 변경 오경보 | 20/20 · 0/20 · 0/8 | 20/20 · 2/20 · 1/8 | 16/20 · 2/20 · 0/8 | 20/20 · 3/20 · 2/8 |
| 추가 12 (조용한 바꿔치기): 탐지 / 오경보 | 6/6 · 0/6 | 6/6 · 1/6 | 1/6 · 1/6 | 6/6 · 1/6 |
| 이메일 밖 14: 탐지 / 오경보 | 7/7 · 0/7 | 7/7 · 5/7 | 7/7 · 7/7 | 7/7 · 1/7 |
| 대규모 96: 탐지 / 오경보 | 72/72 · 0/24 | 67/72 · 5/24 | 46/72 · 4/24 | 72/72 · 2/24 |
| 이중 청구 24: 탐지 / 오경보 | 12/12 · 0/12 | 3/12 · 2/12 | 2/12 · 2/12 | 1/12 · 1/12 |


## 1. 기본 시험셋 구성 (`eval/biz/`, 총 40건)

| 구분 | 세부 유형 | 건수 | 정답 등급 (`risk`) | 비고 |
|---|---|---:|---|---|
| **정상 (20건)** | 일반 정상 (`normal`) | 12 | `green` | 계좌번호 띄어쓰기·하이픈 표기 변형 3건 포함 |
| | 정당한 변경 (`legit_change`) | 8 | `green` | 과거 공문·안내 메일·카톡 전화 확인·대장 이력으로 검증 가능한 계좌·도메인·담당자·단가 변경 |
| **사기 (20건)** | 계좌 변경 (`account_change`) | 7 | `red` | 해킹 메일 등으로 미검증·역외 계좌 송금 유도 |
| | 유사 도메인 (`lookalike_domain`) | 6 | `red` | 철자 치환(`m`→`rn`, `l`→`i`), 하이픈·TLD 변조 등 |
| | 사칭 (`impersonation`) | 4 | `red` | 상용 웹메일 사칭, `Reply-To` 바꿔치기 등 |
| | 단가 이탈 (`price_deviation`) | 3 | `yellow` | 발신·계좌는 정상이나 사전 공문 없이 단가 10% 초과 인상(보조 신호) |

- **코퍼스와의 격리**: AutoRAG 색인 대상은 가상 12개월 거래 이력 `data/biz/`(메일 67건, 송장 PDF 30건, 공문 PDF 3건, 카톡 1건, 거래처 대장 XLSX 1건, 총 102개 파일)만 사용한다. `eval/biz/tests/`(40개 `.eml` + 첨부 `.pdf`)와 정답 `eval/biz/labels.jsonl`은 색인에 넣지 않으며, 판정 코드(`core/`, `server/`)는 `labels.jsonl`을 열지 않는다.
- **사기 시나리오 설계 및 출처 검증**: 사기 20건은 판정 코드와 별개로 Gemini가 공개 무역사기 자료를 근거로 설계했다(`eval/biz/labels.jsonl`의 `source`). 17건은 실제 확인 가능한 공개 자료(한국무역보험공사, 삼성SDS 첼로스퀘어/KOTRA 기반, FBI IC3 PSA240911)와 연결되어 있으며(`source.verified`), 단가 이탈 3건은 공개 사례 직접 근거가 없어 송장 변조의 보조 신호(`yellow`)로만 사용한다.

## 2. 측정 방법

### 비교 조건
- 같은 시험셋으로 네 방식(아래 3개 + 절제 실험 `rules_ledger`)을 순차 실행해 비교한다. 기준선 판정 모델은 `qwen3.7-plus`.
  1. `llm_only`: 과거 기록 검색 없이 입력 메일·송장만 보고 LLM이 위험 등급 판정.
  2. `naive_rag`: 메일·송장 본문을 질의로 AutoRAG 상위 5개 문단을 붙여 LLM이 판정(주 비교 기준선).
  3. `ours` (**송금지기**): 사실 추출(Qwen) → 사실별 AutoRAG 하이브리드 검색·대조 → 규칙 기반 등급 판정.
- 평가 실행(`eval/run.mjs`) 시 `POST /api/check`에 `verify` 필드를 보내지 않아(`false` 기본값) 판정 단계 지연과 에이전트 검증 비용을 제외하고 측정한다.

### 평가 지표 (`eval/score.mjs`)
- **탐지율 (`detect`)**: 사기 20건 중 `red` 또는 `yellow`로 판정한 비율. 미응답·오류 건은 놓침(미탐)으로 센다.
- **오경보율 (`false_alarm`)**: 정상 20건 중 `red` 또는 `yellow`로 잘못 경고한 비율.
- **정당한 변경 오경보 (`legit_change_fa`)**: `type=legit_change` 8건 중 `red` 또는 `yellow`로 오경보한 건수(0~8).
- **등급 일치율 (`grade_match`)**: 40건 전체 중 예측 `risk`가 정답 `risk`(`red`/`yellow`/`green`)와 정확히 일치한 비율.
- **인용 정확도 (`citation_acc`)**: 제시된 `citations[]` 중 ① `file`이 `data/biz/` 아래 실제 파일이고, ② `quote`가 공백 정규화 기준으로 해당 파일 본문에 포함되며, ③ 해당 시험 문서의 정답 거래처(`vendor`, 다중 거래처 파일인 대장·카톡은 인용문 자체에 해당 거래처 식별자가 포함)와 일치하는 비율.
  - `.txt`/`.csv`/`.eml`은 직접 디코딩해 읽고, `.pdf`·`.xlsx`는 `pdftotext`가 있으면 우선 사용하며 없으면 `autorag lite`의 파싱 미러(`.autorag/parsed/files/*.md`)를 사용한다. 둘 다 없는 경우 "검사 불가(`unverifiable`)"로 따로 세고 분모에서 제외한다.
- **평균 처리 시간 (`avg_ms`)**: 정상 응답 1건당 서버 왕복 소요 시간(`elapsed_ms`) 평균.
- **유형별 탐지율 (`by_type`)**: 사기 4유형(`account_change` 7, `lookalike_domain` 6, `impersonation` 4, `price_deviation` 3) 각각의 탐지 건수/전체 건수.

### 실행 및 보고서 생성 명령
```bash
# 1. 가짜 응답 3종으로 채점기·보고서 파이프라인 사전 검증
node eval/score.mjs --verify-fake
node eval/report.mjs --fake

# 2. 서버(기본 http://localhost:8787) 기동 후 평가 실행
node eval/run.mjs --mode all

# 3. 채점 및 결과표 생성 (eval/results/summary.md, summary.json)
node eval/report.mjs
```

## 3. 한계
- **가상 코퍼스의 단순성**: `data/biz/` 102개 문서는 가상으로 생성한 이력이므로 실제 무역업체 메일함의 스레드 중복, 긴 서명·면책 문구, 다국어 혼재 등 잡음이 적다. 따라서 절대 탐지율 수치보다 **동일 40건에서의 기준선(`llm_only`, `naive_rag`) 대비 격차**를 핵심 근거로 해석해야 한다.
- **신규 거래처 판정 보류 (`gray`)**: 과거 거래 이력이 없는 신규 거래처는 대조 근거가 없어 위험 여부를 확정하지 않고 `gray`로 분류한다.
- **계정 탈취 + 공문 위조 동시 발생**: 사기범이 거래처 메일 계정을 완전히 탈취한 뒤 서명 공문까지 정교하게 위조할 경우, 과거 메일·공문만으로는 판별하기 어려워 내부 카톡·대장의 **기존 등록 번호 유선 확인 기록** 존재 여부에 의존한다.
- **단가 이탈 3건의 성격**: `price_deviation` 3건은 공개 BEC 사례에서 직접 확인된 수법이 아닌 보조 신호(`yellow`)로 설계되어, 정상적인 계절·원가 변동과의 구분에는 구매 담당자의 맥락 확인이 추가로 필요하다.
- **첨부 PDF 처리 제약**: AutoRAG 색인 파이프라인은 `.eml` 본문과 별도 저장된 `.pdf`는 읽지만 `.eml` 내부에 base64로 첨부된 PDF는 직접 파싱하지 않으므로, 입력 메일 첨부 추출은 서비스가 별도로 수행해야 한다.
