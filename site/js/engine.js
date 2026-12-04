// 계산 엔진 — 순수 함수만(화면 · 저장 없음). 식의 정본(ADR-0001). 사본: docs/data-model.md 3절, tools/verify.py, tools/make_xlsx.py
// 2판(ADR-0005): 대기 자원 = 노드 + GPU, 위험 = 각자 몰림 + 주 리전 장애(동시), 등급 · RPO 배수.
// 금액 단위: 지원 회사 · 고객 자원 비용은 달러(월), 크레딧 메뉴 · 장애 손실은 원.

export const HOURS = 720;

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const RES = [['Nodes', 'node'], ['Gpus', 'gpu']];

export const gradeOf = (x, cfg) => cfg.grades.find((g) => g.id === x.grade);
export const rpoOf = (x, cfg) => cfg.rpos.find((r) => r.id === x.rpo);

/** 노드 1시간 단가($) (AS-12) */
export const nodePrice = (x) => x.nodePriceKrw / x.fx;

/** 데이터 위치에 따른 다른 리전 여유 (AC-32 · AC-33) */
export function spareFor(x) {
  return x.location === '국내만'
    ? { node: x.spareDomNodes, gpu: x.spareDomGpus }
    : { node: x.spareJpNodes, gpu: x.spareJpGpus };
}

/** 자원별 (대기, 여유, 필요) */
function resources(x) {
  const sp = spareFor(x);
  return RES.map(([K, k]) => ({ k, pool: x['pool' + K], spare: sp[k], need: x['need' + K] }));
}

/** 보장 이행 (AC-30 · AC-31): 넘기기는 1번(여유)만 더하고 끝 */
export function guarantee(x) {
  const rs = resources(x).filter((r) => r.need > 0);
  const peakShort = rs.length === 0 ? 0 : Math.max(...rs.map((r) => Math.max(0, 1 - (r.pool + r.spare) / (2 * r.need))));
  const peakFulfill = 1 - x.overlapProb * peakShort;
  const outageFulfill = rs.length === 0 || x.customers <= 0 ? 1
    : Math.min(...rs.map((r) => Math.min(1, (r.pool + r.spare) / (x.customers * r.need))));
  return { spare: spareFor(x), peakShort, peakFulfill, outageFulfill };
}

/** 판매 배수 (AC-34) */
export function salesMultiple(x) {
  let m = 0;
  for (const r of resources(x)) {
    if (r.need <= 0) continue;
    m = Math.max(m, r.pool > 0 ? (x.customers * r.need) / r.pool : Infinity);
  }
  return m;
}

/** 고객 1곳 보장료($) (AC-22) */
export function fee1(x, cfg) {
  return (x.needNodes * x.feeNode + x.needGpus * x.feeGpu) * gradeOf(x, cfg).mult * rpoOf(x, cfg).mult;
}

/** 고객 1곳 몰림 사용액($) (AC-23) */
export function peakUse(x) {
  return (x.needNodes * nodePrice(x) + x.needGpus * x.gpuPrice) * x.peakHours;
}

/** 대기 묶음 1시간 단가 합($) */
const poolHourly = (x) => x.poolNodes * nodePrice(x) + x.poolGpus * x.gpuPrice;

/** 지원 회사 손익 한 번 계산 (AC-20~25). over로 customers · resaleUtil · feeMult를 바꿔 부름 */
export function profitOf(input, cfg, over = {}) {
  const x = { ...input, ...over };
  const feeMult = over.feeMult ?? 1;
  const g = guarantee(x);
  const grade = gradeOf(x, cfg);
  const idle = Math.max(0, HOURS - x.customers * x.peakHours);
  const poolCost = poolHourly(x) * HOURS * x.costRatio;
  const resaleRevenue = grade.alwaysOn ? 0 : poolHourly(x) * idle * x.resaleUtil * x.resaleRatio;
  const f = fee1(x, cfg) * feeMult;
  const feeRevenue = x.customers * f;
  const pu = peakUse(x);
  const creditRatio = grade.alwaysOn ? 0 : x.creditCostRatio; // AC-73: 1시간 등급은 두 번째 곳 사용료로 봄
  const creditCost = x.customers * Math.max(0, f - pu) * creditRatio;
  const refundRate = x.overlapProb * g.peakShort + x.outageProb * (1 - g.outageFulfill);
  const refund = x.customers * f * refundRate;
  const profit = feeRevenue + resaleRevenue - poolCost - creditCost - refund;
  return { fee1: f, peakUse: pu, creditRatio, poolCost, resaleRevenue, feeRevenue, creditCost, refund, refundRate, profit };
}

/** 지원 회사 화면 (AC-20~29 · AC-34) */
export function company(input, cfg) {
  const base = profitOf(input, cfg);
  const maxC = cfg.limits.maxCustomers;

  // AC-26 손익분기 고객 수
  let breakEvenCustomers = null;
  for (let k = 1; k <= maxC; k++) {
    if (profitOf(input, cfg, { customers: k }).profit >= 0) { breakEvenCustomers = k; break; }
  }

  // AC-27 가동률 하한: 손익은 resaleUtil에 대해 직선. 1시간 등급은 되팔기 없음
  const alwaysOn = gradeOf(input, cfg).alwaysOn;
  let minUtil = null;
  if (!alwaysOn) {
    const p0 = profitOf(input, cfg, { resaleUtil: 0 }).profit;
    const p1 = profitOf(input, cfg, { resaleUtil: 1 }).profit;
    if (p0 >= 0) minUtil = 0;
    else if (p1 < 0 || p1 === p0) minUtil = null; // 되팔기만으로 흑자 불가
    else minUtil = clamp01(-p0 / (p1 - p0));
  }

  // AC-28 최소 보장료 배수: 손익은 배수 m에 대해 조각 직선(m·f ≤ 몰림 사용액 구간은 크레딧 원가 0)
  const { fee1: f, peakUse: pu, poolCost, resaleRevenue, refundRate: r, creditRatio: c } = base;
  const k = input.customers;
  const gap = poolCost - resaleRevenue;
  let minFeeMult = null;
  if (gap <= 0) minFeeMult = 0;
  else if (f > 0 && k > 0) {
    const lowSlope = k * f * (1 - r);
    const mLow = lowSlope > 0 ? gap / lowSlope : null;
    if (mLow !== null && mLow * f <= pu) minFeeMult = mLow;
    else {
      const highSlope = k * f * (1 - r - c);
      if (highSlope > 0) minFeeMult = (gap - k * c * pu) / highSlope;
    }
  }

  // AC-29 할증형: 보장료 0 · 반환 0, 몰림 사용에 할증 m
  const peakRev = k * pu;
  const surchargeRate = peakRev > 0 ? Math.max(0, gap / peakRev - 1) : null;

  const sales = salesMultiple(input);
  return { ...base, breakEvenCustomers, alwaysOn, minUtil, minFeeMult, surchargeRate, salesMultiple: sales, overLimit: sales > input.salesLimit };
}

/** 고객 화면 (AC-40~43) */
export function customer(input, cfg) {
  const g = guarantee(input);
  const f = fee1(input, cfg);
  const pu = peakUse(input);
  const hyperHourly = input.needNodes * input.hyperNodePrice + input.needGpus * input.hyperGpuPrice;
  const guaranteed = hyperHourly * HOURS;
  const cold = hyperHourly * input.peakHours;
  const ours = f + Math.max(0, pu - f);
  const saving = guaranteed > 0 ? 1 - ours / guaranteed : null;
  const L = input.lossPerHour;
  const outageLoss = L === null || L === undefined ? null : {
    guaranteed: 0,
    cold: L * (1 - input.coldFulfill),
    ours: L * (1 - g.outageFulfill),
  };
  return { fee1: f, peakUse: pu, guaranteed, cold, ours, saving, outageLoss };
}

/** 크레딧 메뉴 한 개 월 비용(원) — 공식 단가 × 예시 규모 (AC-44) */
export function menuCost(item, scale) {
  switch (item.id) {
    case 'ddos': return (item.zonePerDay + item.ipPerDay * scale.ips) * scale.days + item.monthlyReport;
    case 'waf': return item.perHour * HOURS;
    case 'captcha': return scale.captchaCalls * item.perCall;
    case 'ids': return item.perHourPerServer * HOURS * scale.servers;
    case 'vaccine': return item.perServerMonth * scale.servers;
    case 'kms': return item.perKeyMonth * scale.keys;
    case 'siem': return item.perMonth;
    case 'rehearsal': return item.perQuarter / 3;
    default: return 0;
  }
}

/** 크레딧 메뉴 (AC-44 · AC-45): 기본 보안은 계산에 넣지 않음(항상 0원) */
export function security(input, cfg) {
  const sec = cfg.security;
  const items = sec.menu.map((m) => ({ id: m.id, cost: menuCost(m, sec.scale) }));
  const total = items.filter((i) => input.picks.includes(i.id)).reduce((s, i) => s + i.cost, 0);
  const alwaysOn = gradeOf(input, cfg).alwaysOn; // AC-73: 1시간 등급은 보장료 = 사용료 → 크레딧 없음
  const creditLeftKrw = alwaysOn ? 0 : Math.max(0, fee1(input, cfg) - peakUse(input)) * input.fx;
  const over = Math.max(0, total - creditLeftKrw);
  return { items, total, creditLeftKrw, over, baseCost: 0, alwaysOn };
}

/** 선택 도우미 (AC-50~54). answers: {public, abroad, outside} 각 true/false/null */
export function advisor(input, answers) {
  const vals = [answers.public, answers.abroad, answers.outside];
  const remaining = vals.filter((v) => v === null || v === undefined).length;
  if (remaining > 0) return { answered: false, remaining, recommend: null, reason: null, missWarning: null };
  let recommend; let reason;
  if (answers.public) { recommend = '국내만'; reason = '국내 공공기관은 국내 인증 클라우드 안에 데이터를 두어야 해서 국내만(국내 다른 리전으로 이중화)으로 고정합니다.'; }
  else if (answers.abroad || answers.outside) { recommend = '한일'; reason = '해외 고객 · 결제나 한국 밖 몰림 시간대가 있어, 일본 리전 여유까지 쓸 수 있게 두는 편이 장애 때 보장에 유리합니다.'; }
  else { recommend = '국내만'; reason = '국내 고객만 있어 데이터를 국내에만 두어도 됩니다. 국내 다른 리전 여유와 등급 목표를 확인하세요.'; }
  let missWarning = null;
  if (input.location !== recommend) {
    const a = guarantee({ ...input, location: recommend });
    const b = guarantee(input);
    const L = input.lossPerHour;
    missWarning = {
      fulfillDiffPp: (b.outageFulfill - a.outageFulfill) * 100,
      lossDiff: L === null || L === undefined ? null : L * ((1 - b.outageFulfill) - (1 - a.outageFulfill)),
    };
  }
  return { answered: true, remaining: 0, recommend, reason, missWarning };
}

/** 첫 화면 신호등 (AC-60 · AC-61 · AC-72) */
export function signals(input, comp, cust, g, cfg) {
  const th = cfg.signals;
  const out = [];
  const be = comp.breakEvenCustomers;
  out.push({ id: 'breakEven', value: be, color: be === null ? 'red' : be <= input.customers ? 'green' : be <= input.customers + th.breakEvenWarnExtra ? 'yellow' : 'red' });
  if (comp.alwaysOn) {
    out.push({ id: 'minUtil', value: null, alwaysOn: true, color: comp.profit >= 0 ? 'green' : 'red' });
  } else {
    const gapU = comp.minUtil === null ? null : input.resaleUtil - comp.minUtil;
    out.push({ id: 'minUtil', value: comp.minUtil, color: gapU === null || gapU < 0 ? 'red' : gapU >= th.utilGapPass ? 'green' : 'yellow' });
  }
  const s = cust.saving;
  out.push({ id: 'saving', value: s, color: s === null ? 'red' : s >= th.savingPass ? 'green' : s >= th.savingWarn ? 'yellow' : 'red' });
  const target = gradeOf(input, cfg).target;
  const f = g.outageFulfill;
  out.push({ id: 'fulfill', value: f, target, color: f >= target ? 'green' : 'red' });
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
  const comp = company(input, cfg);
  const cust = customer(input, cfg);
  const sec = security(input, cfg);
  const adv = advisor(input, answers);
  const sig = signals(input, comp, cust, g, cfg);
  return { guarantee: g, company: comp, customer: cust, security: sec, advisor: adv, signals: sig };
}
