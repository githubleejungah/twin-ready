// 2판 엔진 단위 시험. 손 계산 값은 docs/data-model.md 3절 식으로 따로 계산한 것.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../site/js/engine.js';

const cfg = JSON.parse(readFileSync(new URL('../site/config/defaults.json', import.meta.url)));
const sc = (id, over = {}) => {
  const x = structuredClone(cfg.input);
  const s = cfg.scenarios.find((z) => z.id === id);
  for (const k of cfg.scenarioKeys) x[k] = s[k];
  return { ...x, ...over };
};
const near = (a, b, eps = 0.01) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);
const NODE = 264 / 1400;

test('AC-20~25 공공 시나리오 손익 식(손 계산과 일치)', () => {
  const c = E.company(sc('public'), cfg);
  near(c.poolCost, 48 * NODE * 720 * 0.7);
  near(c.resaleRevenue, 48 * NODE * (720 - 3 * 6) * 0.9 * 0.7);
  near(c.fee1, 16 * 40 * 1.0 * 1.2);
  near(c.feeRevenue, 3 * 768);
  near(c.creditCost, 3 * (768 - 16 * NODE * 6) * 0.7);
  near(c.refund, 0);
  near(c.profit, c.feeRevenue + c.resaleRevenue - c.poolCost - c.creditCost - c.refund);
});

test('AC-21 · AC-73 1시간 등급은 되팔기 0 · 크레딧 원가 0', () => {
  const c = E.company(sc('platform'), cfg);
  assert.equal(c.resaleRevenue, 0);
  assert.equal(c.creditCost, 0);
  near(c.fee1, 64 * 40 * 2.5 * 1.2);
  assert.equal(c.alwaysOn, true);
  assert.equal(c.minUtil, null);
  assert.equal(E.security(sc('platform'), cfg).creditLeftKrw, 0);
});

test('AC-22 · AC-39 RPO 배수', () => {
  const f = (rpo) => E.fee1(sc('public', { rpo }), cfg);
  near(f('0'), 640 * 1.5); near(f('5'), 640 * 1.2); near(f('60'), 640);
});

test('AC-24 · AC-30 · AC-31 콘서트 두 가지 위험(GPU 부족 예)', () => {
  const x = sc('vconcert', { spareJpGpus: 4 });
  const g = E.guarantee(x);
  near(g.peakShort, 1 - 12 / 16, 1e-12);
  near(g.outageFulfill, 12 / 16, 1e-12);
  const c = E.company(x, cfg);
  near(c.refund, 2 * c.fee1 * (0.1 * 0.25 + 0.02 * 0.25));
});

test('AC-32 · AC-33 데이터 위치별 여유', () => {
  assert.deepEqual(E.spareFor(sc('public')), { node: 0, gpu: 0 });
  assert.deepEqual(E.spareFor(sc('vconcert')), { node: 8, gpu: 8 });
  // 국내만으로 바꾸면 콘서트 GPU 장애 이행률이 떨어진다
  near(E.guarantee(sc('vconcert', { location: '국내만' })).outageFulfill, 8 / 16, 1e-12);
});

test('AC-34 판매 배수 · 한도 경고', () => {
  near(E.company(sc('vconcert'), cfg).salesMultiple, 2, 1e-12);
  const c = E.company(sc('public', { customers: 13 }), cfg);
  near(c.salesMultiple, 13 * 16 / 48, 1e-12);
  assert.equal(c.overLimit, true);
  assert.equal(E.company(sc('public'), cfg).overLimit, false);
});

test('AC-26 손익분기 고객 수는 그 수에서 흑자, 하나 적으면 적자', () => {
  for (const id of ['public', 'platform', 'vconcert']) {
    const x = sc(id); const be = E.company(x, cfg).breakEvenCustomers;
    assert.ok(be >= 1);
    assert.ok(E.profitOf(x, cfg, { customers: be }).profit >= 0);
    if (be > 1) assert.ok(E.profitOf(x, cfg, { customers: be - 1 }).profit < 0);
  }
  assert.equal(E.company(sc('public', { feeNode: 0, resaleUtil: 0 }), cfg).breakEvenCustomers, null);
});

test('AC-27 가동률 하한에서 손익 0, 불가면 null', () => {
  const x = sc('public'); const u = E.company(x, cfg).minUtil;
  near(E.profitOf(x, cfg, { resaleUtil: u }).profit, 0);
  assert.equal(E.company(sc('public', { feeNode: 0 }), cfg).minUtil, null);
});

test('AC-28 최소 보장료 배수에서 손익 0', () => {
  for (const id of ['public', 'platform', 'vconcert']) {
    const x = sc(id); const m = E.company(x, cfg).minFeeMult;
    near(E.profitOf(x, cfg, { feeMult: m }).profit, 0);
  }
});

test('AC-29 할증형: 할증을 붙이면 손익 0', () => {
  const x = sc('public'); const c = E.company(x, cfg);
  const k = x.customers; const pu = E.peakUse(x);
  near(k * pu * (1 + c.surchargeRate) + c.resaleRevenue - c.poolCost, 0);
});

test('AC-40 · AC-42 고객 3방식 · 절감률', () => {
  const u = E.customer(sc('platform'), cfg);
  near(u.guaranteed, 64 * 0.236 * 720);
  near(u.cold, 64 * 0.236 * 10);
  near(u.ours, 7680);
  near(u.saving, 1 - 7680 / (64 * 0.236 * 720), 1e-12);
  const v = E.customer(sc('vconcert'), cfg);
  near(v.guaranteed, (8 * 0.236 + 8 * 6.88) * 720);
});

test('AC-43 장애 1시간 손실 · 공공은 금액 없음', () => {
  const u = E.customer(sc('platform'), cfg);
  near(u.outageLoss.cold, 3e8 * 0.5); near(u.outageLoss.ours, 0);
  assert.equal(E.customer(sc('public'), cfg).outageLoss, null);
});

test('AC-44 · AC-45 크레딧 메뉴 8개 · 초과 · 기본 보안 0원', () => {
  const x = sc('vconcert', { picks: ['ddos', 'waf', 'captcha', 'rehearsal'] });
  const s = E.security(x, cfg);
  assert.equal(s.items.length, 8);
  const cost = Object.fromEntries(s.items.map((i) => [i.id, i.cost]));
  near(cost.ddos, (10000 + 6670 * 3) * 30 + 45000);
  near(cost.rehearsal, 500000 / 3);
  near(s.total, cost.ddos + cost.waf + cost.captcha + cost.rehearsal);
  near(s.creditLeftKrw, (3264 - E.peakUse(x)) * 1400);
  near(s.over, Math.max(0, s.total - s.creditLeftKrw));
  assert.equal(s.baseCost, 0);
  assert.equal(cfg.security.base.length, 5);
  assert.equal(cfg.security.bundles.length, 3);
});

test('AC-50~54 선택 도우미', () => {
  const x = sc('vconcert');
  const a0 = E.advisor(x, { public: null, abroad: true, outside: null });
  assert.equal(a0.recommend, null); assert.equal(a0.remaining, 2);
  assert.equal(E.advisor(x, { public: true, abroad: true, outside: true }).recommend, '국내만');
  assert.equal(E.advisor(x, { public: false, abroad: true, outside: false }).recommend, '한일');
  const miss = E.advisor({ ...x, location: '국내만' }, { public: false, abroad: true, outside: false }).missWarning;
  near(miss.fulfillDiffPp, (0.5 - 1) * 100, 1e-9);
  near(miss.lossDiff, 1e8 * 0.5);
});

test('AC-12 입력 검사', () => {
  const e = E.validate({ ...sc('public'), poolNodes: -1, overlapProb: 1.5 }, cfg.ratioKeys);
  assert.ok(e.poolNodes); assert.ok(e.overlapProb);
  assert.deepEqual(E.validate(sc('public'), cfg.ratioKeys), {});
});

test('AC-60 · AC-72 신호등 4개 · 장애 이행률은 등급 목표 미달이면 위험', () => {
  const r = E.computeAll(sc('public'), cfg);
  assert.equal(r.signals.length, 4);
  for (const s of r.signals) assert.ok(['green', 'yellow', 'red'].includes(s.color));
  const low = E.computeAll(sc('vconcert', { location: '국내만' }), cfg).signals.find((s) => s.id === 'fulfill');
  assert.equal(low.color, 'red'); assert.equal(low.target, 0.9);
});

test('AC-02 · AC-03 · AC-10 · AC-70 설정 파일: 배지 20개 이상 · 시나리오 3 · 등급 2', () => {
  const inputs = Object.keys(cfg.labels);
  assert.ok(inputs.length >= 20);
  for (const k of inputs) assert.ok(cfg.badges[k], k);
  assert.equal(cfg.scenarios.length, 3);
  assert.equal(cfg.scenarioKeys.length, 10);
  assert.equal(cfg.grades.length, 2);
  assert.equal(cfg.github.length, 3);
});
