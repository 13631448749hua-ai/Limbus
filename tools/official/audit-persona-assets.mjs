#!/usr/bin/env node
/**
 * tools/official/audit-persona-assets.mjs —— 内置人格「名称 / 立绘 / 战场小人」批量校对
 *
 * 权威口径（不靠肉眼一个个人工看）：
 *   ① 名称：wiki-cache/sp-Data-Personalities.json 的 title + name → 「称号 + 罪人名」
 *   ② 小人：data/official/tables/personality.json 的 appearance 字段（官方原名）
 *            → 期望 art/chibi/<appearance>.png，与 js/stage_view.js 的 CHIBI_INDEX 逐条比对
 *   ③ 立绘：js/official-assets.js 的 portraits 索引（由 manifest 生成）
 *   ④ 尺寸：原图比例 + 人物主体包围盒比例（tools/official/build-chibi-box.mjs）
 *
 * 输出：data/official/persona-asset-audit.json（可复核台账）
 * 用法: node tools/official/audit-persona-assets.mjs [--check]
 *   --check 有「错人 / 错形态 / 拿立绘当小人 / 重复映射」时非 0 退出
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const ROOT = process.cwd();
const CHECK = process.argv.includes('--check');
const readJson = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const exists = (p) => fs.existsSync(path.join(ROOT, p));

const personality = readJson('data/official/tables/personality.json').records;
const wiki = readJson('wiki-cache/sp-Data-Personalities.json').dataList;
const namesAuto = readJson('data/official/maps/names.auto.json').names;
const namesManual = readJson('data/official/maps/names.manual.json').names;
const link = readJson('data/official/maps/link.json').links;
const assets = JSON.parse(fs.readFileSync(path.join(ROOT, 'js/official-assets.js'), 'utf8')
  .match(/window\.OFFICIAL_ASSETS = (\{[\s\S]*?\});/)[1]);
const stageSrc = fs.readFileSync(path.join(ROOT, 'js/stage_view.js'), 'utf8');
const boxSrc = exists('js/official-chibi-box.js')
  ? fs.readFileSync(path.join(ROOT, 'js/official-chibi-box.js'), 'utf8') : '';

// 官方 appearance（id → 官方原名），只取真实人格记录
const REAL_FILE = /^personality-(\d{2}|a1c[0-9a-z]+|x1p1c1)\.txt$/;
const appearanceById = new Map();
for (const r of personality) {
  if (!r.id || !REAL_FILE.test(r._file || '')) continue;
  if (!appearanceById.has(r.id)) appearanceById.set(r.id, r.appearance || null);
}

// 本地 CHIBI_INDEX（唯一 SD 小人来源）
const chibi = {};
for (const m of stageSrc.matchAll(/'(\d+)':\s*'(art\/chibi\/[^']+)'/g)) chibi[m[1]] = m[2];
const boxes = boxSrc ? JSON.parse(boxSrc.match(/window\.OFFICIAL_CHIBI_BOX = (\{.*\});/s)[1]) : {};

const wikiById = new Map(wiki.map((w) => [String(w.id), w]));
const autoById = new Map(namesAuto.map((n) => [String(n.officialId), n]));
const manualById = new Map(namesManual.map((n) => [String(n.officialId), n]));
const portraits = assets.portraits || {};

// 项目实际基线（js/units_official.js，由 build-units.mjs 生成）
const unitSrc = fs.readFileSync(path.join(ROOT, 'js/units_official.js'), 'utf8');
const baseline = JSON.parse(unitSrc.match(/window\.OFFICIAL_UNIT_BASELINE = (\[[\s\S]*?\n\s*\]);/)[1]);

function imgSize(p) {
  if (!exists(p)) return null;
  const b = fs.readFileSync(path.join(ROOT, p));
  if (b[0] === 0x89 && b[1] === 0x50) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (b.toString('ascii', 0, 4) === 'RIFF') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  return null;
}

const problems = [];
const rows = [];
// 以 CHIBI_INDEX 全量为基准（其中 5 个 id 命中手写预设、不在 official baseline 里）
const usedFiles = new Map(Object.values(chibi).map((f) => [f, 'CHIBI_INDEX']));

for (const u of baseline) {
  const id = u.officialId;
  const sid = String(id);
  const w = wikiById.get(sid);
  const a = autoById.get(sid);
  const man = manualById.get(sid);
  const appearance = appearanceById.get(id) || null;

  // ① 名称
  const title = w && w.title ? String(w.title).replace(/\s*\n\s*/g, ' ').trim() : null;
  const expectName = title && w.name ? `${title} ${w.name}` : null;
  const nameStatus = expectName ? (u.name === expectName ? 'ok' : 'MISMATCH') : 'UNRESOLVED';
  if (nameStatus === 'MISMATCH') problems.push({ id, kind: '名称不符', detail: `${u.name} ≠ ${expectName}` });

  // ② 小人：官方 appearance ↔ 本地 CHIBI_INDEX ↔ 文件
  const wantChibi = appearance ? `art/chibi/${appearance}.png` : null;
  const gotChibi = chibi[sid] || null;
  let chibiStatus;
  if (!wantChibi) chibiStatus = 'NO_OFFICIAL_APPEARANCE';
  else if (!gotChibi) chibiStatus = 'MISSING_INDEX';
  else if (gotChibi !== wantChibi) { chibiStatus = 'WRONG_FILE'; problems.push({ id, kind: '错人/错形态', detail: `索引 ${gotChibi}，官方 appearance 期望 ${wantChibi}` }); }
  else if (!exists(gotChibi)) { chibiStatus = 'FILE_ABSENT'; problems.push({ id, kind: '缺图', detail: gotChibi }); }
  else chibiStatus = 'ok';
  if (gotChibi && usedFiles.get(gotChibi) !== 'CHIBI_INDEX') {
    problems.push({ id, kind: '重复映射', detail: `${gotChibi} 同时被 ${usedFiles.get(gotChibi)} 使用` });
  }

  // ③ 立绘
  const portrait = portraits[sid] || null;
  const portraitStatus = !portrait ? 'ABSENT'
    : !exists(portrait) ? 'FILE_ABSENT'
    : 'ok';
  if (portraitStatus === 'FILE_ABSENT') problems.push({ id, kind: '立绘缺图', detail: portrait });

  // ④ 拿立绘当小人：本地小人路径若指向 portrait/ 或以 .webp 结尾即为误用
  const isPortraitAsChibi = !!(gotChibi && (/portrait\//.test(gotChibi) || /\.webp$/i.test(gotChibi)));
  if (isPortraitAsChibi) problems.push({ id, kind: '拿立绘当小人', detail: gotChibi });

  // ⑤ 尺寸
  const cs = gotChibi ? imgSize(gotChibi) : null;
  const ps = portrait ? imgSize(portrait) : null;
  const box = boxes[sid] || null;

  rows.push({
    officialId: id,
    name: u.name,
    expectName,
    wikiTitle: title,
    sinner: w ? w.name : null,
    unresolved: man ? { reason: man.reason } : null,
    appearance,
    nameStatus,
    portrait, portraitStatus, portraitSize: ps,
    chibi: gotChibi, chibiStatus, chibiSize: cs,
    chibiRatio: cs ? +(cs[0] / cs[1]).toFixed(3) : null,
    bodyRatio: box ? +(box[4] / box[5]).toFixed(3) : null,
    nonPlayable: !!u._nonPlayable,
  });
}

// 反向：有 appearance 且有本地文件，却没进 CHIBI_INDEX 的（漏索引，不是错，但要登记）
const notIndexed = [];
for (const [id, appearance] of appearanceById) {
  if (!appearance) continue;
  const f = `art/chibi/${appearance}.png`;
  if (exists(f) && !chibi[String(id)]) notIndexed.push({ officialId: id, appearance, file: f });
}
// 本地多出来的 chibi 文件（CHIBI_INDEX 未收，可能是变形/骑乘形态）
const allChibiFiles = fs.readdirSync(path.join(ROOT, 'art/chibi')).filter((f) => f.endsWith('.png'));
const unusedFiles = allChibiFiles.filter((f) => !usedFiles.has(`art/chibi/${f}`));

const counts = {
  baseline: rows.length,
  nameOk: rows.filter((r) => r.nameStatus === 'ok').length,
  nameMismatch: rows.filter((r) => r.nameStatus === 'MISMATCH').length,
  nameUnresolved: rows.filter((r) => r.nameStatus === 'UNRESOLVED').length,
  portraitOk: rows.filter((r) => r.portraitStatus === 'ok').length,
  portraitAbsent: rows.filter((r) => r.portraitStatus === 'ABSENT').length,
  chibiOk: rows.filter((r) => r.chibiStatus === 'ok').length,
  chibiMissing: rows.filter((r) => ['MISSING_INDEX', 'FILE_ABSENT', 'NO_OFFICIAL_APPEARANCE'].includes(r.chibiStatus)).length,
  chibiWrong: rows.filter((r) => r.chibiStatus === 'WRONG_FILE').length,
  problems: problems.length,
};

// 手写预设：5 个已挂 officialId，名称是项目手写数据，按用户裁定「自定义名称优先于默认映射」
// → 名称与 Wiki 不同是预期的，不记为冲突；但仍核对它们的素材是否按 officialId 命中。
const presets = link.map((l, i) => {
  const sid = l.officialId != null ? String(l.officialId) : null;
  const w = sid ? wikiById.get(sid) : null;
  const title = w && w.title ? String(w.title).replace(/\s*\n\s*/g, ' ').trim() : null;
  const officialName = title && w.name ? `${title} ${w.name}` : null;
  return {
    presetIndex: l.presetIndex,
    presetName: l.presetName,
    officialId: l.officialId,
    officialName,
    nameDiffExpected: !!officialName && l.presetName !== officialName,
    portrait: sid ? (portraits[sid] || null) : null,
    chibi: sid ? (chibi[sid] || null) : null,
    evidence: l.evidence,
    mismatch: !!l.mismatch,
  };
});
const presetsUnresolved = presets.filter((p) => p.officialId == null).map((p) => ({ presetIndex: p.presetIndex, presetName: p.presetName, evidence: p.evidence }));

const report = {
  schema: 1,
  generatedAt: new Date().toISOString(),
  sources: {
    names: 'wiki-cache/sp-Data-Personalities.json',
    appearance: 'data/official/tables/personality.json',
    portrait: 'js/official-assets.js → assets/official/core/portrait/',
    chibi: 'js/stage_view.js CHIBI_INDEX → art/chibi/',
  },
  counts,
  problems,
  notIndexed,
  unusedFiles,
  presets,
  presetsUnresolved,
  rows,
};

const out = path.join(ROOT, 'data/official/persona-asset-audit.json');
fs.writeFileSync(out, JSON.stringify(report, null, 1));
console.log('[audit] 批量校对完成');
console.log(`  人格 ${counts.baseline}｜名称一致 ${counts.nameOk}｜不符 ${counts.nameMismatch}｜无 Wiki 条目 ${counts.nameUnresolved}`);
console.log(`  立绘到位 ${counts.portraitOk}｜缺 ${counts.portraitAbsent}｜小人到位 ${counts.chibiOk}｜缺 ${counts.chibiMissing}｜错文件 ${counts.chibiWrong}`);
console.log(`  硬问题 ${counts.problems}｜漏索引 ${notIndexed.length}｜未收录 chibi ${unusedFiles.length}`);
if (problems.length) {
  console.log('  问题清单:');
  problems.slice(0, 40).forEach((p) => console.log(`   · #${p.id} ${p.kind}: ${p.detail}`));
  if (problems.length > 40) console.log(`   · ...另有 ${problems.length - 40} 条`);
}
console.log(`  手写预设 ${presets.length}｜已挂 ID ${presets.filter((p) => p.officialId != null).length}｜无可靠 ID ${presetsUnresolved.length}`);
console.log(`  → ${path.relative(ROOT, out)}`);
if (CHECK && (counts.nameMismatch || counts.chibiWrong || problems.some((p) => ['拿立绘当小人', '重复映射'].includes(p.kind)))) process.exit(1);
