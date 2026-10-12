# 《技能与拼点》规则页 —— counter 技能「修正值」归属的 Wiki 依据（N04）

> 取数URL: `https://limbuscompany.huijiwiki.com/api.php?action=parse&page=技能与拼点&prop=wikitext&format=xml&disablelimitreport=1`
> 日期: 2026-09-13。以下为逐字原文（编号为本文件自加）。

## 决定性句子

**①（守备技能四类的等级差归属）**
> {{怠惰|防御}}、{{ZAYIN|闪避}}、{{傲慢|强化防御}}类型守备技能的最终点数会受到双方技能**防攻等级差值**的修正补点，而{{ALEPH|反击}}和{{色欲|强化反击}}类型守备技能的最终点数则**使用双方攻击等级差值**进行修正补点。

**②（反击·回击）**
> 反击技能在进行回击时，其最终威力使用双方的**攻击等级差值**进行修正补点。

**③（强化反击·拼点）**
> 强化反击技能在进行拼点时，拼点威力也使用双方**攻击等级差值**进行修正补点。

## 由此得出的结论（N04 的答案）

- **counter（反击/强化反击）技能的「修正值」属于【攻击等级】** —— 引擎里放 `offenseOffset` 是**正确方向**。
- 但引擎在**防御方拼点**时（`rollSkill(isDef=true)`）用 `skillDefense(unit, skill)`（防御等级+`defenseOffset`）算等级差
  ⇒ counter 的修正值**实际未参与**，与 ①②③ 不符。
- **修法**：等级差的取值按"正在拼点的技能类型"分流 ——
  counter → `skillOffense(unit, skill)`（攻击等级 对 攻击等级）；
  guard/evade → `skillDefense(unit, skill)`（防御等级 对 攻击等级，即"防攻等级差值"）。
  进攻方一侧同理：对方用 counter 拼点时，对方的等级也应取其攻击等级。

## 顺带发现的相邻规则（登记，未在本轮实现）

**④（强化反击·攻击阶段不用等级差）**
> 强化反击技能在进行攻击时，最终威力**不使用**双方攻击等级差值进行修正补点。

⇒ 引擎 `applyDamage` 的 `levelBonus` 对所有技能统一计算 ⇒ 强化反击（本项目全部 counter 都是 `subtype:'enhanced'`）
在**拼点胜利后的攻击**里不应再吃等级差加成。属独立改动（影响 5 个 counter 的伤害），已登记 `AGENT_HANDOFF §3.2b`。

**⑤（守备技能覆盖防御等级）**
> 单位在使用守备技能后，本回合内自身的防御等级将被守备技能的防御等级覆盖。

⇒ 引擎 `_turnDefenseSkill` / `defSkillOf()` 已实现 ✓。
