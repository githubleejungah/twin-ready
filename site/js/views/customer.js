// 고객 총비용 · 크레딧 메뉴 · GitHub 연계 · 선택 도우미 — 그리기만(AC-40~54)
import { usd, pct, krw, won억, esc } from '../format.js';

export function renderCustomer(el, state, cfg) {
  const { input, result, answers } = state;
  const cu = result.customer;
  const sec = result.security;
  const adv = result.advisor;
  const g = result.guarantee;
  const grade = cfg.grades.find((x) => x.id === input.grade);
  const ex = cfg.rehearsalExample;
  const menu = cfg.security.menu.map((m) => {
    const cost = sec.items.find((i) => i.id === m.id).cost;
    const on = input.picks.includes(m.id);
    const extra = m.id === 'rehearsal' ? `<span class="mu">결과 예시(${esc(ex.note)}): 목표 ${esc(ex.target)} · 측정 ${esc(ex.measured)} · ${ex.ok ? '충족' : '미충족'}</span>` : '';
    return `<label class="menu ${on ? 'on' : ''}"><input type="checkbox" data-pick="${m.id}" ${on ? 'checked' : ''}>
      <span class="mn">${esc(m.name)}</span><span class="mp">${esc(m.product)}</span><span class="mu">${esc(m.unit)}</span>${extra}<span class="mc">${krw(cost)}/월</span></label>`;
  }).join('');
  const q = (key, text) => `<div class="q"><span>${text}</span>
      <button data-ans="${key}" data-val="1" class="${answers[key] === true ? 'sel' : ''}">예</button>
      <button data-ans="${key}" data-val="0" class="${answers[key] === false ? 'sel' : ''}">아니오</button></div>`;
  const locBtns = cfg.locations.map((l) => `<button data-loc="${l}" class="${input.location === l ? 'sel' : ''}" ${input.publicSector && l !== '국내만' ? 'disabled' : ''}>${l}</button>`).join('');
  const L = cu.outageLoss;
  const loss = (k) => (L === null ? '기준 충족 여부' : won억(L[k]));
  const need = [input.needNodes ? `노드 ${input.needNodes}대` : '', input.needGpus ? `GPU ${input.needGpus}장` : ''].filter(Boolean).join(' + ');
  const gh = cfg.github.map((x) => `<li><b>${x.id} ${esc(x.name)}</b> — ${esc(x.what)}<br><span class="guard">보안: ${esc(x.guard)}</span>${x.risk ? `<br><span class="note">근거: ${esc(x.risk)}</span>` : ''}</li>`).join('');

  el.innerHTML = `
    <h2>고객 총비용 — 두 번째 리전 보장을 얼마에 사나(월)</h2>
    <table class="calc">
      <thead><tr><th>방식</th><th class="num">월 비용</th><th class="num">장애 1시간 예상 손실</th><th class="note">설명</th></tr></thead>
      <tbody>
        <tr><th>대형 CSP 다른 리전 상시 확보</th><td class="num">${usd(cu.guaranteed)}</td><td class="num">${loss('guaranteed')}</td><td class="note">${need} × 720시간 — 쓰든 안 쓰든 정가</td></tr>
        <tr><th>대형 CSP 확보 없음</th><td class="num">${usd(cu.cold)}</td><td class="num">${loss('cold')}</td><td class="note warn">그 순간 자원이 없을 수 있음(보장 없음) · 이행률 ${pct(input.coldFulfill, 0)} 가정</td></tr>
        <tr class="total"><th>지원 회사 트윈 레디</th><td class="num"><strong>${usd(cu.ours)}</strong></td><td class="num">${loss('ours')}</td><td class="note">보장료 ${usd(cu.fee1)}${grade.alwaysOn ? ' = 두 번째 곳 사용료(상시 운영)' : ' 선납 → 전액 크레딧(몰림 사용 ' + usd(cu.peakUse) + ' 포함)'} · 장애 이행률 ${pct(g.outageFulfill, 0)}</td></tr>
      </tbody>
    </table>
    ${L === null ? '<p class="note">공공 시나리오는 시간당 손실 금액 대신 "복구 기준(1시간 · 12시간) 충족 여부"로 판단합니다.</p>' : ''}
    <p class="big">대형 CSP 다른 리전 상시 확보 대비 고객 절감률 <strong>${pct(cu.saving)}</strong></p>

    <h3>넘기는 범위 — 무엇이 자동이고 무엇을 고르나</h3>
    <table class="calc scope"><tbody>${cfg.scope.map(([a, b]) => `<tr><th>${esc(a)}</th><td class="note">${esc(b)}</td></tr>`).join('')}</tbody></table>

    <h3>데이터 위치 · 선택 도우미</h3>
    <div class="advisor">
      ${q('public', '국내 공공기관 · 이중화 의무 대상인가요?')}
      ${q('abroad', '해외 고객이나 해외 결제가 있나요?')}
      ${q('outside', '몰리는 시간대가 한국 밖에도 있나요?')}
      <div class="rec">${adv.answered
        ? `추천: <strong>${adv.recommend}</strong> — ${esc(adv.reason)}`
        : `질문 ${adv.remaining}개가 남았습니다. 다 답하면 추천을 보여 드립니다.`}</div>
      <div class="locs">지금 선택: ${locBtns}</div>
      ${input.publicSector ? '<p class="note">국내 공공기관은 국내만(국내 다른 리전으로 이중화)으로 고정됩니다.</p>' : ''}
      ${adv.answered && adv.missWarning ? `<p class="warn">놓치면 생기는 일: 추천(${adv.recommend})과 비교해 장애 이행률 ${adv.missWarning.fulfillDiffPp >= 0 ? '+' : ''}${adv.missWarning.fulfillDiffPp.toFixed(1)}%p${adv.missWarning.lossDiff === null ? '' : `, 장애 1시간 예상 손실 ${adv.missWarning.lossDiff >= 0 ? '+' : ''}${won억(adv.missWarning.lossDiff)}`}. 선택은 고객의 결정을 따릅니다.</p>` : ''}
      ${input.location !== '국내만' ? `<label class="law"><input type="checkbox" data-law ${input.lawOk ? 'checked' : ''}> 개인정보 국외 이전 근거(고지 · 동의 등)를 갖췄나요?</label>
        ${input.lawOk ? '' : '<p class="note">아직이면 국내만으로 시작하고 나중에 바꿀 수 있습니다.</p>'}` : ''}
      <p class="note">일본 공공기관 고객은 일본 정부 클라우드 인증 확인 전이라 대상에서 제외합니다.</p>
    </div>

    <h3>보안 약속 — 옮겨 가도 같은 보안</h3>
    <ul class="promise">${cfg.promises.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>

    <h3>GitHub 연계 — 기본 포함 · 0원</h3>
    <ul class="gh">${gh}</ul>

    <h3>크레딧 메뉴 — 기본 보안은 항상 켜짐, 강화 · 리허설은 크레딧으로</h3>
    <div class="base">항상 켜짐 · 0원(크레딧과 무관): ${cfg.security.base.map(esc).join(' · ')}</div>
    <div class="bundles">${cfg.security.bundles.map((b) => `<button data-bundle="${b.id}">${esc(b.name)}</button>`).join('')}<button data-bundle="none">모두 해제</button></div>
    <div class="menus">${menu}</div>
    <p class="big">고른 메뉴 ${krw(sec.total)}/월 · 쓸 수 있는 크레딧 ${krw(sec.creditLeftKrw)} ${sec.over > 0 ? `<span class="neg">· 크레딧 초과 ${krw(sec.over)}(사용 요금으로 냄)</span>` : '<span class="pos">· 크레딧 안</span>'}</p>
    ${sec.alwaysOn ? '<p class="note">1시간 등급은 보장료가 두 번째 곳 사용료라 크레딧이 없습니다. 메뉴는 사용 요금으로 붙입니다.</p>' : ''}
    <p class="note">${esc(cfg.security.source)} · 예시 규모 웹 서버 ${cfg.security.scale.servers}대 · 공인 IP ${cfg.security.scale.ips}개 · 환율 ${input.fx.toLocaleString()}원/$(가정). 리허설 단가는 가정입니다.</p>`;
}
