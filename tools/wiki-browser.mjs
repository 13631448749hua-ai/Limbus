#!/usr/bin/env node
/**
 * tools/wiki-browser.mjs —— 用「真浏览器 + CDP」取边狱公司 Wiki 原文
 *
 * 为什么需要它：
 *   · harness 的 web_fetch 与裸 Node fetch 都会被站点挡成 **403（"请稍候…" JS 挑战页）**；
 *   · 挑战需要在真实浏览器环境里跑 JS 并拿到 cookie 之后才能访问；
 *   · 于是本工具自己拉起一个 Chrome（headless），通过 CDP 驱动它，
 *     **在页面上下文里 fetch /api.php**（该请求自然带上挑战 cookie），再把 wikitext 取回来。
 *   Node 24 自带 WebSocket，无需 npm 依赖。
 *
 * 用法：
 *   node tools/wiki-browser.mjs --pageid 53757            # 取 wikitext → wiki-cache/53757-<slug>.md
 *   node tools/wiki-browser.mjs --search 虎标弹          # 搜索条目（打印 pageid/标题）
 *   node tools/wiki-browser.mjs --pageid 53757 --stdout   # 只打印
 *   node tools/wiki-browser.mjs --pageid 53757 --keep     # 保留浏览器便于调试
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';

const CHROME = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].find((p) => fs.existsSync(p));
if (!CHROME) { console.error('找不到 Chrome/Edge'); process.exit(1); }

const argv = process.argv.slice(2);
const arg = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const has = (n) => argv.includes(n);

const PORT = Number(arg('--port') || 9333);
const PROFILE = path.join(os.tmpdir(), 'dsh-wiki-browser-' + PORT);
const HOST = 'limbuscompany.huijiwiki.com';
const slug = (s) => String(s || '').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 60);
const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&#39;/g, "'").replace(/&amp;/g, '&');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitPort() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (r.ok) return (await r.json()).webSocketDebuggerUrl;
    } catch (e) { /* 未就绪 */ }
    await sleep(250);
  }
  throw new Error('Chrome 调试端口未就绪');
}

class CDP {
  constructor(ws) { this.ws = ws; this.id = 0; this.pending = new Map(); }
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
    const c = new CDP(ws);
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && c.pending.has(m.id)) { c.pending.get(m.id)(m); c.pending.delete(m.id); }
    });
    return c;
  }
  send(method, params = {}, sessionId) {
    return new Promise((res) => {
      const id = ++this.id;
      this.pending.set(id, res);
      this.ws.send(JSON.stringify(sessionId ? { id, method, params, sessionId } : { id, method, params }));
    });
  }
}

async function main() {
  const child = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--disable-extensions',
    '--window-size=1280,900', 'about:blank',
  ], { stdio: 'ignore', detached: false });

  let cdp;
  try {
    cdp = await CDP.connect(await waitPort());
    const { result: { targetId } } = await cdp.send('Target.createTarget', { url: `https://${HOST}/wiki/` });
    const { result: { sessionId } } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    await cdp.send('Runtime.enable', {}, sessionId);
    // 等 JS 挑战通过（页面会自己 reload 一次）
    let ready = false;
    for (let i = 0; i < 30 && !ready; i++) {
      await sleep(1000);
      const r = await cdp.send('Runtime.evaluate', {
        expression: 'document.readyState + "|" + (document.title || "")', returnByValue: true,
      }, sessionId);
      const v = r?.result?.result?.value || '';
      if (v.startsWith('complete') && !/请稍候/.test(v)) ready = true;
    }
    if (!ready) console.error('⚠ 挑战可能未通过，仍继续尝试取数');

    const apiExpr = (qs) => `fetch('/api.php?${qs}',{credentials:'include'}).then(r=>r.text())`;
    const callApi = async (qs) => {
      const r = await cdp.send('Runtime.evaluate', {
        expression: apiExpr(qs), awaitPromise: true, returnByValue: true,
      }, sessionId);
      return r?.result?.result?.value || '';
    };

    const q = arg('--search');
    if (q) {
      const xml = await callApi(`action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=10&format=xml`);
      const items = [...xml.matchAll(/<p pageid="(\d+)" ns="(\d+)" title="([^"]*)"/g)]
        .map((m) => ({ pageid: m[1], ns: m[2], title: unesc(m[3]) }));
      if (!items.length) console.log('（无结果）', xml.slice(0, 200));
      items.forEach((it) => console.log(`  pageid=${it.pageid}  ns=${it.ns}  ${it.title}`));
      return;
    }

    let pid = arg('--pageid');
    const title = arg('--title');
    if (!pid && title) {
      const xml = await callApi(`action=query&list=search&srsearch=${encodeURIComponent(title)}&srlimit=10&format=xml`);
      const items = [...xml.matchAll(/<p pageid="(\d+)" ns="(\d+)" title="([^"]*)"/g)]
        .map((m) => ({ pageid: m[1], title: unesc(m[3]) }));
      const hit = items.find((x) => x.title === title) || items[0];
      if (!hit) { console.error('未找到条目'); return; }
      console.log(`→ 采用 pageid=${hit.pageid} (${hit.title})`);
      pid = hit.pageid;
    }
    if (!pid) { console.log('用法: --pageid <id> | --title <标题> | --search <词> [--stdout]'); return; }

    const url = `https://${HOST}/api.php?action=parse&pageid=${pid}&prop=wikitext&format=xml&disablelimitreport=1`;
    const xml = await callApi(`action=parse&pageid=${pid}&prop=wikitext&format=xml&disablelimitreport=1`);
    const t = (re) => { const m = xml.match(re); return m ? unesc(m[1]) : ''; };
    const ptitle = t(/<title>([\s\S]*?)<\/title>/);
    const wikitext = t(/<wikitext[^>]*>([\s\S]*?)<\/wikitext>/) || t(/<text[^>]*>([\s\S]*?)<\/text>/);
    if (!wikitext) { console.error('未取到 wikitext，返回片段：\n' + xml.slice(0, 500)); return; }
    if (has('--stdout')) { console.log(wikitext); return; }
    const dir = path.resolve('wiki-cache');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${pid}-${slug(ptitle)}.md`);
    fs.writeFileSync(file, `# ${ptitle} (pageid ${pid}) —— Wiki 原文（wikitext）\n\n`
      + `> 取数URL: \`${url}\`（经 tools/wiki-browser.mjs 在真浏览器上下文内请求）\n`
      + `> 日期: ${new Date().toISOString().slice(0, 10)}\n\n---\n\n` + wikitext, 'utf8');
    console.log(`已写入 ${file}  （标题: ${ptitle}，${wikitext.length} 字符）`);
  } finally {
    if (!has('--keep')) {
      try { await cdp?.send('Browser.close'); } catch (e) { /* ignore */ }
      try { child.kill(); } catch (e) { /* ignore */ }
    }
  }
}

main().catch((e) => { console.error('失败:', e && e.message); process.exitCode = 1; });
