/**
 * 技能名取证入库器（2026-10-22）
 * ------------------------------------------------------------------
 * 抓取通道（WebFetch）只能产出紧凑文本，本脚本负责把它变成结构化数据。
 *
 * 输入行格式（每页一行，9 段，用 | 分隔；字段名必须保留，防止模型串行）：
 *   title|1技能-名称=飞刺|1技能-类型=突刺|2技能-名称=X|2技能-类型=斩击|
 *        3技能-名称=Y|3技能-类型=打击|4技能-名称=防御|类型=守备
 *
 * 用法：
 *   node tools/official/ingest-skill-names.mjs <raw.txt> [more.txt ...]
 *   或 node tools/official/ingest-skill-names.mjs           # 默认读 .dsh-battle-test/tmp/skill-raw/*.txt
 *
 * 行为：
 *   - 按标题（去空格，忽略全/半角差异）从 queue 的 pending 里查 officialId；
 *   - 只接受 4 个名称 + 4 个类型齐全的页，任何 MISSING 一律跳过并登记；
 *   - 合并进 data/official/maps/skill-names.json 的 byPersonality，已有 id 不覆盖（防重复抓）；
 *   - 打印 applied / skipped / unmatched，以及每条的来源文件行号，便于回查。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const MAP = path.join(ROOT, 'data', 'official', 'maps', 'skill-names.json');
const QUEUE = path.join(ROOT, 'data', 'official', 'queue', 'skill-names-queue.json');
const RAW_DIR = path.join(ROOT, '.dsh-battle-test', 'tmp', 'skill-raw');

const norm = (s) => String(s || '').replace(/\s+/g, '').replace(/：/g, ':').replace(/·/g, '·');

const files = process.argv.slice(2);
if (!files.length) {
  if (!fs.existsSync(RAW_DIR)) { console.error('没有输入文件，且 ' + RAW_DIR + ' 不存在'); process.exit(1); }
  files.push(...fs.readdirSync(RAW_DIR).filter((f) => f.endsWith('.txt')).map((f) => path.join(RAW_DIR, f)));
}

const map = JSON.parse(fs.readFileSync(MAP, 'utf8'));
const queue = JSON.parse(fs.readFileSync(QUEUE, 'utf8'));
const byTitle = new Map();
[...queue.pending, ...queue.skipped].forEach((it) => byTitle.set(norm(it.page), it.officialId));

const stats = { parsed: 0, applied: 0, dup: 0, missing: [], unmatched: [], badShape: [] };

for (const f of files) {
  const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/);
  lines.forEach((line, idx) => {
    const t = line.trim();
    if (!t || t.startsWith('#') || t.startsWith('```')) return;
    const segs = t.split('|');
    if (segs.length < 5) { stats.badShape.push(path.basename(f) + ':' + (idx + 1) + ' 段数=' + segs.length); return; }
    const title = segs[0].trim();
    const kv = {};
    for (let i = 1; i < segs.length; i++) {
      const m = /^([^=]+)=([\s\S]*)$/.exec(segs[i]);
      if (m) kv[m[1].trim()] = m[2].trim();
    }
    let names;
    let types;
    if (Object.keys(kv).length) {
      // 带字段名的格式（防串行首选）
      names = ['1技能-名称', '2技能-名称', '3技能-名称', '4技能-名称'].map((k) => kv[k]);
      types = ['1技能-类型', '2技能-类型', '3技能-类型', '类型'].map((k) => kv[k]);
    } else {
      // 提炼格式：title|名1/类型1|名2/类型2|名3/类型3|名4/类型4
      // 名称里可能含 /，所以从最后一个 / 切；类型必须是已知值，否则整段判为名称。
      const KNOWN = new Set(['斩击', '突刺', '打击', '守备', '攻击', '闪避', '反击', '防御']);
      const pairs = segs.slice(1).map((s) => {
        const i = s.lastIndexOf('/');
        if (i > 0 && KNOWN.has(s.slice(i + 1).trim())) return [s.slice(0, i).trim(), s.slice(i + 1).trim()];
        return [s.trim(), null];
      });
      names = [0, 1, 2, 3].map((i) => (pairs[i] ? pairs[i][0] : undefined));
      types = [0, 1, 2, 3].map((i) => (pairs[i] ? pairs[i][1] : undefined));
    }
    const missingKeys = [...names, ...types].filter((v) => !v || v === 'MISSING');
    if (missingKeys.length) { stats.missing.push(title + '（缺 ' + missingKeys.length + '）'); return; }
    const id = byTitle.get(norm(title));
    if (!id) { stats.unmatched.push(title); return; }
    stats.parsed++;
    const key = String(id);
    if (map.byPersonality[key]) { stats.dup++; return; }
    map.byPersonality[key] = { page: title, names, types };
    stats.applied++;
  });
}

map.fetchedAt = new Date().toISOString().slice(0, 10);
map.stats = {
  personalities: Object.keys(map.byPersonality).length,
  skills: Object.values(map.byPersonality).reduce((n, r) => n + r.names.length, 0),
};
fs.writeFileSync(MAP, JSON.stringify(map, null, 1) + '\n', 'utf8');

console.log('解析行 ' + stats.parsed + ' · 新增 ' + stats.applied + ' · 已存在 ' + stats.dup);
console.log('总计 ' + map.stats.personalities + ' 人格 / ' + map.stats.skills + ' 条技能名');
if (stats.missing.length) { console.log('\n字段缺失（未入库，需单独核对）:'); stats.missing.forEach((s) => console.log('  - ' + s)); }
if (stats.unmatched.length) { console.log('\n标题对不上队列（未入库）:'); stats.unmatched.forEach((s) => console.log('  - ' + s)); }
if (stats.badShape.length) { console.log('\n行格式异常:'); stats.badShape.forEach((s) => console.log('  - ' + s)); }
