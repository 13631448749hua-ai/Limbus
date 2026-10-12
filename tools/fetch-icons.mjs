// 从灰机 Wiki CDN 直拉状态图标（MediaWiki 哈希规则: uploads/<md5[0]>/<md5[0..1]>/<文件名>）
// 用法: node tools/fetch-icons.mjs [名字...]  (缺省内置清单)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';

const OUT = 'assets/icons';
fs.mkdirSync(OUT, { recursive: true });
const CDN = 'https://huiji-public.huijistatic.com/limbuscompany/uploads';

const DEFAULT_LIST = [
  '加护', '绝望', '破裂', '烧伤', '震颤', '呼吸法', '守护之剑', '穿刺之剑', '深泪', '泪锋',
  '迅捷', '防御等级提升', '攻击等级提升', '防御等级降低', '易损', '脆弱', '震颤-灼热',
  '守护', '威力提升', '伤害强化', '拼点威力提升', '充能', '流血', '强大'
];

const names = process.argv.slice(2).length ? process.argv.slice(2) : DEFAULT_LIST;
let ok = 0; const fail = [];
for (const name of names) {
  const file = name + '.png';
  const md5 = crypto.createHash('md5').update(file, 'utf8').digest('hex');
  const url = `${CDN}/${md5[0]}/${md5.slice(0, 2)}/${encodeURIComponent(file)}`;
  const dest = path.join(OUT, file);
  try {
    execSync(`curl -sL -o "${dest}" "${url}"`);
    const size = fs.existsSync(dest) ? fs.statSync(dest).size : 0;
    if (size > 500) { ok++; console.log('  ✓ ' + file + ' ' + size + 'B'); }
    else { try { fs.unlinkSync(dest); } catch (e) {} fail.push(name + '(' + size + 'B)'); }
  } catch (e) { fail.push(name + '(' + String(e.message).slice(0, 30) + ')'); }
}
console.log(`完成: ${ok}/${names.length} → ${OUT}/` + (fail.length ? '\n  失败: ' + fail.join(', ') : ''));
