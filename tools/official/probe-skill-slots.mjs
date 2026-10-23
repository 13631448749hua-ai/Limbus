#!/usr/bin/env node
/**
 * probe-skill-slots.mjs — 技能名取证排班器（2026-10-22 · P9e-b4 附带）
 *
 * 作用：把 `skill-names-queue.json` 的 pending 与本地官方技能表对起来，按槽数列出待办，
 *       并直接给出灰机 Wiki 页面 URL + **本地槽位类型序列**（取证时的校验基准）。
 *
 * 为什么要这一步：4 槽页可以走 HTML 提炼通道（页面顺序=本地顺序），多槽页必须走 wikitext
 * （页内顺序 ≠ 1..n，末尾还有「强化」段）。分不清就会把名字塞错槽，而类型校验只能事后丢弃、不能纠正。
 *
 * 用法：
 *   node tools/official/probe-skill-slots.mjs              # 全部待办统计
 *   node tools/official/probe-skill-slots.mjs --slots=4 --limit=6
 *   node tools/official/probe-skill-slots.mjs --id=10502   # 查单个（含已取证）
 */
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const ROOT = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..', '..');
const Q = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'official', 'queue', 'skill-names-queue.json'), 'utf8'));
const SNAP = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'official', 'maps', 'skill-names.json'), 'utf8'));
const SKILLS = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'official', 'tables', 'personality-skill.json'), 'utf8')).records;

const args = process.argv.slice(2);
const getArg = (n, d) => {
  const hit = args.find((a) => a.startsWith('--' + n + '='));
  return hit ? hit.split('=')[1] : d;
};
const wantSlots = getArg('slots', null);
const limit = Number(getArg('limit', '20'));
const oneId = getArg('id', null);

// officialId → 本地槽位（技能 id 升序 = skills[] 顺序：skillSlots 升序 + defenseSkillIdList）
const byPerson = new Map();
for (const r of SKILLS) {
  const pid = Math.floor(r.id / 100);
  if (!byPerson.has(pid)) byPerson.set(pid, []);
  const d = (r.skillData || [])[0] || {};
  byPerson.get(pid).push({ id: r.id, def: d.defType || '?', atk: d.atkType || '?' });
}
for (const v of byPerson.values()) v.sort((a, b) => a.id - b.id);

const label = { ATTACK: '攻', GUARD: '守', EVADE: '闪', COUNTER: '反' };
// ATTACK 再细分攻击属性：SLASH 斩 / PENETRATE 刺 / HIT 打
const atkLabel = { SLASH: '斩', PENETRATE: '刺', HIT: '打', NONE: '-' };
const desc = (rows) => rows.map((r) => r.id + (r.def === 'ATTACK' ? '(' + (atkLabel[r.atk] || r.atk) + ')' : '(' + (label[r.def] || r.def) + ')')).join(' ');

const done = new Set(Object.keys(SNAP.byPersonality || {}));
const all = [...Q.pending, ...Q.skipped];

if (oneId) {
  const it = all.find((x) => String(x.officialId) === String(oneId));
  const rows = byPerson.get(Number(oneId)) || [];
  console.log('id ' + oneId + ' · ' + (it ? (it.page || '(无页面/不可取证)') : '(队列里没有)')
    + ' · ' + (done.has(String(oneId)) ? '已取证' : '待取证'));
  console.log('本地槽位(' + rows.length + '): ' + desc(rows));
  if (it && it.page) console.log('URL: https://limbuscompany.huijiwiki.com/wiki/' + encodeURIComponent(it.page.replace(/ /g, '_')));
  process.exit(0);
}

// ★ 队列里有一类项**没有 page 字段**（`{id, reason}` 形态）：无中文名 / 序章剧情形态（非可玩）。
//   它们结构上就不可取证，之前 `it.page.replace` 会在打印阶段抛 TypeError 让整个排班器崩掉；
//   现在单独计数并排除，避免"待取证 N"把不可取证项混进来虚高。
const pendingAll = all.filter((x) => !done.has(String(x.officialId)));
const noPage = pendingAll.filter((x) => !x.page);
const pending = pendingAll.filter((x) => x.page);
const dist = {};
for (const it of pending) {
  const n = (byPerson.get(it.officialId) || []).length;
  dist[n] = (dist[n] || 0) + 1;
}
console.log('待取证 ' + pending.length + ' · 槽数分布 ' + JSON.stringify(dist)
  + (noPage.length ? ' · 无页面/不可取证 ' + noPage.length : ''));
console.log('已完成 ' + done.size + ' · wiki 页不存在(skipped) ' + (Q.skipped || []).length);

const picked = pending
  .filter((it) => (wantSlots ? (byPerson.get(it.officialId) || []).length === Number(wantSlots) : true))
  .slice(0, limit);
for (const it of picked) {
  const rows = byPerson.get(it.officialId) || [];
  console.log('\n' + it.officialId + '  ' + it.page + '  [' + rows.length + ' 槽]');
  console.log('  槽位: ' + desc(rows));
  console.log('  URL : https://limbuscompany.huijiwiki.com/wiki/' + encodeURIComponent(it.page.replace(/ /g, '_')));
  console.log('  通道: ' + (rows.length === 4 ? 'HTML 提炼（守备/闪避/反击排末位）' : 'wikitext + N技能-图标（页内顺序 ≠ 1..n）'));
}
