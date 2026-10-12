# 鸿璐三条被动 (1061601 / 1061602 / 1061621) —— 取不到的完整证据链

> 结论：**Wiki 侧数据缺失，不是引擎问题。** 在 Wiki 补上数据之前**没有可信来源**，
> 因此引擎里鸿璐那条 `东5协会的呼吸法` 被动保持 `effects = []`，**不猜数值**。

## 这是"未取到"，不是"没找到正确的取法"

人格页 `鸿璐Cinq协会东部3科`（pageid **76458**）的原始 wikitext 里**确实引用**了这三个 id：

```
===被动===
{{人格被动链接|1061602}}
{{人格被动链接|1061601}}
{{人格被动链接|1061621}}
```

而 `Data:Personalitypassives.json`（pageid 75931）**没有对应行**。

## 已验证的取数尝试（全部为 2026-09-13 本轮或前轮实测）

| # | 试法 | 结果 |
|---|---|---|
| 1 | `id::1061601` 精确匹配 | **空结果**（`<wikitext/>` 自闭合，无数据行） |
| 2 | `id::1061621` 精确匹配 | **空结果** |
| 3 | （前轮）`id::1061602` 精确匹配 | **空结果** |
| 4 | （前轮）`id@10616` 正则 | 该表**正则路径根本不回填数据**（用已知存在的 `1111201` 去测同样只回空行）→ 无效 |
| 5 | （前轮）`sinner::鸿璐` / `picture::Cinq协会东部3科` | 0 行 —— 这两个字段**不在** `module:Query/data` 的 schema 里，既不能输出也不能筛选 |
| 6 | （前轮）`name::东5协会的呼吸法` | 0 行 —— 同样不在 schema 里 |
| 7 | `action=raw` 取整个 JSON 再搜 `10616` | ⚠ **不可用作证据**：326KB 被头尾截断（可见尾部是 `1080821`），中段丢失 → 搜索"没找到"不代表不存在 |
| 8 | `list=allpages&apnamespace=3500&apprefix=Personality` | 只有 `Data:Personalitypassives.json` 与其 `/doc` → **不存在第二张备用被动数据表** |
| 9 | `id::>1061599` 比较运算符切片 | **该表比较运算符不可用**：返回 26 行空行 + 一堆异想体名字（8044/8560/…），是垃圾数据 |

**对照组（证明查询方法本身没写错）**：同一写法下
- `id::1091301` → ✅ 取到「正义之魔法少女/绝望骑士」全文
- `id::1111201` → ✅ 取到奥提斯「黑兽化[卯]」全文（前轮）

## 判定

- 该人格（Cinq协会东部3科）属于较新内容，**数据页未同步**。
- 三条被动 id 出现在人格页模板里，但**数据页无行** → 属于 Wiki 侧缺失。
- **不做任何数值猜测**；引擎保持 `effects: []`。

## 复核条件

若 `Data:Personalitypassives.json` 后续同步，**一条命令即可重取**：

```
https://limbuscompany.huijiwiki.com/api.php?action=expandtemplates&prop=wikitext&format=xml&text=
%7B%7Bask%7Cquery%3D_id%40Data%3APersonalitypassives.json%3Bid%3A%3A1061601%7Cmainlabel%3D-%7C%3Fname%3Dn%7C%3Fwhere%3Dw%7C%3Ftrigger%3Dt%7C%3Faff1%3Da%7C%3Fnum1%3Dk%7C%3Flevel1%3Dl1%7C%3Fdesc1%3Dd1%7C%3Flevel2%3Dl2%7C%3Fdesc2%3Dd2%7Climit%3D3%7D%7D
```
（把 `1061601` 依次换成 `1061602` / `1061621`）
