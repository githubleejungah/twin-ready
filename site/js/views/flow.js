// 넘기기 흐름 그림 1개(AC-37) — 5단계
export function renderFlow(el, input) {
  const where = input.location === '국내만' ? '국내 다른 리전' : '일본 리전';
  const how = input.grade === '1h' ? '이미 두 곳 동시 운영 → 들어오는 길만 전환' : '대기 묶음 켜기 + 고른 RPO 시점 데이터';
  const steps = [
    ['장애 · 몰림', '상태 확인 3회 연속 실패면 시작'],
    ['자동 넘기기 1번', `${where} — ${how}`],
    ['즉시 알림', '넘긴 사실 · 이유 · 보안 설정 동일'],
    ['고객 승인', '회복돼도 자동으로 안 돌아감'],
    ['되돌리기', '승인 1번으로 끝'],
  ];
  el.innerHTML = `<h3>주 리전이 멈출 때 — 넘기기는 1번, 되돌리기는 승인</h3><ol class="flow">${steps.map(([a, b]) => `<li><b>${a}</b><span>${b}</span></li>`).join('')}</ol>
  <p class="note">그래도 모자라면 보장 등급 순으로 나누고, 못 받은 몫은 보장료를 크레딧으로 돌려줍니다. 다른 곳을 더 찾지 않습니다.</p>`;
}
