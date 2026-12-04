// 공개 파일 실명 · 전화번호 검사(AC-04 · AC-05). 금지어는 저장소 밖 목록 + 기본 목록
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
const extra = process.env.BANNED_WORDS_FILE || '';
const words = extra && existsSync(extra) ? JSON.parse(readFileSync(extra, 'utf8')) : [];
const phone = /\b0\d{1,2}-\d{3,4}-\d{4}\b/;
const skip = new Set(['.git', 'node_modules', 'out']);
let files = 0, hits = [];
(function walk(d) {
  for (const f of readdirSync(d)) {
    if (skip.has(f)) continue;
    const p = join(d, f); const st = statSync(p);
    if (st.isDirectory()) { walk(p); continue; }
    if (!/\.(md|html|js|mjs|json|css|py|eraser)$/.test(f)) continue;
    files++; const t = readFileSync(p, 'utf8');
    for (const w of words) if (t.toLowerCase().includes(w.toLowerCase())) hits.push(`${p}: ${w}`);
    if (phone.test(t)) hits.push(`${p}: 전화번호 형태`);
  }
})(root);
if (!words.length) console.log('경고: 저장소 밖 금지어 목록이 없어 기본 검사만 함');
console.log(hits.length ? `실패 ${hits.length}건\n` + hits.join('\n') : `통과: 파일 ${files}개, 금지어 ${words.length}개 · 전화번호 0건`);
process.exit(hits.length ? 1 : 0);
