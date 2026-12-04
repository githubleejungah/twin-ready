import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../site/js/engine.js';

const cfg = JSON.parse(readFileSync(new URL('../site/config/defaults.json', import.meta.url)));
const sc = (id) => ({ ...structuredClone(cfg.input), ...Object.fromEntries(['needGpus','peakHours','revenuePerHour','location'].map(k => [k, cfg.scenarios.find(s => s.id === id)[k]])) });
const near = (a, b, eps = 0.01) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);

test('AC-20~24 티켓팅 손익 식 (손 계산 값과 일치)', () => {
  const c = E.company(sc('ticket'));
  near(c.poolCost, 8 * 720 * 4 * 0.7);
  near(c.resaleRevenue, 8 * (720 - 16) * 0.9 * 4 * 0.7);
  near(c.feeRevenue, 4 * 2000);
  near(c.creditCost, 4 * (2000 - 128) * 0.7);
  near(c.refund, 0.5 * 0.1 * 4 * 2000);
  near(c.profit, 8000 + 14192.64 - 16128 - 5241.6 - 400);
});

test('AC-28 최소 보장료: 그 값에서 손익 0', () => {
  for (const id of ['ticket', 'commerce', 'vconcert']) {
    const x = sc(id); const m = E.company(x).minFee;
    near(E.profitOf(x, { fee: m }).profit, 0, 0.01);
  }
  near(E.company({ ...sc('ticket'), fee: 1000 }).minFee, 1576.96);
});

test('AC-25 손익분기 고객 수는 그 수에서 흑자, 하나 적으면 적자', () => {
  const x = sc('ticket'); const be = E.company(x).breakEvenCustomers;
  assert.ok(be >= 1);
  assert.ok(E.profitOf(x, { customers: be }).profit >= 0);
  if (be > 1) assert.ok(E.profitOf(x, { customers: be - 1 }).profit < 0);
});

test('AC-25 50곳 안에 흑자 없으면 null', () => {
  assert.equal(E.company({ ...sc('ticket'), fee: 0, resaleUtil: 0 }).breakEvenCustomers, null);
});

test('AC-26 가동률 하한에서 손익 0', () => {
  const x = { ...sc('ticket'), fee: 1500 }; const u = E.company(x).minUtil;
  assert.ok(u > 0 && u < 1);
  near(E.profitOf(x, { resaleUtil: u }).profit, 0);
});

test('AC-26 되팔기 100%로도 적자면 null', () => {
  assert.equal(E.company({ ...sc('ticket'), fee: 0, resaleRatio: 0.1 }).minUtil, null);
});

test('AC-27 할증형: 할증을 붙이면 손익 0', () => {
  const x = sc('commerce'); const m = E.company(x).surchargeRate;
  const idle = 720 - x.customers * x.peakHours;
  const resale = x.poolGpus * idle * x.resaleUtil * x.price * x.resaleRatio;
  near(x.customers * E.peakUse(x) * (1 + m) + resale - x.poolGpus * 720 * x.price * x.costRatio, 0);
});

test('AC-30~33 보장 이행 · 넘기기 1번 · 국내만은 여유 0', () => {
  const t = E.guarantee(sc('ticket'));
  assert.equal(t.spare, 0); near(t.shortRatio, 0.5); near(t.fulfill, 0.95);
  const v = E.guarantee(sc('vconcert'));
  assert.equal(v.spare, 4); near(v.shortRatio, 0.25); near(v.fulfill, 0.975);
  const j = E.guarantee({ ...sc('vconcert'), location: '일본만' });
  assert.equal(j.spare, 4);
});

test('AC-40 · AC-42 고객 3방식 · 절감률', () => {
  const c = E.customer(sc('ticket'));
  near(c.guaranteed, 8 * 720 * 6.88); near(c.cold, 8 * 4 * 6.88); near(c.ours, 2000);
  near(c.saving, 1 - 2000 / 39628.8, 1e-9);
  const big = E.customer({ ...sc('ticket'), fee: 50 });
  near(big.ours, 50 + (128 - 50));
});

test('AC-43 장애 1시간 손실', () => {
  const c = E.customer(sc('ticket'));
  near(c.outageLoss.ours, 200000000 * 0.05); near(c.outageLoss.cold, 200000000 * 0.5); assert.equal(c.outageLoss.guaranteed, 0);
});

test('AC-44 · AC-45 보안 메뉴 공식 단가 · 크레딧 초과 · 기본 보안 0원', () => {
  const costs = Object.fromEntries(E.security({ ...sc('ticket') }, cfg.security).items.map(i => [i.id, i.cost]));
  assert.deepEqual(costs, { ddos: 945300, waf: 309600, captcha: 100000, ids: 698400, vaccine: 270000, kms: 20000, siem: 500000 });
  const s = E.security({ ...sc('ticket'), securityPicks: ['ddos', 'waf', 'captcha', 'siem', 'ids', 'vaccine'], fee: 1000 }, cfg.security);
  near(s.total, 945300 + 309600 + 100000 + 500000 + 698400 + 270000);
  near(s.creditLeftKrw, (1000 - 128) * 1400);
  near(s.over, s.total - s.creditLeftKrw);
  assert.equal(s.baseCost, 0);
  assert.equal(cfg.security.base.length, 5);
});

test('AC-50~54 선택 도우미', () => {
  const x = sc('ticket');
  const a0 = E.advisor(x, { public: true, abroad: null, outside: null });
  assert.equal(a0.answered, false); assert.equal(a0.remaining, 2); assert.equal(a0.recommend, null);
  assert.equal(E.advisor(x, { public: true, abroad: true, outside: true }).recommend, '국내만');
  const a = E.advisor(x, { public: false, abroad: true, outside: false });
  assert.equal(a.recommend, '한일'); assert.ok(a.reason.length > 0);
  assert.ok(a.missWarning.fulfillDiffPp < 0); // 국내만을 고르면 이행률이 낮아짐
  assert.equal(E.advisor({ ...x, location: '한일' }, { public: false, abroad: true, outside: false }).missWarning, null);
  assert.equal(E.advisor(x, { public: false, abroad: false, outside: false }).recommend, '국내만');
});

test('AC-12 입력 검사', () => {
  const e = E.validate({ ...sc('ticket'), price: -1, resaleUtil: 1.2 }, cfg.ratioKeys);
  assert.ok(e.price); assert.ok(e.resaleUtil); assert.equal(Object.keys(e).length, 2);
});

test('AC-60 · AC-61 신호등 4개 · 3색', () => {
  const r = E.computeAll(sc('ticket'), cfg);
  assert.equal(r.signals.length, 4);
  for (const s of r.signals) assert.ok(['green', 'yellow', 'red'].includes(s.color));
  assert.equal(Object.keys(cfg.signals).length, 6);
});

test('AC-02 · AC-03 입력 15개 이상에 배지, 기본값은 설정 파일', () => {
  assert.ok(Object.keys(cfg.badges).length >= 15);
  for (const k of Object.keys(cfg.labels)) assert.ok(cfg.badges[k], k);
  assert.equal(cfg.scenarios.length, 3);
});
