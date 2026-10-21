/**
 * tools/official/_probe-dims.mjs — 一次性探针：列出状态的维度开放情况
 * 用途：手写被动效果前确认「该状态的 count 维度是否开启」（关闭维度写入会被静默丢弃）
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = process.cwd();
const el = () => ({
  style: {}, classList: { add() {}, remove() {}, contains: () => false, toggle() {} },
  appendChild() {}, setAttribute() {}, addEventListener() {}, innerHTML: '', textContent: '',
  querySelector: () => null, querySelectorAll: () => [], remove() {}, dataset: {},
});
globalThis.window = globalThis;
globalThis.document = {
  getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
  createElement: el, addEventListener() {}, body: el(), head: el(),
};
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'node' }, configurable: true });
globalThis.alert = () => {};
globalThis.requestAnimationFrame = (f) => setTimeout(f, 0);

vm.runInThisContext(
  ['js/constants.js', 'js/core_logic.js'].map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n;\n'),
  { filename: 'probe-bundle.js' },
);

const want = process.argv.slice(2);
const coreIds = vm.runInThisContext('Object.keys(STATUS_TYPES)');
const arr = (typeof window.createDefaultStatusDB === 'function') ? window.createDefaultStatusDB() : [];
const list = [...new Set([...coreIds, ...arr.map((s) => s.id)])];
console.log('statuses:', list.length);
for (const id of list) {
  const name = window.statusName(id);
  if (want.length && !want.some((w) => id.includes(w) || name.includes(w))) continue;
  const rt = window.getStatusRuntime(id);
  const dims = rt && rt.dims ? Object.entries(rt.dims).map(([k, v]) => `${k}:${v && v.on ? 'on' : 'off'}${v && v.primary ? '(P)' : ''}`).join(' ') : '(none)';
  console.log(`${id.padEnd(22)} ${String(name).padEnd(14)} ${dims}`);
}
