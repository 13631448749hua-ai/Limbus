/**
 * build-status-meta.mjs —— 状态（Buff/Debuff）元数据与缺口台账
 * ------------------------------------------------------------------
 * 数据源（都已落盘，不需要联网）：
 *   · wiki-cache/Data-Buff.tabx.full.json  —— 灰机 Data:Buff.tabx 全量 1424 行
 *       0 名称 | 3 图标 | 6 可否解除 | 7 描述 | 9 分类 | 11 wiki 链接 | 12 正负
 *   · data/official/maps/buff-keywords.json —— 官方技能数据里真实出现的关键词（223 个）
 *   · js/constants.js 的 STATUS_TYPES —— 项目已落地的状态本体（123 条）
 *
 * 产出两份：
 *   1) data/official/maps/status-meta.json
 *      byStatusId[statusId] = { cnName, desc, icon, removable, klass, polarity, wiki, row }
 *      —— 只补元数据，**不动** STATUS_TYPES 的数值轴/衰减/结算。
 *   2) data/official/queue/status-queue.json
 *      —— 技能引用到、但项目没有本体的状态（带 Wiki 名/描述/引用次数/从描述里抽到的上限）。
 *
 * 原则：不猜。名字对不上就进 unmatched，描述缺失就留空并登记。
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC_BUFF = path.join(ROOT, 'wiki-cache', 'Data-Buff.tabx.full.json');
const SRC_KW = path.join(ROOT, 'data', 'official', 'maps', 'buff-keywords.json');
const OUT_META = path.join(ROOT, 'data', 'official', 'maps', 'status-meta.json');
const OUT_QUEUE = path.join(ROOT, 'data', 'official', 'queue', 'status-queue.json');

const norm = (s) => String(s || '').replace(/\s+/g, '').replace(/[（(][^)）]*[)）]/g, '');
const clean = (s) => {
  const v = String(s == null ? '' : s).trim();
  return v === 'null' || v === 'undefined' ? '' : v;
};

// ---- 读 STATUS_TYPES（constants.js 顶层 const，需在 vm 里求值）----
const sb = { console: { log() {}, warn() {}, error() {} } };
sb.window = sb;
sb.document = { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: () => ({ style: {}, classList: { add() {} }, appendChild() {} }), addEventListener() {}, body: {}, head: {} };
sb.localStorage = { getItem: () => null, setItem() {} };
sb.navigator = { userAgent: 'node' };
vm.createContext(sb);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'constants.js'), 'utf8'), sb, { filename: 'constants.js' });
const STATUS_TYPES = vm.runInContext('typeof STATUS_TYPES !== "undefined" ? STATUS_TYPES : {}', sb);

// ---- 读官方 Buff 表，按归一化中文名建索引（同名保留第一行）----
const table = JSON.parse(fs.readFileSync(SRC_BUFF, 'utf8'));
const rows = table.data || [];
const byCn = new Map();
rows.forEach((r, i) => {
  const n = norm(clean(r[0]));
  if (!n) return;
  const rec = {
    cnName: clean(r[0]),
    desc: clean(r[7]),
    annotation: clean(r[8]),
    icon: clean(r[3]),
    removable: clean(r[6]),
    klass: clean(r[9]),
    polarity: clean(r[12]),
    wiki: clean(r[11]),
    row: i,
  };
  if (!byCn.has(n)) byCn.set(n, rec);
});

// ---- ① 已落地状态 → 元数据 ----
const byStatusId = {};
const localWithoutRow = [];
const localWithoutDesc = [];
for (const [id, def] of Object.entries(STATUS_TYPES)) {
  const rec = byCn.get(norm(def.name));
  if (!rec) { localWithoutRow.push({ id, name: def.name }); continue; }
  if (!rec.desc) localWithoutDesc.push({ id, name: def.name });
  byStatusId[id] = rec;
}

// ---- ② 技能引用但无本体的状态 → 缺口台账 ----
const kw = JSON.parse(fs.readFileSync(SRC_KW, 'utf8')).keywords || [];
const nameToId = new Map(Object.entries(STATUS_TYPES).map(([id, d]) => [norm(d.name), id]));
const pending = [];
const noWikiName = [];
for (const k of kw) {
  if (k.statusId) continue;                       // 已解析
  const cn = clean(k.wikiName);
  if (!cn) { noWikiName.push({ keyword: k.keyword, refs: k.refs || 0 }); continue; }  // Wiki 尚未同步，连中文名都没有
  if (nameToId.has(norm(cn))) continue;           // 名字能对上本地（只是关键词表没写 statusId）
  const rec = byCn.get(norm(cn));
  // 从描述里抽上限：「最大值：7」「最大值:10」「上限：20」
  const m = /最大(?:值|层数)?[:：]\s*(\d+)/.exec(clean(k.wikiDesc) || '');
  pending.push({
    keyword: k.keyword,
    wikiName: cn,
    wikiDesc: clean(k.wikiDesc).slice(0, 400),
    refs: k.refs || 0,
    icon: rec ? rec.icon : '',
    polarity: rec ? rec.polarity : '',
    klass: rec ? rec.klass : '',
    wiki: rec ? rec.wiki : '',
    maxFromDesc: m ? Number(m[1]) : null,
    inBuffTable: !!rec,
  });
}
pending.sort((a, b) => b.refs - a.refs);

const meta = {
  schema: 'official-status-meta/1',
  source: 'wiki-cache/Data-Buff.tabx.full.json（灰机 Data:Buff.tabx，1424 行）+ data/official/maps/buff-keywords.json',
  note: '只补「名称/描述/图标/可否解除/正负/分类」元数据；数值轴、衰减、结算仍以 js/constants.js 的 STATUS_TYPES 为准。',
  generatedAt: new Date().toISOString().slice(0, 10),
  counts: {
    statusTypes: Object.keys(STATUS_TYPES).length,
    matched: Object.keys(byStatusId).length,
    localWithoutRow: localWithoutRow.length,
    localWithoutDesc: localWithoutDesc.length,
    tableRows: rows.length,
    tableNames: byCn.size,
    pendingPending: pending.length,
  },
  byStatusId,
  localWithoutRow,
  localWithoutDesc,
};
const OUT_JS = path.join(ROOT, 'js', 'status-meta.js');
fs.writeFileSync(OUT_META, JSON.stringify(meta, null, 1) + '\n', 'utf8');

// 运行时也要用（本地 file:// 不能 fetch json），所以同步产出一份 JS 常量。
// 只放元数据，体积可控；页面在 constants.js 之后引入即可。
const js = '// 由 tools/official/build-status-meta.mjs 生成，勿手改。\n'
  + '// 源：灰机 Data:Buff.tabx（1424 行）+ buff-keywords.json。只含展示用元数据。\n'
  + 'window.STATUS_META = ' + JSON.stringify({ byStatusId, localWithoutRow, generatedAt: meta.generatedAt }) + ';\n';
fs.writeFileSync(OUT_JS, js, 'utf8');

const queue = {
  schema: 'official-status-queue/1',
  note: '官方技能数据里真实引用、但项目 STATUS_TYPES 没有本体的状态。wikiDesc 已取证，可直接照着建状态；maxFromDesc 是从描述里抽到的「最大值」，未抽到为 null（不猜）。',
  generatedAt: meta.generatedAt,
  pendingCount: pending.length,
  pending,
  noWikiNameCount: noWikiName.length,
  noWikiName,
};
fs.writeFileSync(OUT_QUEUE, JSON.stringify(queue, null, 1) + '\n', 'utf8');

console.log('=== build-status-meta ===');
console.log('  STATUS_TYPES: ' + meta.counts.statusTypes + ' → 命中官方表 ' + meta.counts.matched
  + ' / 无对应行 ' + meta.counts.localWithoutRow + ' / 命中但描述为空 ' + meta.counts.localWithoutDesc);
console.log('  官方表: ' + meta.counts.tableRows + ' 行 / 去重名 ' + meta.counts.tableNames);
console.log('  缺口台账: ' + meta.counts.pendingPending + ' 条（带 Wiki 描述 ' + pending.filter((p) => p.wikiDesc).length
  + ' / 抽到上限 ' + pending.filter((p) => p.maxFromDesc !== null).length + ' / 无中文名待 Wiki 同步 ' + noWikiName.length + '）');
if (localWithoutRow.length) console.log('  本地无对应行: ' + localWithoutRow.map((x) => x.id + ':' + x.name).join(', '));
console.log('  写入 ' + path.relative(ROOT, OUT_META));
console.log('  写入 ' + path.relative(ROOT, OUT_JS));
console.log('  写入 ' + path.relative(ROOT, OUT_QUEUE));
console.log('=== done ===');
