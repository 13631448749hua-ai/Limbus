/**
 * verify-passive-effects.mjs — P9c-b 被动效果**真实行为**验证
 *
 * 为什么要单独一个文件：verify-official-passives ⑧ 只证明"台账 ↔ 单位库一致"，
 * 那是**结构**一致，不是"效果真的会触发"。按 §3.5a 的教训（假断言），这里直接
 * 加载 core_logic、拿官方单位里**真实挂载**的 passives，跑 triggerEvents 看状态变化。
 *
 * 覆盖：
 *   ① 1020301 觉悟   —— turn_start + [呼吸法]层数≥4 → [迅捷]+2（正例）
 *   ② 同上反例        —— 层数=3 → 不变（条件真的在判，不是恒真）
 *   ③ 1010701 流血    —— on_crit_hit 触发 7 次，只生效 6 次（per_turn_max 真的在拦）
 *   ④ 1020201 自行充能 —— after_attack → [充能]层数+1
 *   ⑤ 结构性反例      —— passives 里没有挂载的单位，turn_start 不产生任何状态
 *
 * 运行：node .dsh-battle-test/verify-passive-effects.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = process.cwd();
const results = [];
const check = (label, cond, extra = '') => {
  results.push(!!cond);
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  → ' + extra : ''}`);
};

/* ---------- 浏览器环境桩（与 verify-ammo-capacity 同口径） ---------- */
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
  { filename: 'passive-bundle.js' },
);

if (typeof globalThis.triggerEvents !== 'function' || typeof globalThis.executeAction !== 'function') {
  console.error('❌ core_logic 未导出 triggerEvents / executeAction，桩环境不完整');
  process.exit(1);
}

/* ---------- 从生成物里取"真实挂载"的被动 ---------- */
const unitSrc = fs.readFileSync(path.join(ROOT, 'js/units_official.js'), 'utf8');
const m = unitSrc.match(/window\.OFFICIAL_UNIT_BASELINE = (\[[\s\S]*?\]);\n\}\)\(\);/);
if (!m) { console.error('❌ 无法解析 units_official 基线'); process.exit(1); }
const BASE = JSON.parse(m[1]);

const findPassive = (pid) => {
  for (const u of BASE) for (const p of u.passives || []) if (Number(p.passiveId) === pid) return { owner: u, passive: p };
  return null;
};

const mkUnit = (name, passives = []) => ({
  name,
  level: 30,
  baseHp: 100,
  hpGrowth: 2,
  hp: 100,
  currentHp: 100,
  currentSp: 0,
  maxSp: 45,
  statuses: {},
  passives: JSON.parse(JSON.stringify(passives)),
});

const cnt = (u, id) => (u.statuses && u.statuses[id] ? u.statuses[id].count || 0 : 0);
const pot = (u, id) => (u.statuses && u.statuses[id] ? u.statuses[id].potency || 0 : 0);

console.log('=== ① 1020301 觉悟 · 正例（[呼吸法]≥4 → [迅捷]+2） ===');
{
  const f = findPassive(1020301);
  check('单位库里确实挂了 1020301', !!f, f ? f.owner.name : 'not found');
  const u = mkUnit('觉悟测试', f ? [f.passive] : []);
  window.addStatus(u, 'poise', 0, 4);
  // 迅捷的 count 维度是关闭的 → Wiki「2层」只能落在 potency（⑥ 有维度反例钉住这点）
  const before = pot(u, 'haste');
  triggerEvents('turn_start', u, null);
  check('[迅捷]强度 0 → 2', before === 0 && pot(u, 'haste') === 2, `before=${before} after=${pot(u, 'haste')}`);
}

console.log('\n=== ② 1020301 觉悟 · 反例（[呼吸法]=3 → 不触发） ===');
{
  const f = findPassive(1020301);
  const u = mkUnit('觉悟反例', f ? [f.passive] : []);
  window.addStatus(u, 'poise', 0, 3);
  triggerEvents('turn_start', u, null);
  check('[迅捷]强度保持 0', pot(u, 'haste') === 0, `haste=${pot(u, 'haste')}`);
}

console.log('\n=== ③ 1010701 · on_crit_hit 7 次，只生效 6 次 ===');
{
  const f = findPassive(1010701);
  check('单位库里确实挂了 1010701', !!f, f ? f.owner.name : 'not found');
  const u = mkUnit('暴击测试', f ? [f.passive] : []);
  const t = mkUnit('目标');
  const b0 = pot(t, 'bleed');
  for (let i = 0; i < 7; i++) triggerEvents('on_crit_hit', u, t, {});
  const gained = pot(t, 'bleed') - b0;
  check('7 次暴击只加了 6×2=12 级[流血]强度', gained === 12, `gained=${gained}`);
}

console.log('\n=== ④ 1020201 自行充能 · after_attack ===');
{
  const f = findPassive(1020201);
  check('单位库里确实挂了 1020201', !!f, f ? f.owner.name : 'not found');
  const u = mkUnit('充能测试', f ? [f.passive] : []);
  const b0 = cnt(u, 'charge');
  triggerEvents('after_attack', u, mkUnit('目标'), {});
  check('[充能]层数 +1', cnt(u, 'charge') - b0 === 1, `${b0} → ${cnt(u, 'charge')}`);
}

console.log('\n=== ⑤ 结构性反例：未挂被动的单位，turn_start 不产生状态 ===');{
  const u = mkUnit('空白单位');
  u.passives = [{ name: '占位空被动', support: false, effects: [] }];
  triggerEvents('turn_start', u, null);
  const total = Object.keys(u.statuses).reduce((s, k) => s + (u.statuses[k].count || 0) + (u.statuses[k].potency || 0), 0);
  check('没有任何状态被写入', total === 0, `sum=${total}`);
  const sup = mkUnit('支援被动单位');
  sup.passives = [{ name: '支援', support: true, effects: [{ trigger: 'turn_start', action: 'gain_status', params: { status_id: 'haste', potency_base: 0, potency_mode: 'fixed', count_base: 3, count_mode: 'fixed' }, condition: { type: 'none' } }] }];
  triggerEvents('turn_start', sup, null);
  check('support:true 的被动按用户裁决不生效', cnt(sup, 'haste') === 0, `haste=${cnt(sup, 'haste')}`);
}

console.log('\n=== ⑥ 维度一致性：写进「关闭维度」的数值会被静默丢弃 ===');
{
  // 本轮踩到的真坑：迅捷(haste) 的 count 维度是 **关闭** 的，只能写 potency。
  // 手写效果时若按 Wiki「2层[迅捷]」直接写 count_base:2，值会被 addStatus 静默丢掉 ——
  // 台账看起来有值、实战毫无效果。这里按真实 dims 逐条对账。
  const pe = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/official/maps/passive-effects.json'), 'utf8'));
  const bad = [];
  let checked = 0;
  for (const e of pe.entries) {
    for (const ef of e.effects || []) {
      const sid = ef.params && ef.params.status_id;
      if (!sid) continue;
      const rt = window.getStatusRuntime(sid);
      if (!rt) { bad.push(`${e.passiveId}: 状态 ${sid} 无 runtime`); continue; }
      checked++;
      const pv = Number(ef.params.potency_base || 0);
      const cv = Number(ef.params.count_base || 0);
      if (pv && rt.dims.potency.on === false) bad.push(`${e.passiveId}: ${sid} 强度维度关闭却写 potency=${pv}`);
      if (cv && rt.dims.count.on === false) bad.push(`${e.passiveId}: ${sid} 层数维度关闭却写 count=${cv}`);
    }
  }
  check('每条效果都只写该状态真实存在的维度', bad.length === 0, bad.slice(0, 3).join(' | ') || `${checked} 条通过`);
  const rtH = window.getStatusRuntime('haste');
  check('反例可复现：迅捷的 count 维度确实是关闭的（只能走 potency）', !!rtH && rtH.dims.count.on === false, 'dims.count.on=' + (rtH && rtH.dims.count.on));
}

const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} PASSED ${pass === results.length ? ' ✅' : ' ❌'}`);
process.exit(pass === results.length ? 0 : 1);
