/**
 * tools/official/import-passive-evidence.mjs — 被动 Wiki 原文落盘 → 结构化证据
 *
 * 背景：本环境只有 WebFetch 能穿过灰机 Wiki 的 Cloudflare 拦截（curl/fetch 一律 403），
 * 而 WebFetch 只能把原文送进上下文、不能直接写盘。因此采用「人工搬运 + 机器校验」：
 *
 *   wiki-cache/passives/raw/<file>.psv   ← 从 WebFetch 返回的 <table> 逐行搬过来（保真）
 *        ↓ 本脚本（断言列数/取值，任何异常立即报错，不静默补值）
 *   wiki-cache/passives/<file>.json      ← build-passive-effects.mjs 消费的证据文件
 *
 * psv 格式（`¦` U+00A6 分隔，因为 desc 里含 `{{状态2|X}}` 的竖线）：
 *   首行  # sinner=浮士德 source=<url> fetchedAt=2026-10-21
 *   表头  name¦id¦desc1¦desc2¦trigger¦level1¦where¦level2      （对应 Wiki 列 n,id,d1,d2,t,l1,w,l2）
 *   数据行 同序 8 列；空单元格留空
 *
 * 铁律：desc **原样保留**（含 {{状态2|…}} / <br>），归一化只在 build-passive-effects 一侧做，
 * 这样证据文件永远等于 Wiki 原文，不会因为"顺手美化"而漂移。
 *
 * 用法：
 *   node tools/official/import-passive-evidence.mjs            # 全部重建
 *   node tools/official/import-passive-evidence.mjs --check     # 只校验输出与重算一致
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const P = (...a) => path.join(ROOT, ...a);
const CHECK = process.argv.includes('--check');
const RAW_DIR = 'wiki-cache/passives/raw';
const OUT_DIR = 'wiki-cache/passives';
const SEP = '\u00a6';
const COLS = ['name', 'id', 'desc1', 'desc2', 'trigger', 'level1', 'where', 'level2'];

if (!fs.existsSync(P(RAW_DIR))) {
  console.log(`（无 ${RAW_DIR}，跳过）`);
  process.exit(0);
}

const files = fs.readdirSync(P(RAW_DIR)).filter((f) => f.endsWith('.psv')).sort();
const errors = [];
const summary = [];

for (const f of files) {
  const lines = fs.readFileSync(path.join(RAW_DIR, f), 'utf8').split(/\r?\n/);
  const metaLine = lines.find((l) => l.trim().startsWith('#'));
  if (!metaLine) { errors.push(`${f}: 缺首行元信息（# sinner=… source=…）`); continue; }
  const meta = {};
  for (const m of metaLine.replace(/^#\s*/, '').matchAll(/(\w+)=("([^"]*)"|\S+)/g)) {
    meta[m[1]] = m[3] !== undefined ? m[3] : m[2];
  }
  if (!meta.sinner) errors.push(`${f}: 元信息缺 sinner`);

  const rows = [];
  const seen = new Set();
  const body = lines.filter((l) => l.trim() && !l.trim().startsWith('#'));
  // 表头行（含 name 与 id 列名）跳过，并用它校验列序
  const headerIdx = body.findIndex((l) => l.split(SEP)[0].trim() === 'name' && l.split(SEP)[1] === 'id');
  if (headerIdx < 0) errors.push(`${f}: 缺表头 name¦id¦…｜找不到就无法确认列序`);
  const dataLines = headerIdx >= 0 ? body.slice(headerIdx + 1) : body;

  dataLines.forEach((line, i) => {
    const c = line.split(SEP);
    if (c.length !== 8) {
      errors.push(`${f}:${i + 1} 列数 ${c.length} ≠ 8（多半是 desc 里混进了分隔符）`);
      return;
    }
    const o = {};
    COLS.forEach((k, j) => { o[k] = c[j].trim(); });
    if (!/^\d{6,9}$/.test(o.id)) { errors.push(`${f}:${i + 1} id 非法: "${o.id}"`); return; }
    if (seen.has(o.id)) { errors.push(`${f}:${i + 1} id 重复: ${o.id}`); return; }
    seen.add(o.id);
    if (o.where && !['战斗', '支援'].includes(o.where)) errors.push(`${f}:${i + 1} where 非法: "${o.where}"`);
    if (o.trigger && !['持有', '共鸣', '空'].includes(o.trigger)) errors.push(`${f}:${i + 1} trigger 非法: "${o.trigger}"`);
    if (o.level1 && !/^\d$/.test(o.level1)) errors.push(`${f}:${i + 1} level1 非单数字: "${o.level1}"`);
    if (o.level2 && !/^\d$/.test(o.level2)) errors.push(`${f}:${i + 1} level2 非单数字: "${o.level2}"`);
    if (!o.desc1) errors.push(`${f}:${i + 1} desc1 为空（Wiki 里所有被动都有 1 级描述）`);
    rows.push({
      id: Number(o.id),
      name: o.name,
      where: o.where || '',
      trigger: o.trigger || '',
      level1: o.level1 ? Number(o.level1) : null,
      level2: o.level2 ? Number(o.level2) : null,
      desc1: o.desc1,
      desc2: o.desc2 || '',
    });
  });

  const out = {
    schema: 'passive-evidence/1',
    sinner: meta.sinner,
    source: meta.source || '',
    fetchedAt: meta.fetchedAt || '',
    note: '逐行取自 Data:Personalitypassives.json。desc 为 Wiki 原文（{{状态2|X}} 与 <br> 未改写），归一化在 build-passive-effects 里统一做。desc2 = 升阶后替换文本；为空表示无升阶。',
    count: rows.length,
    rows,
  };
  const body2 = JSON.stringify(out, null, 1) + '\n';
  const outPath = path.join(OUT_DIR, f.replace(/\.psv$/, '.json'));
  summary.push(`${f} → ${path.basename(outPath)} (${rows.length} 行)`);

  if (CHECK) {
    const cur = fs.existsSync(P(outPath)) ? fs.readFileSync(P(outPath), 'utf8') : '';
    if (cur !== body2) errors.push(`${outPath}: --check 不一致（需重新生成）`);
  } else {
    fs.mkdirSync(P(OUT_DIR), { recursive: true });
    fs.writeFileSync(P(outPath), body2, 'utf8');
  }
}

if (errors.length) {
  console.error('❌ 证据导入失败：');
  errors.forEach((e) => console.error('   · ' + e));
  process.exit(1);
}
console.log(`✅ ${CHECK ? '校验' : '导入'}通过 ${files.length} 个文件`);
summary.forEach((s) => console.log('   · ' + s));
