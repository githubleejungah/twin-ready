// 지원 회사 손익 화면 — 그리기만(AC-20~28)
import { usd, pct } from '../format.js';

export function renderCompany(el, { input, result }) {
  const c = result.company;
  const g = result.guarantee;
  const row = (name, v, note = '', cls = '') => `<tr class="${cls}"><th>${name}</th><td class="num">${v}</td><td class="note">${note}</td></tr>`;
  el.innerHTML = `
    <h2>지원 회사 손익 — 대기 묶음 1개(월)</h2>
    <p class="lead">GPU ${input.poolGpus}장을 고객 ${input.customers}곳이 나눠 대기합니다. 평소엔 되팔고, 몰리면 우선 돌려받습니다.</p>
    <table class="calc">
      <tbody>
        ${row('보장료 수입', usd(c.feeRevenue), `고객 ${input.customers}곳 × $${input.fee.toLocaleString()}`, 'plus')}
        ${row('평소 되팔기 수입', usd(c.resaleRevenue), `되팔림 ${pct(input.resaleUtil, 0)} · 되팔기 단가 ${pct(input.resaleRatio, 0)}`, 'plus')}
        ${row('대기 묶음 원가', '−' + usd(c.poolCost), `${input.poolGpus}장 × 720시간 × $${input.price} × ${pct(input.costRatio, 0)}`, 'minus')}
        ${row('크레딧 사용 원가', '−' + usd(c.creditCost), '보장료 중 몰림 사용을 뺀 나머지를 GPU · 보안으로 쓸 때', 'minus')}
        ${row('보장 반환(크레딧)', '−' + usd(c.refund), `동시 몰림 ${pct(input.overlapProb, 0)} × 부족 ${pct(g.shortRatio, 0)}`, 'minus')}
        ${row('월 손익', `<strong class="${c.profit >= 0 ? 'pos' : 'neg'}">${usd(c.profit)}</strong>`, '', 'total')}
      </tbody>
    </table>
    <div class="cards">
      <div class="card"><div class="k">손익분기 고객 수</div><div class="v">${c.breakEvenCustomers === null ? '50곳 안에서 흑자 없음' : c.breakEvenCustomers + '곳'}</div></div>
      <div class="card"><div class="k">대기 묶음 가동률 하한</div><div class="v">${c.minUtil === null ? '되팔기만으로 흑자 불가' : pct(c.minUtil)}</div><div class="s">지금 가정 ${pct(input.resaleUtil, 0)}</div></div>
      <div class="card"><div class="k">최소 보장료(크레딧 다 써도 손해 없음)</div><div class="v">${usd(c.minFee)}</div><div class="s">지금 ${usd(input.fee)}</div></div>
      <div class="card"><div class="k">비교: 할증형(보장료 0)</div><div class="v">${c.surchargeRate === null ? '—' : '+' + pct(c.surchargeRate, 0)}</div><div class="s">몰림 사용에 붙여야 하는 할증</div></div>
    </div>`;
}
