// 계산 엔진 — 순수 함수만(화면 · 저장 없음). 식의 정본(ADR-0001). 사본: docs/data-model.md 3절, tools/verify.py, tools/make_xlsx.py
// 금액 단위: 지원 회사 · 고객 GPU 비용은 달러(월), 보안 메뉴 · 장애 손실은 원.

export const HOURS = 720;

const clamp01 = (x) => Math.min(1, Math.max(0, x));

/** 데이터 위치에 따른 다른 리전 여유 (AC-31 · AC-32) */
export function spareFor(input) {
  return input.location === '국내만' ? 0 : input.otherRegionSpare;
}

/** 보장 이행 (AC-30 · AC-33): 넘기기는 1번(spare)만 더하고 끝 */
export function guarantee(input) {
  const spare = spareFor(input);
  const need2 = 2 * input.needGpus;
  const shortRatio = need2 <= 0 ? 0 : Math.max(0, 1 - (input.poolGpus + spare) / need2);
  const fulfill = 1 - input.overlapProb * shortRatio;
  return { spare, shortRatio, fulfill };
}

/** 고객 1곳 몰림 사용액($) */
export function peakUse(input) {
  return input.needGpus * input.peakHours * input.price;
}

/** 지원 회사 손익 한 번 계산(AC-20~24). customers · resaleUtil · fee를 바꿔 부를 수 있게 분리 */
export function profitOf(input, over = {}) {
  const x = { ...input, ...over };
  const g = guarantee(x);
  const idle = Math.max(0, HOURS - x.customers * x.peakHours);
  const poolCost = x.poolGpus * HOURS * x.price * x.costRatio;
  const resaleRevenue = x.poolGpus * idle * x.resaleUtil * x.price * x.resaleRatio;
  const feeRevenue = x.customers * x.fee;
  const pu = peakUse(x);
  const creditCost = x.customers * Math.max(0, x.fee - pu) * x.creditCostRatio;
  const refund = g.shortRatio * x.overlapProb * x.customers * x.fee;
  const profit = feeRevenue + resaleRevenue - poolCost - creditCost - refund;
  return { poolCost, resaleRevenue, feeRevenue, creditCost, refund, profit };
}

/** 지원 회사 화면 (AC-20~28) */
export function company(input, maxCustomers = 50) {
  const base = profitOf(input);

  // AC-25 손익분기 고객 수
  let breakEvenCustomers = null;
  for (let k = 1; k <= maxCustomers; k++) {
    if (profitOf(input, { customers: k }).profit >= 0) { breakEvenCustomers = k; break; }
  }

  // AC-26 가동률 하한: 손익은 resaleUtil에 대해 직선 → 두 점으로 풂
  const p0 = profitOf(input, { resaleUtil: 0 }).profit;
  const p1 = profitOf(input, { resaleUtil: 1 }).profit;
  let minUtil;
  if (p0 >= 0) minUtil = 0;
  else if (p1 < 0 || p1 === p0) minUtil = null; // 되팔기만으로 흑자 불가
  else minUtil = clamp01(-p0 / (p1 - p0));

  // AC-27 할증형: 보장료 0, 몰림 사용에 할증 m. 반환도 0(보장료가 없으므로)
  const idle = Math.max(0, HOURS - input.customers * input.peakHours);
  const resale = input.poolGpus * idle * input.resaleUtil * input.price * input.resaleRatio;
  const poolCost = input.poolGpus * HOURS * input.price * input.costRatio;
  const peakRev = input.customers * peakUse(input);
  const surchargeRate = peakRev > 0 ? Math.max(0, (poolCost - resale) / peakRev - 1) : null;

  // AC-28 최소 보장료: 손익은 fee에 대해 조각 직선(fee < peakUse 구간은 크레딧 원가 0)
  const g = guarantee(input);
  const k = input.customers;
  const pu = peakUse(input);
  const gap = poolCost - resale; // 보장료로 메워야 할 돈
  let minFee = null;
  const slopeHigh = k * (1 - input.creditCostRatio - g.shortRatio * input.overlapProb);
  const slopeLow = k * (1 - g.shortRatio * input.overlapProb);
  if (gap <= 0) minFee = 0;
  else {
    const fLow = slopeLow > 0 ? gap / slopeLow : null;
    if (fLow !== null && fLow <= pu) minFee = fLow;
    else if (slopeHigh > 0) minFee = (gap - k * pu * input.creditCostRatio) / slopeHigh;
  }
  return { ...base, breakEvenCustomers, minUtil, surchargeRate, minFee };
}

/** 고객 화면 (AC-40~43) */
export function customer(input) {
  const g = guarantee(input);
  const pu = peakUse(input);
  const guaranteed = input.needGpus * HOURS * input.hyperPrice;
  const cold = input.needGpus * input.peakHours * input.hyperPrice;
  const ours = input.fee + Math.max(0, pu - input.fee);
  const saving = guaranteed > 0 ? 1 - ours / guaranteed : null;
  const outageLoss = {
    guaranteed: 0,
    cold: input.revenuePerHour * (1 - input.coldFulfill),
    ours: input.revenuePerHour * (1 - g.fulfill),
  };
  return { peakUse: pu, guaranteed, cold, ours, saving, outageLoss };
}

/** 보안 메뉴 한 개 월 비용(원) — 공식 단가 × 예시 규모 */
export function menuCost(item, scale) {
  switch (item.id) {
    case 'ddos': return (item.zonePerDay + item.ipPerDay * scale.ips) * scale.days + item.monthlyReport;
    case 'waf': return item.perHour * HOURS;
    case 'captcha': return scale.captchaCalls * item.perCall;
    case 'ids': return item.perHourPerServer * HOURS * scale.servers;
    case 'vaccine': return item.perServerMonth * scale.servers;
    case 'kms': return item.perKeyMonth * scale.keys;
    case 'siem': return item.perMonth;
    default: return 0;
  }
}

/** 보안 (AC-44 · AC-45): 기본 보안은 계산에 넣지 않음(항상 0원) */
export function security(input, sec) {
  const items = sec.menu.map((m) => ({ id: m.id, cost: menuCost(m, sec.scale) }));
  const total = items.filter((i) => input.securityPicks.includes(i.id)).reduce((s, i) => s + i.cost, 0);
  const creditLeftKrw = Math.max(0, input.fee - peakUse(input)) * input.fx;
  const over = Math.max(0, total - creditLeftKrw);
  return { items, total, creditLeftKrw, over, baseCost: 0 };
}

/** 선택 도우미 (AC-50~54). answers: {public, abroad, outside} 각 true/false/null */
export function advisor(input, answers) {
  const vals = [answers.public, answers.abroad, answers.outside];
  const remaining = vals.filter((v) => v === null || v === undefined).length;
  if (remaining > 0) return { answered: false, remaining, recommend: null, reason: null, missWarning: null };
  let recommend; let reason;
  if (answers.public) { recommend = '국내만'; reason = '국내 공공기관은 국내 인증 클라우드 안에 데이터를 두어야 해서 국내만으로 고정합니다.'; }
  else if (answers.abroad || answers.outside) { recommend = '한일'; reason = '해외 고객 · 결제나 한국 밖 몰림 시간대가 있어, 일본 리전으로 한 번 넘길 수 있게 두는 편이 보장에 유리합니다.'; }
  else { recommend = '국내만'; reason = '국내 고객만 있어 데이터를 국내에만 두어도 됩니다. 몰림이 겹칠 때를 대비해 보장 등급을 확인하세요.'; }
  let missWarning = null;
  if (input.location !== recommend) {
    const a = guarantee({ ...input, location: recommend });
    const b = guarantee(input);
    missWarning = {
      fulfillDiffPp: (b.fulfill - a.fulfill) * 100,
      lossDiff: input.revenuePerHour * ((1 - b.fulfill) - (1 - a.fulfill)),
    };
  }
  return { answered: true, remaining: 0, recommend, reason, missWarning };
}

/** 첫 화면 신호등 (AC-60 · AC-61) */
export function signals(input, comp, cust, g, th) {
  const out = [];
  const be = comp.breakEvenCustomers;
  out.push({ id: 'breakEven', value: be, color: be === null ? 'red' : be <= input.customers ? 'green' : be <= input.customers + th.breakEvenWarnExtra ? 'yellow' : 'red' });
  const gapU = comp.minUtil === null ? null : input.resaleUtil - comp.minUtil;
  out.push({ id: 'minUtil', value: comp.minUtil, color: gapU === null || gapU < 0 ? 'red' : gapU >= th.utilGapPass ? 'green' : 'yellow' });
  const s = cust.saving;
  out.push({ id: 'saving', value: s, color: s === null ? 'red' : s >= th.savingPass ? 'green' : s >= th.savingWarn ? 'yellow' : 'red' });
  const f = g.fulfill;
  out.push({ id: 'fulfill', value: f, color: f >= th.fulfillPass ? 'green' : f >= th.fulfillWarn ? 'yellow' : 'red' });
  return out;
}

/** 입력 검사 (AC-12): 오류 목록 반환(키 → 문구) */
export function validate(input, ratioKeys) {
  const errors = {};
  for (const [k, v] of Object.entries(input)) {
    if (typeof v !== 'number') continue;
    if (!Number.isFinite(v) || v < 0) errors[k] = '0 이상의 숫자를 넣어 주세요';
    else if (ratioKeys.includes(k) && v > 1) errors[k] = '비율은 100%를 넘을 수 없습니다';
  }
  return errors;
}

/** 전체 계산 한 번 */
export function computeAll(input, cfg, answers = { public: null, abroad: null, outside: null }) {
  const g = guarantee(input);
  const comp = company(input, cfg.limits.maxCustomers);
  const cust = customer(input);
  const sec = security(input, cfg.security);
  const adv = advisor(input, answers);
  const sig = signals(input, comp, cust, g, cfg.signals);
  return { guarantee: g, company: comp, customer: cust, security: sec, advisor: adv, signals: sig };
}
