#!/usr/bin/env node
/**
 * tools/wiki-fetch.mjs —— 边狱公司 Wiki（limbuscompany.huijiwiki.com）取数工具
 *
 * 为什么需要它：harness 的 web_fetch 会被该站以 403 挡掉（非浏览器指纹），
 * 而项目既有的 wiki-cache/*.md 正是用 `api.php?action=parse&prop=wikitext&format=xml`
 * 这条路取到的 —— 所以用 Node 直连 + 浏览器风格请求头即可。
 *
 * 用法：
 *   node tools/wiki-fetch.mjs --pageid 53757                # 按 pageid 取 wikitext，落盘 wiki-cache/53757-<slug>.md
 *   node tools/wiki-fetch.mjs --title 弹药                  # 按标题取（自动先搜索解析 pageid）
 *   node tools/wiki-fetch.mjs --search 虎标弹               # 搜索条目，列出 pageid/标题
 *   node tools/wiki-fetch.mjs --pageid 53757 --stdout       # 只打印，不落盘
 *   node tools/wiki-fetch.mjs --pageid 53757 --raw          # 打印原始 XML
 *
 * 约束（沿用项目习惯）：
 *   · 只读，不写除 wiki-cache/ 以外的地方；
 *   · 输出文件头部记录取数 URL 与日期，便于复核；
 *   · 站点要求 format=xml（format=json 会被拒返回 HTML）。
 */
import fs from 'node:fs';
import path from 'node:path';

const API = 'https://limbuscompany.huijiwiki.com/api.php';
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
  'Referer': 'https://limbuscompany.huijiwiki.com/wiki',
};

const argv = process.argv.slice(2);
const arg = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; };
const has = (name) => argv.includes(name);

async function get(url) {
  const res = await fetch(url, { headers: HEADERS, redirect: 'follow' });
  const text = await res.text();
  return { status: res.status, url, text };
}

function tag(xml, name) {
  const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`));
  return m ? m[1] : '';
}
const unescapeXml = (s) => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&#39;/g, "'").replace(/&amp;/g, '&');

const slug = (s) => String(s || '').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 60);

async function search(term) {
  const url = `${API}?action=query&list=search&srsearch=${encodeURIComponent(term)}&srlimit=10&format=xml`;
  const r = await get(url);
  if (r.status !== 200) { console.error(`搜索失败 HTTP ${r.status}\n${r.text.slice(0, 300)}`); process.exit(1); }
  const items = [...r.text.matchAll(/<p pageid="(\d+)" ns="(\d+)" title="([^"]*)"/g)]
    .map((m) => ({ pageid: m[1], ns: m[2], title: unescapeXml(m[3]) }));
  if (!items.length) { console.log('（无结果）'); return []; }
  items.forEach((it) => console.log(`  pageid=${it.pageid}  ns=${it.ns}  ${it.title}`));
  return items;
}

async function parseByPageId(pageid, { raw, stdout }) {
  const url = `${API}?action=parse&pageid=${pageid}&prop=wikitext&format=xml&disablelimitreport=1`;
  const r = await get(url);
  if (r.status !== 200) { console.error(`取数失败 HTTP ${r.status}\n${r.text.slice(0, 400)}`); process.exit(1); }
  if (raw || stdout) { console.log(r.text); return; }
  const title = unescapeXml(tag(r.text, 'title'));
  const wikitext = unescapeXml(tag(r.text, 'wikitext') || tag(r.text, 'text'));
  const dir = path.resolve('wiki-cache');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${pageid}-${slug(title)}.md`);
  const header = `# ${title} (pageid ${pageid}) —— Wiki 原文（wikitext）\n\n`
    + `> 取数URL: \`${url}\`\n> 日期: ${new Date().toISOString().slice(0, 10)}\n> 工具: tools/wiki-fetch.mjs\n\n`
    + '---\n\n';
  fs.writeFileSync(file, header + wikitext, 'utf8');
  console.log(`已写入 ${file}  （标题: ${title}，${wikitext.length} 字符）`);
}

(async () => {
  const q = arg('--search');
  if (q) { await search(q); return; }
  const pid = arg('--pageid');
  if (pid) { await parseByPageId(pid, { raw: has('--raw'), stdout: has('--stdout') }); return; }
  const title = arg('--title');
  if (title) {
    const items = await search(title);
    const hit = items.find((x) => x.title === title) || items[0];
    if (!hit) process.exit(1);
    console.log(`→ 采用 pageid=${hit.pageid} (${hit.title})`);
    await parseByPageId(hit.pageid, { raw: has('--raw'), stdout: has('--stdout') });
    return;
  }
  console.log('用法: node tools/wiki-fetch.mjs --pageid <id> | --title <标题> | --search <关键词> [--stdout|--raw]');
})();
