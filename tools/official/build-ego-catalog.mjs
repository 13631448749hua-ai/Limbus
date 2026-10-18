#!/usr/bin/env node
/**
 * build-ego-catalog.mjs — EGO 只读目录（P9a）
 *
 * 「官方资源接入」的第三块长尾：`ego.json`(125) + `ego-skill.json`(228) 此前只抽取未使用。
 * 本脚本产出一份**只读目录** `data/official/index/ego.catalog.json`：
 *   · 每个 EGO 的类型/罪人/属性抗性/所需罪孽资源/侵蚀区间/技能壳
 *   · **不导入为可战斗单位**（引擎还没有 EGO 槽位概念）→ 不受存储分层影响
 *
 * ★ 相关性证据的分级（不猜）：
 *   · `awakeningSkillId` 是表内明写字段 → `inferred:false`（事实）
 *   · 侵蚀技能（skillType=EGO_EROSION，104 条）表里没有反向字段 →
 *     只能按 skillId 前 5 位与 egoId 对齐，**显式标 `inferred:true`**，verifier 会断言这个标记存在。
 *
 * 用法: node tools/official/build-ego-catalog.mjs [--dry-run]
 */
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const ROOT = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.join(ROOT, 'data', 'official');
const readTable = (n) => JSON.parse(fs.readFileSync(path.join(OUT, 'tables', n), 'utf8'));
const DRY = process.argv.includes('--dry-run');

const SIN = {
  CRIMSON: 'wrath', SCARLET: 'lust', AMBER: 'sloth', SHAMROCK: 'gluttony',
  AZURE: 'gloom', INDIGO: 'pride', VIOLET: 'envy', WHITE: 'white', BLACK: 'black',
};
const ATK = { SLASH: 'slash', PENETRATE: 'pierce', HIT: 'blunt' };
const DEF = { ATTACK: 'attack', GUARD: 'guard', DEFEND: 'guard', COUNTER: 'counter', EVADE: 'evade' };

function mergeLevels(skillData) {
  const levels = (Array.isArray(skillData) ? skillData : []).filter((d) => d && typeof d === 'object')
    .slice().sort((a, b) => (Number(a.gaksungLevel) || 0) - (Number(b.gaksungLevel) || 0));
  const out = {};
  levels.forEach((d) => {
    Object.keys(d).forEach((k) => {
      if (k === 'gaksungLevel' || d[k] === undefined) return;
      out[k] = d[k];
    });
  });
  return out;
}

const egoAll = readTable('ego.json').records.filter((r) => r && r.id);
// ★ 125 条里有 4 条是 `ego-empty-a1c10p1.txt` 的**空壳占位**（只有 id + characterId，
//   没有 egoType / awakeningSkillId / 抗性）—— 它们与真实记录同 id，会让"id 唯一"断言失败。
//   判据三条同时成立才判空壳，登记进 unresolved 而不是静默丢弃。
const isShell = (r) => !r.egoType && !r.awakeningSkillId && !(r.attributeResistList || []).length && !(r.requirementList || []).length;
const emptyRecords = egoAll.filter(isShell).map((r) => ({ egoId: r.id, characterId: r.characterId === undefined ? null : r.characterId, file: r._file }));
const egoTable = egoAll.filter((r) => !isShell(r));
const skillTable = readTable('ego-skill.json').records.filter((r) => r && r.id);

const skillById = new Map();
skillTable.forEach((rec) => {
  const c = mergeLevels(rec.skillData);
  skillById.set(String(rec.id), {
    skillId: rec.id,
    kind: rec.skillType === 'EGO_EROSION' ? 'erosion' : 'awaken',
    tier: rec.skillTier === undefined ? null : rec.skillTier,
    affinity: SIN[c.attributeType] || null,
    dmgType: ATK[c.atkType] || null,
    type: DEF[c.defType] || 'attack',
    basePower: Number(c.defaultValue) || 0,
    coinPower: Array.isArray(c.coinList) && c.coinList.length ? (Number(c.coinList[0].scale) || 0) : 0,
    coinCount: Array.isArray(c.coinList) ? c.coinList.length : 0,
    attackWeight: Number(c.targetNum) || 1,
    mpUsage: Number(c.mpUsage) || 0,
    offenseOffset: Number(c.skillLevelCorrection) || 0,
    hasScripts: (c.abilityScriptList || []).length > 0,
  });
});

const missingType = [];
const incompleteResist = [];
const items = egoTable.map((e) => {
  if (!e.egoType) missingType.push(e.id);
  if (!(e.attributeResistList || []).length) incompleteResist.push(e.id);
  const resists = {};
  ((e.attributeResistList) || []).forEach((x) => {
    const k = SIN[x.type];
    if (k) resists[k] = Number(x.value);
  });
  const requirement = ((e.requirementList) || []).map((r) => ({ sin: SIN[r.attributeType] || null, num: Number(r.num) || 0 }));
  const corrosion = ((e.corrosionSectionList) || []).map((r) => ({ section: Number(r.section), probability: Number(r.probability) }));
  const skills = [];
  const aw = skillById.get(String(e.awakeningSkillId));
  if (aw) skills.push(Object.assign({}, aw, { inferred: false }));
  return {
    egoId: e.id,
    characterId: e.characterId === undefined ? null : e.characterId,
    egoType: e.egoType || null,
    season: e.season === undefined ? null : e.season,
    resistances: resists,
    requirement,
    corrosion,
    awakeningSkillId: e.awakeningSkillId === undefined ? null : e.awakeningSkillId,
    skills,
  };
});

// 侵蚀技能：表里没有反向字段 → 按 skillId 前 5 位对齐，显式标记 inferred
const egoIds = new Set(items.map((i) => String(i.egoId)));
const erosion = [];
skillById.forEach((s) => {
  if (s.kind !== 'erosion') return;
  const prefix = String(s.skillId).slice(0, 5);
  const owner = egoIds.has(prefix) ? Number(prefix) : null;
  erosion.push({ skillId: s.skillId, egoIdInferred: owner, inferred: true, shell: s });
});

const counts = {};
items.forEach((i) => { const k = i.egoType || 'unknown'; counts[k] = (counts[k] || 0) + 1; });

const catalog = {
  schema: 1,
  source: ['data/official/tables/ego.json', 'data/official/tables/ego-skill.json'],
  note: 'EGO 只读目录：不导入为可战斗单位（引擎无 EGO 槽）。erosion 的归属是 id 前缀推断，已标 inferred。',
  count: items.length,
  skillCount: skillTable.length,
  egoTypes: counts,
  totalRawRecords: egoAll.length,
  unresolved: {
    emptyRecords,
    missingEgoType: missingType,
    incompleteResist,
    erosionWithoutOwner: erosion.filter((x) => x.egoIdInferred === null).map((x) => x.skillId),
    skillsWithoutScripts: [...skillById.values()].filter((s) => !s.hasScripts).length,
    note: 'emptyRecords = ego-empty-*.txt 的空壳占位（与真实记录同 id，已剔除）；incompleteResist = 官方表本身缺抗性的 5 条（a1c9p3 联动 EGO），保留空对象不补值。',
  },
  items,
  erosion,
};

if (DRY) {
  console.log('  [dry-run] 125?' + ' items=' + items.length + ' erosion=' + erosion.length + ' types=' + JSON.stringify(counts));
  process.exit(0);
}
const p = path.join(OUT, 'index', 'ego.catalog.json');
fs.mkdirSync(path.dirname(p), { recursive: true });
fs.writeFileSync(p, JSON.stringify(catalog, null, 1), 'utf8');
console.log('=== build-ego-catalog ===');
console.log('  EGO ' + items.length + '（原始 ' + egoAll.length + '，空壳 ' + emptyRecords.length + '）/ 技能 ' + skillTable.length + ' / 侵蚀 ' + erosion.length);
console.log('  类型分布 ' + JSON.stringify(counts) + '（缺 egoType ' + missingType.length + '）');
console.log('  写入 data/official/index/ego.catalog.json（' + (fs.statSync(p).size / 1024).toFixed(1) + ' KB）');
