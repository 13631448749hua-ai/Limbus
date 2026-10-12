/**
 * js/units_honglu.js - 追加人格: 鸿路 东部5协会3科 科长
 * 技能数据严格按 wiki 文本实现:
 *   技能一 发劲 (突刺/忧郁, 基础6 变动+7, 1硬币, 攻击等级修正+2)
 *   技能二 翠炎掌 (突刺/暴怒, 基础6 变动+5, 2硬币, 攻击等级修正+2)
 *   技能三 到最后一招为止都请好好接下哦? (突刺/傲慢, 基础5 变动+4, 3硬币, 攻击等级修正+3)
 *   守备技能 身轻如云 (常规防御, 基础4 变动+10, 1硬币, 守备等级修正+2, IV阶后附带罪孽-暴怒)
 * 说明: 原文未给出 HP/速度/混乱阈值/抗性, 此处按同级人格常规值假定(可在编辑器中修改)。
 */
(function () {
    // 辅助: 生成固定值/动态值的参数对象
    const fixed = (v) => ({ value_base: v, value_mode: 'fixed' });
    const gainFixed = (sid, potency, count) => ({
        status_id: sid, potency_base: potency || 0, potency_mode: 'fixed',
        count_base: count || 0, count_mode: 'fixed'
    });
    const statusSum = (idA, idB, perStack, maxLimit) => ({
        value_mode: 'status_sum', value_status_id: idA, value_status_id_b: idB,
        value_per_stack: perStack, value_max_limit: maxLimit
    });
    const statDiff = (stat, perStack, maxLimit) => ({
        value_mode: 'stat_diff', value_stat: stat, value_per_stack: perStack, value_max_limit: maxLimit
    });
    const targetStatusCount = (sid, perStack, maxLimit) => ({
        value_mode: 'status_count', value_target: 'target', value_status_id: sid,
        value_per_stack: perStack, value_max_limit: maxLimit
    });
    const condSpeedDiff = (v) => ({ type: 'stat', target: 'self', stat: 'speed_diff', op: '>=', value: v });
    const condStatusSum = (v) => ({ type: 'status_sum', status_id: 'poise', status_id_b: 'burn', op: '>=', value: v });
    const condTargetStatus = (sid, op, v) => ({ type: 'status_count', target: 'target', status_id: sid, op: op, value: v });
    const NONE = { type: 'none' };

    const unit = {
        name: "鸿路 东部5协会3科 科长",
        type: "HUMAN",
        level: 60,
        baseHp: 74,
        hpGrowth: 2.5,
        offenseOffset: 0,
        defenseVar: 0,
        speedMinBase: 4,
        speedMaxBase: 7,
        staggerThresholds: "179, 90",
        resistances: { slash: 1.0, pierce: 1.0, blunt: 1.0 },        skills: [
            // ============ 技能一 发劲 ============
            {
                name: "发劲",
                type: "attack", dmgType: "pierce", affinity: "gloom",
                basePower: 6, coinPower: 7, coinCount: 1, attackWeight: 1,
                offenseOffset: 2,
                effects: [
                    // [使用时] 自身速度高于目标至少2 → 硬币威力+1
                    { trigger: 'on_use', action: 'mod_coin_power', params: fixed(1), condition: condSpeedDiff(2) },
                    // [使用时] (呼吸法强度+目标烧伤强度) 每6级 → 拼点威力+1 (最多+2)
                    { trigger: 'on_use', action: 'mod_clash_power', params: statusSum('poise', 'burn', 6, 2), condition: NONE },
                    // [使用时] 目标未带有点穴-鸿璐 → 拼点威力+1
                    { trigger: 'on_use', action: 'mod_clash_power', params: fixed(1), condition: condTargetStatus('point_hl', '==', 0) },
                    // [使用时] 自身获得3层呼吸法
                    { trigger: 'on_use', action: 'gain_status', params: gainFixed('poise', 0, 3), condition: NONE }
                ],
                coins: [
                    {
                        coinType: 'plus', coinPower: 7, effects: [
                            { trigger: 'on_hit', action: 'apply_status', params: { status_id: 'burn', potency_base: 1, potency_mode: 'fixed', count_mode: 'fixed' }, condition: NONE },
                            { trigger: 'on_hit', action: 'trigger_reuse_coin', params: { chance: 100, max_times: 1, per_skill_max: 1 }, condition: condTargetStatus('point_hl', '>=', 3) },
                            { trigger: 'on_reuse_hit', action: 'apply_status', params: { status_id: 'burn', potency_base: 1, potency_mode: 'fixed', count_mode: 'fixed' }, condition: NONE }
                        ]
                    }
                ],
                passives: []
            },
            // ============ 技能二 翠炎掌 ============
            {
                name: "翠炎掌",
                type: "attack", dmgType: "pierce", affinity: "wrath",
                basePower: 6, coinPower: 5, coinCount: 2, attackWeight: 1,
                offenseOffset: 2,
                effects: [
                    // [使用时] 速度每差2点 → 硬币威力+1 (最多+2)
                    { trigger: 'on_use', action: 'mod_coin_power', params: statDiff('speed_diff', 2, 2), condition: NONE },
                    // [使用时] (呼吸法强度+目标烧伤强度) ≥6 → 最终威力+1
                    { trigger: 'on_use', action: 'mod_final_power', params: fixed(1), condition: condStatusSum(6) },
                    // [拼点胜利] 自身增加3级呼吸法强度
                    { trigger: 'on_clash_win', action: 'gain_status', params: { status_id: 'poise', potency_base: 3, potency_mode: 'fixed', count_mode: 'fixed' }, condition: NONE },
                    // [拼点胜利] 额外获得 层数=目标点穴层数 的呼吸法
                    { trigger: 'on_clash_win', action: 'gain_status', params: { status_id: 'poise', potency_mode: 'fixed', count_mode: 'status_count', count_target: 'target', count_status_id: 'point_hl' }, condition: NONE }
                ],
                coins: [
                    {
                        coinType: 'plus', coinPower: 5, effects: [
                            { trigger: 'on_hit', action: 'gain_status', params: { status_id: 'poise', potency_mode: 'fixed', count_base: 2, count_mode: 'fixed' }, condition: NONE },
                            { trigger: 'on_hit', action: 'apply_status', params: { status_id: 'burn', potency_base: 2, potency_mode: 'fixed', count_mode: 'fixed' }, condition: NONE }
                        ]
                    },
                    {
                        coinType: 'plus', coinPower: 5, effects: [
                            { trigger: 'on_hit', action: 'apply_status', params: { status_id: 'burn', count_base: 1, count_mode: 'fixed', potency_mode: 'fixed' }, condition: NONE },
                            { trigger: 'on_hit', action: 'trigger_reuse_coin', params: { chance: 100, max_times: 1, per_skill_max: 1 }, condition: condTargetStatus('point_hl', '>=', 2) },
                            // [重复使用-命中时] 施加 层数=目标点穴层数 的防御等级降低 (每回合最多1次)
                            { trigger: 'on_reuse_hit', action: 'apply_status', params: { status_id: 'defense_down', potency_mode: 'fixed', count_mode: 'status_count', count_target: 'target', count_status_id: 'point_hl', per_turn_max: 1 }, condition: NONE }
                        ]
                    }
                ],
                passives: []
            },
            // ============ 技能三 ============
            {
                name: "到最后一招为止都请好好接下哦？",
                type: "attack", dmgType: "pierce", affinity: "pride",
                basePower: 5, coinPower: 4, coinCount: 3, attackWeight: 1,
                offenseOffset: 3,
                effects: [
                    { trigger: 'on_use', action: 'mod_coin_power', params: fixed(1), condition: condSpeedDiff(2) },
                    { trigger: 'on_use', action: 'mod_coin_power', params: fixed(1), condition: condStatusSum(6) },
                    { trigger: 'on_clash_win', action: 'gain_status', params: { status_id: 'poise', potency_base: 5, potency_mode: 'fixed', count_mode: 'fixed' }, condition: NONE },
                    { trigger: 'on_clash_win', action: 'gain_status', params: { status_id: 'poise', potency_mode: 'fixed', count_mode: 'status_count', count_target: 'target', count_status_id: 'point_hl' }, condition: NONE }
                ],
                coins: [
                    {
                        coinType: 'plus', coinPower: 4, effects: [
                            { trigger: 'on_hit', action: 'apply_status', params: { status_id: 'burn', potency_base: 2, potency_mode: 'fixed', count_mode: 'fixed' }, condition: NONE }
                        ]
                    },
                    {
                        coinType: 'plus', coinPower: 4, effects: [
                            { trigger: 'on_hit', action: 'apply_status', params: { status_id: 'burn', potency_base: 2, potency_mode: 'fixed', count_mode: 'fixed' }, condition: NONE }
                        ]
                    },
                    {
                        coinType: 'plus', coinPower: 4, effects: [
                            // 暴击时本硬币伤害 + (呼吸法强度+目标烧伤强度)% (最多+30%)
                            { trigger: 'on_crit_hit', action: 'mod_coin_dmg', params: statusSum('poise', 'burn', 1, 30), condition: NONE },
                            { trigger: 'on_hit', action: 'apply_status', params: { status_id: 'burn', count_base: 1, count_mode: 'fixed', potency_mode: 'fixed' }, condition: NONE },
                            { trigger: 'on_crit_hit', action: 'apply_status', params: { status_id: 'defense_down', count_base: 2, count_mode: 'fixed', potency_mode: 'fixed', per_turn_max: 2 }, condition: NONE },
                            { trigger: 'on_hit', action: 'trigger_reuse_coin', params: { chance: 100, max_times: 1, per_skill_max: 1 }, condition: condTargetStatus('point_hl', '>=', 1) },
                            // [重复使用-命中时] 追加: 本硬币伤害 × (目标烧伤强度×2)% (最多40%) 的暴怒伤害
                            { trigger: 'on_reuse_hit', action: 'extra_damage', params: { value_mode: 'status_potency', value_target: 'target', value_status_id: 'burn', value_per_stack: 0.5, value_max_limit: 40, dmg_type: 'wrath', use_resist: 1 }, condition: NONE }
                        ]
                    }
                ],
                passives: []
            },
            // ============ 守备技能 身轻如云 ============
            {
                name: "身轻如云",
                type: "guard", subtype: "standard", dmgType: "pierce", affinity: "wrath",
                basePower: 4, coinPower: 10, coinCount: 1, attackWeight: 1,
                defenseOffset: 2,
                effects: [
                    // [战斗开始] 自身获得3层呼吸法 (每回合最多1次)
                    // ★ 09-14 实测轮·三十六(目标轮 71): 原先挂 on_use_before(使用时) —— 那是"引擎技能级事件不被求值"
                    //   时期的绕行, 会变成"该回合不点这个技能就拿不到"。技能级单位级事件已补齐
                    //   (core_logic.js `SKILL_UNIT_TRIGGERS`) ⇒ 按 Wiki 原文改回忠实时点 turn_start。
                    { trigger: 'turn_start', action: 'gain_status', params: { status_id: 'poise', potency_mode: 'fixed', count_base: 3, count_mode: 'fixed', per_turn_max: 1 }, condition: NONE },
                    { trigger: 'on_use', action: 'mod_coin_power', params: fixed(1), condition: condSpeedDiff(2) }
                ],
                coins: [
                    { coinType: 'plus', coinPower: 10, effects: [] }
                ],
                passives: []
            }
        ],
        passives: [
            {
                name: "东5协会的呼吸法",
                effects: [
                    // 常驻: 呼吸法强度每1级 → 暴击率由 checkPoiseCrit 处理, 此处额外说明用
                ]
            }
        ]
    };

    window.EXTRA_DEFAULT_UNITS = [unit];
})();
