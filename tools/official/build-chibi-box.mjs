#!/usr/bin/env node
/**
 * tools/official/build-chibi-box.mjs —— 战场小人「人物主体包围盒」生成器
 *
 * 为什么需要：
 *   art/chibi 的 PNG 是「人物 + 武器/特效」整图，宽度差异极大
 *   （最窄 208×769 = 0.27，最宽 1070×500 = 2.14）。若只按图高缩放到统一站位框，
 *   宽图里的人物会被压到只剩四分之一，站在一起完全不成比例。
 *   → 先解出「人物躯干」的包围盒，显示时按包围盒等比缩放，人物高度才一致。
 *
 * 判定方法（不猜、可复现）：
 *   ① 逐列统计不透明像素数（alpha > 32）
 *   ② 躯干列的密度接近图高；武器/特效列是细长条，密度远低
 *      → 取「列密度 ≥ 30% × 最大列密度」的最左/最右列作为人物横向范围
 *   ③ 纵向取「有不透明像素的最上/最下行」（武器特效都在人物高度区间内，不撑大上下界）
 *
 * 输入：js/stage_view.js 的 CHIBI_INDEX（唯一 SD 小人索引，键 = officialId）
 * 输出：js/official-chibi-box.js  window.OFFICIAL_CHIBI_BOX = { id: [w,h,x0,y0,bw,bh] }
 *   w/h   = 原图像素尺寸（CSS 用它换算缩放倍数）
 *   x0..bh = 人物主体包围盒（原图像素坐标）
 *
 * 用法: node tools/official/build-chibi-box.mjs [--check]
 *   --check  只统计不写盘；与现有产物比对，有差异以非 0 退出
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import process from 'node:process';

const ROOT = process.cwd();
const CHIBI_DIR = path.join(ROOT, 'art', 'chibi');
const STAGE_VIEW = path.join(ROOT, 'js', 'stage_view.js');
const OUT = path.join(ROOT, 'js', 'official-chibi-box.js');
const CHECK = process.argv.includes('--check');
const ALPHA_MIN = 32;
const COL_DENSITY = 0.30;

/** 解码 8bit PNG（RGBA/RGB/GA/GRAY），返回 { w, h, bpp, data }（已反滤波）。 */
function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not png');
  let off = 8;
  let w = 0, h = 0, bitDepth = 0, colorType = 0, interlace = 0;
  const idat = [];
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9]; interlace = data[12];
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (bitDepth !== 8) throw new Error(`bitDepth ${bitDepth} unsupported`);
  if (interlace !== 0) throw new Error('interlaced png unsupported');
  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : colorType === 0 ? 1 : 0;
  if (!bpp) throw new Error(`colorType ${colorType} unsupported`);

  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * bpp;
  const out = Buffer.alloc(h * stride);
  const zero = Buffer.alloc(stride);
  let pos = 0;
  for (let y = 0; y < h; y++) {
    const ft = raw[pos++];
    const line = raw.subarray(pos, pos + stride); pos += stride;
    const cur = out.subarray(y * stride, (y + 1) * stride);
    const prev = y > 0 ? out.subarray((y - 1) * stride, y * stride) : zero;
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      let v = line[i];
      if (ft === 1) v = (v + a) & 0xff;
      else if (ft === 2) v = (v + b) & 0xff;
      else if (ft === 3) v = (v + ((a + b) >> 1)) & 0xff;
      else if (ft === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 0xff;
      }
      cur[i] = v;
    }
  }
  return { w, h, bpp, data: out };
}

/** 人物主体包围盒 → [x0, y0, bw, bh] */
function bodyBox(png) {
  const { w, h, bpp, data } = png;
  const col = new Array(w).fill(0);
  const row = new Array(h).fill(0);
  for (let y = 0; y < h; y++) {
    const base = y * w * bpp;
    for (let x = 0; x < w; x++) {
      if (data[base + x * bpp + (bpp - 1)] > ALPHA_MIN) { col[x]++; row[y]++; }
    }
  }
  const maxCol = Math.max(...col);
  const thr = Math.max(8, maxCol * COL_DENSITY);
  let x0 = -1, x1 = -1;
  for (let x = 0; x < w; x++) if (col[x] >= thr) { if (x0 < 0) x0 = x; x1 = x; }
  let y0 = -1, y1 = -1;
  for (let y = 0; y < h; y++) if (row[y] > 0) { if (y0 < 0) y0 = y; y1 = y; }
  if (x0 < 0) { x0 = 0; x1 = w - 1; }
  if (y0 < 0) { y0 = 0; y1 = h - 1; }
  return [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
}

// ── 从 stage_view.js 读 CHIBI_INDEX（唯一来源，键 = officialId）──
const sv = fs.readFileSync(STAGE_VIEW, 'utf8');
const index = {};
for (const m of sv.matchAll(/'(\d+)':\s*'(art\/chibi\/[^']+)'/g)) index[m[1]] = m[2];
const ids = Object.keys(index).sort();
if (!ids.length) { console.error('[chibi-box] 未从 stage_view.js 解析到 CHIBI_INDEX'); process.exit(2); }

const boxes = {};
const problems = [];
let minRatio = Infinity, maxRatio = -Infinity;
for (const id of ids) {
  const rel = index[id];
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) { problems.push({ id, file: rel, reason: '文件不存在' }); continue; }
  let png, box;
  try { png = decodePng(fs.readFileSync(abs)); box = bodyBox(png); }
  catch (e) { problems.push({ id, file: rel, reason: '解码失败: ' + e.message }); continue; }
  // [原图宽, 原图高, 包围盒 x, y, 宽, 高] —— 原图尺寸给 CSS 算缩放倍数，缺了就只能按 contain 回退
  boxes[id] = [png.w, png.h, box[0], box[1], box[2], box[3]];
  const r = box[2] / box[3];
  minRatio = Math.min(minRatio, r); maxRatio = Math.max(maxRatio, r);
}

const body = JSON.stringify(boxes);
const file = `/* AUTO-GENERATED by tools/official/build-chibi-box.mjs — 请勿手改。
 * 源: js/stage_view.js 的 CHIBI_INDEX → art/chibi/*.png
 * 口径: [原图宽, 原图高, 包围盒 x, y, 宽, 高]，算法见脚本头注释。
 *   横向 = 列密度 ≥ ${COL_DENSITY * 100}% 最大列密度的最左/最右列；纵向 = 有不透明像素的最上/最下行。
 * 用途: stage_view.js 按包围盒等比缩放，让窄身图与宽身图在统一站位框里人物等高、脚底对齐。
 * count: ${Object.keys(boxes).length} / ${ids.length}
 */
(function () {
  'use strict';
  window.OFFICIAL_CHIBI_BOX = ${body};
})();
`;

if (CHECK) {
  const prev = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
  const same = prev.trim() === file.trim();
  console.log(`[chibi-box] --check: ${Object.keys(boxes).length} 条，产物${same ? '一致' : '有差异'}`);
  if (problems.length) problems.forEach((p) => console.log('  ·', p.id, p.file, p.reason));
  process.exit(same && !problems.length ? 0 : 1);
}

fs.writeFileSync(OUT, file);
console.log('[chibi-box] 完成');
console.log(`  索引 ${ids.length} 条 → 包围盒 ${Object.keys(boxes).length} 条`);
console.log(`  人物本体宽高比 ${minRatio.toFixed(3)} ~ ${maxRatio.toFixed(3)}`);
if (problems.length) {
  console.log(`  ⚠ 异常 ${problems.length} 条:`);
  problems.forEach((p) => console.log('   ·', p.id, p.file, p.reason));
}
console.log(`  → ${path.relative(ROOT, OUT)}`);
