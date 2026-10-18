/**
 * verify-official-units.mjs — P3 官方人格生成物门禁
 *
 * 校验 js/units_official.js（build-units.mjs 产物）：
 *   ① 规模与唯一性：196 个（201 - 5 个已被 link 锚定的预设）
 *   ② link 命中的 5 个 officialId 不得重复导入
 *   ③ 面板字段完整、速度区间合法、抗性三元素齐
 *   ④ 混乱阈值与 **重算值** 一致（P0 口径：round(maxHp × pct/100)）
 *   ⑤ 技能壳完整（威力/硬币数/容量/类型），coins 长度 = coinCount
 *   ⑥ 修正值归属：guard/evade → defenseOffset；attack/counter → offenseOffset
 *   ⑦ 效果策略：**effects 一律为空**（无取证不猜），且 unresolved.scripts 有台账
 *   ⑧ 分批：--batch=N 只断言该批；默认断言四批计数
 *   ⑨ 集成：真实 loadData() 后 = 7 预设 + 196 官方；预设顺序不变；官方单位不被 WikiFixes 污染；
 *      saveData() 后覆盖层为空（基线指纹有效 —— 否则 196 个会全塞进覆盖层）
 *
 * 运行: node .dsh-battle-test/verify-official-units.mjs [--batch=1|2|3|4]
 */
import fs from 'node:fs';
import vm from 'node:vm';

const ROOT = process.cwd();
const arg = process.argv.find((a) => a.startsWith('--batch='));
const BATCH = arg ? Number(arg.split('=')[1]) : 0;

const results = [];
const check = (label, cond, extra = '') => {
  results.push(!!cond);
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  → ' + extra : ''}`);
};

// ---------- ① 纯数据层 ----------
const nodes = new Map();
const mkEl = (id) => ({
  id, style: {}, dataset: {}, innerHTML: '', textContent: '', value: '',
  classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
  appendChild() {}, removeChild() {}, setAttribute() {}, addEventListener() {}, insertAdjacentHTML() {},
  insertBefore() {}, querySelector: () => null, querySelectorAll: () => [], remove() {},
});
globalThis.window = globalThis;
globalThis.document = {
  readyState: 'complete',
  getElementById: (id) => { if (!nodes.has(id)) nodes.set(id, mkEl(id)); return nodes.get(id); },
  querySelector: () => null, querySelectorAll: () => [], createElement: (t) => mkEl('new_' + t),
  addEventListener() {}, body: mkEl('body'), head: mkEl('head'),
};
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
globalThis.alert = () => {};
globalThis.confirm = () => true;
globalThis.location = { pathname: '/index.html' };

const readBundle = (files) => files.map((f) => fs.readFileSync(f, 'utf8')).join('\n;\n');
vm.runInThisContext(readBundle(['js/constants.js', 'js/core_logic.js', 'js/units_honglu.js',
  'js/units_yukari.js', 'js/units_official.js']), { filename: 'units-bundle.js' });

const BASE = window.OFFICIAL_UNIT_BASELINE;
const META = window.OFFICIAL_UNIT_META;
const norm = JSON.parse(fs.readFileSync('data/official/index/personalities.normalized.json', 'utf8'));
const link = JSON.parse(fs.readFileSync('data/official/maps/link.json', 'utf8')).links;
const unresolved = JSON.parse(fs.readFileSync('data/official/unresolved.json', 'utf8'));

console.log('=== ① 规模与唯一性 ===');
check('基线是数组', Array.isArray(BASE));
// 分批期间文件是"累积到 --through"的部分态 —— 断言依据 META 自述，而不是硬编码 196；
// through=4 才是最终态，见 ⑧ 的 196 断言。
const THROUGH = (META && META.through) || 4;
const EXPECTED = (THROUGH === 4) ? 196 : (META && META.count);
check('规模与 META.count 一致', BASE.length === EXPECTED, BASE.length + ' vs ' + EXPECTED + ' (through=' + THROUGH + ')');
check('through=4 时恰好 196', THROUGH !== 4 || BASE.length === 196, String(BASE.length));
check('officialId 唯一', new Set(BASE.map((u) => u.officialId)).size === BASE.length);
check('全部 _src=official', BASE.every((u) => u._src === 'official'));
check('名称非空且唯一', BASE.every((u) => u.name && u.name.trim()) && new Set(BASE.map((u) => u.name)).size === BASE.length);
check('officialKey 唯一', new Set(BASE.map((u) => u.officialKey)).size === BASE.length);

console.log('\n=== ② link 锚定的 5 个不重复导入 ===');
{
  const linked = link.filter((l) => l.officialId != null).map((l) => String(l.officialId));
  check('link 命中 5 个', linked.length === 5, linked.join(','));
  const dup = BASE.filter((u) => linked.includes(String(u.officialId)));
  check('这 5 个都不在官方基线里', dup.length === 0, dup.map((u) => u.officialId).join(',') || '全部跳过');
}

console.log('\n=== ③ 面板字段 ===');
{
  const bad = BASE.filter((u) => !(u.baseHp > 0) || !(u.hpGrowth > 0)
    || !(u.speedMinBase >= 1) || !(u.speedMaxBase >= u.speedMinBase)
    || !u.resistances || ['slash', 'pierce', 'blunt'].some((k) => typeof u.resistances[k] !== 'number'));
  check('面板字段全部合法', bad.length === 0, bad.slice(0, 5).map((u) => u.officialId).join(','));
  check('等级统一 60', BASE.every((u) => u.level === 60));
  const resistVals = new Set();
  BASE.forEach((u) => ['slash', 'pierce', 'blunt'].forEach((k) => resistVals.add(u.resistances[k])));
  check('抗性取值来自官方（0.5/1/2）', [...resistVals].every((v) => [0.5, 1, 2, 0].includes(v)), [...resistVals].join(','));
}

console.log('\n=== ④ 混乱阈值重算一致 ===');
{
  const pctOf = new Map(norm.items.map((p) => [String(p.officialId), p.breakSectionPct || []]));
  const bad = [];
  BASE.forEach((u) => {
    const pct = (pctOf.get(String(u.officialId)) || []).filter((x) => Number(x) > 0);
    const maxHp = Math.round(u.baseHp + u.hpGrowth * 60);
    const want = pct.length ? pct.map((p) => Math.round(maxHp * p / 100)).sort((a, b) => b - a).join(', ') : '';
    if (want !== (u.staggerThresholds || '')) bad.push(u.officialId + ': ' + u.staggerThresholds + ' ≠ ' + want);
  });
  check('全部 196 条阈值与重算一致', bad.length === 0, bad.slice(0, 3).join(' | '));
  const noTh = BASE.filter((u) => !u.staggerThresholds).length;
  check('sectionList:[0] 的人格 → 空阈值（不是 "0"）', BASE.every((u) => u.staggerThresholds !== '0'), '空阈值 ' + noTh + ' 个');
}

console.log('\n=== ⑤ 技能壳 ===');
{
  const noSkill = BASE.filter((u) => !Array.isArray(u.skills) || !u.skills.length);
  check('每个人格都有技能', noSkill.length === 0, noSkill.map((u) => u.officialId).join(',') || '196/196');
  let badCoin = 0, badPower = 0;
  BASE.forEach((u) => (u.skills || []).forEach((s) => {
    if ((s.coins || []).length !== s.coinCount) badCoin++;
    if (!(s.basePower >= 1) || !(s.attackWeight >= 1)) badPower++;
  }));
  check('coins 长度 = coinCount', badCoin === 0, String(badCoin));
  check('基础威力/攻击容量合法', badPower === 0, String(badPower));
  const kinds = {};
  BASE.forEach((u) => u.skills.forEach((s) => { kinds[s.type] = (kinds[s.type] || 0) + 1; }));
  // 期望值**独立重算**：按 index 的 skillId 集合 + 已排除的 5 个 link id 反推，不照抄生成器输出。
  const idxSkills = JSON.parse(fs.readFileSync('data/official/index/skills.merged.json', 'utf8')).skills;
  const DEF = { ATTACK: 'attack', GUARD: 'guard', DEFEND: 'guard', COUNTER: 'counter', EVADE: 'evade' };
  // 只重算"文件里实际存在的"人格（分批期间是部分态）
  const present = new Set(BASE.map((u) => String(u.officialId)));
  const want = {};
  norm.items.filter((p) => present.has(String(p.officialId))).forEach((p) => {
    (p.skillSlots || []).concat((p.defenseSkillIdList || []).map((id) => ({ skillId: id }))).forEach((slot) => {
      const sk = idxSkills[String(slot.skillId)];
      if (!sk) return;
      const t = DEF[sk.defType];
      if (t) want[t] = (want[t] || 0) + 1;
    });
  });
  check('技能类型分布与官方表逐条重算一致（按文件内实际人格）',
    JSON.stringify(kinds) === JSON.stringify({ attack: want.attack, guard: want.guard, counter: want.counter, evade: want.evade }),
    JSON.stringify(kinds) + ' vs ' + JSON.stringify(want));
  check('守备技能存在（GUARD 映射不能漏）', kinds.guard > 0, String(kinds.guard));
  check('技能名用占位（无本地化文本，不猜）', BASE.every((u) => u.skills.every((s) => /^技能 #\d+$/.test(s.name))));
}

console.log('\n=== ⑥ 修正值归属 ===');
{
  let bad = 0;
  BASE.forEach((u) => u.skills.forEach((s) => {
    if (s.type === 'guard' || s.type === 'evade') { if (s.offenseOffset) bad++; }
    else if (s.defenseOffset) bad++;
  }));
  check('守备/闪避只吃 defenseOffset，攻击/反击只吃 offenseOffset', bad === 0, String(bad));
  // 锚点：1010104 是守备技能，修正值 -2（官方 skillLevelCorrection）
  const anchor = BASE.find((u) => u.officialId === 10101).skills.find((s) => s.officialSkillId === 1010104);
  check('锚点 1010104 = guard 且 defenseOffset=-2', anchor && anchor.type === 'guard' && anchor.defenseOffset === -2,
    anchor ? anchor.type + '/' + anchor.defenseOffset : 'missing');
}

console.log('\n=== ⑦ 效果策略：不猜 ===');
{
  let effCount = 0;
  BASE.forEach((u) => u.skills.forEach((s) => {
    effCount += (s.effects || []).length;
    (s.coins || []).forEach((c) => { effCount += (c.effects || []).length; });
  }));
  check('所有效果数组为空（官方无本地化描述，未取证不生成）', effCount === 0, String(effCount));
  check('unresolved.scripts 有台账', !!unresolved.scripts && unresolved.scripts.count > 0,
    unresolved.scripts ? unresolved.scripts.count + ' 个脚本名' : '缺失');
  check('台账按频次降序', (unresolved.scripts.byFrequency || []).every((x, i, a) => i === 0 || a[i - 1].refs >= x.refs));
}

console.log('\n=== ⑧ 分批 ===');
{
  const meta = META && META.batchCount;
  check('META 记录了四批计数（合计 196）', !!meta && meta[1] + meta[2] + meta[3] + meta[4] === 196, JSON.stringify(meta));
  check('B1=49 / B2=47 / B3=52 / B4=48', meta[1] === 49 && meta[2] === 47 && meta[3] === 52 && meta[4] === 48,
    `${meta[1]}/${meta[2]}/${meta[3]}/${meta[4]}`);
  if (BATCH) {
    const inBatch = BASE.filter((u) => u.officialBatch === BATCH);
    const wantCount = BATCH <= THROUGH ? meta[BATCH] : 0;   // 尚未生成到该批 → 成员数应为 0
    check(`--batch=${BATCH} 的成员数 = ${wantCount}`, inBatch.length === wantCount, String(inBatch.length));
    check(`--batch=${BATCH} 的成员 officialBatch 标记一致`, inBatch.every((u) => u.officialBatch === BATCH));
  } else {
    const perBatch = {};
    BASE.forEach((u) => { perBatch[u.officialBatch] = (perBatch[u.officialBatch] || 0) + 1; });
    const ok = [1, 2, 3, 4].every((b) => (perBatch[b] || 0) === (b <= THROUGH ? meta[b] : 0));
    check('文件内的分批分布与 META 一致（含未生成批次为 0）', ok, JSON.stringify(perBatch));
  }
}

console.log('\n=== ⑨ 集成：真实 loadData ===');
{
  window.loadData();
  const db = window.unitDatabase;
  check(`总库 = 7 预设 + ${META.count} 官方`, db.length === 7 + META.count, String(db.length));
  check('前 7 个仍是预设（顺序未变）',
    JSON.stringify(db.slice(0, 7).map((u) => u.name)) === JSON.stringify([
      '浮士德 黑兽-卯魁首', '良秀 黑兽-卯', '奥提斯 黑兽-卯', '罗佳 泪锋之剑 EGO',
      '默尔索 拇指东部指挥官 IIII', '鸿路 东部5协会3科 科长', '魔女岛的魔女 橘雪莉']));
  check(`官方单位数量 = ${META.count}`, db.filter((u) => u._src === 'official').length === META.count,
    String(db.filter((u) => u._src === 'official').length));
  check('官方单位未被分配 spRules（隔离生效）',
    db.filter((u) => u._src === 'official').every((u) => !Array.isArray(u.spRules) || u.spRules.length === 0));
  check('官方默尔索未被挂「插翅虎」豁免',
    db.filter((u) => u._src === 'official' && /默尔索/.test(u.name)).every((u) => !u.flags || u.flags.ammoNoCancel !== true));
  check('官方单位 panicType 未被默认套成 helpless',
    db.filter((u) => u._src === 'official').every((u) => !u.panicType || u.panicType === 'none'));

  window.saveData();
  const main = JSON.parse(localStorage.getItem('lc_sim_units_v40') || '[]');
  const ov = JSON.parse(localStorage.getItem('lc_sim_official_overrides_v1') || '[]');
  check('saveData 主库只有 7 个非官方', main.length === 7, String(main.length));
  check('saveData 覆盖层为空（基线指纹有效，官方单位不重复落盘）', ov.length === 0, String(ov.length));
}

const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} PASSED` + (pass === results.length ? '  ✅' : '  ❌'));
process.exit(pass === results.length ? 0 : 1);
