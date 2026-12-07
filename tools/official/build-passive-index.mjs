#!/usr/bin/env node
/**
 * build-passive-index.mjs —— 官方被动台账（P9c-a，零依赖）
 *
 * 现状（OFFICIAL_IMPORT §4）：官方表**没有效果体**。
 *   · `personality-passive-*.txt` 只有「哪个人格在几级解锁哪个 passiveID」
 *   · `passive.txt` 只有「觉醒等级门槛 CheckAwakenLevel*」+「罪孽资源条件 attributeStockCondition」
 *   ⇒ 被动效果 **0% 可自动**，必须逐条读 Wiki 才能写。
 *
 * 本脚本不改引擎、不生成任何 effects，只把 202 条引用汇成**可逐条推进的台账**：
 *   · 每个 passiveID 的引用者/阵营/解锁等级/觉醒门槛/资源条件
 *   · 每条自带**取数 URL**（按 §4.2 的 expandtemplates 语法），下一轮直接照着取
 *   （**不**做"是否已实现"的推断：被动 id 与技能 id 的编号段重叠，字符串命中不可靠）
 *
 * 产出：`data/official/maps/passive-index.json`
 * 用法：node tools/official/build-passive-index.mjs [--check]
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT = path.join(ROOT, 'data/official');
const CHECK = process.argv.includes('--check');
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(OUT, rel), 'utf8'));

const pRefs = readJson('tables/personality-passive.json').records;      // 202 条
const pTable = readJson('tables/passive.json').records;                 // 2666 条
const persList = readJson('index/personalities.normalized.json').items;
const names = [...(readJson('maps/names.auto.json').names || []), ...(readJson('maps/names.manual.json').names || [])];
const nameById = new Map(names.map((n) => [String(n.officialId), n.displayName || n.name || null]));

const SIN = new Set(['CRIMSON', 'SCARLET', 'AMBER', 'SHAMROCK', 'AZURE', 'INDIGO', 'VIOLET']);

const passiveById = new Map();
for (const r of pTable) {
  const list = passiveById.get(r.id) || [];
  list.push(r);
  passiveById.set(r.id, list);
}

/** §4.2 取数语法：精确 `id::` 匹配（该表不支持 @ 正则/比较运算符） */
function wikiQuery(id) {
  const ask = `{{ask|query=_id@Data:Personalitypassives.json;id::${id}` +
    '|mainlabel=-|?name=n|?where=w|?trigger=t|?desc1=d1|?desc2=d2|limit=3}}';
  return 'https://limbuscompany.huijiwiki.com/api.php?action=expandtemplates&prop=wikitext&format=xml&text=' +
    encodeURIComponent(ask);
}

const byId = new Map();
const byPersonality = [];
for (const rec of pRefs) {
  const pid = rec.personalityID;
  const entry = { personalityId: pid, name: nameById.get(String(pid)) || null, battle: [], supporter: [] };
  for (const [kind, groups] of [['battle', rec.battlePassiveList || []], ['supporter', rec.supporterPassiveList || []]]) {
    for (const g of groups) {
      for (const id of g.passiveIDList || []) {
        entry[kind].push({ passiveId: id, unlockLevel: g.level === undefined ? null : g.level });
        const cur = byId.get(id) || {
          passiveId: id,
          refs: 0,
          kind: new Set(),
          personalityIds: new Set(),
          unlockLevels: new Set(),
          requireIdList: new Set(),
          attributeStockCondition: [],
          sourceFiles: new Set(),
          status: 'needs-wiki',
          evidence: null,
          effects: null,
          wikiQuery: wikiQuery(id),
        };
        cur.refs++;
        cur.kind.add(kind);
        cur.personalityIds.add(pid);
        cur.unlockLevels.add(g.level === undefined ? null : g.level);
        for (const r of passiveById.get(id) || []) {
          (r.requireIDList || []).forEach((x) => cur.requireIdList.add(x));
          (r.attributeStockCondition || []).forEach((c) => {
            if (!cur.attributeStockCondition.some((x) => x.type === c.type && x.value === c.value)) {
              cur.attributeStockCondition.push({ type: c.type, value: c.value });
            }
          });
          if (r._file) cur.sourceFiles.add(r._file);
        }
        byId.set(id, cur);
      }
    }
  }
  byPersonality.push(entry);
}

const passives = [...byId.values()]
  .map((p) => ({
    passiveId: p.passiveId,
    refs: p.refs,
    kinds: [...p.kind].sort(),
    personalityIds: [...p.personalityIds].sort((a, b) => a - b),
    unlockLevels: [...p.unlockLevels].filter((x) => x !== null).sort((a, b) => a - b),
    requireIdList: [...p.requireIdList].sort(),
    attributeStockCondition: p.attributeStockCondition,
    sourceFiles: [...p.sourceFiles].sort(),
    inOfficialPassiveTable: p.sourceFiles.size > 0,
    status: 'needs-wiki',
    evidence: null,
    effects: null,
    wikiQuery: p.wikiQuery,
  }))
  .sort((a, b) => b.refs - a.refs || a.passiveId - b.passiveId);

const persIds = new Set(persList.map((p) => p.officialId));
const orphan = byPersonality.filter((p) => !persIds.has(p.personalityId)).map((p) => p.personalityId).sort();

const allIds = passives.map((p) => p.passiveId);
const dupIds = pTable.map((r) => r.id).filter((id, i, a) => a.indexOf(id) !== i);

const out = {
  schema: 1,
  generatedBy: 'tools/official/build-passive-index.mjs',
  note: '被动效果官方表**没有效果体**（personality-passive 只有 id 与解锁等级；passive.txt 只有觉醒门槛与资源条件）。'
    + '本台账只做结构化，status=needs-wiki、effects=null 表示**尚未取证**，绝不预填。',
  gateKinds: [...new Set(passives.flatMap((p) => p.requireIdList))].sort(),
  counts: {
    personalities: byPersonality.length,
    refs: passives.reduce((s, p) => s + p.refs, 0),
    battleRefs: byPersonality.reduce((s, p) => s + p.battle.length, 0),
    supporterRefs: byPersonality.reduce((s, p) => s + p.supporter.length, 0),
    uniquePassives: passives.length,
    withAwakenGate: passives.filter((p) => p.requireIdList.length).length,
    withStockCondition: passives.filter((p) => p.attributeStockCondition.length).length,
    missingInPassiveTable: passives.filter((p) => !p.inOfficialPassiveTable).length,
    duplicatedPassiveIds: [...new Set(dupIds)].length,
    orphanPersonalities: orphan,
  },
  byPersonality,
  passives,
};

if (CHECK) {
  const cur = readJson('maps/passive-index.json');
  const same = JSON.stringify(cur.counts) === JSON.stringify(out.counts)
    && cur.passives.length === out.passives.length
    && JSON.stringify(cur.passives.map((p) => p.passiveId)) === JSON.stringify(allIds);
  if (!same) { console.error('❌ passive-index 与重算结果不一致，请重跑 build-passive-index.mjs'); process.exit(1); }
  console.log(`✅ passive-index 一致：${out.counts.personalities} 人格 / ${out.counts.refs} 引用 / ${out.counts.uniquePassives} 个被动`);
  process.exit(0);
}

fs.writeFileSync(path.join(OUT, 'maps/passive-index.json'), JSON.stringify(out, null, 1) + '\n', 'utf8');
console.log('passive-index 生成完成');
console.log(`  人格 ${out.counts.personalities} / 引用 ${out.counts.refs}（战斗 ${out.counts.battleRefs} · 支援 ${out.counts.supporterRefs}）`);
console.log(`  唯一被动 ${out.counts.uniquePassives} 个 / 有觉醒门槛 ${out.counts.withAwakenGate} / 有资源条件 ${out.counts.withStockCondition}`);
console.log(`  觉醒门槛种类: ${out.gateKinds.join(', ')}`);
console.log(`  被 dynamic 表缺失的: ${out.counts.missingInPassiveTable}`);
console.log(`  ⚠ personality-passive 里有、personality 表里没有的人格: ${orphan.length ? orphan.join(', ') : '无'}`);
