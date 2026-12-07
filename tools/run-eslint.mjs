// ESLint 运行器: 供 sweep-all 门禁调用。
// 用法: node tools/run-eslint.mjs            → 全部 js 文件
//       node tools/run-eslint.mjs --quiet    → 只报 error (门禁模式)
// 退出码: 有 error → 1 (门禁失败); 只有 warn → 0 (提示但不挡)
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
const require = createRequire(import.meta.url);
// 优先本机 node_modules；没有就退回 WorkBuddy 隔离工作区（2026-12-04 该工作区被清空，故加本地兜底）
const workspace = 'C:/Users/86135/.workbuddy/binaries/node/workspace/node_modules';
const localRoot = path.resolve(path.dirname(import.meta.url.replace('file:///', '')), '..');
const localRequire = createRequire(path.join(localRoot, 'noop.js'));

const quiet = process.argv.includes('--quiet');
const targets = quiet ? process.argv.slice(3) : process.argv.slice(2);
const files = targets.length ? targets : ['js', 'tools', '.dsh-battle-test/verify-log-i18n.mjs'];

try {
  let ESLint;
  try {
    ({ ESLint } = localRequire('eslint'));
  } catch (e) {
    ({ ESLint } = require(path.join(workspace, 'eslint')));
  }
  const eslint = new ESLint({ cwd: 'E:/limbussimPro', overrideConfigFile: 'E:/limbussimPro/eslint.config.cjs' });
  const results = await eslint.lintFiles(files);
  const formatter = await eslint.loadFormatter('stylish');
  const out = formatter.format(results.filter((r) => r.errorCount || r.warningCount));
  if (out.trim()) console.log(out);
  const err = results.reduce((n, r) => n + r.errorCount, 0);
  const warn = results.reduce((n, r) => n + r.warningCount, 0);
  console.log(`[eslint] error=${err} warning=${warn}`);
  process.exitCode = err > 0 ? 1 : 0;
} catch (e) {
  console.warn('[eslint] 运行失败:', e.message);
  process.exitCode = 1;
}
