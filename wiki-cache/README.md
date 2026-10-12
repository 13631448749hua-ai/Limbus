# wiki-cache —— 灰机 Wiki 原文缓存

> 目的：把"取到的 Wiki 原文"落盘，供后续代理/会话直接读文件，不必再联网。
> 铁律：**以原文为准，禁止模型记忆代偿；取不到就登记，不猜。**

---

## ★ 取数通道可用性（2026-09-13 实测，重要更正）

| 通道 | 结果 |
|---|---|
| `WebFetch` → `api.php?action=expandtemplates...&format=xml` | ✅ **可用** |
| `WebFetch` → `api.php?action=parse&pageid=...&prop=wikitext&format=xml` | ✅ **可用** |
| `WebFetch` → `api.php?action=query&list=allpages...` | ✅ 可用 |
| `WebFetch` → `index.php?title=Data:Personalitypassives.json&action=raw` | ⚠ 可用但**会被头尾截断**（约 326KB，中段丢失）→ 不能用于"确认某 id 不存在" |
| `workbuddy_sites_deploy` | ❌ 只能部署**自己工作区**的项目，**不能**访问任意网页 |
| `browser_page` / `browser_inspect` 等浏览器工具 | ❌ 本会话未注入 |

**更正交接文档的结论**：`AGENT_HANDOFF.md` §4 写的"灰机对 `web_fetch`/`web_source` 一律 403"，
对**页面路由**成立，但 **`api.php` 这条 API 通道在 WorkBuddy 环境下是可用的** ——
本轮已成功取到 1091301 被动原文与 76458 整页 wikitext。
（鉴权差异未深究；结论是"能取到就用"，取不到再登记。）

---

## 取数语法（照抄）

```
# ① 模板/SMongo 取数（推荐，体积最小）
https://limbuscompany.huijiwiki.com/api.php?action=expandtemplates&prop=wikitext&format=xml&text=<urlencoded>
   其中 text = {{ask|query=_id@Data:Personalitypassives.json;id::1091301|mainlabel=-|?name=n|?desc1=d1|limit=3}}

# ② 页面原文
https://limbuscompany.huijiwiki.com/api.php?action=parse&pageid=<ID>&prop=wikitext&format=xml&disablelimitreport=1

# ③ 命名空间清单（查有没有备用数据表）
https://limbuscompany.huijiwiki.com/api.php?action=query&list=allpages&apnamespace=3500&apprefix=Personality&format=xml&aplimit=50
```

**要点**
- 用 `format=xml`（**不是 json**）：中文不被转义、体积约小 6 倍。不要用 `prop=text`（多 49KB 导航壳）。
- `Data:Personalitypassives.json` **没有 schema** → 必须走**方法 2**：**不带 `table=`**，只用
  `_id@Data:<页名>;<字段>::<值>` 过滤。带 `table=` 会报 `Lua错误 模块:Query 第26行`。
- 该表上 **`@` 正则不可用**（返回占位空行）；**`>`/`<` 比较运算符也不可用**
  （实测 `id::>1061599` 返回一堆异想体名字 + 26 行空行，完全是垃圾数据）。
  → **只能做精确 `::` 匹配**。
- 常用 pageid：48431 浮士德黑兽-卯魁首 / 44770 良秀黑兽-卯 / 44769 奥提斯黑兽-卯 /
  76458 鸿璐Cinq协会东部3科 / 53757 罗佳泪锋之剑 / 53414 默尔索拇指东部指挥官IIII /
  75931 Data:Personalitypassives.json / 56103 通用增益 / 56104 通用减益 /
  45064 咒杀【迅捷】/ 48807 咒杀【破】/ 351 Data:Buff.tabx

---

## 本目录内容

| 文件 | 内容 |
|---|---|
| `passives-1091301.xml` | 罗佳「正义之魔法少女/绝望骑士」被动原文（ask 返回） |
| `NOT-FOUND-10616xx.md` | 鸿璐三条被动**取不到的完整证据链**（勿重复踩坑） |
| `../wiki-queue.json` | 仍需原文、当前取不到的条目排队（交给有浏览器的代理） |
