# 데이터 설계 — 트윈 레디 (2판)

> 2판(2026-12-04). 근거: `docs/requirements.md` 2판. 저장소에 개인정보 · 실제 고객 데이터는 없다(AC-04).

## 1. 정본 표

| 데이터 | 정본 | 주인 | 사본 |
|---|---|---|---|
| 기본 입력 · 시나리오 3개 · 등급 · RPO · 신호등 기준 · 크레딧 메뉴 단가 | `site/config/defaults.json` | 지원자(가정은 사용자 확인) | 엑셀 입력 칸, 보고서 표 |
| 공식 단가(보안 7개 · 일반 서버 노드) | `defaults.json` `security` · `input.nodePriceKrw` | 지원 회사 공식 요금 페이지(확인일 기록) | 보고서 표 |
| 계산 식 | `site/js/engine.js` | 지원자 | `tools/verify.py`(독립 재작성), 엑셀 식, 이 문서 3절 |
| 화면에서 바꾼 입력 | 브라우저 메모리(state.js) | 화면 사용자 | 없음(저장 안 함) |
| 원문 · 실명 · 근거 메모 | 지원 폴더 `_제출제외/` | 지원자 | 요구 문서 2절(가린 이름) |

## 2. 입력 객체 (`input`)

| 키 | 뜻 | 단위 | 기본값 | 배지 |
|---|---|---|---|---|
| poolNodes · poolGpus | 대기 묶음 노드(4 vCPU) · GPU | 대 · 장 | 시나리오 | 가정 |
| customers | 공유 고객 수 | 곳 | 시나리오 | 가정 |
| needNodes · needGpus | 고객 1곳 필요 노드 · GPU | 대 · 장 | 시나리오 | 가정 |
| peakHours | 고객 1곳 몰림 시간/월 | 시간 | 시나리오 | 가정 |
| lossPerHour | 시간당 손실(없으면 null = 공공) | 원 | 시나리오 | 가정 |
| nodePriceKrw | 지원 회사 노드 1시간 | 원 | 264 | 공개 자료(D11) |
| gpuPrice | 지원 회사 GPU 1시간 | $ | 4.00 | 가정 |
| hyperNodePrice · hyperGpuPrice | 대형 CSP 노드 · GPU 1시간 | $ | 0.236 · 6.88 | 공개 자료(D12 · D3) |
| costRatio · creditCostRatio | 원가 비율 · 크레딧 원가 비율 | 비율 | 0.70 · 0.70 | 공개 자료 역산 · 가정 |
| resaleRatio · resaleUtil | 되팔기 단가 비율 · 되팔림 | 비율 | 0.70 · 0.90 | 가정 |
| feeNode · feeGpu | 보장료 단가(월) | $ | 40 · 300 | 가정 |
| overlapProb · outageProb | 몰림 겹침 · 주 리전 장애 확률(월) | 비율 | 0.10 · 0.02 | 가정 |
| coldFulfill | '확보 없음' 이행률 | 비율 | 0.50 | 가정 |
| salesLimit | 판매 한도 | 배 | 4 | 가정 |
| spareDomNodes · spareDomGpus | 국내 다른 리전 여유 | 대 · 장 | 0 · 0 | 가정 |
| spareJpNodes · spareJpGpus | 일본 리전 여유 | 대 · 장 | 8 · 8 | 가정 |
| fx | 환율 | 원/$ | 1,400 | 가정 |
| grade | 보장 등급 | '1h' / '12h' | 시나리오 | 선택 |
| rpo | 최대 손실 허용 시간 | '0' / '5' / '60' | '5' | 선택 |
| location | 데이터 위치 | 국내만/한일/일본만 | 시나리오 | 선택 |
| publicSector | 국내 공공기관 | 예/아니오 | 시나리오 | 선택 |
| picks | 고른 크레딧 메뉴 | 목록 | [] | 선택 |

## 3. 계산 식 (월, H = 720) — 정본은 engine.js

| 결과 | 식 | 요구 |
|---|---|---|
| nodePrice | nodePriceKrw ÷ fx ($) | AS-12 |
| spare(n, g) | location = 국내만 → (spareDomNodes, spareDomGpus), 아니면 (spareJpNodes, spareJpGpus) | AC-32 · 33 |
| poolCost | (poolNodes × nodePrice + poolGpus × gpuPrice) × H × costRatio | AC-20 |
| idle | max(0, H − customers × peakHours) | AC-21 |
| resale | grade = 1h → 0, 아니면 (poolNodes × nodePrice + poolGpus × gpuPrice) × idle × resaleUtil × resaleRatio | AC-21 |
| fee1 | (needNodes × feeNode + needGpus × feeGpu) × gradeMult × rpoMult | AC-22 |
| feeRevenue | customers × fee1 | AC-22 |
| peakUse | (needNodes × nodePrice + needGpus × gpuPrice) × peakHours | AC-23 |
| creditCost | grade = 1h → 0(AC-73), 아니면 customers × max(0, fee1 − peakUse) × creditCostRatio | AC-23 · 73 |
| peakShort | 자원 r(노드 · GPU) 중 need_r > 0인 것에 대해 max_r max(0, 1 − (pool_r + spare_r) ÷ (2 × need_r)) | AC-30 |
| peakFulfill | 1 − overlapProb × peakShort | AC-30 |
| outageFulfill | need_r > 0인 r에 대해 min_r min(1, (pool_r + spare_r) ÷ (customers × need_r)) | AC-31 |
| refund | customers × fee1 × (overlapProb × peakShort + outageProb × (1 − outageFulfill)) | AC-24 |
| profit | feeRevenue + resale − poolCost − creditCost − refund | AC-25 |
| breakEvenCustomers | customers를 1~50으로 바꿔 profit ≥ 0인 가장 작은 값 | AC-26 |
| minUtil | grade = 1h → '상시 가동'. 아니면 profit = 0이 되는 resaleUtil(직선 풀이) | AC-27 |
| minFeeMult | fee1을 k배 했을 때 profit = 0이 되는 k(조각 직선 풀이) | AC-28 |
| surchargeRate | 보장료 0 · 반환 0일 때 customers × peakUse × (1+m) + resale − poolCost = 0 의 m | AC-29 |
| salesMultiple | max_r (customers × need_r ÷ pool_r), pool_r = 0이고 need_r > 0이면 무한 | AC-34 |
| custGuaranteed | (needNodes × hyperNodePrice + needGpus × hyperGpuPrice) × H | AC-40 |
| custCold | (needNodes × hyperNodePrice + needGpus × hyperGpuPrice) × peakHours | AC-40 |
| custOurs | fee1 + max(0, peakUse − fee1) | AC-40 |
| saving | 1 − custOurs ÷ custGuaranteed | AC-42 |
| outageLoss | lossPerHour × (1 − 이행률), lossPerHour = null이면 null | AC-43 |
| creditLeftKrw | max(0, fee1 − peakUse) × fx | AC-44 |

## 4. 크레딧 메뉴 (`menu`, 원/월)

1판 보안 7개(단가 · 예시 규모 그대로) + `rehearsal` 이중화 리허설 자동 증빙 = 500,000원 ÷ 3 = 166,667원/월(AS-18). 묶음: 몰리는 날 대비(ddos · waf · captcha) · 상시 관제(siem · ids · vaccine) · 공공 감사 대비(rehearsal · siem · kms).

## 5. 등급 · RPO (`grades` · `rpos`)

| 키 | 이름 | 배수 | 상시 가동 | 장애 이행률 목표 |
|---|---|---|---|---|
| 1h | 1시간 복구 · 두 곳 동시 운영 | 2.5 | 예 | 100% |
| 12h | 12시간 복구 · 대기 운영 | 1.0 | 아니오 | 90% |

| RPO | 복제 방식 | 배수 |
|---|---|---|
| 0분 | 동기 복제 | 1.5 |
| 5분 | 비동기 복제 | 1.2 |
| 60분 | 주기 백업 | 1.0 |
