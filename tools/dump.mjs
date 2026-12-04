// 시나리오 3개의 JS 결과를 JSON으로 내보냄(검산 입력)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { computeAll } from '../site/js/engine.js';
const cfg = JSON.parse(readFileSync(new URL('../site/config/defaults.json', import.meta.url)));
const out = {};
for (const s of cfg.scenarios) {
  const input = { ...structuredClone(cfg.input), needGpus: s.needGpus, peakHours: s.peakHours, revenuePerHour: s.revenuePerHour, location: s.location, securityPicks: ['ddos', 'waf', 'captcha'] };
  out[s.id] = computeAll(input, cfg);
}
mkdirSync(new URL('../out/', import.meta.url), { recursive: true });
writeFileSync(new URL('../out/js_results.json', import.meta.url), JSON.stringify(out, null, 2));
console.log('wrote out/js_results.json', Object.keys(out).join(', '));
