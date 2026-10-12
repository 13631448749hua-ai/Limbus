# 鸿璐 Cinq协会东部3科 (pageid 76458) —— 2026-09-13 机制层比对结论
> 取数URL: api.php?action=parse&pageid=76458&prop=wikitext&format=xml&disablelimitreport=1&section=0
> 状态映射: Breath→poise(呼吸法) / Combustion→burn(燃烧) / DianxueHongLu→point_hl(点穴,自定义) / DefenseDown→defense_down
## 比对结论: 4 技能 4阶机制 **全部已实现，零缺口**
- 发劲: 速度差≥2→硬币+1 / Breath+Combustion和每6级→拼点威力+1(最多2) / 目标未带点穴→拼点+1 /
  +3层Breath / 币1 +1级Combustion / 点穴≥3→重复使用 / 重复使用-命中 +1级 ✓
- 翠炎掌: 每2点→硬币+1(2) / 和≥6→最终威力+1 / 拼点胜利 +3级Breath+额外=目标点穴层数 /
  币1 +2层Breath+2级Combustion / 币2 1层Combustion+点穴≥2→重投 / 重投-命中 施加=点穴层数的防御降低(每回合1) ✓
- 到最后一招为止: 速度差≥2 / 和≥6→硬币+1 / 拼点胜利 +5级Breath+额外 / 币1·2 +2级Combustion /
  币3 暴击伤害+(和)%(30) / 命中1层Combustion / 暴击命中 2层防御降低(每回合2) / 点穴≥1→重投 /
  重投-命中 (burn强度×2)%暴怒伤害(40) ✓
- 身轻如云: 速度差≥2→硬币+1 / **战斗开始 +3层Breath(每回合1)** → ✅ **已改为技能级 `turn_start`**（轮 71；原先挂 `on_use_before`，是"引擎技能级事件不被求值"时期的绕行，会造成"该回合不点这个技能就拿不到"）
  修正值+2 → defenseOffset=2 ✓（守备技能修正值走防御等级）
- 被动 1061601/1061602/1061621: Wiki 数据页无行 → effects:[]（wiki-queue.json 已登记，不猜）
