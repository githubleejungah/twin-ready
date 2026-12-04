// 입력 객체 1개(두 화면 공유, AC-13) · 검사(AC-12) · 다시 계산 알림. 식 계산은 engine.js만.
import { computeAll, validate } from './engine.js';

export function createState(cfg) {
  const input = structuredClone(cfg.input);
  const answers = { public: null, abroad: null, outside: null };
  let result = computeAll(input, cfg, answers);
  let errors = {};
  const listeners = [];

  function recompute() {
    errors = validate(input, cfg.ratioKeys);
    if (Object.keys(errors).length === 0) result = computeAll(input, cfg, answers); // 오류면 이전 결과 유지
    listeners.forEach((fn) => fn({ input, answers, result, errors }));
  }

  return {
    get input() { return input; },
    get answers() { return answers; },
    get result() { return result; },
    get errors() { return errors; },
    onChange(fn) { listeners.push(fn); fn({ input, answers, result, errors }); },
    set(key, value) { input[key] = value; if (key === 'publicSector' && value) input.location = '국내만'; recompute(); },
    applyScenario(id) {
      const s = cfg.scenarios.find((x) => x.id === id);
      for (const k of cfg.scenarioKeys) input[k] = s[k]; // AC-11: 10개 값
      input.scenario = id;
      recompute();
    },
    togglePick(id) {
      const i = input.picks.indexOf(id);
      if (i >= 0) input.picks.splice(i, 1); else input.picks.push(id);
      recompute();
    },
    applyBundle(picks) { input.picks.splice(0, input.picks.length, ...picks); recompute(); },
    answer(key, value) {
      answers[key] = value;
      if (key === 'public') { input.publicSector = value; if (value) input.location = '국내만'; } // AC-35
      recompute();
    },
  };
}
