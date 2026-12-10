# 송금지기: 송금 전에 먼저 말하는 사서

> 거래처 메일이 해킹되면 송장은 완벽하게 정상으로 보입니다. 다른 건 계좌번호 한 줄뿐입니다.
> 송금지기는 새 송장이 들어오는 순간 과거 메일·송장·카톡·거래처 대장과 사실 하나하나를 대조합니다. 그리고 **"이 계좌는 10월에 공문과 전화로 확인한 계좌와 다릅니다"**를 출처와 함께 먼저 알려 줍니다.

![빨강 경고 화면](docs/screens/01_red_T04.png)

- 데모 영상: __ (화면 오른쪽 아래 '실행 기록' 패널에 Qwen API·AutoRAG 검색·AutoRAG Agent 호출이 실시간으로 찍힙니다)
- AutoRAG 해커톤 2026 · 자유 아이디어 트랙 · 개인 참가

## 1. 해결하려는 문제
**대상 사용자:** 해외 거래처에 외화로 대금을 송금하는 **중소 수입·무역업체의 구매·재무(경리) 담당자**. 보안팀이 없고, 송금 전 확인을 사람이 메일함·카톡·엑셀 대장을 뒤져서 합니다.

- 무역 이메일 사기는 거래처 메일을 해킹하거나 유사 도메인을 써서 계좌 변경을 요구합니다. 금융감독원 집계로 2021년~2025년 상반기 국내 외환 무역사기는 1,591건, 피해액 약 1,330억 원(약 9,600만 달러)이고, 그중 95.4%(1,518건)가 거래처 메일을 해킹해 계좌 변경을 요구하는 수법입니다([2025-09-29 발표 보도](https://www.kbmaeil.com/article/20250929500223)). 미국 FBI IC3 집계로는 2025년 한 해 기업 메일 사기(BEC)가 24,768건, 약 30.5억 달러입니다.
- 사기 메일은 문서 자체로는 정상입니다. **판단 근거는 그 회사의 과거 기록**에 흩어져 있습니다: 메일함(EML), 송장(PDF), 카톡 대화, 거래처 대장(엑셀).
- 이 기록은 회사 밖으로 나갈 수 없습니다. 그래서 로컬에서 여러 형식을 색인·검색하는 AutoRAG가 맞습니다.

## 2. 어떻게 동작하나
![구조](docs/architecture.png)

```
새 메일/송장 → inbox 폴더 ─(AutoRAG automate 폴더 감시)─▶ POST /api/check
  ① 사실 추출 (Qwen): 발신 도메인·담당자·계좌·단가. 발신자·Reply-To는 메일 헤더에서 코드로 읽음
  ② 사실마다 AutoRAG 검색 (과거 EML·PDF·카톡·XLSX, 키워드 + 의미 하이브리드)
  ③ 대조: 일치 / 불일치 / 공문으로 변경됨 / 이력 없음 + 인용이 원문에 실제로 있는지 검사
  ④ 위험 등급 = 규칙 (빨강·노랑·초록·회색). LLM은 등급을 정하지 않음
  ⑤ 화면 카드 + 출처 문단 (약 6초)
  ⑥ 그 뒤 AutoRAG Agent가 자동으로 과거 문서를 다시 찾아 근거를 검증·보강 (preliminary → complete)
```
- **판정은 규칙이, 근거는 검색이 맡습니다.** LLM이 "괜찮아 보인다"고 넘길 수 없습니다.
- **바뀌었다고 다 사기는 아닙니다.** 변경 공문과 기존 번호로 전화 확인한 기록이 있고, 새 값이 공문의 값과 정확히 같으면 초록입니다. 공문 뒤에 또 다른 계좌로 바꾸라는 메일은 빨강입니다.
- 계좌번호는 띄어쓰기·하이픈을 지우고 숫자만 비교합니다. 도메인은 편집거리 2 이하이거나 TLD·하이픈만 다르면 유사 도메인으로 봅니다.

| 등급 | 조건 |
|---|---|
| 빨강 | 계좌 불일치 / 이력에 없는데 기존 거래처와 비슷한 발신 도메인 / Reply-To 도메인이 발신 도메인과 다름 / 이력에 없는 주소가 결제·계좌를 요구 |
| 노랑 | 단가가 이력 대비 10% 넘게 다르고 공문 없음 / 처음 보는 담당자(도메인은 정상) |
| 초록 | 모든 사실이 일치하거나 공문으로 정당하게 변경됨 |
| 회색 | 거래처 이력이 없음(판정 안 함) |

## 3. 결과: 시험 40건, 같은 Qwen으로 세 방식 비교
| 방식 | 탐지율 (사기 20) | 오경보율 (정상 20) | 정당한 변경 오경보 (8) | 등급 일치 (40) | 인용 정확도 | 문서당 시간 |
|---|---|---|---|---|---|---|
| Qwen만 (문서만 보고 판단) | 80% (16/20) | 10% (2/20) | 0/8 | 85% | — | 3.7초 |
| Qwen + 일반 RAG (비슷한 문단 5개) | 100% (20/20) | 10% (2/20) | 1/8 | 95% | — | 4.8초 |
| **송금지기** (사실별 검색 + 규칙) | **100% (20/20)** | **0% (0/20)** | **0/8** | **100%** | **100% (579/579)** | 6.4초 |

유형별 탐지율(송금지기 / 일반 RAG / Qwen만): 계좌 변경 7/7·7/7·7/7 · 유사 도메인 6/6·6/6·5/6 · 사칭 4/4·4/4·4/4 · 단가 이탈 3/3·3/3·**0/3**

### 추가 시험: 평소와 똑같은 송장, 계좌번호 한 줄만 바뀐 경우 (12건)
발신 주소·담당자·본문이 평소와 똑같고 계좌 언급도 없는데, 첨부 송장 PDF의 계좌번호만 다른 사기 6건과, 같은 거래처의 정상 송장 6건입니다(`eval/biz_extra/`, 생성 코드 `eval/make_extra.py`).

| 방식 | 탐지 (사기 6) | 오경보 (정상 6) | 등급 일치 (12) | 문서당 시간 |
|---|---|---|---|---|
| Qwen만 | **1/6** | 1/6 | 50% | 3.2초 |
| Qwen + 일반 RAG | 6/6 | 1/6 | 92% | 4.9초 |
| **송금지기** | **6/6** | **0/6** | **100%** | 4.9초 |

문서만 보는 Qwen은 6건 중 1건만 잡았습니다. 과거 기록을 찾아봐야만 알 수 있는 사기이기 때문입니다. 과거 기록을 붙인 일반 RAG도 잡지만 정상 송장 1건을 사기로 봤습니다. 사실마다 검색하고 규칙으로 판정하면 둘 다 맞혔습니다.

**왜 추가했나:** 40건을 돌려 보니 계좌 변경 사기 7건이 모두 제목·본문에서 "입금계좌 변경 안내"처럼 스스로 변경을 밝히고 있었습니다. 그래서 문서만 보는 Qwen도 다 잡았습니다. 하지만 실제로 가장 위험한 수법은 평소와 똑같은 정기 송장에 첨부 PDF의 계좌번호만 바꾸는 것입니다. 이 유형을 기준선 결과를 본 뒤 **당일 추가**했습니다. 판정 코드를 짜는 쪽은 이 시험셋을 보지 않았습니다.

### 숫자를 어떻게 읽어야 하나 (정직하게)
- **이력은 가상입니다.** 실제 회사의 거래 기록은 공개될 수 없어서, 가상 수입업체 1곳과 거래처 8곳의 12개월 기록을 행사 전에 생성했습니다: 메일 67건, 송장 30건, 공문 3건, 카톡 1개, 거래처 대장 1개(`prep/biz/`).
- **사기 수법은 공개 사례에서 가져왔습니다.** 사기 시험 20건은 판정 코드와 별개로 다른 AI(Gemini)가 공개 자료만 보고 설계했고, 문제마다 출처가 `eval/biz/labels.jsonl`의 `source`에 있습니다.
- 송금지기 100%는 깨끗한 가상 이력과, 같은 위협 모델(계좌·도메인·담당자·단가)에서 나온 규칙의 결과입니다. 실제 메일함에서 이 숫자를 기대하면 안 됩니다. 그래서 절대 수치가 아니라 **같은 40건, 같은 Qwen에서 기준선과의 차이**를 주장합니다.
  - 오경보 0건 대 2건
  - 단가 이탈 탐지 3/3 대 0/3
  - 모든 경고에 원문 인용
- 판정 코드(`core/`, `server/`)는 정답 파일을 읽지 않습니다. 시험 문서는 색인하지 않습니다(`data/biz`만 색인).
- 측정 방법과 시험셋 구성: [eval/README_eval.md](eval/README_eval.md), 전체 보고서: [eval/results/summary.md](eval/results/summary.md)

## 4. 사용 모델과 용도
| 모델 | 어디에 | 무엇을 |
|---|---|---|
| Qwen `qwen3.8-flash` (주최 측 제공 API) | `core/extract.ts` | 메일·송장에서 확인할 사실(도메인·담당자·계좌·단가) 추출(JSON 모드, `enable_thinking:false`) |
| Qwen `qwen3.8-flash` | `core/explain.ts` | 경고 설명문 2~3문장(등급은 바꾸지 않음) |
| Qwen `qwen3.7-plus` | `core/baselines.ts` | 기준선 2개(Qwen만 / Qwen+일반 RAG) 판정, 같은 모델로 공정 비교 |
| Qwen `qwen3.7-plus` + `qwen3.8-flash` | `core/agent.ts` (AutoRAG Agent) | 에이전트 답변 생성(plus), 판단 모델 Jev sllm·질문 분해(flash) |
| `Qwen3-Embedding-0.6B` (로컬) | AutoRAG 색인 | 과거 문서 의미 검색 임베딩(키워드 BM25와 하이브리드) |
| Gemini (행사 전, 서비스 밖) | `prep/biz/`, `eval/biz/` | 사기 시험 시나리오 20건 설계(공개 사례 출처 포함) |

## 5. AutoRAG 사용 위치
[AutoRAG](https://github.com/Marker-Inc-Korea/AutoRAG) 오픈소스(`@autorag/librarian` 2.17.0, Apache-2.0)를 서비스 코드 안에서 직접 호출합니다.

| 위치 | AutoRAG 기능 | 언제 |
|---|---|---|
| `core/agent.ts` | **AutoRAG Agent** `AutoRAGAgent` + `searchDocumentsStream` | 규칙 판정 직후 자동 실행. 과거 메일·송장·공문·카톡을 스스로 찾아 근거를 검증·보강하고(preliminary → complete), 결과를 SSE로 화면에 보냄. "근거 더 보기"(`POST /api/ask`)도 같은 에이전트 |
| `core/retrieve.ts` | `createAutoRAGLite()` → `retrieve()` | 사실마다 하이브리드 검색으로 출처 문단 확보(문서당 약 1~2초) |
| `core/baselines.ts` | `retrieve()` 상위 5개 | 기준선 "일반 RAG" |
| `automations.json` | `autorag automate` | inbox 폴더에 메일이 들어오면 `/api/check` 자동 실행 |
| 색인 | `autorag lite refresh` | 과거 EML·PDF·XLSX·카톡(TXT) 파싱·색인. EML 첨부는 AutoRAG가 따로 읽지 않아 서비스가 직접 추출 |

화면의 '실행 기록' 패널과 서버 콘솔은 외부 호출마다 한 줄씩 남깁니다(`core/trace.ts`). 키와 API 주소는 어디에도 출력하지 않고, 모델 이름과 용도만 표시합니다.

## 6. 실행 방법
**사전 준비**
- Node 24
- AutoRAG CLI 2.17.0(`autorag`): 설치는 [AutoRAG 저장소](https://github.com/Marker-Inc-Korea/AutoRAG) 안내를 따릅니다.
- `~/.autorag/config.json`에 AutoRAG Agent용 모델 설정이 필요합니다.
  - 채팅: Qwen `qwen3.7-plus`
  - 판단 모델 Jev sllm·질문 분해: `qwen3.8-flash`
  - 임베딩: 로컬 `Qwen3-Embedding-0.6B`

**실행**
```bash
cp .env.example .env            # QWEN_API_KEY, QWEN_BASE_URL, BIZ_DATA_DIR(= 이 저장소 data/biz의 실제 절대경로), PORT, BUYER_STAFF
npm install && (cd web && npm install)
npm run server                  # API 8787 — 시작할 때 BIZ_DATA_DIR(data/biz)를 AutoRAG로 직접 색인
(cd web && npm run dev)         # 화면 5173
```

**inbox 폴더 감시**
```bash
cp automations.json ~/.autorag/automations.json && autorag automate daemon
```
- `automations.json`의 `paths`를 이 저장소의 `inbox` 절대경로로 바꿔야 합니다.

**알아 둘 점**
- 셸에 이미 `PORT`·`BIZ_DATA_DIR`·`QWEN_*`가 export돼 있으면 `.env`보다 그 값이 먼저 쓰입니다.
- macOS의 `/tmp` 아래에 받았다면 `BIZ_DATA_DIR`에 `/private/tmp/...` 실제 경로를 쓰세요.
- 시험 1건: `curl -X POST localhost:8787/api/check -H 'content-type: application/json' -d '{"eml":"'$PWD'/eval/biz/tests/T04.eml","mode":"ours","verify":true}'`
- 평가: `node eval/run.mjs --mode all && node eval/report.mjs` → `eval/results/summary.md`
- 데모 투입: `eval/demo_drop.sh` (T16 → T04 → T22를 inbox에 순서대로)
- AutoRAG Agent 설정(채팅·판단 모델)은 `~/.autorag/config.json`을 따릅니다. 예시는 `plan/`를 보세요.

## 7. 행사 전에 준비한 것 / 당일 만든 것
- **행사 전(운영진 허용 범위, 사전 데이터 준비):** 가상 이력 데이터 생성(`prep/biz/`, `data/biz/`), 시험셋 40건과 정답(`eval/biz/`), 설계 문서, 예시 응답(`plan/mock/`), 구조도(`docs/architecture.png`)
- **당일:** 서비스 코드 전부(`core/`, `server/`, `web/`, `eval/*.mjs`, `automations.json`), 추가 시험셋(`eval/biz_extra/`), 마스코트 '지기' 3D 모델(`web/public/jigi.glb`, Blender로 당일 제작)
- 저장소는 당일 새로 만들었습니다.

## 8. 한계
- 가상 이력이라 실제 메일함의 잡음(스레드 중복, 서명, 다국어 혼재)이 적습니다.
- 처음 거래하는 곳은 이력이 없어 판정하지 않습니다(회색).
- 메일 계정을 완전히 탈취해 공문까지 위조하면 이 방식만으로는 막기 어렵습니다. 그래서 "기존 등록 번호로 전화 확인한 기록"을 근거로 씁니다.
- AutoRAG Agent 검증은 문서 1건에 1분 넘게 걸려, 규칙 판정(약 6초)을 먼저 보여 주고 검증은 뒤에서 돌립니다. 평가 40건에는 쓰지 않았습니다.

## 출처
- 한국무역보험공사, 「알아두면 쓸데있는 이메일 해킹 사기 예방법」, 공공데이터포털 https://www.data.go.kr/data/15127870/fileData.do
- KOTRA 무역사기 통계 보도(아시아경제, 2025-10) https://www.asiae.co.kr/en/article/2025100915250290142
- 사기 시나리오별 출처: `eval/biz/labels.jsonl`의 `source`
