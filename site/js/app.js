// 화면 연결: 입력칸 · 시나리오 · 탭 · 신호등. 계산은 state → engine.
import { createState } from './state.js';
import { renderCompany } from './views/company.js';
import { renderCustomer } from './views/customer.js';
import { renderFlow } from './views/flow.js';
import { usd, pct, esc } from './format.js';

const cfg = await (await fetch('./config/defaults.json')).json();
const state = createState(cfg);
const $ = (s) => document.querySelector(s);

// 시나리오 버튼(AC-10)
$('#scenarios').innerHTML = cfg.scenarios.map((s) => `<button data-sc="${s.id}"><b>${esc(s.name)}</b><span>${esc(s.desc)}</span></button>`).join('');
$('#scenarios').addEventListener('click', (e) => { const b = e.target.closest('[data-sc]'); if (b) state.applyScenario(b.dataset.sc); });

// 등급 · RPO 선택(AC-39 · AC-70 · AC-71)
function renderChoices(input) {
  const rpo = cfg.rpos.find((r) => r.id === input.rpo);
  $('#choices').innerHTML = `<div class="choice"><span class="ck">보장 등급</span>${cfg.grades.map((g) => `<button data-grade="${g.id}" class="${input.grade === g.id ? 'sel' : ''}">${esc(g.name)} · ${g.mult}배</button>`).join('')}<span class="note">${esc(cfg.gradeBasis)}</span></div>
    <div class="choice"><span class="ck">최대 손실 허용 시간(RPO)</span>${cfg.rpos.map((r) => `<button data-rpo="${r.id}" class="${input.rpo === r.id ? 'sel' : ''}">${esc(r.name)} · ${r.mult}배</button>`).join('')}<span class="note">${esc(rpo.method)}</span></div>`;
}
$('#choices').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.grade) state.set('grade', b.dataset.grade);
  if (b.dataset.rpo) state.set('rpo', b.dataset.rpo);
});

// 입력칸 + 배지(AC-02)
const keys = Object.keys(cfg.labels);
$('#inputs').innerHTML = keys.map((k) => {
  const [name, unit] = cfg.labels[k];
  const isRatio = cfg.ratioKeys.includes(k);
  const badge = cfg.badges[k];
  const kind = badge.startsWith('공개') ? 'src' : 'asm';
  return `<label class="inp"><span class="nm">${esc(name)}</span>
    <span class="row"><input data-key="${k}" type="number" step="any" min="0" ${isRatio ? 'max="100"' : ''}><em>${isRatio ? '%' : esc(unit)}</em></span>
    <span class="badge ${kind}" title="${esc(badge)}">${kind === 'src' ? '공개 자료' : '가정'}</span>
    <span class="err" data-err="${k}"></span></label>`;
}).join('');
$('#inputs').addEventListener('change', (e) => {
  const k = e.target.dataset.key; if (!k) return;
  if (e.target.value === '' && k === 'lossPerHour') { state.set(k, null); return; } // 비우면 공공(금액 없음)
  let v = Number(e.target.value);
  if (cfg.ratioKeys.includes(k)) v = v / 100;
  state.set(k, v);
});

// 탭
document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('sel', x === b));
  document.querySelectorAll('.panel').forEach((p) => p.hidden = p.id !== b.dataset.tab);
}));

// 고객 화면 안의 버튼들(위임)
$('#customer').addEventListener('click', (e) => {
  const t = e.target;
  if (t.dataset.ans) state.answer(t.dataset.ans, t.dataset.val === '1');
  if (t.dataset.loc) state.set('location', t.dataset.loc);
  if (t.dataset.bundle) state.applyBundle(t.dataset.bundle === 'none' ? [] : cfg.security.bundles.find((b) => b.id === t.dataset.bundle).picks);
});
$('#customer').addEventListener('change', (e) => {
  if (e.target.dataset.pick) state.togglePick(e.target.dataset.pick);
  if (e.target.hasAttribute('data-law')) state.set('lawOk', e.target.checked);
});

const sigName = { breakEven: '손익분기 고객 수', minUtil: '대기 묶음 가동률 하한', saving: '고객 절감률', fulfill: '장애 이행률' };
const sigVal = (s, input) => s.id === 'breakEven' ? (s.value === null ? '흑자 없음' : `${s.value}곳 (지금 ${input.customers}곳)`)
  : s.id === 'minUtil' ? (s.alwaysOn ? '상시 가동 — 되팔기 없음' : s.value === null ? '되팔기만으로 불가' : `${pct(s.value)} (지금 ${pct(input.resaleUtil, 0)})`)
  : s.id === 'fulfill' ? `${pct(s.value, 0)} (목표 ${pct(s.target, 0)})`
  : pct(s.value);
const colorName = { green: '통과', yellow: '주의', red: '위험' };

state.onChange(({ input, result, errors }) => {
  for (const k of keys) {
    const el = document.querySelector(`[data-key="${k}"]`);
    if (document.activeElement !== el) el.value = input[k] === null ? '' : cfg.ratioKeys.includes(k) ? +(input[k] * 100).toFixed(4) : input[k];
    document.querySelector(`[data-err="${k}"]`).textContent = errors[k] || '';
  }
  document.querySelectorAll('[data-sc]').forEach((b) => b.classList.toggle('sel', b.dataset.sc === input.scenario));
  $('#signals').innerHTML = result.signals.map((s) => `<div class="sig ${s.color}"><div class="k">${sigName[s.id]}</div><div class="v">${sigVal(s, input)}</div><div class="c">${colorName[s.color]}</div></div>`).join('');
  $('#sigbasis').textContent = `신호등 기준(가정): 손익분기 ≤ 지금 고객 수 통과 · 가동률 여유 ≥ ${pct(cfg.signals.utilGapPass, 0)}p 통과 · 절감률 ≥ ${pct(cfg.signals.savingPass, 0)} 통과 · 장애 이행률 ≥ 등급 목표(1시간 100% · 12시간 90%) 통과, 못 미치면 위험`;
  $('#headline').innerHTML = `월 손익 <strong class="${result.company.profit >= 0 ? 'pos' : 'neg'}">${usd(result.company.profit)}</strong> · 고객 절감 <strong>${pct(result.customer.saving)}</strong>`;
  renderChoices(input);
  renderCompany($('#company'), state, cfg);
  renderCustomer($('#customer'), state, cfg);
  renderFlow($('#flow'), input);
});

state.applyScenario(cfg.scenarios[0].id);
