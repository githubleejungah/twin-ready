# 작업 규칙 — peak-ready-cloud

- 무엇: '트윈 레디 — 멈추지 않는 이중화 · 몰림 대비 클라우드' 상품 사업성 시뮬레이터(정적 웹) + 검산 · 엑셀 생성 스크립트. 지원자 개인 PoC. 2판(ADR-0005).
- 스택: HTML · CSS · 순수 JS(빌드 없음), Node 내장 시험(`node --test`), Python 3(검산 · 엑셀: openpyxl).
- 규칙
  - 식은 `site/js/engine.js`에만. 화면 코드는 계산하지 않는다(ADR-0001). 식을 고치면 `tools/verify.py` · `tools/make_xlsx.py` · `docs/data-model.md` 3절을 같은 커밋에서 고친다.
  - 기본값 · 단가 · 기준은 `site/config/defaults.json` 한 곳(AC-03). 가정 값은 화면에 '가정' 배지.
  - 공개 파일에 지원 회사 실명 0건(ADR-0003). 실명 · 원문은 저장소 밖 지원 폴더.
  - 요구 → 설계 → 코드 순서. 명세와 코드가 어긋나면 먼저 표로 보이고 묻는다.
- 자주 쓰는 명령
  - `npm test` / `node tools/dump.mjs` / `python -I tools/verify.py` / `python tools/make_xlsx.py` / `node tools/check-names.mjs`
