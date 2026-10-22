#!/usr/bin/env node
/**
 * tools/official/build-skill-name-queue.mjs — 技能名取证队列（2026-10-22）
 *
 * 背景：官方 static_data 没有技能名字段，名字只能从灰机 Wiki 人格页的 {{技能链接}} 模板取。
 *       187 个页面不可能一轮抓完，故此处生成「还没取证」的候选清单，供后续轮次按批推进。
 *
 * 候选标题规则：`names.auto.json` 的 sinner + title，**去掉所有空格**即 Wiki 页面标题。
 *   实测样例：浮士德 + "黑兽 - 卯魁首" → 浮士德黑兽-卯魁首 ✅
 *             鸿璐   + "Cinq协会 东部3科" → 鸿璐Cinq协会东部3科 ✅
 *             浮士德 + "食指 苦行者： 【纸条】" → 浮士德食指苦行者：【纸条】 ✅
 *   ⚠ 这只是**候选**，下轮抓取前应用 Category:人格 的 categorymembers 做一次集合核对，
 *     对不上的登记到 unresolved，不要硬猜。
 *
 * 用法: node tools/official/build-skill-name-queue.mjs [--dry-run]
 */
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const ROOT = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.join(ROOT, 'data', 'official');
const DRY = process.argv.includes('--dry-run');

const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(OUT, rel), 'utf8'));

const pers = readJson('index/personalities.normalized.json').items || [];
const namesAuto = readJson('maps/names.auto.json').names || [];
const namesManual = readJson('maps/names.manual.json').names || [];
const done = Object.keys(readJson('maps/skill-names.json').byPersonality || {});

const nameById = new Map();
[...namesAuto, ...namesManual].forEach((n) => nameById.set(String(n.officialId), n));
const doneSet = new Set(done.map(String));

const pageOf = (id) => {
  const nm = nameById.get(String(id));
  if (!nm || !nm.sinner || !nm.title) return null;      // 没有中文名 → 没有页面，不猜
  // 标题归一化：Wiki 真名是「李箱LCE E.G.O::提灯」（LCE 后有空格）。
  // 全量去空格会拼成「LCEE.G.O::提灯」→ API 直接返回 missing，这里把那个空格补回来。
  return (String(nm.sinner) + String(nm.title))
    .replace(/\s+/g, '')
    .replace(/(LCE)(E\.G\.O)/g, '$1 $2');
};

const pending = [];
const noPage = [];
for (const p of pers) {
  const id = String(p.officialId);
  if (doneSet.has(id)) continue;
  if (Number(p.officialId) >= 400000) { noPage.push({ id: p.officialId, reason: '序章剧情形态（非可玩）' }); continue; }
  const page = pageOf(p.officialId);
  if (!page) { noPage.push({ id: p.officialId, reason: 'Wiki 无该 id（无中文名）' }); continue; }
  pending.push({ officialId: p.officialId, page, sinner: nameById.get(id).sinner, title: nameById.get(id).title });
}

const out = {
  schema: 'skill-names-queue/1',
  generatedBy: 'tools/official/build-skill-name-queue.mjs',
  note: '技能名取证队列。page 为**候选** Wiki 页面标题（sinner+title 去空格），抓取前需用 Category:人格 核对。',
  fetched: done.length,
  fetchedIds: done,
  pendingCount: pending.length,
  pending,
  skippedCount: noPage.length,
  skipped: noPage,
};

console.log('=== build-skill-name-queue ===');
console.log('  已取证: ' + done.length);
console.log('  待取证: ' + pending.length);
console.log('  无页面（跳过）: ' + noPage.length + ' → ' + noPage.map((x) => x.id).join(','));
console.log('  候选样例: ' + pending.slice(0, 5).map((x) => x.officialId + '=' + x.page).join(' | '));

if (DRY) {
  console.log('  [dry-run] 不写盘');
} else {
  const dir = path.join(OUT, 'queue');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, 'skill-names-queue.json');
  fs.writeFileSync(target, JSON.stringify(out, null, 1), 'utf8');
  console.log('  写入 ' + path.relative(ROOT, target));
}
console.log('=== done ===');
