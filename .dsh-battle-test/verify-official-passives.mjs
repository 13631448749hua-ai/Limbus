/**
 * verify-official-passives.mjs — P9c-a 门禁
 *
 * 官方被动**没有效果体**（personality-passive 只有 id+解锁等级；passive.txt 只有觉醒门槛+资源条件），
 * 所以本批只交付**台账**，断言的重点是「台账完整、可复算、且没有偷偷预填效果」：
 *   ① 规模：202 人格 / 920 引用（战斗 689 + 支援 231）/ 665 个唯一被动
 *   ② 可重算：build-passive-index.mjs --check 通过
 *   ③ 每个被动都带**可用的取数 URL**（§4.2 的 expandtemplates + 精确 `id::`）
 *   ④ 没有一条预填 effects / evidence（status 必须全是 needs-wiki）
 *   ⑤ 觉醒门槛只有 CheckAwakenLevel{2,3,4} 三种，且全部以 CheckAwakenLevel 开头
 *   ⑥ 资源条件的类型全部是七种罪孽之一
 *   ⑦ 人格 id 全部存在于 personalities.normalized（台账不凭空造人）
 *   ⑧ 单位库里 passives 仍然全空（被动效果确实没被偷偷生成）
 *   ⑨ 重复 id 已如实记录（3 个）
 *
 * 运行：node .dsh-battle-test/verify-official-passives.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const J = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const results = [];
const check = (label, cond, extra = '') => {
  results.push(!!cond);
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  → ' + extra : ''}`);
};

const idx = J('data/official/maps/passive-index.json');
const pers = J('data/official/index/personalities.normalized.json').items;
const pTable = J('data/official/tables/passive.json').records;

console.log('=== ① 规模 ===');
{
  check('人格 202 条', idx.counts.personalities === 202, String(idx.counts.personalities));
  check('引用 920（战斗 689 + 支援 231）',
    idx.counts.refs === 920 && idx.counts.battleRefs === 689 && idx.counts.supporterRefs === 231,
    `${idx.counts.refs}/${idx.counts.battleRefs}/${idx.counts.supporterRefs}`);
  check('唯一被动 665 个', idx.counts.uniquePassives === 665, String(idx.counts.uniquePassives));
  check('byPersonality 与 counts 自洽',
    idx.byPersonality.reduce((s, p) => s + p.battle.length + p.supporter.length, 0) === idx.counts.refs);
  check('passives 引用数之和 = 920', idx.passives.reduce((s, p) => s + p.refs, 0) === 920);
}

console.log('\n=== ② 可重算 ===');
{
  let ok = true;
  let out = '';
  try {
    out = execFileSync(process.execPath, ['tools/official/build-passive-index.mjs', '--check'], { cwd: ROOT, encoding: 'utf8' });
  } catch (e) {
    ok = false;
    out = String(e.stdout || e.message);
  }
  check('build-passive-index --check 通过', ok, out.trim().split('\n').pop());
}

console.log('\n=== ③ 每条都有可用取数 URL ===');
{
  const bad = idx.passives.filter((p) => typeof p.wikiQuery !== 'string'
    || !p.wikiQuery.includes('action=expandtemplates')
    || !p.wikiQuery.includes(encodeURIComponent(`id::${p.passiveId}`).replace(/%3A/gi, '%3A')));
  // encodeURIComponent 把 : 也编码成 %3A，用包含关系判断
  check('665 条全部带 expandtemplates + 精确 id:: 的 URL', bad.length === 0, bad.slice(0, 3).map((p) => p.passiveId).join(','));
  const sample = idx.passives[0];
  check('URL 指向 Data:Personalitypassives.json',
    decodeURIComponent(sample.wikiQuery).includes('Data:Personalitypassives.json'), sample.passiveId);
  check('URL 用的是 ask 模板（不是 prop=text）', decodeURIComponent(sample.wikiQuery).includes('{{ask|query='));
}

console.log('\n=== ④ 没有预填效果（无原文不猜） ===');
{
  const filled = idx.passives.filter((p) => p.status !== 'needs-wiki' || p.effects !== null || p.evidence !== null);
  check('全部 665 条 status=needs-wiki 且 effects/evidence 为空', filled.length === 0,
    filled.slice(0, 5).map((p) => p.passiveId).join(','));
}

console.log('\n=== ⑤ 觉醒门槛 ===');
{
  const gates = new Set(idx.passives.flatMap((p) => p.requireIdList));
  check('只有 CheckAwakenLevel2/3/4 三种', gates.size === 3
    && [...gates].every((g) => /^CheckAwakenLevel[234]$/.test(g)), [...gates].join(','));
  check('没有空字符串门槛', [...gates].every((g) => g && g.trim().length > 0));
  check('带门槛的被动 499 个', idx.counts.withAwakenGate === 499, String(idx.counts.withAwakenGate));
}

console.log('\n=== ⑥ 资源条件类型 ===');
{
  const SIN = new Set(['CRIMSON', 'SCARLET', 'AMBER', 'SHAMROCK', 'AZURE', 'INDIGO', 'VIOLET']);
  const bad = idx.passives.flatMap((p) => p.attributeStockCondition).filter((c) => !SIN.has(c.type));
  check('全部是七罪孽之一', bad.length === 0, bad.slice(0, 5).map((c) => c.type).join(','));
  const badVal = idx.passives.flatMap((p) => p.attributeStockCondition).filter((c) => !(Number(c.value) > 0));
  check('条件数值都是正数', badVal.length === 0, String(badVal.length));
  check('有资源条件的 351 个', idx.counts.withStockCondition === 351, String(idx.counts.withStockCondition));
}

console.log('\n=== ⑦ 人格 id 不凭空造 ===');
{
  const real = new Set(pers.map((p) => p.officialId));
  const bad = idx.byPersonality.filter((p) => !real.has(p.personalityId));
  // 官方数据本身有 1 个孤儿：400005 在 personality-passive 里，但 personality 表里没有这个人格。
  // 这是**事实**，不是本台账的错 —— 如实记进 orphanPersonalities，并只允许这一个例外。
  check('除 1 个官方孤儿（400005）外，人格 id 全部在 normalized 里',
    bad.length === 1 && bad[0].personalityId === 400005,
    bad.map((p) => p.personalityId).join(','));
  check('孤儿已显式记录在 orphanPersonalities', JSON.stringify(idx.counts.orphanPersonalities) === JSON.stringify([400005]),
    JSON.stringify(idx.counts.orphanPersonalities));
  check('人格条目无重复', new Set(idx.byPersonality.map((p) => p.personalityId)).size === idx.byPersonality.length);
}

console.log('\n=== ⑧ 单位库被动仍为空 ===');
{
  const src = fs.readFileSync(path.join(ROOT, 'js/units_official.js'), 'utf8');
  const m = src.match(/window\.OFFICIAL_UNIT_BASELINE = (\[[\s\S]*?\]);\n\}\)\(\);/);
  check('能解析基线', !!m);
  const BASE = JSON.parse(m[1]);
  const pCount = BASE.reduce((s, u) => s + (u.passives || []).length, 0)
    + BASE.reduce((s, u) => s + u.skills.reduce((t, k) => t + (k.passives || []).length, 0), 0);
  check('官方单位 passive 数组全空（被动效果还没取证）', pCount === 0, String(pCount));
}

console.log('\n=== ⑨ 重复 id 如实记录 ===');
{
  const seen = new Set();
  const dup = new Set();
  for (const r of pTable) { if (seen.has(r.id)) dup.add(r.id); else seen.add(r.id); }
  check('passive.txt 里重复 id 3 个', dup.size === 3, [...dup].join(','));
  check('台账里记录了 duplicatedPassiveIds=3', idx.counts.duplicatedPassiveIds === 3, String(idx.counts.duplicatedPassiveIds));
  check('每个被动都有来源文件（不丢表）', idx.counts.missingInPassiveTable === 0, String(idx.counts.missingInPassiveTable));
}

const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} PASSED ${pass === results.length ? ' ✅' : ' ❌'}`);
process.exit(pass === results.length ? 0 : 1);
