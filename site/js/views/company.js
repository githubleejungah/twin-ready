// 지원 회사 손익 화면 — 그리기만(AC-20~34)
import { usd, pct } from '../format.js';

export function renderCompany(el, { input, result }, cfg) {
  const c = result.company;
  const g = result.guarantee;
  const grade = cfg.grades.find((x) => x.id === input.grade);
  const rpo = cfg.rpos.find((x) => x.id === input.rpo);
  const row = (name, v, note = '', cls = '') => `<tr class="${cls}"><th>${name}</th><td class="num">${v}</td><td class="note">${note}</td></tr>`;
  const pool = [input.poolNodes ? `노드 ${input.poolNodes}대` : '', input.poolGpus ? `GPU ${input.poolGpus}장` : ''].filter(Boolean).join(' + ');
  el.innerHTML = `
    <h2>지원 회사 손익 — 대기 묶음 1개(월)</h2>
    <p class="lead">대기 묶음(${pool})을 고객 ${input.customers}곳이 두 번째 리전으로 나눠 대기합니다. ${grade.alwaysOn ? '1시간 등급이라 늘 켜 두고(두 곳 동시 운영) 되팔지 않습니다.' : '평소엔 되팔고, 장애 · 몰림 때 우선 돌려받습니다.'}</p>
    <table class="calc">
      <tbody>
        ${row('보장료 수입', usd(c.feeRevenue), `고객 ${input.customers}곳 × ${usd(c.fee1)}(${grade.name.split(' · ')[0]} ${grade.mult}배 · RPO ${rpo.name} ${rpo.mult}배)`, 'plus')}
        ${row('평소 되팔기 수입', usd(c.resaleRevenue), grade.alwaysOn ? '상시 가동 등급 — 되팔기 없음' : `되팔림 ${pct(input.resaleUtil, 0)} · 되팔기 단가 ${pct(input.resaleRatio, 0)}`, 'plus')}
        ${row('대기 묶음 원가', '−' + usd(c.poolCost), `${pool} × 720시간 × 단가 × ${pct(input.costRatio, 0)}`, 'minus')}
        ${row('크레딧 사용 원가', '−' + usd(c.creditCost), grade.alwaysOn ? '1시간 등급은 보장료 = 두 번째 곳 사용료(크레딧 없음)' : '보장료 중 몰림 사용을 뺀 나머지를 자원 · 보안으로 쓸 때', 'minus')}
        ${row('보장 반환(크레딧)', '−' + usd(c.refund), `몰림 겹침 ${pct(input.overlapProb, 0)} × 부족 ${pct(g.peakShort, 0)} + 장애 ${pct(input.outageProb, 0)} × 부족 ${pct(1 - g.outageFulfill, 0)}`, 'minus')}
        ${row('월 손익', `<strong class="${c.profit >= 0 ? 'pos' : 'neg'}">${usd(c.profit)}</strong>`, '', 'total')}
      </tbody>
    </table>
    <div class="cards">
      <div class="card"><div class="k">손익분기 고객 수</div><div class="v">${c.breakEvenCustomers === null ? '50곳 안에서 흑자 없음' : c.breakEvenCustomers + '곳'}</div></div>
      <div class="card"><div class="k">대기 묶음 가동률 하한</div><div class="v">${c.alwaysOn ? '상시 가동 등급 — 되팔기 없음' : c.minUtil === null ? '되팔기만으로 흑자 불가' : pct(c.minUtil)}</div><div class="s">${c.alwaysOn ? '' : `지금 가정 ${pct(input.resaleUtil, 0)}`}</div></div>
      <div class="card"><div class="k">최소 보장료 배수(손익 0)</div><div class="v">${c.minFeeMult === null ? '—' : c.minFeeMult.toFixed(2) + '배'}</div><div class="s">지금 보장료 = 1배</div></div>
      <div class="card"><div class="k">비교: 할증형(보장료 0)</div><div class="v">${c.surchargeRate === null ? '—' : '+' + pct(c.surchargeRate, 0)}</div><div class="s">몰림 사용에 붙여야 하는 할증</div></div>
      <div class="card ${c.overLimit ? 'bad' : ''}"><div class="k">판매 배수(한도 ${input.salesLimit}배)</div><div class="v">${Number.isFinite(c.salesMultiple) ? c.salesMultiple.toFixed(2) + '배' : '대기 없음'}</div><div class="s">${c.overLimit ? '판매 한도 초과 — 장애 때 보장 부족' : '한도 안'}</div></div>
      <div class="card ${g.outageFulfill < grade.target ? 'bad' : ''}"><div class="k">이행률 — 장애 · 몰림</div><div class="v">${pct(g.outageFulfill, 0)} · ${pct(g.peakFulfill, 1)}</div><div class="s">장애 목표 ${pct(grade.target, 0)}(같은 리전 고객이 동시에 넘어온다고 봄)</div></div>
    </div>`;
}
