#!/usr/bin/env node
/**
 * tools/official/build-names.mjs — 生成名称映射与未解析台账（P1）
 *
 * 输入：
 *   · data/official/tables/personality.json            官方人格表（201 条真实人格）
 *   · wiki-cache/sp-Data-Personalities.json            Wiki 数据页（189 条，含中文 title/name）
 *   · data/official/maps/link.json                     7 个既有预设 ↔ officialId（人工确认，本脚本只校验）
 * 输出：
 *   · data/official/maps/names.auto.json               能自动匹配到的中文名
 *   · data/official/maps/names.manual.json             缺口/人工确认（不存在时创建模板，**不覆盖已有**）
 *   · data/official/unresolved.json                    无原文不猜的总台账
 *
 * 用法: node tools/official/build-names.mjs [--check]
 *   --check  只校验不写盘；发现缺口以非 0 退出
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const ROOT = process.cwd();
const OUT = path.join(ROOT, 'data', 'official');
const MAPS = path.join(OUT, 'maps');
const CHECK = process.argv.includes('--check');

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const exists = (p) => fs.existsSync(p);

if (!exists(path.join(OUT, 'tables', 'personality.json'))) {
  console.error('[names] 缺少 data/official/tables/personality.json，请先跑 extract.mjs');
  process.exit(2);
}

const personality = readJson(path.join(OUT, 'tables', 'personality.json')).records;

// 真实人格：只认 personality-NN / personality-a1c* / personality-x1p1c1（排除 cg-thumbnail / voice）
const REAL_FILE = /^personality-(\d{2}|a1c[0-9a-z]+|x1p1c1)\.txt$/;
const real = personality.filter((r) => r.id && REAL_FILE.test(r._file));
const byId = new Map();
real.forEach((r) => { if (!byId.has(r.id)) byId.set(r.id, r); });

// Wiki 中文名
const wikiPath = path.join(ROOT, 'wiki-cache', 'sp-Data-Personalities.json');
const wiki = exists(wikiPath) ? (readJson(wikiPath).dataList || []) : [];
const wikiById = new Map(wiki.map((w) => [String(w.id), w]));

const names = [];
const manual = [];
for (const [id, r] of [...byId.entries()].sort((a, b) => a[0] - b[0])) {
  const w = wikiById.get(String(id));
  if (w && w.name && w.title) {
    const title = String(w.title).replace(/\s*\n\s*/g, ' ').trim();
    names.push({
      officialId: id,
      sinner: w.name,
      title,
      displayName: `${title} ${w.name}`,
      source: 'wiki-Data-Personalities',
    });
  } else {
    manual.push({
      officialId: id,
      sinner: null,
      title: null,
      displayName: `官方人格 #${id}`,
      _unresolved: true,
      reason: w ? 'Wiki 有该 id 但缺 name/title' : 'Wiki 数据页无该 id',
      note: '请补 names.manual.json 的 sinner/title 后重跑；未补前显示占位名，**不猜**',
    });
  }
}

// displayName 去重（冲突追加 #id）
{
  const seen = new Map();
  for (const n of names) {
    if (seen.has(n.displayName)) {
      n.displayName = `${n.displayName}（#${n.officialId}）`;
      n._deduped = true;
    }
    seen.set(n.displayName, n.officialId);
  }
}

// ── link.json 校验（不生成，人工确认）──────────────────────
const linkPath = path.join(MAPS, 'link.json');
let link = [];
if (exists(linkPath)) link = readJson(linkPath).links || [];
const linkIssues = [];
link.forEach((l) => {
  if (l.officialId != null && !byId.has(l.officialId)) linkIssues.push(`preset#${l.presetIndex} officialId=${l.officialId} 不在人格表`);
});

// ── 未解析台账 ────────────────────────────────────────────
const unresolved = {
  schema: 1,
  generatedAt: new Date().toISOString(),
  counts: {
    realPersonalities: byId.size,
    named: names.length,
    unnamed: manual.length,
  },
  names: manual.map((m) => ({ officialId: m.officialId, reason: m.reason })),
  // 以下三类由后续批次（P3/P9）逐步消化，此处只登记规模
  skillsWithoutName: (() => {
    const sp = path.join(OUT, 'tables', 'personality-skill.json');
    if (!exists(sp)) return { total: 0, note: '未抽取' };
    const ids = [...new Set(readJson(sp).records.map((r) => r.id))];
    return { total: ids.length, note: '官方表无本地化文本 ⇒ 首版用「技能 #<id>」占位' };
  })(),
  passivesWithoutEffect: (() => {
    const pp = path.join(OUT, 'tables', 'personality-passive.json');
    if (!exists(pp)) return { total: 0, note: '未抽取' };
    const recs = readJson(pp).records;
    const ids = new Set();
    recs.forEach((r) => {
      [...(r.battlePassiveList || []), ...(r.supporterPassiveList || [])].forEach((g) => {
        (g.passiveIDList || []).forEach((p) => ids.add(p));
      });
    });
    return { total: ids.size, note: '被动表只有 passiveID，没有效果体 ⇒ 0% 可自动，只入 passiveRefs' };
  })(),
  panicTypes: {
    note: '官方 panicType 取值只有 9999/9994，不是 PANIC_TYPES 语义 ⇒ 一律留空',
    distinct: [...new Set(real.map((r) => r.panicType).filter((v) => v != null))],
  },
  linkIssues,
};

if (CHECK) {
  console.log('[names] --check');
  console.log(`  真实人格 ${byId.size} / 有中文名 ${names.length} / 缺口 ${manual.length}`);
  if (linkIssues.length) { console.log('  link 问题:'); linkIssues.forEach((x) => console.log('   ·', x)); }
  process.exit(manual.length === 0 && linkIssues.length === 0 ? 0 : 1);
}

fs.mkdirSync(MAPS, { recursive: true });
const write = (p, obj) => fs.writeFileSync(p, JSON.stringify(obj, null, 1));

write(path.join(MAPS, 'names.auto.json'), { schema: 1, source: 'wiki-cache/sp-Data-Personalities.json', count: names.length, names });
// manual 已存在则**只补新增缺口，不覆盖人工填好的内容**
const manualPath = path.join(MAPS, 'names.manual.json');
let oldManual = { schema: 1, names: [] };
if (exists(manualPath)) { try { oldManual = readJson(manualPath); } catch (e) { /* 损坏则重建 */ } }
const oldById = new Map((oldManual.names || []).map((n) => [n.officialId, n]));
const mergedManual = manual.map((m) => oldById.get(m.officialId) || m);
// 保留人工新增的、官方表里没有的条目
(oldManual.names || []).forEach((n) => { if (!byId.has(n.officialId)) mergedManual.push(n); });
write(manualPath, { schema: 1, names: mergedManual });
write(path.join(OUT, 'unresolved.json'), unresolved);

console.log('[names] 完成');
console.log(`  真实人格 ${byId.size}`);
console.log(`  自动命名 ${names.length}  → maps/names.auto.json`);
console.log(`  缺口 ${manual.length}     → maps/names.manual.json`);
console.log(`  未解析台账 → unresolved.json（技能 ${unresolved.skillsWithoutName.total} / 被动 ${unresolved.passivesWithoutEffect.total}）`);
if (linkIssues.length) { console.log('  ⚠ link 问题:'); linkIssues.forEach((x) => console.log('   ·', x)); }
