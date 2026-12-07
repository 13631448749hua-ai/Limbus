/**
 * js/units_yukari.js - 追加人格: 魔女岛的魔女 橘雪莉 (满级满同步)
 *
 * 数值读法 (按作者确认):
 *   卡片旁的白色大数字 = 基础威力
 *   +N / -N 徽章      = 硬币威力 (减算技能为负, 引擎内以正值存储、按减算处理)
 *   名称前的硬币图标数 = 硬币数量
 *   技能下方的罗马数字 = 硬币编号 (I / II / III)
 *   ⚔N                = 攻击等级修正
 *
 * 注: "一定是汉娜干的"(指定友方联动) 按用户要求暂不实现。
 */
(function () {
    const FIX = (v) => ({ value_base: v, value_mode: 'fixed' });
    const GAIN = (sid, pot, cnt) => ({ status_id: sid, potency_base: pot || 0, potency_mode: 'fixed', count_base: cnt || 0, count_mode: 'fixed' });
    const GAIN_EXPR_CNT = (sid, formula) => ({ status_id: sid, potency_mode: 'fixed', count_mode: 'expression', count_formula: formula });
    const CNT = (sid, per, max) => ({ value_mode: 'status_count', value_target: 'self', value_status_id: sid, value_per_stack: per, value_max_limit: max });
    const POT = (sid, per, max) => ({ value_mode: 'status_potency', value_target: 'self', value_status_id: sid, value_per_stack: per, value_max_limit: max });
    const SELF_CNT_COND = (sid, op, v) => ({ type: 'status_count', target: 'self', status_id: sid, op: op, value: v });
    const SELF_POT_COND = (sid, op, v) => ({ type: 'status_potency', target: 'self', status_id: sid, op: op, value: v });
    const BLEED_POT = (v) => ({ status_id: 'bleed', potency_base: v, potency_mode: 'fixed', count_mode: 'fixed' });
    const STAGGER_TARGET = (v) => ({ target: 'target', value_base: v, value_mode: 'fixed' });
    const FIXED = (v) => ({ value_base: v, value_mode: 'fixed' });
    const NONE = { type: 'none' };
    const WITCH_CHARGE_FIELD = 'min(floor(self.status.witch_factor.count/15),5)';

    const unit = {
        name: "魔女岛的魔女 橘雪莉",
        // ★ 2026-12-06 自制素材：从用户提供的「橘雪莉替换中指辛」Unity AssetBundle 解包得到
        //   源 11012_normal(1920×1080) → 512×288 webp，与官方 portrait 同规格；
        //   源 idle(224×486) 站姿 Q 版 → 原尺寸 PNG。原 bundle 未改动，只取这两张。
        //   该预设 officialId=null，走自定义素材而非官方映射；unit.avatar 仍可覆盖二者。
        portrait: "assets/mod/orangesherry/portrait.webp",
        chibi: "assets/mod/orangesherry/chibi.png",
        type: "HUMAN",
        level: 60,
        // ★★★ 监工修复(mod README 权威原文·2026-09-14 轮 93) ★★★
        //   README「基础面板」: 基础体力 **87** / 成长系数 **3.2** / 防御补正 **+4** / 速度 **4～7**
        //   原实现为 68 / 2.5 / 0 / 3~7 ⇒ 三处偏低、速度下限偏低。
        //   引擎口径（`core_logic.js:1723/1737`）:
        //     `_newMaxHp = baseHp + hpGrowth × level`、`baseDefense = level + defenseVar`
        //   ⇒ 60 级时 hp 由 68+2.5×60=**218** 更正为 87+3.2×60=**279**；防御等级由 60 → 64。
        baseHp: 87,
        hpGrowth: 3.2,
        offenseOffset: 0,
        defenseVar: 4,
        speedMinBase: 4,
        speedMaxBase: 7,
        // ⚠ 待确认: README 写「混乱阈值：30%」而引擎用**绝对值**字符串（当前 "98, 55"）。
        //   两者口径不同，且"30%"应换算成哪几档不明 ⇒ 按"不猜"保持原值并登记（见 mod-cache §五）。
        staggerThresholds: "98, 55",
        resistances: { slash: 1.0, pierce: 1.0, blunt: 1.0 },
        // 魔女化状态下使用减算硬币技能作为基础技能, 否则使用加算硬币技能
        baseSkillGroups: { default: [0, 1, 2, 3], witch: [4, 5, 6, 7] },
        skills: [
            // ============ 技能1 捏碎苹果 | 基础3 · 硬币+4 · 2硬币 · 攻+4 ============
            {
                name: "捏碎苹果", type: "attack", dmgType: "blunt", affinity: "sloth",
                basePower: 3, coinPower: 4, coinCount: 2, attackWeight: 1, offenseOffset: 4,
                effects: [
                    { trigger: 'on_use', action: 'mod_base_power', params: CNT('witch_factor', 20, 2), condition: NONE },
                    { trigger: 'on_use', action: 'mod_coin_power', params: POT('power_fist', 1, 2), condition: NONE },
                    { trigger: 'on_use', action: 'gain_status', params: GAIN('power_fist', 0, 8), condition: NONE }
                ],
                coins: [
                    { coinType: 'plus', coinPower: 4, effects: [
                        { trigger: 'on_hit', action: 'apply_status', params: BLEED_POT(1), condition: NONE }
                    ]},
                    { coinType: 'plus', coinPower: 4, effects: [
                        { trigger: 'on_hit', action: 'apply_status', params: { status_id: 'paralyze', count_base: 1, count_mode: 'fixed', potency_mode: 'fixed' }, condition: NONE },
                        { trigger: 'on_hit', action: 'apply_status_next_turn', params: { status_id: 'paralyze', count_base: 1, count_mode: 'fixed', potency_mode: 'fixed', per_turn_max: 1 }, condition: NONE }
                    ]}
                ],
                passives: []
            },
            // ============ 技能2 至少也请叫我"小仙子"嘛 | 基础4 · 硬币+4 · 3硬币 · 攻+4 ============
            {
                name: "至少也请叫我“小仙子”嘛", type: "attack", dmgType: "pierce", affinity: "gloom",
                basePower: 4, coinPower: 4, coinCount: 3, attackWeight: 1, offenseOffset: 4,
                effects: [
                    { trigger: 'on_use', action: 'mod_base_power', params: CNT('witch_factor', 20, 2), condition: NONE },
                    { trigger: 'on_use', action: 'mod_coin_power', params: POT('power_fist', 1, 2), condition: NONE },
                    { trigger: 'on_use', action: 'gain_status', params: GAIN('power_fist', 0, 7), condition: NONE }
                ],
                coins: [
                    { coinType: 'plus', coinPower: 4, effects: [
                        { trigger: 'on_hit', action: 'gain_status', params: GAIN('power_fist', 0, 5), condition: NONE }
                    ]},
                    { coinType: 'plus', coinPower: 4, effects: [
                        { trigger: 'on_hit', action: 'apply_status', params: BLEED_POT(2), condition: NONE }
                    ]},
                    { coinType: 'plus', coinPower: 4, effects: [
                        { trigger: 'on_hit', action: 'apply_status', params: { status_id: 'fragile', potency_base: 1, potency_mode: 'fixed', count_mode: 'fixed' }, condition: NONE },
                        { trigger: 'on_hit', action: 'apply_status_next_turn', params: { status_id: 'fragile', potency_base: 1, potency_mode: 'fixed', count_mode: 'fixed', per_turn_max: 1 }, condition: NONE }
                    ]}
                ],
                passives: []
            },
            // ============ 技能3 A！A！O！ | 基础4 · 硬币+5 · 3硬币(全不可摧毁) · 攻+5 ============
            {
                name: "A！A！O！", type: "attack", dmgType: "pierce", affinity: "wrath",
                basePower: 4, coinPower: 5, coinCount: 3, attackWeight: 1, offenseOffset: 5,
                effects: [
                    { trigger: 'on_use', action: 'mod_base_power', params: CNT('witch_factor', 15, 3), condition: NONE },
                    { trigger: 'on_use', action: 'consume_status', params: { status_id: 'power_fist', count_base: 10, count_mode: 'fixed', max_consume: 10, allow_partial: 1 }, condition: NONE },
                    // ★ 轮 93 逐条核对（mod README 权威原文）:「消耗至多10层[力]；每消耗5层，使本技能基础威力+1（最多+2）」
                    //   `value_max_limit` 在引擎里限的是**最终值**（`calculateDynamicValue` 的 `scale()`:
                    //   `floor(raw/per_stack)*multiplier` 后 `min(v, max_limit)`）⇒
                    //   floor(10/5)*1 = 2，`max_limit: 2` = 最多 +2 ⇒ **本行正确，无需改动**。
                    { trigger: 'on_use', action: 'mod_base_power', params: { value_mode: 'consumed_amount', value_per_stack: 5, value_multiplier: 1, value_max_limit: 2 }, condition: NONE },
                    { trigger: 'on_use', action: 'mod_coin_power', params: POT('power_fist', 1, 3), condition: NONE },
                    { trigger: 'on_use', action: 'make_all_coins_indestructible', params: {}, condition: NONE }
                ],
                coins: [
                    { coinType: 'plus', coinPower: 5, isIndestructible: true, effects: [
                        { trigger: 'on_hit', action: 'apply_status', params: BLEED_POT(2), condition: NONE }
                    ]},
                    { coinType: 'plus', coinPower: 5, isIndestructible: true, effects: [
                        { trigger: 'on_hit', action: 'raise_stagger_threshold', params: STAGGER_TARGET(10), condition: NONE }
                    ]},
                    { coinType: 'plus', coinPower: 5, isIndestructible: true, effects: [
                        { trigger: 'on_coin_toss', action: 'consume_status', params: { status_id: 'power_fist', count_base: 10, count_mode: 'fixed', max_consume: 10, allow_partial: 1 }, condition: NONE },
                        { trigger: 'on_coin_toss', action: 'mod_final_power', params: { value_mode: 'consumed_amount', value_per_stack: 1, value_multiplier: 0.5 }, condition: NONE },
                        // ★★★ 监工实施(mod-橘雪莉 §四·②·2026-09-14): 原文「删除百分比增伤；
                        //   追加 (5 + 本技能总消耗力层数) 点固定伤害，最多 25」
                        //   ⇒ 原 `mod_coin_dmg`(skill_consumed ×2.5, 上限50 百分比) 已删除, 改为固定伤害。
                        //   `context` 在 expression 作用域内(见 calculateDynamicValue 的 env), 且
                        //   consume_status 会在**硬币级**写入 context.skillConsumedBy，故无需改引擎。
                        { trigger: 'on_hit', action: 'fixed_damage', params: { value_mode: 'expression', value_formula: 'min(5 + (context.skillConsumedBy && context.skillConsumedBy.power_fist || 0), 25)' }, condition: NONE },
                        { trigger: 'on_hit', action: 'fixed_damage', params: FIXED(20), condition: NONE }
                    ]}
                ],
                passives: []
            },
            // ============ 技能4 也就是力气大一点嘛 | 基础5 · 硬币+3 · 3硬币 · 攻+5 ============
            {
                name: "也就是力气大一点嘛", type: "attack", dmgType: "slash", affinity: "sloth",
                basePower: 5, coinPower: 3, coinCount: 3, attackWeight: 1, offenseOffset: 5,
                replaceSkill: "A！A！O！", replacePerTurnMax: 1,
                // ★ 监工按 mod 最终平衡(2026-09-14): 「反击转S3: 原版 充能强度达到5 → 最终 **强度≥5 且 层数≥10**」
                //   力=特殊充能(potency=充能强度, count=充能层数)
                replaceCondition: { type: 'all', conds: [SELF_POT_COND('power_fist', '>=', 5), SELF_CNT_COND('power_fist', '>=', 10)] },
                effects: [
                    { trigger: 'on_use_before', action: 'gain_status', params: GAIN_EXPR_CNT('charge_field', WITCH_CHARGE_FIELD), condition: NONE, per_turn_max: 1 },
                    { trigger: 'on_use', action: 'take_damage', params: { value_mode: 'expression', value_formula: '(10 - self.status.power_fist.count) * self.max_hp / 100' }, condition: { type: 'all', conds: [SELF_CNT_COND('power_fist', '<', 10), SELF_POT_COND('power_fist', '<', 5)] }, per_turn_max: 1 },
                    { trigger: 'on_use', action: 'set_status_count', params: { status_id: 'power_fist', target: 'self', count_base: 10, count_mode: 'fixed' }, condition: { type: 'all', conds: [SELF_CNT_COND('power_fist', '<', 10), SELF_POT_COND('power_fist', '<', 5)] }, per_turn_max: 1 },
                    { trigger: 'on_use', action: 'consume_status', params: { status_id: 'power_fist', count_base: 10, count_mode: 'fixed' }, condition: NONE },
                    { trigger: 'on_use', action: 'mod_coin_power', params: { value_mode: 'consumed_amount', value_per_stack: 10, value_multiplier: 1, value_max_limit: 1 }, condition: NONE },
                    { trigger: 'on_use', action: 'mod_base_power', params: POT('power_fist', 1, 3), condition: NONE }
                ],
                coins: [
                    { coinType: 'plus', coinPower: 3, effects: [
                        { trigger: 'on_hit', action: 'apply_status', params: BLEED_POT(2), condition: NONE }
                    ]},
                    { coinType: 'plus', coinPower: 3, effects: [
                        { trigger: 'on_hit', action: 'raise_stagger_threshold', params: { target: 'self', value_mode: 'expression', value_formula: 'self.max_hp * 0.04' }, condition: NONE }
                    ]},
                    { coinType: 'plus', coinPower: 3, effects: [
                        { trigger: 'on_hit', action: 'fixed_damage', params: FIXED(10), condition: NONE }
                    ]}
                ],
                passives: []
            },
            // ============ 技能5 痛苦是没有意义的 | 基础10 · 硬币-4 · 2硬币 · 攻+5 · 减算 ============
            {
                name: "痛苦是没有意义的", type: "attack", dmgType: "blunt", affinity: "sloth",
                basePower: 10, coinPower: 4, coinCount: 2, attackWeight: 1, offenseOffset: 5,
                coinTypeDefault: 'minus',
                indiscriminateCondition: SELF_CNT_COND('witch_yukari', '>=', 90),
                effects: [
                    { trigger: 'on_use', action: 'mod_final_power', params: CNT('witch_factor', 20, 3), condition: NONE },
                    { trigger: 'on_use', action: 'mod_base_power', params: POT('power_fist_g', 1, 5), condition: NONE },
                    { trigger: 'on_use', action: 'gain_status', params: GAIN('power_fist_g', 0, 8), condition: NONE },
                    { trigger: 'on_use', action: 'gain_status', params: GAIN('paralyze', 0, 3), condition: NONE }
                ],
                coins: [
                    { coinType: 'minus', coinPower: 4, effects: [
                        { trigger: 'on_hit', action: 'apply_status', params: BLEED_POT(2), condition: NONE }
                    ]},
                    { coinType: 'minus', coinPower: 4, effects: [
                        { trigger: 'on_hit', action: 'gain_status_next_turn', params: { status_id: 'paralyze', count_base: 3, count_mode: 'fixed', potency_mode: 'fixed' }, condition: NONE }
                    ]}
                ],
                passives: []
            },
            // ============ 技能6 悲伤是这样表达的吧 | 基础16 · 硬币-4 · 3硬币 · 攻+5 · 减算 ============
            {
                name: "悲伤是这样表达的吧", type: "attack", dmgType: "slash", affinity: "gloom",
                basePower: 16, coinPower: 4, coinCount: 3, attackWeight: 1, offenseOffset: 5,
                coinTypeDefault: 'minus',
                indiscriminateCondition: SELF_CNT_COND('witch_yukari', '>=', 90),
                effects: [
                    { trigger: 'on_use', action: 'mod_final_power', params: CNT('witch_factor', 20, 3), condition: NONE },
                    { trigger: 'on_use', action: 'mod_base_power', params: POT('power_fist_g', 1, 6), condition: NONE },
                    { trigger: 'on_use', action: 'gain_status', params: GAIN('power_fist_g', 0, 7), condition: NONE },
                    { trigger: 'on_use', action: 'lose_sp', params: FIX(5), condition: NONE }
                ],
                coins: [
                    { coinType: 'minus', coinPower: 4, effects: [
                        { trigger: 'on_hit', action: 'gain_status', params: GAIN('power_fist_g', 0, 5), condition: NONE }
                    ]},
                    { coinType: 'minus', coinPower: 4, effects: [
                        { trigger: 'on_hit', action: 'apply_status', params: BLEED_POT(4), condition: NONE }
                    ]},
                    { coinType: 'minus', coinPower: 4, effects: [
                        { trigger: 'on_hit', action: 'gain_status', params: GAIN('sinking', 10, 0), condition: SELF_POT_COND('sinking', '<', 10) },
                        { trigger: 'on_hit', action: 'gain_status', params: GAIN('sinking', 0, 1), condition: SELF_POT_COND('sinking', '>=', 10) }
                    ]}
                ],
                passives: []
            },
            // ============ 技能7 我果然是个怪物 | 基础20 · 硬币-8 · 3硬币(全不可摧毁) · 攻+5 · 减算 ============
            {
                name: "我果然是个怪物", type: "attack", dmgType: "pierce", affinity: "wrath",
                basePower: 20, coinPower: 8, coinCount: 3, attackWeight: 1, offenseOffset: 5,
                coinTypeDefault: 'minus',
                indiscriminateCondition: SELF_CNT_COND('witch_yukari', '>=', 90),
                effects: [
                    { trigger: 'on_use', action: 'make_all_coins_severed', params: {}, condition: { type: 'all', conds: [SELF_CNT_COND('power_fist_g', '>=', 15), SELF_POT_COND('power_fist_g', '>=', 10)] }, per_battle_max: 1, per_battle_key: 'yukari_severed' },
                    { trigger: 'on_use', action: 'mod_final_power', params: CNT('witch_factor', 20, 4), condition: NONE },
                    { trigger: 'on_use', action: 'consume_status', params: { status_id: 'power_fist_g', count_base: 10, count_mode: 'fixed', max_consume: 10, allow_partial: 1 }, condition: NONE },
                    { trigger: 'on_use', action: 'mod_base_power', params: { value_mode: 'consumed_amount', value_per_stack: 5, value_multiplier: 1, value_max_limit: 2 }, condition: NONE },
                    { trigger: 'on_use', action: 'mod_base_power', params: POT('power_fist_g', 1, 10), condition: NONE },
                    { trigger: 'on_use', action: 'lose_sp', params: FIX(7), condition: NONE }
                ],
                coins: [
                    { coinType: 'minus', coinPower: 8, isIndestructible: true, effects: [
                        { trigger: 'on_hit', action: 'apply_status', params: BLEED_POT(4), condition: NONE }
                    ]},
                    { coinType: 'minus', coinPower: 8, isIndestructible: true, effects: [
                        { trigger: 'on_hit', action: 'raise_stagger_threshold', params: STAGGER_TARGET(20), condition: NONE }
                    ]},
                    { coinType: 'minus', coinPower: 8, isIndestructible: true, effects: [
                        { trigger: 'on_coin_toss', action: 'consume_status', params: { status_id: 'power_fist_g', count_base: 10, count_mode: 'fixed', max_consume: 10, allow_partial: 1 }, condition: NONE },
                        { trigger: 'on_coin_toss', action: 'mod_final_power', params: { value_mode: 'consumed_amount', value_per_stack: 1, value_multiplier: 1 }, condition: NONE },
                        // ★★★ 监工修复(mod README 权威原文·2026-09-14 轮 93) ★★★
                        //   README:「【硬币开始时】消耗至多10层[怪力]，使最终威力+（消耗的[怪力]层数）；
                        //           【命中时】追加（**5+本技能总共消耗的[怪力]层数**）点固定伤害（**最多25点**）」
                        //   原实现: `mod_coin_dmg {skill_consumed ×5, 上限100}`（百分比增伤，上限 +100%）
                        //           + `fixed_damage 30`（定值）
                        //   ⇒ 两处均与原文不符（百分比版应删除；固定伤害应为动态 `min(5+总消耗, 25)`）。
                        //   与**常态 S3（A！A！O！）同款口径** —— README 的 release 说明表亦明确:
                        //     「魔女S3末币: 原版 消耗怪力使本币伤害最高+100%、追加30固定伤害 →
                        //       最终调整 **删除百分比增伤；追加(5+本技能总消耗力层数)点固定伤害，最多25点**」
                        //   注意 README 该行写"总消耗**力**层数"，而同页技能条目写"总消耗的[怪力]层数"
                        //   ⇒ 以技能条目为准走 `power_fist_g`（魔女 S3 消耗的就是怪力）。
                        { trigger: 'on_hit', action: 'fixed_damage', params: { value_mode: 'expression', value_formula: 'min(5 + (context.skillConsumedBy && context.skillConsumedBy.power_fist_g || 0), 25)' }, condition: NONE }
                    ]}
                ],
                passives: []
            },
            // ============ 技能8 我讨厌我自己 | 基础12 · 硬币-4 · 3硬币 · 攻+5 · 减算 ============
            {
                name: "我讨厌我自己", type: "attack", dmgType: "slash", affinity: "gloom",
                basePower: 12, coinPower: 4, coinCount: 3, attackWeight: 1, offenseOffset: 5,
                coinTypeDefault: 'minus',
                replaceSkill: "我果然是个怪物", replacePerTurnMax: 1,
                // ★ 监工按 mod 最终平衡(2026-09-14): 魔女S3 转换同样要求 **强度≥5 且 层数≥10**(怪力)
                replaceCondition: { type: 'all', conds: [SELF_POT_COND('power_fist_g', '>=', 5), SELF_CNT_COND('power_fist_g', '>=', 10)] },
                effects: [
                    { trigger: 'on_use_before', action: 'gain_status', params: GAIN_EXPR_CNT('charge_field', WITCH_CHARGE_FIELD), condition: NONE, per_turn_max: 1 },
                    { trigger: 'on_use', action: 'take_damage', params: { value_mode: 'expression', value_formula: '(10 - self.status.power_fist_g.count) * self.max_hp / 100', min_hp: 1 }, condition: { type: 'all', conds: [SELF_CNT_COND('power_fist_g', '<', 10), SELF_POT_COND('power_fist_g', '<', 5)] }, per_turn_max: 1 },
                    { trigger: 'on_use', action: 'set_status_count', params: { status_id: 'power_fist_g', target: 'self', count_base: 10, count_mode: 'fixed' }, condition: { type: 'all', conds: [SELF_CNT_COND('power_fist_g', '<', 10), SELF_POT_COND('power_fist_g', '<', 5)] }, per_turn_max: 1 },
                    { trigger: 'on_use', action: 'consume_status', params: { status_id: 'power_fist_g', count_base: 10, count_mode: 'fixed' }, condition: NONE },
                    // ★★★ 监工修复(mod README 权威原文·2026-09-14 轮 93 ★★★
                    //   README:「【使用时】消耗10层[怪力]，使本技能**基础威力+3**」
                    //   原实现: `{value_mode:'consumed_amount', value_per_stack:10, value_multiplier:3}`（无上限）
                    //   —— 引擎口径 = floor(消耗/10)×3。消耗恰为 10（技能级固定消耗 10 层）⇒ floor(10/10)*3 = 3
                    //   故 `multiplier:3` 本身是对的；但**缺 `value_max_limit`**：一旦消耗被
                    //   `max_consume` 之外的通道抬高（如硬币级再消耗一次），会线性放大。
                    //   按 README「消耗10层→+3」的定值语义补 `value_max_limit: 3`，使其恒为 +3。
                    { trigger: 'on_use', action: 'mod_base_power', params: { value_mode: 'consumed_amount', value_per_stack: 10, value_multiplier: 3, value_max_limit: 3 }, condition: NONE },
                    { trigger: 'on_use', action: 'mod_base_power', params: POT('power_fist_g', 1, 5), condition: NONE },
                    { trigger: 'on_use', action: 'lose_sp', params: FIX(7), condition: NONE }
                ],
                coins: [
                    { coinType: 'minus', coinPower: 4, effects: [
                        { trigger: 'on_hit', action: 'gain_status', params: GAIN('power_fist_g', 0, 5), condition: NONE }
                    ]},
                    { coinType: 'minus', coinPower: 4, effects: [
                        { trigger: 'on_hit', action: 'apply_status', params: BLEED_POT(4), condition: NONE }
                    ]},
                    { coinType: 'minus', coinPower: 4, effects: [
                        { trigger: 'on_hit', action: 'fixed_damage', params: FIXED(20), condition: NONE }
                    ]}
                ],
                passives: []
            }
        ],
        passives: [
            // ==================== 大魔女的诅咒 ====================
            {
                name: "大魔女的诅咒",
                effects: [
                    { trigger: 'on_hit', action: 'gain_status', params: GAIN('witch_factor', 0, 3), condition: NONE },
                    { trigger: 'on_kill', action: 'gain_status', params: GAIN('witch_factor', 0, 5), condition: NONE },
                    { trigger: 'on_sp_decrease', action: 'gain_status', params: GAIN_EXPR_CNT('witch_factor', 'context.spDelta'), condition: NONE },
                    { trigger: 'on_stagger_recover', action: 'gain_status', params: GAIN('witch_factor', 0, 10), condition: NONE },
                    // 回合开始: 满足任一条件 → 获得[魔女化-橘雪莉] (每场战斗最多一次, 三条件共享计数)
                    { trigger: 'turn_start', action: 'gain_status', params: GAIN('witch_yukari', 0, 1), condition: { type: 'stat', target: 'self', stat: 'sp', op: '<=', value: -35 }, per_battle_max: 1, per_battle_key: 'witch_transform' },
                    { trigger: 'turn_start', action: 'gain_status', params: GAIN('witch_yukari', 0, 1), condition: SELF_CNT_COND('witch_factor', '>=', 100), per_battle_max: 1, per_battle_key: 'witch_transform' },
                    { trigger: 'on_stagger', action: 'gain_status', params: GAIN('witch_yukari', 0, 1), condition: NONE, per_battle_max: 1, per_battle_key: 'witch_transform' },
                    // 首次获得[魔女化-橘雪莉]时
                    { trigger: 'on_status_gain', action: 'set_sp', params: { value_base: -20, value_mode: 'fixed', kind: 'forced' }, condition: { type: 'all', conds: [{ type: 'gained_status', status_id: 'witch_yukari', op: '==', value: 1 }, { type: 'stat', target: 'self', stat: 'sp', op: '>', value: -20 }] }, per_battle_max: 1, per_battle_key: 'witch_first' },
                    { trigger: 'on_status_gain', action: 'clear_stagger', params: {}, condition: { type: 'gained_status', status_id: 'witch_yukari', op: '==', value: 1 }, per_battle_max: 1, per_battle_key: 'witch_first_clear' },
                    { trigger: 'on_status_gain', action: 'convert_status', params: { status_id: 'power_fist', to_id: 'power_fist_g', mode: 1 }, condition: { type: 'gained_status', status_id: 'witch_yukari', op: '==', value: 1 }, per_battle_max: 1, per_battle_key: 'witch_first_conv' }
                ]
            },
            // ==================== 怪力魔法 ====================
            {
                name: "怪力魔法",
                effects: [
                    { trigger: 'turn_start', action: 'gain_status', params: GAIN('clash_power_up', 1, 0), condition: { type: 'any', conds: [SELF_CNT_COND('power_fist', '>', 0), SELF_CNT_COND('power_fist_g', '>', 0)] } },
                    { trigger: 'on_status_gain', action: 'redirect_status_gain', params: { from: 'charge', normal_id: 'power_fist', witch_id: 'power_fist_g' }, condition: NONE },
                    { trigger: 'on_consume', action: 'potency_per_consumed', params: { threshold: 10, potency: 1, status_ids: 'power_fist,power_fist_g' }, condition: NONE },
                    { trigger: 'on_use', action: 'gain_status', params: GAIN('charge', 0, 1), condition: NONE },
                    // ★ 轮 93 逐条核对（mod README 权威原文）:「每有1级本效果强度，造成的伤害+4%（最多40%）」
                    //   —— 该条已由 `power_fist_g.powerFromPotency {mult:4, cap:40}` 承接（见状态表）
                    // ★★★ 监工修复(mod-橘雪莉 §四·①·2026-09-14): 原文
                    //   「自身的基础攻击技能与守备技能**命中时**，追加**(当前技能威力/2)的固定伤害**」
                    //   引擎侧已补 `coin_power` 动态来源(battle_system coinCtx + calculateDynamicValue env),
                    //   故此条可直接用 expression 表达; 限定 attack/guard 两类技能。
                    //   ⚠ 关于「每场战斗最多1次」: README 的**技能条目**未写该上限（`力`的
                    //   「强度与层数的增减同样受普通充能效果影响」是另一件事）。保持现状不加该参数，
                    //   以免引入无据限制（登记为"待确认"）。
                    { trigger: 'on_hit', action: 'fixed_damage',
                      params: { value_mode: 'expression', value_formula: 'floor(coin_power / 2)' },
                      condition: { type: 'all', conds: [
                          { type: 'any', conds: [SELF_CNT_COND('power_fist', '>', 0), SELF_CNT_COND('power_fist_g', '>', 0)] },
                          { type: 'any', conds: [
                              { type: 'skill_type', skill_type: 'attack', op: '==', value: 1 },
                              { type: 'skill_type', skill_type: 'guard', op: '==', value: 1 } ] } ] } }
                ]
            },
            // ==================== 残缺的感知 ====================
            {
                name: "残缺的感知",
                effects: [
                    { trigger: 'passive', action: 'set_unit_flag', params: { flag: 'dmgTakenMult', value_base: 0.5, value_mode: 'fixed' }, condition: NONE },
                    { trigger: 'passive', action: 'set_unit_flag', params: { flag: 'spLossMult', value_base: 0.5, value_mode: 'fixed' }, condition: SELF_CNT_COND('witch_yukari', '==', 0) },
                    { trigger: 'passive', action: 'set_unit_flag', params: { flag: 'staggerShiftMult', value_base: 0.5, value_mode: 'fixed' }, condition: SELF_CNT_COND('witch_yukari', '==', 0) },
                    { trigger: 'passive', action: 'set_unit_flag', params: { flag: 'spFloor', value_base: -40, value_mode: 'fixed' }, condition: SELF_CNT_COND('witch_yukari', '==', 0) },
                    { trigger: 'prevent_death', action: 'gain_status', params: GAIN('pain_block', 0, 2), condition: NONE, per_battle_max: 1, per_battle_key: 'pain_block_once' }
                ]
            },
            // ==================== 侦探的直觉 ====================
            // ★ 轮 93 逐条核对（mod README 权威原文）: 持有条件为 **「嫉妒×2、傲慢×2」**
            //   （早期数据注释误记为"嫉妒×2 + **忧郁**×2"，README 更正为**傲慢**(pride)）。
            //   ★ 2026-09-29 接线: sin_resource 条件类型已存在(读 battleGlobals.allySinResources，
            //     即己方队伍的罪孽资源池)，triggerEvents 的 process 也会判被动级 condition ——
            //     两个前提都成立 ⇒ 正式挂上（不再登记为遗留项）。
            //   语义:「持有 嫉妒×2、傲慢×2」= 己方罪孽资源池中 嫉妒≥2 且 傲慢≥2 时被动生效。
            {
                name: "侦探的直觉",
                effects: [
                    { trigger: 'turn_start', action: 'apply_status_fastest_enemy', params: { status_id: 'refute', count_base: 1, count_mode: 'fixed', potency_mode: 'fixed' },
                      condition: { type: 'all', conds: [
                          { type: 'sin_resource', resource_id: 'envy', op: '>=', value: 2 },
                          { type: 'sin_resource', resource_id: 'pride', op: '>=', value: 2 }
                      ] } }
                ]
            },
            // ==================== 支援被动: 让我们开始大调查吧! (图片标注: 嫉妒×3 共鸣) ====================
            {
                // ★ 2026-09-29 支援被动搁置 (用户裁决): 游戏里支援被动只在角色不上场/在后台时生效,
                //   引擎没有编队功能 → support 标记的被动由 triggerEvents 跳过, 临时不生效。
                support: true,
                name: "让我们开始大调查吧!(支援被动)",
                effects: [
                    { trigger: 'combat_start', action: 'apply_status_all_allies', params: { status_id: 'envy_dmg_up', potency_base: 1, potency_mode: 'fixed', count_mode: 'fixed' }, condition: NONE },
                    { trigger: 'combat_start', action: 'apply_status_all_allies', params: { status_id: 'charge_field', count_base: 3, count_mode: 'fixed', potency_mode: 'fixed' }, condition: NONE }
                ]
            }
        ]
    };

    // 补全/裁剪硬币数组, 并展开减算类型 (引擎要求减算硬币的 coinPower 以正值存储)
    (unit.skills || []).forEach(s => {
        const cType = s.coinTypeDefault || 'plus';
        const cPower = s.coinPower;
        if (!s.coins) s.coins = [];
        while (s.coins.length < s.coinCount) s.coins.push({ coinType: cType, coinPower: cPower, effects: [] });
        s.coins.length = s.coinCount;
        s.coins.forEach(c => {
            if (!c.coinType) c.coinType = cType;
            if (c.coinPower === undefined || c.coinPower === null) c.coinPower = cPower;
            if (!c.effects) c.effects = [];
        });
    });

    window.EXTRA_DEFAULT_UNITS = (window.EXTRA_DEFAULT_UNITS || []).concat([unit]);
})();
