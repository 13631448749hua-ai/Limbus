#!/usr/bin/env node
/**
 * build-index.mjs — 官方表 → 派生索引（P3 第一步）
 *
 * 输入（tools/official/extract.mjs 产物）
 *   data/official/tables/personality.json
 *   data/official/tables/personality-skill.json
 * 输出
 *   data/official/index/skills.merged.json        技能成长合并（gaksungLevel 1..4）
 *   data/official/index/personalities.normalized.json  人格面板归一化
 *
 * ★ gaksungLevel 合并规则（计划 §4，已由 1061601 / 1061604 实证）：
 *   同一技能内出现的 1/2/3/4 阶，**高阶为准**；低阶只补高阶缺失的键，不反向覆盖。
 *   实现：按 gaksungLevel 升序做**浅覆盖**（Object.assign）—— 数组（coinList /
 *   abilityScriptList）整体替换，不做元素级合并，避免把 1 阶的硬币拼进 4 阶。
 *   证据：1061604（身轻如云）1 阶 {dv:3, coins:[10], corr:2}，4 阶 {dv:4, 无 coinList}
 *        → 合并结果 dv=4 且 coins 仍是 [10]（项目预设 basePower 3 是旧估值，4 阶应 4）。
 *
 * 只读源、不写源；幂等（同一输入同一输出）；零依赖。
 *
 * 用法：
 *   node tools/official/build-index.mjs
 *   node tools/official/build-index.mjs --dry-run
 */
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const ROOT = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.join(ROOT, 'data', 'official');
const DRY = process.argv.includes('--dry-run');

const readTable = (name) => JSON.parse(fs.readFileSync(path.join(OUT, 'tables', name), 'utf8'));
const writeJson = (rel, obj) => {
  const p = path.join(OUT, rel);
  if (DRY) { console.log('  [dry-run] 将写入 ' + rel + '（' + JSON.stringify(obj).length + ' 字节）'); return; }
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(obj, null, 1), 'utf8');
  console.log('  写入 ' + rel + '（' + (fs.statSync(p).size / 1024).toFixed(1) + ' KB）');
};

/** 合并一个技能的 1..4 阶 */
function mergeLevels(skillData) {
  const levels = (Array.isArray(skillData) ? skillData : [])
    .filter((d) => d && typeof d === 'object')
    .slice()
    .sort((a, b) => (Number(a.gaksungLevel) || 0) - (Number(b.gaksungLevel) || 0));
  const out = {};
  levels.forEach((d) => {
    Object.keys(d).forEach((k) => {
      if (k === 'gaksungLevel') return;
      if (d[k] === undefined) return;                 // 高阶显式 undefined 不覆盖低阶
      out[k] = d[k];                                  // 高阶为准（数组整体替换）
    });
    out.gaksungLevel = Number(d.gaksungLevel) || out.gaksungLevel || 1;
  });
  return { canonical: out, levelCount: levels.length };
}

console.log('=== build-index ===');
const pTable = readTable('personality.json');
const sTable = readTable('personality-skill.json');
const REAL_FILE = /^personality-(\d{2}|a1c[0-9a-z]+|x1p1c1)\.txt$/;

// ---------- 技能 ----------
const skills = {};
let noData = 0, multi = 0;
sTable.records.forEach((rec) => {
  if (!rec || rec.id === undefined) return;
  const { canonical, levelCount } = mergeLevels(rec.skillData);
  if (!canonical || !Object.keys(canonical).length) { noData++; return; }
  if (levelCount > 1) multi++;
  skills[String(rec.id)] = Object.assign({ id: rec.id, skillType: rec.skillType, skillTier: rec.skillTier, levelCount }, canonical);
});
console.log('  技能 ' + Object.keys(skills).length + ' 条（无有效 skillData ' + noData + '，多阶 ' + multi + '）');

// ---------- 人格面板 ----------
const personalities = pTable.records
  .filter((r) => r && r.id && REAL_FILE.test(r._file || ''))
  .map((r) => {
    const minSpeed = Array.isArray(r.minSpeedList) && r.minSpeedList.length ? Math.min(...r.minSpeedList) : null;
    const maxSpeed = Array.isArray(r.maxSpeedList) && r.maxSpeedList.length ? Math.max(...r.maxSpeedList) : null;
    const resist = { slash: 1, pierce: 1, blunt: 1 };
    ((r.resistInfo && r.resistInfo.atkResistList) || []).forEach((x) => {
      const k = { SLASH: 'slash', PENETRATE: 'pierce', HIT: 'blunt' }[x.type];
      if (k) resist[k] = Number(x.value);
    });
    return {
      officialId: r.id,
      characterId: r.characterId === undefined ? null : r.characterId,
      rank: r.rank === undefined ? null : r.rank,
      baseHp: r.hp && Number(r.hp.defaultStat),
      hpGrowth: r.hp && Number(r.hp.incrementByLevel),
      defenseVar: Number(r.defCorrection) || 0,
      speedMinBase: minSpeed,
      speedMaxBase: maxSpeed,
      resistances: resist,
      breakSectionPct: (r.breakSection && Array.isArray(r.breakSection.sectionList)) ? r.breakSection.sectionList.slice() : [],
      skillSlots: (r.attributeList || []).map((a) => ({ skillId: a.skillId, slot: a.number })),
      defenseSkillIdList: (r.defenseSkillIDList || []).slice(),
      panicTypeRaw: r.panicType === undefined ? null : r.panicType,
      mentalConditionInfo: r.mentalConditionInfo || null,
      uniqueAttribute: r.uniqueAttribute || null,
      skillKeywordList: (r.skillKeywordList || []).slice(),
      unitKeywordList: (r.unitKeywordList || []).slice(),
      associationList: (r.associationList || []).slice(),
    };
  })
  .sort((a, b) => a.officialId - b.officialId);

console.log('  真实人格 ' + personalities.length + ' 条');

// 面板缺字段告警（不猜，只报告）
const broken = personalities.filter((p) => !p.baseHp || !p.hpGrowth || p.speedMinBase === null || p.speedMaxBase === null);
if (broken.length) console.log('  ⚠ 面板字段不全: ' + broken.map((p) => p.officialId).join(','));

writeJson('index/skills.merged.json', {
  schema: 1,
  source: 'data/official/tables/personality-skill.json',
  count: Object.keys(skills).length,
  mergeRule: 'gaksungLevel 升序浅覆盖：高阶为准，数组整体替换，低阶只补缺失键',
  skills,
});
writeJson('index/personalities.normalized.json', {
  schema: 1,
  source: 'data/official/tables/personality.json',
  count: personalities.length,
  items: personalities,
});
console.log('=== done ===');
