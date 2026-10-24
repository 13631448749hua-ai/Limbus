#!/usr/bin/env node
/**
 * import-assets.mjs — 官方素材入库（P4）
 *
 * 源（**只读**）：`F:\各个版本的limbussim\①主程序-免解压版（推荐）\_internal\assets`
 * 输出：
 *   assets/official/core/   入库（portrait + skill_icon + status_icon + 技能框/类型，约 20MB）
 *   assets/official/full/   本机全量副本（约 207MB，.gitignore 已忽略）
 *   assets/official/manifest.json   {key, category, src, rel, ext, mime, bytes, sha256, aliases}
 *   js/official-assets.js           window.OFFICIAL_ASSETS（页面用它取路径，不硬编码）
 *
 * ★ 三条硬规则
 *   1. **按 magic bytes 判真实格式**：.png 后缀里大量实际是 WebP（10470/11424），
 *      **不转码**（转 PNG 体积涨 5–10 倍），只把扩展名改对，代码一律走 manifest 取路径。
 *   2. **只读源**：启动即断言输出不在源目录内；对源只 `readdir/readFile/stat`。
 *   3. **幂等 + 去重**：同一输入重复运行结果完全一致（已存在的文件默认不重写，--force 才覆盖）；
 *      同 sha256 只复制一份，其余记 alias 并展开进 js 索引（否则 UI 按 id 查不到）。
 *
 * core 的取舍（实测体积，计划里写的 20–30MB 与实测一致）
 *   · portrait   : 196 个官方人格各 1 张（`_normal` > `_portrait` > `_gacksung_profile`），约 3MB
 *   · skill      : 只入**本项目 196 人格实际引用**的 skillId（约 870 个），约 13MB
 *   · status     : status_icon + status_icon_official 全量 213 张，约 3MB
 *   · frame/type : skill_frame_ref(7) + skill_type_ref(6)，约 0.2MB
 *   `--profile=full` 时改为**全量**（含 ui_kit/chibi/ego_art/misc_art/item_icon/official_ui/audio/sd_chibi）。
 *
 * 用法：
 *   node tools/official/import-assets.mjs --dry-run
 *   node tools/official/import-assets.mjs --profile=core
 *   node tools/official/import-assets.mjs --profile=full
 *   node tools/official/import-assets.mjs --profile=core --force
 */
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..', '..');
// ★ U1 (2026-10-23): 双源 —— F 盘保留 portrait/skill/status/frame/type（映射已建成），
//   LCT 源（E:\LCT终端，比 F 盘更新更全）新增 SD 小人 / 官方战斗素材 / 罪人与罪孽徽标 / 官方硬币。
const SRC = 'F:\\各个版本的limbussim\\①主程序-免解压版（推荐）\\_internal\\assets';
const SRC_LCT = 'E:\\LCT终端\\_internal\\assets';
const ALL_SOURCES = [SRC, SRC_LCT];
const OUT_DIR = path.join(ROOT, 'assets', 'official');
const CORE = path.join(OUT_DIR, 'core');
const FULL = path.join(OUT_DIR, 'full');
// ★ core 与 full 各写各的 manifest —— 绝不能互相覆盖，否则 verify-official-assets 的
//   「profile=core / portrait=189」断言会被一次 --profile=full 打红。
// ⚠ 必须是函数：PROFILE 在下方 args 解析处才赋值（写成 const 路径会 TDZ 崩）
const manifestPath = () => path.join(OUT_DIR, PROFILE === 'full' ? 'manifest.full.json' : 'manifest.json');
const JS_INDEX = path.join(ROOT, 'js', 'official-assets.js');

const args = process.argv.slice(2);
const getArg = (n, d) => {
  const hit = args.find((a) => a.startsWith('--' + n + '='));
  return hit ? hit.split('=')[1] : d;
};
const PROFILE = getArg('profile', 'core');
const DRY = args.includes('--dry-run');
const FORCE = args.includes('--force');

// ---------- 只读源保证 ----------
(function assertReadOnly() {
  ALL_SOURCES.forEach((src) => {
    const rel = path.relative(src, OUT_DIR);
    if (!rel.startsWith('..') && !path.isAbsolute(rel)) {
      console.error('❌ 输出目录位于源目录内，拒绝执行：' + OUT_DIR);
      process.exit(2);
    }
    if (!fs.existsSync(src)) {
      console.error('❌ 源目录不存在（未挂载？）：' + src);
      process.exit(2);
    }
  });
  console.log('SOURCE READ-ONLY OK × ' + ALL_SOURCES.length);
})();

// ---------- magic bytes ----------
function sniff(buf) {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return { ext: '.png', mime: 'image/png' };
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return { ext: '.webp', mime: 'image/webp' };
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WAVE') return { ext: '.wav', mime: 'audio/wav' };
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: '.jpg', mime: 'image/jpeg' };
  if (buf.length >= 6 && buf.toString('ascii', 0, 3) === 'GIF') return { ext: '.gif', mime: 'image/gif' };
  return { ext: '', mime: 'application/octet-stream' };
}

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const readFileBuf = (p) => fs.readFileSync(p);

// ---------- 需要保留的 skillId（本项目 196 人格实际引用的） ----------
function wantedSkillIds() {
  const idx = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'official', 'index', 'personalities.normalized.json'), 'utf8'));
  const link = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'official', 'maps', 'link.json'), 'utf8')).links;
  const skip = new Set(link.filter((l) => l.officialId != null).map((l) => String(l.officialId)));
  const ids = new Set();
  idx.items.forEach((p) => {
    if (skip.has(String(p.officialId))) return;
    (p.skillSlots || []).forEach((s) => ids.add(String(s.skillId)));
    (p.defenseSkillIdList || []).forEach((id) => ids.add(String(id)));
  });
  return ids;
}

// ---------- 官方人格 id → 立绘文件名 ----------
function wantedPortraitIds() {
  const idx = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'official', 'index', 'personalities.normalized.json'), 'utf8'));
  const link = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'official', 'maps', 'link.json'), 'utf8')).links;
  const skip = new Set(link.filter((l) => l.officialId != null).map((l) => String(l.officialId)));
  // 5 个预设同样需要立绘（只是不重复导入数据）→ 一并收
  const ids = new Set(idx.items.map((p) => String(p.officialId)));
  void skip;
  return ids;
}

const PORTRAIT_SUFFIX = ['_normal', '_portrait', '_gacksung_profile', '_profile_summary'];

// ---------- 收集任务清单 ----------
console.log('=== import-assets ===');
console.log('  profile=' + PROFILE + (DRY ? '  [dry-run]' : '') + (FORCE ? '  [force]' : ''));

const tasks = [];   // {key, category, srcRel, outRel, root?}
// ★ 已压缩条目登记（上一轮 manifest 里 compressed=true 的 key）——
//   重跑时**沿用磁盘上的压缩产物**：① 防止 q80 二次叠损；② 防止源 png 被重新拷回（压缩成果回滚）
let prevByKey = new Map();
try {
  const prev = JSON.parse(fs.readFileSync(manifestPath(), 'utf8'));
  (prev.entries || []).forEach((e) => { if (e && e.compressed) prevByKey.set(e.key, e); });
} catch { /* 首跑无 manifest */ }
let nonImage = 0;   // ★ U1b: 跳过的非图片文件数（status_icon 里有 .json、ui_kit 里有 .txt）
let portraitMissing = [];   // 顶层声明: else 块里的是块作用域, manifest 读不到(踩过)
const dirOf = (cat) => path.join(PROFILE === 'full' ? 'full' : 'core', cat);

if (PROFILE === 'full') {
  const cats = fs.readdirSync(SRC, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name !== 'static_data').map((d) => d.name);
  cats.forEach((cat) => {
    fs.readdirSync(path.join(SRC, cat)).forEach((f) => {
      tasks.push({ key: 'full/' + cat + '/' + f, category: cat, srcRel: path.join(cat, f), outRel: path.join('full', cat, f) });
    });
  });
} else {
  // portrait
  const allPortraitIds = wantedPortraitIds();
  portraitMissing = [];
  const artDir = path.join(SRC, 'personality_art');
  const artFiles = fs.readdirSync(artDir);
  const byId = new Map();
  artFiles.forEach((f) => {
    const m = /^(\d+)(_[a-z_]+)\.(png|webp|jpg)$/i.exec(f);
    if (!m) return;
    const id = m[1], suf = '_' + m[2].replace(/^_/, '');
    if (!PORTRAIT_SUFFIX.includes(suf)) return;
    if (!byId.has(id)) byId.set(id, new Map());
    byId.get(id).set(suf, f);
  });
  allPortraitIds.forEach((id) => {
    const cand = byId.get(id);
    if (!cand) { portraitMissing.push(id); return; }
    for (const suf of PORTRAIT_SUFFIX) {
      const f = cand.get(suf);
      if (f) {
        tasks.push({ key: 'portrait/' + id, category: 'portrait', srcRel: path.join('personality_art', f), outRel: path.join(dirOf('portrait'), id + path.extname(f)) });
        break;
      }
    }
  });
  // skill_icon（只入被引用 id）
  const wantSkills = wantedSkillIds();
  const siDir = path.join(SRC, 'skill_icon');
  fs.readdirSync(siDir).forEach((f) => {
    const id = f.replace(/\.(png|webp|jpg)$/i, '');
    if (!wantSkills.has(id)) return;
    tasks.push({ key: 'skill/' + id, category: 'skill', srcRel: path.join('skill_icon', f), outRel: path.join(dirOf('skill'), id + path.extname(f)) });
  });
  // status icon（全量）
  ['status_icon', 'status_icon_official'].forEach((cat) => {
    fs.readdirSync(path.join(SRC, cat)).forEach((f) => {
      const base = f.replace(/\.(png|webp|jpg)$/i, '');
      tasks.push({ key: 'status/' + base, category: 'status', srcRel: path.join(cat, f), outRel: path.join(dirOf('status'), base + path.extname(f)) });
    });
  });
  // 技能框（一级目录 = 七宗罪，内含 <罪>-<类型/等级>.png）→ 扁平化成 <罪>-<变体>.png
  const frameDir = path.join(SRC, 'skill_frame_ref');
  fs.readdirSync(frameDir, { withFileTypes: true }).forEach((sin) => {
    if (!sin.isDirectory()) return;
    fs.readdirSync(path.join(frameDir, sin.name)).forEach((f) => {
      const base = f.replace(/\.(png|webp|jpg)$/i, '');
      tasks.push({ key: 'frame/' + base, category: 'frame',
                   srcRel: path.join('skill_frame_ref', sin.name, f),
                   outRel: path.join(dirOf('frame'), base + '.png') });
    });
  });
  // 技能类型（中文名裸文件名，靠 magic 判格式）
  const typeDir = path.join(SRC, 'skill_type_ref');
  fs.readdirSync(typeDir).forEach((f) => {
    const base = f.replace(/\.(png|webp|jpg)$/i, '');
    tasks.push({ key: 'type/' + base, category: 'type',
                 srcRel: path.join('skill_type_ref', f), outRel: path.join(dirOf('type'), base + '.png') });
  });

  // ★ U1: LCT 源新增类别（SD 小人三套 + 徽标 + 官方战斗素材 + 官方硬币）
  const IMG_EXT = /\.(png|webp|jpe?g|gif|bmp)$/i;   // ★ U1b: 只收图片（status_icon 里有 .json 索引、ui_kit 里有 .txt 配置）
  const lctFull = (cat, category) => {
    const dir = path.join(SRC_LCT, cat);
    fs.readdirSync(dir).forEach((f) => {
      if (!IMG_EXT.test(f)) { nonImage++; return; }
      const base = f.replace(/\.(png|webp|jpg)$/i, '');
      // ⚠ key 前缀必须用 **category**（putKey 按 key 第一段分组）——
      //   用 cat 的话 personality_art -> 'personality_art' 不在 groups，整组会静默丢失（踩过）
      tasks.push({ key: category + '/' + base, category, root: SRC_LCT,
                   srcRel: path.join(cat, f), outRel: path.join(dirOf(category), base + '.png') });
    });
  };
  lctFull('chibi', 'chibi');
  lctFull('sd_chibi', 'sd_chibi');
  lctFull('chibi_extra', 'chibi_extra');
  lctFull('sinner_logo', 'sinner_logo');
  lctFull('sin_logo', 'sin_logo');
  // ★ U1b (2026-10-23 用户裁定): LCT 源**剩余图片大类全量入库**（「都继续陆陆续续地入库」）
  //   art = personality_art 全变体（含突破/觉醒/侵蚀/档案立绘，4958 张）→ 破阶立绘的素材基础
  //   skillAll/statusAll = 官方全量图标（与 F 盘精选档同文件的部分经 sha 去重自动合并为别名）
  //   misc/items/ego/uiKit/ui = 杂项/道具/EGO 卡图/UI 套件/官方 UI
  //   static_data（数据表）与 audio（音频）不在本次「图片」范围，仍跳过
  lctFull('personality_art', 'art');
  lctFull('skill_icon', 'skillAll');
  lctFull('status_icon', 'statusAll');
  lctFull('misc_art', 'misc');
  lctFull('item_icon', 'items');
  lctFull('ego_art', 'ego');
  lctFull('ui_kit', 'uiKit');
  lctFull('official_ui', 'ui');
  // official_battle 递归（含 bg 子目录：panel_dark / result_panel 等战斗页素材）
  const walkLct = (rel, category) => {
    fs.readdirSync(path.join(SRC_LCT, rel), { withFileTypes: true }).forEach((e) => {
      const r = path.join(rel, e.name);
      if (e.isDirectory()) { walkLct(r, category); return; }
      if (!IMG_EXT.test(e.name)) { nonImage++; return; }
      const base = e.name.replace(/\.(png|webp|jpg)$/i, '');
      tasks.push({ key: category + '/' + base, category, root: SRC_LCT,
                   srcRel: r, outRel: path.join(dirOf(category), base + '.png') });
    });
  };
  walkLct('official_battle', 'battle');
  // 官方硬币（UI 用）：正面/背面/暗态变体 —— coin 主四件套从 battle 目录来，这里补 UI 档
  const lctPick = (cat, name, keyName, category) => {
    tasks.push({ key: category + '/' + keyName, category, root: SRC_LCT,
                 srcRel: path.join(cat, name), outRel: path.join(dirOf(category), keyName + '.png') });
  };
  lctPick('official_ui', 'OFF_BattleUI_Coin_F.png', 'ui_coin_front', 'battle');
  lctPick('official_ui', 'OFF_BattleUI_Coin_B.png', 'ui_coin_back', 'battle');
  lctPick('ui_kit', 'Coin_B.png', 'ui_coin_back_dark', 'battle');
}

console.log('  待处理条目: ' + tasks.length + '；跳过非图片 ' + nonImage + ' 个');

// ---------- 抽样 sniff 判断格式 ----------
const entries = [];
const digestToEntry = new Map();
let copied = 0, aliasCount = 0, bytesOut = 0;
const extMismatch = [];

for (const t of tasks) {
  const prevE = prevByKey.get(t.key);
  if (prevE && prevE.compressed && fs.existsSync(path.join(OUT_DIR, prevE.rel))) {
    const e = Object.assign({}, prevE, { key: t.key, category: t.category });
    entries.push(e);
    digestToEntry.set(prevE.sha256, e);
    bytesOut += e.bytes;
    continue;
  }
  const abs = path.join(t.root || SRC, t.srcRel);
  let buf;
  try { buf = readFileBuf(abs); } catch (e) { console.log('  ⚠ 读取失败 ' + t.srcRel + ': ' + e.message); continue; }
  const { ext, mime } = sniff(buf);
  const realExt = ext || path.extname(t.srcRel).toLowerCase() || '.bin';
  const declared = path.extname(t.srcRel).toLowerCase();
  if (declared && declared !== realExt) extMismatch.push(t.srcRel + ' → ' + realExt);
  const digest = sha256(buf);
  const outRel = profile_ext(t.outRel, realExt);

  const dup = digestToEntry.get(digest);
  if (dup) {
    dup.aliases = dup.aliases || [];
    dup.aliases.push(t.key);
    aliasCount++;
    continue;
  }
  const entry = {
    key: t.key, category: t.category, src: t.srcRel.replace(/\\/g, '/'), rel: outRel.replace(/\\/g, '/'),
    ext: realExt, mime, bytes: buf.length, sha256: digest,
  };
  digestToEntry.set(digest, entry);
  entries.push(entry);

  if (!DRY) {
    // entry.rel 相对 assets/official/（如 core/portrait/10101.webp）
    const dest = path.join(OUT_DIR, entry.rel);
    if (!dest.startsWith(OUT_DIR)) { console.error('❌ 写盘越界: ' + dest); process.exit(3); }
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    // ★ 无条件重写（源只读、dest 恒由源重建）：曾用 exists 跳过导致磁盘旧压缩版与 manifest 漂移 22 条
    fs.writeFileSync(dest, buf);
    copied++;
  }
  bytesOut += buf.length;
}

function profile_ext(p, realExt) {
  const dir = path.dirname(p);
  const base = path.basename(p, path.extname(p));
  return path.join(dir, base + realExt);
}

// ★ V2 (2026-10-23 用户裁定): 大图压缩 —— >100KB 的图用 Pillow 重编码
//   .png -> .webp 无损（UI 素材零损失） / .webp 重编码 q80 / .jpg q82。
//   压缩后更新 entries 的 ext/rel/bytes/sha256（manifest 与 js 索引随后构建，天然一致）。
const COMPRESS_OVER = 100 * 1024;
if (!DRY) {
  const bigList = [];
  entries.forEach((e) => {
    const abs = path.join(OUT_DIR, e.rel);
    try { if (fs.statSync(abs).size > COMPRESS_OVER) bigList.push({ rel: e.rel, ext: e.ext }); } catch { /* 忽略 */ }
  });
  if (bigList.length) {
    const py = 'C:/Users/86135/AppData/Local/Programs/Python/Python311/python.exe';
    const script = path.join(ROOT, 'tools', 'official', 'compress.py');
    const listFile = path.join(OUT_DIR, '.compress-list.json');
    fs.writeFileSync(listFile, JSON.stringify(bigList));
    const bytesBefore = bigList.reduce((acc, b) => {
      try { return acc + fs.statSync(path.join(OUT_DIR, b.rel)).size; } catch { return acc; }
    }, 0);
    spawnSync(py, [script, listFile], { encoding: 'utf8', timeout: 600000 });
    let res = [];
    try { res = JSON.parse(fs.readFileSync(listFile + '.out', 'utf8')); } catch { console.log('  ⚠ 压缩输出解析失败'); }
    let bytesAfter = 0, failed = 0, done = 0;
    res.forEach((o) => {
      const e = entries.find((x) => x.rel === o.oldRel);
      if (!e || o.error || o.bytes < 0) { if (o && o.error) failed++; return; }
      try {
        const abs = path.join(OUT_DIR, o.newRel);
        const buf = fs.readFileSync(abs);
        bytesAfter += buf.length;
        e.ext = path.extname(o.newRel);
        e.mime = e.ext === '.webp' ? 'image/webp' : (e.ext === '.jpg' ? 'image/jpeg' : e.mime);
        e.rel = o.newRel;
        e.bytes = buf.length;
        e.sha256 = crypto.createHash('sha256').update(buf).digest('hex');
        e.compressed = true;
        done++;
      } catch { failed++; }
    });
    console.log('  ★ 压缩大图 ' + done + '/' + bigList.length + ' 张（>100KB，png 无损 webp / webp q80）'
      + '：' + (bytesBefore / 1048576).toFixed(1) + 'MB → ' + (bytesAfter / 1048576).toFixed(1) + 'MB');
    if (failed) console.log('  ⚠ 压缩失败 ' + failed + ' 张');
    try { fs.unlinkSync(listFile); fs.unlinkSync(listFile + '.out'); } catch { /* 忽略 */ }
    bytesOut = entries.reduce((a, e) => a + (e.bytes || 0), 0);   // 压缩改了 bytes，总量同步重算
  }
}

console.log('  唯一文件 ' + entries.length + '（去重别名 ' + aliasCount + '，体积 ' + (bytesOut / 1048576).toFixed(1) + ' MB）');
console.log('  后缀与真实格式不符（已按 magic 改正）: ' + extMismatch.length);
if (extMismatch.length) console.log('    例: ' + extMismatch.slice(0, 3).join(' | '));

if (DRY) {
  console.log('  [dry-run] 未写盘。');
  process.exit(0);
}

// ---------- manifest ----------
const counts = {};
entries.forEach((e) => { counts[e.category] = (counts[e.category] || 0) + 1; });
// sourceHash：源目录「路径+大小」的指纹（不读内容，避免 200MB 全量哈希）
const fp = crypto.createHash('sha256');
tasks.forEach((t) => {
  try { fp.update(t.srcRel + ':' + fs.statSync(path.join(SRC, t.srcRel)).size + ';'); } catch { /* 忽略 */ }
});
const sourceHash = fp.digest('hex');

const manifest = {
  schema: 1,
  profile: PROFILE,
  source: SRC,
  sourceHash,
  counts,
  unresolved: {
    portraitMissing: portraitMissing,
    note: '这些 officialId 在 personality_art 里没有 _normal/_portrait/_gacksung_profile 任一形态 → 不猜、不用占位图冒充，由 UI 回退到首字/图标。',
  },
  total: entries.length,
  aliases: entries.reduce((a, e) => a + (e.aliases || []).length, 0),   // ★ 构建后重算（压缩/去重会动）
  bytes: bytesOut,
  note: 'ext/mime 由 magic bytes 判定（源 .png 大量实为 WebP），**未转码**；路径一律从本 manifest / js/official-assets.js 取。',
  entries,
};
const MANIFEST = manifestPath();

// ★ U1b 清理孤儿：磁盘上存在但 manifest 不记录的旧文件（改 key/改扩展名后的残留），只清 core/
if (PROFILE !== 'full') {
  const recorded = new Set(entries.map((e) => path.join(OUT_DIR, e.rel)));
  const orphans = [];
  const sweepCore = (dir) => {
    if (!fs.existsSync(dir)) return;
    fs.readdirSync(dir, { withFileTypes: true }).forEach((d) => {
      const abs = path.join(dir, d.name);
      if (d.isDirectory()) { sweepCore(abs); return; }
      if (!recorded.has(abs)) orphans.push(abs);
    });
  };
  sweepCore(CORE);
  orphans.forEach((abs) => { try { fs.unlinkSync(abs); } catch { /* 忽略 */ } });
  if (orphans.length) console.log('  清理孤儿文件 ' + orphans.length + ' 个（不在 manifest 的旧残留）');
}

fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 1), 'utf8');
console.log('  写入 ' + path.relative(ROOT, MANIFEST).replace(/\\/g, '/') + '（' + (fs.statSync(MANIFEST).size / 1024).toFixed(1) + ' KB）');

// full 档只做本机副本：不写 js 索引（页面永远引用 core，避免 gitignore 目录被引用）
if (PROFILE === 'full') {
  console.log('  [full] 跳过 js/official-assets.js（页面只索引 core 档）');
  console.log('=== done ===');
  process.exit(0);
}

// ---------- js 索引 ----------
const groups = { portrait: {}, skill: {}, status: {}, frame: {}, type: {}, full: {},
  chibi: {}, sd_chibi: {}, chibi_extra: {}, sinner_logo: {}, sin_logo: {}, battle: {},
  art: {}, skillAll: {}, statusAll: {}, misc: {}, items: {}, ego: {}, uiKit: {}, ui: {} };
const putKey = (key, rel) => {
  const i = key.indexOf('/');
  if (i < 0) return;
  const cat = key.slice(0, i), name = key.slice(i + 1);
  if (!name || !groups[cat]) return;
  // ⚠ 这里要给**相对项目根**的路径（页面在根目录），而 e.rel 是相对 assets/official/
  groups[cat][name] = 'assets/official/' + rel;
};
entries.forEach((e) => {
  putKey(e.key, e.rel);
  // ★ 去重别名（同 sha256）也必须能查到 —— 否则 UI 按 officialId 取立绘会命中空值
  (e.aliases || []).forEach((k) => putKey(k, e.rel));
});
const jsOut = [
  '/* AUTO-GENERATED by tools/official/import-assets.mjs — 请勿手改。',
  ' * profile=' + PROFILE + ' · ' + entries.length + ' 个文件 · sourceHash=' + sourceHash.slice(0, 12),
  ' * 路径全部相对项目根目录；full 档只在本机存在（.gitignore 忽略），页面不要引用 full。',
  ' */',
  'window.OFFICIAL_ASSETS = ' + JSON.stringify({
    schema: 1, profile: PROFILE, counts, aliasCount: aliasCount,
    portraits: groups.portrait, skills: groups.skill,
    statuses: groups.status, frames: groups.frame, types: groups.type,
    // ★ U1: LCT 源新增（SD 小人 / 徽标 / 官方战斗素材与硬币）
    chibi: groups.chibi, sdChibi: groups.sd_chibi, chibiExtra: groups.chibi_extra,
    sinnerLogos: groups.sinner_logo, sinLogos: groups.sin_logo, battles: groups.battle,
    art: groups.art, skillAll: groups.skillAll, statusAll: groups.statusAll,
    misc: groups.misc, items: groups.items, ego: groups.ego, uiKit: groups.uiKit, ui: groups.ui,
  }) + ';',
  '',
].join('\n');
fs.writeFileSync(JS_INDEX, jsOut, 'utf8');
console.log('  写入 js/official-assets.js（' + (fs.statSync(JS_INDEX).size / 1024).toFixed(1) + ' KB）');
console.log('=== done ===');
