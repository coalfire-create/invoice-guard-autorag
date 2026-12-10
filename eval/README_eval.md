# 평가 방법 및 시험셋 (README 평가 절 초안)

## 1. 시험셋 구성 (`eval/biz/`, 총 40건)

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
- 동일 판단 모델(`qwen3.7-plus`)과 동일 40건 시험셋(`T01.eml`~`T40.eml`)으로 세 방식을 순차 실행해 비교한다.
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

# 2. 서버(기본 http://localhost:8787) 기동 후 3방식 × 40건 평가 실행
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
