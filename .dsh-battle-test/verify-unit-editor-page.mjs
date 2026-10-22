/**
 * probe-unit-editor-page.mjs — 验证「列表页 / 人物编辑页」分页接线（2026-10-22）
 * 断言：
 *   A. 编辑页环境（有 #editor-area、无 #unit-list-container）→ initUnitEditorPage 按 ?idx= 渲染出表单
 *   B. 编辑页点「返回」→ location.href = editor.html（不试图原地渲染列表）
 *   C. 列表页环境（有 #unit-list-container）→ startEditUnit 改为跳 unit_editor.html?idx=N，不原地渲染
 *   D. ?idx 越界 → 显示「找不到该单位」而不是抛异常
 * 每个场景用独立 vm context（否则 const 重复声明）。
 */
import fs from 'node:fs';
import vm from 'node:vm';

const results = [];
const check = (label, cond, extra = '') => {
  results.push(!!cond);
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  → ' + extra : ''}`);
};

function makeEl(id) {
  return {
    id, style: {}, dataset: {}, innerHTML: '', textContent: '', value: '', checked: false,
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    appendChild() {}, removeChild() {}, setAttribute() {}, addEventListener() {},
    insertAdjacentHTML() {}, insertBefore() {}, querySelector: () => null,
    querySelectorAll: () => [], focus() {}, scrollIntoView() {},
  };
}

function boot({ withList }) {
  const els = { 'editor-area': makeEl('editor-area') };
  if (withList) els['unit-list-container'] = makeEl('unit-list-container');

  const sandbox = {};
  sandbox.window = sandbox;
  sandbox.document = {
    readyState: 'complete',
    getElementById: (id) => els[id] || null,
    querySelector: () => null, querySelectorAll: () => [],
    createElement: (t) => makeEl('created_' + t),
    addEventListener() {}, body: makeEl('body'), head: makeEl('head'),
  };
  sandbox.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  sandbox.navigator = { userAgent: 'node' };
  sandbox.alert = () => {};
  sandbox.confirm = () => false;
  sandbox.location = { search: '', href: '' };
  sandbox.requestAnimationFrame = (f) => setTimeout(f, 0);
  sandbox.setTimeout = (f) => { try { if (typeof f === 'function') f(); } catch (e) { /* 忽略初始化尾部定时器 */ } return 0; };
  sandbox.clearTimeout = () => {};
  sandbox.console = console;
  vm.createContext(sandbox);

  const src = ['js/icons.js', 'js/constants.js', 'js/core_logic.js', 'js/units_honglu.js',
    'js/units_yukari.js', 'js/units_official.js', 'js/battle_system.js', 'js/editor_system.js']
    .map((f) => fs.readFileSync(f, 'utf8')).join('\n;\n');
  vm.runInContext(src, sandbox, { filename: 'probe-bundle-' + (withList ? 'list' : 'unit') + '.js' });
  sandbox.loadData();
  return { sandbox, els };
}

// ── A/B: 编辑页 ──────────────────────────────────────
{
  const { sandbox, els } = boot({ withList: false });
  const idx = sandbox.unitDatabase.findIndex((u) => u.officialId === 10101);
  sandbox.location.search = '?idx=' + idx;
  sandbox.initUnitEditorPage();
  const html = els['editor-area'].innerHTML;
  check('A1 编辑页无 #unit-list-container（路由前提成立）', sandbox.document.getElementById('unit-list-container') === null);
  check('A2 渲染出「基本信息」区块', html.includes('基本信息'));
  check('A3 渲染出该单位名称', html.includes(sandbox.unitDatabase[idx].name), sandbox.unitDatabase[idx].name);
  check('A4 渲染出技能/被动区', html.includes('被动技能'));
  check('A5 没有把列表塞进编辑区', !html.includes('unit-list-card'));

  sandbox.exitUnitEditor();
  check('B1 编辑页「返回」跳到 editor.html', sandbox.location.href === 'editor.html', sandbox.location.href);
}

// ── C: 列表页点编辑 → 跳独立页 ──────────────────────
{
  const { sandbox, els } = boot({ withList: true });
  sandbox.startEditUnit(9);
  check('C1 列表页点「编辑」跳 unit_editor.html?idx=9', sandbox.location.href === 'unit_editor.html?idx=9', sandbox.location.href);
  check('C2 列表页不再原地写编辑表单', (els['editor-area'].innerHTML || '') === '', JSON.stringify((els['editor-area'].innerHTML || '').slice(0, 40)));
}

// ── D: 越界 idx ─────────────────────────────────────
{
  const { sandbox, els } = boot({ withList: false });
  sandbox.location.search = '?idx=99999';
  let threw = null;
  try { sandbox.initUnitEditorPage(); } catch (e) { threw = e.message; }
  check('D1 越界 idx 不抛异常', threw === null, threw || '');
  check('D2 越界 idx 给出回列表提示', (els['editor-area'].innerHTML || '').includes('找不到该单位'));
}

// ── E: 直接打开（无 ?idx=）不瞎猜要编辑谁 ────────────
{
  const { sandbox, els } = boot({ withList: false });
  sandbox.location.search = '';
  let threw = null;
  try { sandbox.initUnitEditorPage(); } catch (e) { threw = e.message; }
  const html = els['editor-area'].innerHTML || '';
  check('E1 无 ?idx= 不抛异常', threw === null, threw || '');
  check('E2 无 ?idx= 提示先选人格而不是渲染某个单位', html.includes('请先从单位列表选择'), html.slice(0, 60));
  check('E3 无 ?idx= 渲染的是提示而非编辑表单', !html.includes('基本信息'));
}

const passed = results.filter(Boolean).length;
console.log('\n' + passed + '/' + results.length + (passed === results.length ? '  ✅ 全部通过' : '  ❌ 有失败'));
process.exit(passed === results.length ? 0 : 1);
