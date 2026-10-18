#!/usr/bin/env node
/**
 * tools/official/extract.mjs — 官方数据表抽取器（P0）
 *
 * 源（**只读**）：`F:/各个版本的limbussim/①主程序-免解压版（推荐）/_internal/assets/static_data`
 * 出：`data/official/tables/*.json` + `data/official/manifest.json`
 *
 * 设计要点：
 *   · 零依赖（只用 node:fs / node:path / node:crypto）
 *   · 源目录**只读**：启动即校验输出路径不在源目录内；源只做 readdir/readFile
 *   · 幂等：manifest 记 sourceHash；未变且非 --force 时直接退出 0
 *   · 保真：每条记录带 `_file` / `_index`，字段原样保留（不做任何猜测性映射）
 *   · 容错：42 个文件带 UTF-8 BOM、169 个空表、24 个 `{}`、125 个非 `list` 顶层 —— 全部登记不丢
 *
 * 用法：
 *   node tools/official/extract.mjs [--dry-run] [--force] [--verify] [--out=...] [--src=...]
 *   退出码：0 = 成功/已最新；1 = 校验失败；2 = 参数/路径错误
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import process from 'node:process';

const DEFAULT_SRC = 'F:/各个版本的limbussim/①主程序-免解压版（推荐）/_internal/assets/static_data';
const DEFAULT_OUT = 'data/official';

const argv = process.argv.slice(2);
const flag = (name) => argv.includes('--' + name);
const opt = (name, fallback) => {
  const hit = argv.find((a) => a.startsWith('--' + name + '='));
  return hit ? hit.slice(name.length + 3) : fallback;
};

const SRC = path.resolve(opt('src', DEFAULT_SRC));
const OUT_ROOT = path.resolve(opt('out', DEFAULT_OUT));
const DRY = flag('dry-run');
const FORCE = flag('force');
const VERIFY = flag('verify');

// ── 只读保证 ───────────────────────────────────────────────
if (!fs.existsSync(SRC) || !fs.statSync(SRC).isDirectory()) {
  console.error(`[extract] 源目录不存在: ${SRC}`);
  process.exit(2);
}
if (OUT_ROOT === SRC || OUT_ROOT.startsWith(SRC + path.sep)) {
  console.error('[extract] 拒绝写入源目录:', OUT_ROOT);
  process.exit(2);
}
console.log('SOURCE READ-ONLY OK  →', SRC);

// ── 表族归类（顺序敏感：personality-skill 必须先于 personality-）──
const FAMILY = [
  [/^personality-skill-.*\.txt$/, 'personality-skill'],
  [/^personality-passive-.*\.txt$/, 'personality-passive'],
  [/^personality-.*\.txt$/, 'personality'],
  [/^ego-skill-.*\.txt$/, 'ego-skill'],
  [/^ego-gift.*\.txt$/, 'ego-gift'],
  [/^ego-.*\.txt$/, 'ego'],
  [/^passive.*\.txt$/, 'passive'],
  [/^panic-.*\.txt$/, 'panic-buff'],
  [/^battle-effect-.*\.txt$/, 'battle-effect'],
  [/buff.*\.txt$/, 'buff'],
];
const familyOf = (name) => {
  for (const [re, fam] of FAMILY) if (re.test(name)) return fam;
  return 'misc';
};

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

// ── 扫描 ───────────────────────────────────────────────────
const files = fs.readdirSync(SRC).filter((f) => f.toLowerCase().endsWith('.txt')).sort();
console.log(`[extract] 源表 ${files.length} 个`);

const tables = {};          // family -> records[]
const manifestTables = {};  // relName -> meta
const parseErrors = [];
let bomCount = 0, crlfCount = 0, emptyList = 0, emptyObj = 0, nonList = 0;

for (const name of files) {
  const abs = path.join(SRC, name);
  const buf = fs.readFileSync(abs);
  const hasBom = buf.length >= 3 && buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF;
  const hasCrlf = buf.includes(Buffer.from('\r\n'));
  if (hasBom) bomCount++;
  if (hasCrlf) crlfCount++;

  const text = buf.toString('utf8').replace(/^\uFEFF/, '');
  let parsed = null;
  try { parsed = text.trim() === '' ? null : JSON.parse(text); }
  catch (e) { parseErrors.push({ file: name, error: e.message }); }

  const fam = familyOf(name);
  (tables[fam] || (tables[fam] = []));

  let top = 'none', count = 0;
  if (parsed && Array.isArray(parsed.list)) {
    top = 'list'; count = parsed.list.length;
    if (count === 0) emptyList++;
    parsed.list.forEach((r, i) => tables[fam].push({ _file: name, _index: i, ...r }));
  } else if (Array.isArray(parsed)) {
    top = 'array'; count = parsed.length;
    parsed.forEach((r, i) => tables[fam].push({ _file: name, _index: i, value: r }));
  } else if (parsed && typeof parsed === 'object') {
    top = 'object'; count = 1;
    if (Object.keys(parsed).length === 0) emptyObj++; else nonList++;
    tables[fam].push({ _file: name, _index: 0, _raw: parsed });
  }

  manifestTables[name] = {
    sha256: sha256(buf),
    bytes: buf.length,
    bom: hasBom,
    crlf: hasCrlf,
    top,
    count,
    family: fam,
  };
}

// 表族统计
const famStats = {};
for (const [fam, arr] of Object.entries(tables)) {
  const srcFiles = Object.values(manifestTables).filter((m) => m.family === fam).length;
  famStats[fam] = { files: srcFiles, records: arr.length };
}

// sourceHash：源指纹（文件名 + sha256 的稳定拼接）
const sourceHash = sha256(
  Object.keys(manifestTables).sort().map((n) => n + ':' + manifestTables[n].sha256).join('\n')
);

const manifest = {
  schema: 1,
  source: {
    root: SRC.replace(/\\/g, '/'),
    extractor: 'official-extract@1',
    sourceHash: 'sha256:' + sourceHash,
    tableCount: files.length,
    extractedAt: new Date().toISOString(),
  },
  stats: {
    bom: bomCount, crlf: crlfCount,
    emptyList, emptyObject: emptyObj, nonListTop: nonList,
    parseErrors: parseErrors.length,
    families: famStats,
  },
  parseErrors,
  tables: manifestTables,
};

// ── 幂等检查 ───────────────────────────────────────────────
const manifestPath = path.join(OUT_ROOT, 'manifest.json');
if (!FORCE && !DRY && fs.existsSync(manifestPath)) {
  try {
    const old = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    if (old.source && old.source.sourceHash === manifest.source.sourceHash) {
      console.log(`[extract] sourceHash 未变（${manifest.source.sourceHash.slice(0, 20)}…），跳过。用 --force 强制重抽。`);
      process.exit(0);
    }
  } catch (e) { /* 旧 manifest 损坏 → 继续重抽 */ }
}

// ── 校验模式 ───────────────────────────────────────────────
if (VERIFY) {
  const ok = manifest.stats.parseErrors === 0 && files.length === Object.keys(manifestTables).length;
  console.log('[extract] verify:', ok ? 'OK' : 'FAIL');
  console.log(`  tables=${files.length} records=${Object.values(famStats).reduce((s, x) => s + x.records, 0)} parseErrors=${parseErrors.length}`);
  process.exit(ok ? 0 : 1);
}

// ── 输出 ───────────────────────────────────────────────────
if (DRY) {
  console.log('\n[extract] --dry-run，不写盘。表族统计：');
  Object.entries(famStats).sort().forEach(([f, s]) => console.log(`  ${f.padEnd(20)} files=${String(s.files).padStart(4)}  records=${s.records}`));
  console.log(`\n  BOM=${bomCount} CRLF=${crlfCount} 空list=${emptyList} 空对象=${emptyObj} 非list顶层=${nonList} 解析失败=${parseErrors.length}`);
  process.exit(parseErrors.length ? 1 : 0);
}

const tablesDir = path.join(OUT_ROOT, 'tables');
fs.mkdirSync(tablesDir, { recursive: true });

const safeWrite = (p, data) => {
  const abs = path.resolve(p);
  if (!abs.startsWith(OUT_ROOT + path.sep)) throw new Error('越界写入: ' + abs);
  fs.writeFileSync(abs, data);
};

for (const [fam, arr] of Object.entries(tables)) {
  safeWrite(path.join(tablesDir, fam + '.json'), JSON.stringify({ schema: 1, family: fam, records: arr }, null, 1));
}
safeWrite(manifestPath, JSON.stringify(manifest, null, 2));

console.log('\n[extract] 完成 →', tablesDir);
Object.entries(famStats).sort().forEach(([f, s]) => console.log(`  ${f.padEnd(20)} files=${String(s.files).padStart(4)}  records=${s.records}`));
console.log(`  BOM=${bomCount} CRLF=${crlfCount} 空list=${emptyList} 空对象=${emptyObj} 非list顶层=${nonList} 解析失败=${parseErrors.length}`);
console.log(`  sourceHash=${manifest.source.sourceHash}`);
if (parseErrors.length) {
  console.log('\n  ⚠ 解析失败：');
  parseErrors.forEach((e) => console.log('   ·', e.file, e.error));
  process.exit(1);
}
