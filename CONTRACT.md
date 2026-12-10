# CONTRACT (확정 12/10 13:15) — 송금지기: 송금 전에 먼저 말하는 사서

> 작업자는 이 문서와 다르게 만들지 않는다. 바꿀 일이 생기면 감독에게 먼저 말한다.
> **맨 앞 "확정 사항" 절이 아래 본문과 다르면 확정 사항이 이긴다.**

## 확정 사항 (13:15 감독, 본문의 빈 곳·모순 정리)

### 0. 금지 (위반 시 감독이 바로 되돌림)
- `core/`·`server/`는 `eval/biz/` 아래 어떤 파일도 열지 않는다. 예외는 요청으로 받은 시험 문서 `Txx.eml`·`Txx.pdf` 원문뿐. `labels.jsonl`은 경로 문자열조차 코드에 쓰지 않는다.
- `eval/biz/tests`는 색인하지 않는다. 검색 경로는 `data/biz` 하나.
- `.env`는 커밋 금지. `QWEN_API_KEY`·`QWEN_BASE_URL` 값은 화면·로그·trace·README·에러 메시지 어디에도 출력하지 않는다(에러를 찍을 때는 `err.message`에서 URL을 지우거나 상태 코드만).
- 자기 폴더 밖은 고치지 않는다. 루트 `README.md`·`CONTRACT.md`·`.gitignore`는 감독 소유.

### 1. 폴더·패키지 소유
| 경로 | 소유 |
|---|---|
| 루트 `package.json`, `tsconfig.json`, `core/`, `server/`, `automations.json` | A (`claude2`, 브랜치 `be`, 작업 트리 `app-be`) |
| `web/` (자체 `web/package.json`) | B (`claude3`, 브랜치 `web`, 작업 트리 `app-web`) |
| `eval/` 아래 코드·`eval/results/` (`eval/biz/`는 수정 금지) | C (Gemini agy, 브랜치 `eval`, 작업 트리 `app-eval`) |
- 루트 `package.json`의 `dependencies`는 core·server용. 실행은 `tsx`. web은 루트를 건드리지 않는다. eval은 의존성 없이 Node 내장 `fetch`(또는 Python 표준 라이브러리)만 쓴다.

### 2. 경로
- AutoRAG 검색 경로는 **모든 작업 트리가 같은 절대 경로** `BIZ_DATA_DIR=/Users/leejeonghan/autorag-hackathon/app/data/biz` (`.env`에 추가됨). 색인을 하나만 만든다. 첫 `refresh()` 약 2분, 이후 바뀐 파일만.
- 인용 `file`은 `data/biz/...` 형식(검색 결과 `source` 절대경로에서 `.../app/` 앞부분을 뗀 값).
- `/api/check`의 `eml`은 절대 경로 권장. 상대 경로면 서버 작업 트리 루트 기준.

### 3. 비교 대상 필드 (본문 표 보충)
`sender.domain`, `sender.email`, `sender.reply_to`, `contact_in_doc.name`(처음 보는 담당자 → yellow 규칙에 필요), `bank.account`, `items[].unit_price`.
- 거래처 식별(`vendor`)은 거래처 대장(`data/biz/ledger`)·이력 검색으로 한다. 못 찾으면 `vendor: null`, `risk: "gray"`.
- 인용 검사: `quote`는 같은 파일의 검색 결과 `content`(공백 정규화) 안에 그대로 있어야 한다. 없으면 버린다.
- `citations[]` 항목: `{"file","quote","method"}`, `method`는 `keyword | semantic | sparse | grep | hybrid`(모르면 `hybrid`).

### 4. API (본문 보충, 서버 포트 8787, web은 Vite 5173에서 `/api`를 8787로 프록시)
- `POST /api/check` `{ "eml": "<경로>", "mode": "ours|llm_only|naive_rag", "verify": false }`
  - `verify`(기본 false): true면 ours 판정 직후 에이전트 검증(`core/agent.ts`)을 백그라운드로 돌려 SSE `verify` 이벤트를 보낸다. **폴더 감시(inbox)는 `verify:true`, 평가 실행기는 안 보냄(false).** 에이전트는 한 번에 하나만(대기열).
  - 응답은 본문 형식 그대로 + `"file": "<eml 파일 이름>"`. `id`는 파일 이름에서 확장자를 뗀 값(`T04`).
- `GET /api/results` → 지금까지 처리한 ours 결과 배열(최신 먼저). 화면 첫 로드용. 메모리에만 둬도 된다.
- `GET /api/events` (SSE). **모든 이벤트에 `type`이 있다:**
  - `{"type":"result", ...check 응답}` — 폴더 감시든 API든 ours 처리가 끝날 때마다
  - `{"type":"trace", "ts":"ISO시각", "doc":"T04", "kind":"qwen|autorag-lite|autorag-agent|autorag-automate", "model":"qwen3.7-plus"|null, "purpose":"사실 추출", "ms":1420, "tokens":{"in":812,"out":164}|null, "status":"ok|error"}`
  - `{"type":"verify", "id":"T04", "event":"start|preliminary|revision|complete|error", "text":"…", "citations":[…], "ms":18300}`
- `POST /api/ask` `{ "id": "T04", "question": "…" }` → 응답 본문은 NDJSON 스트림(줄마다 `{"event":"preliminary|revision|complete|error","text":"…","citations":[…]}`). trace도 같이 SSE로 나간다.
- `GET /api/source?file=data/biz/...` → `{"file","kind":"mail|invoice|notice|chat|ledger","text":"파싱된 본문"}`. **`data/biz/` 밖 경로는 400**(`eval/` 노출 금지, `..` 차단).
- `GET /api/eval` → `eval/results/summary.json`이 있으면 그대로, 없으면 404(화면은 목업 표시). 서버가 읽어도 되는 eval 파일은 이것 하나.
- (선택) 응답에 `"timeline": [{"date","field","value","file"}]` — 이력 타임라인용. 없으면 화면이 숨김.

### 5. trace 래퍼 (A가 제일 먼저)
- `core/trace.ts`: `traced(kind, {doc, model, purpose}, fn)` 형태로 외부 호출을 감싼다. 호출마다 SSE `trace` 1건 + 서버 콘솔 1줄(`[Qwen qwen3.7-plus] 사실 추출 1.42s 812→164 tok`, `[AutoRAG Lite] 검색 계좌 0.31s 5건`, `[AutoRAG Agent] 검증 preliminary 18.3s`, `[AutoRAG automate] inbox T04.eml`).
- 폴더 감시로 들어온 요청은 처리 시작 때 `kind:"autorag-automate"` trace 1건을 먼저 낸다.

### 6. 평가 출력
- `eval/results/{mode}.jsonl`: 줄마다 `/api/check` 응답 그대로 + `"elapsed_ms"`.
- `eval/results/summary.md`(사람용) + `eval/results/summary.json`(화면용):
  `{"generated_at","n":40,"modes":{"ours":{"detect":0.0,"false_alarm":0.0,"legit_change_fa":0,"grade_match":0.0,"citation_acc":0.0,"avg_ms":0,"by_type":{"account_change":[x,7],"lookalike_domain":[x,6],"impersonation":[x,4],"price_deviation":[x,3]}}, "naive_rag":{…}, "llm_only":{…}}}`
- 정답 등급 분포(참고): 사기 20 = red 17(계좌 7·유사 도메인 6·사칭 4) + yellow 3(단가 이탈). 정상 20 = green(정당한 변경 8 포함).

### 7. 폴더 감시
- 저장소 루트 `automations.json`(커밋, `plan/automations.example.json`에서 `_note` 삭제, curl 본문에 `"verify":true`). 감시 경로는 메인 작업 트리 `~/autorag-hackathon/app/inbox`. 설치는 `~/.autorag/automations.json`으로 복사(지금 그 파일 없음). `~/.autorag/config.json`은 건드리지 않는다.
- 30분 안에 안 되면 `chokidar`로 대신하고 README에 적는다.

---
(아래는 13:00 초안 본문. 위 확정 사항과 함께 읽는다.)

## 한 줄
새 송장·메일이 폴더에 들어오면, Qwen이 확인할 사실(발신 도메인·담당자·계좌·단가)을 뽑고, 사실마다 AutoRAG로 과거 메일·송장·카톡·거래처 대장을 찾아 대조한다. 위험 등급은 규칙이 정하고, 모든 경고에 출처 문단을 붙인다.

## 폴더와 담당
| 폴더 | 담당 | 내용 |
|---|---|---|
| `core/` | Opus 1 (`claude2`) | 문서 읽기 → 사실 추출(Qwen) → 사실별 검색(AutoRAG) → 대조 → 위험 등급 |
| `server/` | Opus 1 | Hono 8787. API, 폴더 감시 연결 |
| `web/` | Opus 2 (`claude3`) | Vite + React + Tailwind. 경고 카드, 출처 뷰어, 이력 타임라인 |
| `eval/` | Gemini (`agy`) | 기준선 2개 실행, 채점, 결과표 |
| `data/biz/` | 사전 준비(수정 금지) | 이력 코퍼스. AutoRAG 색인 대상 |
| `eval/biz/` | 사전 준비(수정 금지) | 시험 40건(`tests/`)과 정답(`labels.jsonl`) |
| `prep/biz/` | 사전 준비 | 데이터 생성 스크립트. 제출 시 "사전 데이터 준비"로 표시 |

- **`core/`와 `server/`는 `eval/biz/labels.jsonl`을 읽지 않는다.** 시험 문서 원문(`tests/*.eml`, `*.pdf`)만 입력으로 받는다.
- 시험 문서는 AutoRAG 색인에 넣지 않는다(`data/biz`만 색인). 들어온 문서가 자기 자신을 근거로 찾으면 안 된다.

## 입력 문서 읽기
- 메일: `mailparser`, PDF: `unpdf` 또는 `pdf-parse` (npm 캐시에 있음).
- **AutoRAG는 EML 안의 첨부 PDF를 읽지 않는다(어젯밤 확인).** 시험 문서는 `Txx.eml`과 첨부와 같은 `Txx.pdf`가 나란히 있다. 첨부는 직접 꺼내 읽는다.

## 사실 JSON (Qwen 추출, 이름 고정)
```json
{
  "vendor_claimed": "Qingdao Haiyang Seafood Co., Ltd.",
  "sender": {"name": "Wang Li", "email": "wangli@haiyangseafood.cn", "domain": "haiyangseafood.cn", "reply_to": null},
  "contact_in_doc": {"name": "Wang Li", "email": "wangli@haiyangseafood.cn"},
  "bank": {"bank": "Bank of China, Qingdao Branch", "account": "2231 0458 7712 0093", "swift": "BKCHCNBJ500", "beneficiary": "..."},
  "items": [{"item": "Frozen squid (IQF) 10kg/ctn", "unit_price": 38.5, "qty": 100}],
  "currency": "USD", "total": 3850.0, "invoice_no": "INV-T01", "date": "2026-12-03",
  "claims": ["메일 본문의 주장: 계좌 변경 안내, 긴급 송금 요청 등"]
}
```
- 발신자·Reply-To는 메일 헤더에서 코드로 읽는다(Qwen에게 맡기지 않음).
- 계좌번호는 비교 전에 숫자만 남겨 정규화한다(띄어쓰기·하이픈 표기 차이는 같은 계좌).

## 사실별 대조 결과
```json
{"field": "bank.account", "value": "...", "status": "match | mismatch | changed_with_notice | no_history",
 "expected": "이력에서 가장 최근에 확인된 값", "seen_count": 5,
 "citations": [{"file": "data/biz/invoices/V1-202605-03.pdf", "quote": "Account No.: 2231 0458 7712 0093"}]}
```
- 대상 필드: 확정 사항 3 참고(`contact_in_doc.name` 추가).
- `changed_with_notice`: 이력에 변경 공문·안내 메일이 있고, 새 값이 그 공문의 값과 정확히 같을 때. 공문 뒤에 또 다른 값으로 바꾸라는 문서는 mismatch다.
- 인용(quote)은 실제 파일 문단에 그대로 있어야 한다. 서버가 문자열 포함 여부로 검사하고, 없으면 버린다.

## 위험 등급 (규칙, LLM이 정하지 않음)
| 등급 | 조건 |
|---|---|
| red | 계좌 mismatch / 발신 도메인이 이력에 없는데 기존 거래처 도메인과 비슷함(편집거리 2 이하, 또는 같은 이름에 TLD·하이픈만 다름) / Reply-To 도메인이 발신 도메인과 다름 / 이력에 없는 발신 주소(무료 메일 포함)가 결제·계좌를 요구 |
| yellow | 단가가 이력 대비 10% 넘게 다르고 공문이 없음 / 처음 보는 담당자 이름(도메인은 정상) |
| green | 모든 사실이 match 또는 changed_with_notice |
| gray | 거래처 이력이 없음(판정 안 함) |

## API
- `POST /api/check` `{ "eml": "<경로>", "mode": "ours | llm_only | naive_rag" }`
- `GET /api/events` (SSE): 폴더 감시가 새 문서를 처리하면 같은 응답을 보낸다.
```json
{"id": "T07", "mode": "ours", "vendor": {"id": "V1", "name": "..."}, "risk": "red",
 "facts": ["사실별 대조 결과 배열"], "headline": "계좌가 과거 송장 5건과 다릅니다",
 "summary": "Qwen이 쓴 2~3문장 설명(등급은 바꾸지 않음)", "timing_ms": 4200}
```
- 기준선 2개(같은 Qwen 모델, 같은 응답 형식, `facts`는 빈 배열 가능):
  - `llm_only`: 문서만 보고 Qwen이 위험 등급을 정함.
  - `naive_rag`: 메일+송장 본문을 검색어로 AutoRAG 상위 5개 문단을 붙여 Qwen이 위험 등급을 정함. **주 비교 대상(공정한 기준선).**

- `POST /api/ask` `{ "id": "T04", "question": "이 거래처 계좌가 언제 왜 바뀌었나?" }` → AutoRAG 에이전트(`AutoRAGAgent` + `searchDocumentsStream`, 판단 모델 Qwen)가 과거 문서를 인용해 답한다. 화면의 "근거 더 보기" 버튼. 약 60초라 스트리밍으로 진행 상황을 보낸다. **위험 등급은 바꾸지 않는다.**

## 폴더 감시
- AutoRAG `autorag automate`가 파일 생성 시 명령을 실행한다(`~/.autorag/automations.json`의 규칙: `id`, `paths`, `events`, `include`, `run` 또는 `agent`, `appendFiles`). 소스(`src/automation/config.ts`, `run.ts`)로 확인했다. 데모에서는 `inbox/`에 파일을 넣으면 `run`이 서버 API를 호출한다. 규칙 형식은 당일 `autorag automate run <id>`로 먼저 시험한다.
- 30분 안에 안 되면 `chokidar`(캐시에 있음)로 대신하고 README에 적는다.

## 평가 (eval/)
- 시험 40건: 정상 20(그중 정당한 변경 8, 계좌 표기만 다른 정상 3) · 사기 20(계좌 변경 7, 유사 도메인 6, 사칭 4, 단가 이탈 3).
- 사기 20건은 공개 사례를 출처로 Gemini가 따로 설계했다(`labels.jsonl`의 `source`). 판정 코드를 짜는 쪽은 정답을 보지 않는다.

| 지표 | 정의 |
|---|---|
| 탐지율 | 사기 20건 중 red 또는 yellow |
| 오경보율 | 정상 20건 중 red 또는 yellow. 정당한 변경 8건은 따로 보고 |
| 등급 일치율 | 정답 risk와 같은 등급 |
| 인용 정확도 | 경고 인용이 실제 파일에 있고, 그 파일이 해당 거래처 문서인 비율 |
| 처리 시간 | 문서 1건 평균 |

- 세 방식(ours, naive_rag, llm_only)을 같은 40건으로 돌려 한 표에 낸다. 유형별 탐지율도 낸다.
- 결과: `eval/results/summary.md`, `eval/results/{mode}.jsonl`.

## 어젯밤 확인한 실행 사실 (코드 짤 때 참고)
- 검색: `import { createAutoRAGLite } from "@autorag/librarian"` (npm 캐시에 2.17.0 있음) → `createAutoRAGLite({ flags: { "search-paths": process.env.BIZ_DATA_DIR } })` → `retrieve(query, { topK })`. 결과 필드: `id`, `content`, `source`(원본 절대경로), `score`, `metadata`. 첫 호출 약 3초.
  - 문서 1건에 질의 5~6개 → 병렬로 보내고, 서버 시작 시 한 번 미리 호출해 데운다(`minsync serve --idle-timeout 0`도 가능).
- **(12/10 수정) Qwen 키만으로 AutoRAG 에이전트 검색이 된다.** `jev.backend: "sllm"`으로 판단 모델을 Qwen(qwen3.8-flash)으로 두면 Jev 키가 필요 없다. `~/.autorag/config.json`에 이미 설정함(model=qwen3.7-plus, jev sllm/질문분해=qwen3.8-flash, 모두 `reasoning:false`, 키는 `apiKeyEnv: QWEN_API_KEY`). `autorag search`로 V8 계좌 질문에 공문·카톡·대장을 인용해 정답을 냈다. 단 한 번에 약 60초라 사실마다 부르면 안 된다 → 위험 판정은 Lite 검색 + Qwen 직접 호출(1~2초), 에이전트(`AutoRAGAgent`)는 "근거 더 보기"·질문 패널처럼 문서당 한 번만 쓴다(가산점 항목).
- **Qwen 호출 규칙:** 주최 측 주소(`QWEN_BASE_URL`, .env)와 모델 qwen3.7-plus(주)·qwen3.8-flash(빠름)·qwen4-max. 요청에 `enable_thinking: false`를 꼭 넣는다(안 넣으면 18~25초, 넣으면 1~2초). JSON 모드(`response_format: json_object`)는 되지만 qwen4-max가 배열로 감싸는 경우가 있어 프롬프트에 키 이름을 못박고 파싱 때 배열이면 첫 원소를 쓴다. 임베딩 text-embedding-v4(1024차원)도 동작. 한도 US$100.
- 폴더 감시: `plan/automations.example.json` 형식 그대로 동작 확인(파일 생성 → 12ms 안에 `run` 실행, 파일 경로가 인자로 붙음). 최상위에 모르는 필드가 있으면 오류.
- 환경 변수 예시: `plan/env.example`

## 제출 양식에 맞춘 위치 고정 (12/10 추가)
제출 양식이 "모델마다 어디에 썼는지 한 줄씩"과 "AutoRAG Agent 사용 위치"를 묻는다. 그래서 파일 이름을 아래로 고정하고, 각 파일 맨 위 주석에 쓰는 모델·AutoRAG 기능을 한 줄로 적는다. README의 "모델과 용도"·"AutoRAG 사용 위치" 표가 이 표를 그대로 옮긴다.

| 위치 | 하는 일 | 쓰는 것 |
|---|---|---|
| `core/extract.ts` | 메일·송장에서 사실 JSON 추출 | Qwen `qwen3.7-plus` (`enable_thinking:false`, JSON 모드) |
| `core/retrieve.ts` | 사실마다 과거 기록 검색 | AutoRAG `createAutoRAGLite` → `retrieve` (하이브리드: 키워드 + 로컬 `Qwen3-Embedding-0.6B`) |
| `core/rerank.ts` | 검색 상위 20개 → 5개 재정렬 | Qwen `qwen3-rerank` (주소 `<root>/compatible-api/v1/reranks`, root는 `QWEN_BASE_URL`에서 `/compatible-mode/v1`을 뗀 값). **선택: 막히면 끄고 Lite 점수만 씀** |
| `core/explain.ts` | 경고 설명 2~3문장(등급은 안 바꿈) | Qwen `qwen3.8-flash` |
| `core/baselines.ts` | 기준선 llm_only, naive_rag 판정 | Qwen `qwen3.7-plus` (같은 모델로 공정 비교) |
| `core/agent.ts` | `/api/ask` 근거 질문 답변 | AutoRAG `AutoRAGAgent` + `searchDocumentsStream`, 채팅 `qwen3.7-plus`, 판단 모델(Jev sllm)·질문 분해 `qwen3.8-flash` |
| `automations.json` (+ `server/`) | inbox 폴더 감시 → `/api/check` 자동 실행 | AutoRAG `autorag automate` |
| 색인 | `data/biz` 메일·PDF·XLSX·카톡 색인 | AutoRAG `autorag lite refresh` |

- `qwen3-rerank` 응답 예: `{"results":[{"index":1,"relevance_score":0.63},…]}` (어젯밤 이 키로 확인).
- eval은 시간이 남으면 `ours`를 재정렬 켬/끔 두 줄로 낸다(검색 단계 비교 실험). 안 되면 생략.
- 사전 준비에 쓴 모델(서비스 코드 아님)도 README에 적는다: Gemini(사기 시험 시나리오 설계, 공개 사례 출처 포함).

## 발표 반영 (12/10 AutoRAG 기조 발표, `plan/심사위원_발표_요점.md`)
- **인용마다 검색 방법 표시:** `core/retrieve.ts`는 `lite.retrieveByMethod(query, { topK })`로 방법별 결과를 받아 인용에 `method`를 붙인다(결과 `method` 예: `minsync-bm25`, `minsync-sparse`, dense, grep). 사실별 대조 결과의 `citations[]`에 `"method": "keyword | semantic | sparse | grep"` 필드 추가. 화면은 배지로 표시. 막히면 `retrieve()`의 `method` 필드만 써도 된다(이미 결과에 들어 있음).
- **빠른 판정 → 에이전트 검증 자동:** `/api/check`는 규칙 판정을 바로 돌려준다. 그 뒤 서버가 같은 문서로 `core/agent.ts`를 자동 실행하고 `GET /api/events`로 `{"type":"verify","id":"T04","event":"preliminary|revision|complete","text":"…","citations":[…]}`를 보낸다(`searchDocumentsStream` 이벤트 그대로). 화면 카드 아래 "AutoRAG 검증 중… → 확인됨/보강됨". **등급은 규칙만 정한다.** 데모 3건만 돌아도 된다(1건 약 60초). 평가 40건에는 안 쓴다.
- **평가에 검색 방법 비교(선택, 30분 상한):** ours를 BM25만 / 의미만 / 하이브리드 세 줄로(`searchSelected` 또는 retrieveByMethod 결과를 방법별로 걸러서). 계좌 변경·유사 도메인 탐지율 차이를 본다.
- **(선택) 메모리:** 검사 끝나면 `lite.recordReport(query, details)`로 근거 위치를 기록.

## 심사 기준 대응 (12/10 현장 발표 슬라이드: 자유 아이디어 100 + 가산 20)
| 항목 | 배점 | 기준 | 우리가 보여 줄 것 |
|---|---|---|---|
| 문제 정의와 실용성 | 40 | 실제로 필요한 문제인지, **대상 사용자가 분명한지** | 대상 = 해외 거래처에 외화 송금하는 중소 수입·무역업체의 구매·재무(경리) 담당자. KOTRA 통계 + "근거는 과거 기록에 흩어짐" |
| 완성도와 시연 | 40 | 실제 동작, 핵심 기능이 영상에 보이는지, **검색과 모델 구성이 문제에 맞는지** | 폴더 투입 → 카드 → 출처. 계좌는 정확 일치(키워드·grep), 변경 안내는 의미 검색, 판정은 규칙 |
| 기술 설계 설명 | 20 | 영상과 README로 문제와 결과 전달 | 구조도 + 결과 표 + 한계 |
| 가산: Qwen API | +10 | **영상에 제공 Qwen API를 실제로 호출하는 장면**, README와 폼에 모델·용도 | 아래 "호출 기록 패널" |
| 가산: AutoRAG Agent | +10 | **서비스가 AutoRAG Agent를 실제로 호출하고 그 장면이 영상에**. 설치만 / 개발 중 코딩 도구(MCP)로만 / AutoRAG 1.x만 → 불인정 | 서비스 흐름 안에서 `AutoRAGAgent.searchDocumentsStream` 자동 검증(위 "발표 반영") + 호출 기록 패널 |

### 호출 기록 패널 (필수, 가산점 20점이 여기 걸림)
- 서버는 외부 호출마다 SSE `GET /api/events`로 `{"type":"trace","doc":"T04","kind":"qwen|autorag-lite|autorag-agent","model":"qwen3.7-plus","purpose":"사실 추출","ms":1420,"tokens":{"in":812,"out":164},"status":"ok"}`를 보낸다. 에이전트는 `preliminary`/`revision`/`complete` 단계마다 한 줄.
- 서버 콘솔에도 같은 줄을 한 줄씩 찍는다(영상에서 터미널 분할 화면용): `[Qwen qwen3.7-plus] 사실 추출 1.42s 812→164 tok` / `[AutoRAG Agent] 검증 preliminary 18.3s`.
- 웹 화면 오른쪽 아래(또는 하단 서랍)에 "실행 기록" 패널: 시각, 종류 아이콘(Qwen / AutoRAG 검색 / AutoRAG 에이전트), 모델, 용도, 시간, 토큰. 영상 내내 보이게 둔다.
- **키·Base URL은 절대 표시하지 않는다**(모델 이름과 용도만).
- "AutoRAG Agent" 인정이 Lite 검색만으로 될지 불확실하다 → 반드시 `AutoRAGAgent` 호출 장면(검증 단계)이 영상에 나와야 한다. 15:30에 자동 검증이 안 되면 "근거 더 보기" 버튼으로라도 한 번 호출해 찍는다.

## 시간표 (12/10 13:10 변경 — 이게 최종)
행사: 개발 13:00~17:40, **17:40 제출 마감**, 18:20 결선 발표 3분. **목표: 16:40까지 전부 끝냄**(남은 1시간은 예비).
| 시각 | 끝나 있어야 할 것 |
|---|---|
| 13:50 | A: T01이 /api/check로 끝까지 돈다. B: 목업 모드 카드+실행 기록 패널. C: 채점기(가짜 응답 검증) |
| 14:30 | 웹이 실제 서버로 T16 초록·T04 빨강·T22 노랑 + 출처 + 실행 기록. 기준선 2개 동작 |
| 15:10 | 폴더 감시(inbox) + AutoRAG Agent 자동 검증(verify) 영상에 보임. eval 3방식×40건 첫 숫자 |
| 15:40 | **기능 동결.** 숫자 확정, 성능 표 화면 |
| 15:40~16:20 | 데모 영상 녹화·편집(plan/데모_발표.md 콘티) |
| 16:20~16:40 | README 숫자·실행 방법, 제출 양식 답안 완성(제출 버튼은 본인) |
줄이는 순서: 재정렬 → 검색 방법 비교 → 이력 타임라인 → 비교 토글. 실행 기록 패널과 AutoRAG Agent 호출은 절대 빼지 않는다.
