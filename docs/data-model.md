# 데이터 설계 — 피크 레디 GPU 클라우드 사업성 시뮬레이터

> 1판 초안(2026-12-04). 근거: `docs/requirements.md`. 저장소에 개인정보 · 실제 고객 데이터는 없다(AC-04).

## 1. 정본 표

| 데이터 | 정본 | 주인 | 사본 |
|---|---|---|---|
| 기본 입력 · 시나리오 3개 · 신호등 기준 | `site/config/defaults.json` | 지원자(가정은 사용자 확인) | 엑셀 모델 입력 칸, 보고서 표 |
| 보안 메뉴 단가(지원 회사 공식 요금, 2026-12-04) | `site/config/defaults.json` `security` | 지원 회사 공식 요금 페이지(확인일 기록) | 보고서 표 |
| 계산 식 | `site/js/engine.js` | 지원자 | `tools/verify.py`(독립 재작성), 엑셀 식, 이 문서 3절 |
| 사용자가 화면에서 바꾼 입력 | 브라우저 메모리(state.js) | 화면 사용자 | 없음(저장하지 않음) |
| 근거 자료 · 원문 · 회사 실명 | 지원 폴더 `_제출제외/` | 지원자 | 요구 문서 2절(가린 이름) |

## 2. 입력 객체 (`input`)

| 키 | 뜻 | 단위 | 기본값 | 배지 |
|---|---|---|---|---|
| poolGpus | 대기 묶음 GPU 수 | 장 | 8 | 가정(AS-3) |
| customers | 공유 고객 수 | 곳 | 4 | 가정(AS-3) |
| price | 지원 회사 GPU 1장 1시간 단가 | $ | 4.00 | 가정(AS-1) |
| costRatio | 원가 비율 | 0~1 | 0.70 | 공개 자료 역산(D1) |
| resaleRatio | 평소 되팔기 단가 비율 | 0~1 | 0.70 | 가정(AS-4) |
| resaleUtil | 평소 되팔림 비율 | 0~1 | 0.90 | 가정(AS-4) |
| fee | 보장료(월, 고객 1곳) | $ | 1,000 | 가정(AS-6) |
| creditCostRatio | 크레딧을 보안 · 기타로 쓸 때 원가 비율 | 0~1 | 0.70 | 가정(AS-11) |
| overlapProb | 동시 몰림 확률 | 0~1 | 0.10 | 가정(AS-8) |
| otherRegionSpare | 넘겨받을 다른 리전 여유 | 장 | 4 | 가정 |
| hyperPrice | 대형 CSP GPU 1장 1시간 | $ | 6.88 | 공개 자료(D3) |
| fx | 환율 | 원/$ | 1,400 | 가정(AS-7) |
| needGpus | 고객 1곳 몰림 때 필요 GPU | 장 | 시나리오 | 가정(AS-5) |
| peakHours | 고객 1곳 몰림 시간/월 | 시간 | 시나리오 | 가정(AS-5) |
| revenuePerHour | 시간당 매출 | 원 | 시나리오 | 가정(AS-10) |
| coldFulfill | '확보 없음' 방식의 보장 이행률 | 0~1 | 0.50 | 가정(AC-43) |
| location | 데이터 위치 | 국내만/한일/일본만 | 시나리오 | 사용자 선택 |
| publicSector | 국내 공공기관 여부 | 예/아니오 | 아니오 | 사용자 선택 |
| securityPicks | 고른 보안 메뉴 | 목록 | [] | 사용자 선택 |

## 3. 계산 식 (월, 720시간) — 정본은 engine.js, 이 표는 사본

| 결과 | 식 | 요구 |
|---|---|---|
| poolCost | poolGpus × 720 × price × costRatio | AC-20 |
| resaleRevenue | poolGpus × (720 − customers × peakHours) × resaleUtil × price × resaleRatio | AC-21 |
| feeRevenue | customers × fee | AC-22 |
| peakUse | needGpus × peakHours × price (고객 1곳 몰림 사용액) | AC-23 · AC-40 |
| creditCost | customers × max(0, fee − peakUse) × creditCostRatio | AC-23 |
| shortRatio | max(0, 1 − (poolGpus + spare) ÷ (2 × needGpus)), spare = location이 국내만이면 0, 아니면 otherRegionSpare | AC-30~32 |
| fulfill | 1 − overlapProb × shortRatio | AC-30 |
| refund | shortRatio × overlapProb × customers × fee | AC-33 |
| profit | feeRevenue + resaleRevenue − poolCost − creditCost − refund | AC-24 |
| breakEvenCustomers | customers를 1~50으로 바꿔 profit ≥ 0인 가장 작은 값 | AC-25 |
| minUtil | profit = 0이 되는 resaleUtil(0~1, 식을 풀어 계산) | AC-26 |
| surchargeRate | 보장료 0 · 몰림 사용에 할증 m: customers × peakUse × (1+m) + resaleRevenue − poolCost = 0 의 m | AC-27 |
| minFee | creditCost를 다 쓴다고 보고 profit = 0이 되는 fee | AC-28 |
| custGuaranteed | needGpus × 720 × hyperPrice | AC-40 |
| custCold | needGpus × peakHours × hyperPrice | AC-40 |
| custOurs | fee + max(0, peakUse − fee) | AC-40 |
| saving | 1 − custOurs ÷ custGuaranteed | AC-42 |
| outageLoss(방식) | revenuePerHour × (1 − 이행률), 이행률 = 확보 1.0 · 확보 없음 coldFulfill · 지원 회사 fulfill | AC-43 |
| securityTotal | Σ 고른 메뉴 월 비용(원) | AC-44 |
| creditLeftKrw | max(0, fee − peakUse) × fx | AC-44 |
| securityOver | max(0, securityTotal − creditLeftKrw) | AC-44 |

## 4. 보안 메뉴 (`security`, 원/월, 예시 규모 웹 서버 10대 · 공인 IP 3개)

| id | 이름 | 월 비용 식 | 기본 예시 |
|---|---|---|---|
| ddos | 접속 폭주 공격 막기(DDoS Managed) | (10,000 + 6,670 × IP) × 30 + 45,000 | 945,300 |
| waf | 웹 공격 · 봇 막기(웹 방화벽 Managed 1대) | (230 + 200) × 720 | 309,600 |
| captcha | 매크로 확인(CAPTCHA 100만 회) | 1,000,000 × 0.1 | 100,000 |
| ids | 서버 침입 탐지(IDS Managed) | 97 × 720 × 서버 | 698,400 |
| vaccine | 악성코드 백신 | 27,000 × 서버 | 270,000 |
| kms | 비밀키 금고(키 20개) | 1,000 × 20 | 20,000 |
| siem | 통합 관제(SIEM) | 500,000 | 500,000 |

기본 보안(항상 켜짐 · 0원, AC-45): Basic Security · DDoS Basic · IDS Basic · Security Compliance · Security Advisor.

## 5. 결과 객체 (`result`)

`{ company:{poolCost, resaleRevenue, feeRevenue, creditCost, refund, profit, breakEvenCustomers, minUtil, surchargeRate, minFee}, guarantee:{spare, shortRatio, fulfill}, customer:{guaranteed, cold, ours, saving, outageLoss:{guaranteed, cold, ours}}, security:{total, creditLeftKrw, over}, advisor:{answered, recommend, reason, missWarning}, signals:[{id, value, color}] }`
