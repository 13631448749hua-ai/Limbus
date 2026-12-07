/**
 * js/units_donquixote.js - 追加人格: Cinq协会 南部5科科长 堂吉诃德（officialId 10305）
 *
 * 为什么单独建这个文件:
 *   units_official.js 里 10305 的面板/技能壳齐全，但 effects 全部为空（基线生成器只落
 *   GiveBuffOn* 白名单文法，本单位的技能效果不在其中：151 条效果被跳过）。
 *   本文件按灰机 Wiki 原文把效果补全，并带 officialId 占位 ——
 *   EXTRA_DEFAULT_UNITS 在 mergeOfficialUnits() **之前**入库（core_logic.js:1322 vs 1333），
 *   基线合并时按 officialId 判重（core_logic.js:2090 taken 集合）会跳过空壳版，
 *   所以本文件的补全版生效，不会出现两个堂吉诃德。
 *
 * 数据来源（逐条可查）:
 *   · 面板（HP/速度/混乱阈值/抗性）、技能基础值与硬币威力 ——
 *     data/official/tables/personality.json + personality-skill.json 的 gaksungLevel 4 档
 *     （与 units_official.js 基线同口径；基线取的就是 4 阶值：延续进攻 4/+3、飞刺 5/+5、
 *      向您致敬 6/+6、防守闪避 4/+10）
 *   · 技能效果文字 —— 灰机 Wiki「堂吉诃德Cinq协会南部5科科长」pageid 5466（2026-11-09 取原文）
 *   · 战斗被动 1030501「崇高决斗」—— 官方基线 script-map 已生成的实现
 *     （on_before_hit 按速度差每 1 点 +6% 伤害，上限 30%），原样保留
 *
 * 已知未实现（Wiki 有、引擎无 —— 按交接规则「对不上先标无，不硬塞」）:
 *   1. 「决斗宣告-堂吉诃德」：core_logic.js 状态表无此 id，技能3硬币1的施加效果未写入。
 *   2. 防守闪避「闪避成功时使目标失去 3 点理智值」：引擎 lose_sp/heal_sp 都只作用于自身
 *      （core_logic.js:3358-3359 adjustSP(u,…)），无法对目标扣 SP，未写入。
 *   3. 支援被动 1030521：项目无「替补席」机制，未写入。
 *   4. 技能1硬币2 的束缚：4 阶原文是「命中时」，已按 on_hit 落地；施加的 bind（束缚）
 *      在 status-meta 中存在、但引擎状态表未实现其结算，仅作显示。
 *      （1~3 阶原文为「拼点胜利-正面命中时」，本文件取 4 阶口径。）
 */
(function () {
    'use strict';

    // 辅助: 固定值参数对象
    const fixed = (v) => ({ value_base: v, value_mode: 'fixed' });
    // 辅助: 本回合获得状态（层数走 potency 口径，与罗佳/奥提斯黑兽的 haste 写法一致）
    const gainFixed = (sid, potency, count) => ({
        status_id: sid, potency_base: potency || 0, potency_mode: 'fixed',
        count_base: count || 0, count_mode: 'fixed'
    });
    // 辅助: 下回合获得/施加状态
    const nextTurn = (sid, potency, count) => ({
        status_id: sid, potency_base: potency || 0, potency_mode: 'fixed',
        count_base: count || 0, count_mode: 'fixed'
    });
    // 条件: 自身速度值 >= v
    const condSpeed = (v) => ({ type: 'stat', target: 'self', stat: 'speed', op: '>=', value: v });
    const NONE = { type: 'none' };

    const unit = {
        name: "Cinq协会 南部5科科长 堂吉诃德",
        officialId: 10305,                    // 锚点: 让基线里的空壳版被 mergeOfficialUnits 跳过
        type: "HUMAN",
        level: 60,
        baseHp: 72,
        hpGrowth: 2.28,
        offenseOffset: 0,
        defenseVar: -2,
        speedMinBase: 3,
        speedMaxBase: 7,
        staggerThresholds: "146, 84, 42",
        resistances: { slash: 2.0, pierce: 0.5, blunt: 1.0 },
        skills: [
            // ============ 技能一 延续进攻（4 阶: 4 / +3 ×2，攻击等级修正+4） ============
            {
                name: "延续进攻",
                type: "attack", dmgType: "pierce", affinity: "lust",
                basePower: 4, coinPower: 3, coinCount: 2, attackWeight: 1,
                offenseOffset: 4,
                effects: [
                    // 若自身的速度值不低于7，则使本技能的硬币威力+2（4阶；1~3阶为+1）
                    { trigger: 'on_use', action: 'mod_coin_power', params: fixed(2), condition: condSpeed(7) },
                    // [拼点胜利] 下回合使自身获得1层迅捷（2阶起）
                    { trigger: 'on_clash_win', action: 'gain_status_next_turn', params: nextTurn('haste', 1, 0), condition: NONE }
                ],
                coins: [
                    {
                        coinType: 'plus', coinPower: 3, effects: []
                    },
                    {
                        coinType: 'plus', coinPower: 3, effects: [
                            // [硬币2 命中时] 下回合对目标施加1层束缚（4 阶原文即「命中时」，
                            //  1~3 阶曾是「拼点胜利-正面命中时」；本文件取 4 阶口径，用 on_hit）
                            { trigger: 'on_hit', action: 'apply_status_next_turn', params: nextTurn('bind', 0, 1), condition: NONE }
                        ]
                    }
                ],
                passives: []
            },
            // ============ 技能二 飞刺（4 阶: 5 / +5 ×2，攻击等级修正+4） ============
            {
                name: "飞刺",
                type: "attack", dmgType: "pierce", affinity: "gloom",
                basePower: 5, coinPower: 5, coinCount: 2, attackWeight: 1,
                offenseOffset: 4,
                effects: [
                    // [使用时] 下回合使自身获得2层迅捷（2阶起；1阶为1层）
                    { trigger: 'on_use', action: 'gain_status_next_turn', params: nextTurn('haste', 2, 0), condition: NONE },
                    // [拼点胜利] 根据拼点次数相应增加本技能所造成的伤害（每拼点1次+5%，最多50%）
                    // value_offset=5 让第 1 次拼点即 +5%；引擎 clash_count 从第 2 次起算，故用 offset 补齐
                    { trigger: 'on_clash_win', action: 'mod_damage_mult',
                      params: { value_mode: 'clash_count', value_offset: 5, value_multiplier: 5, value_max_limit: 50 },
                      condition: NONE }
                ],
                coins: [
                    {
                        coinType: 'plus', coinPower: 5, effects: []
                    },
                    {
                        coinType: 'plus', coinPower: 5, effects: [
                            // [硬币2 命中时] 下回合对目标施加1层束缚
                            { trigger: 'on_hit', action: 'apply_status_next_turn', params: nextTurn('bind', 0, 1), condition: NONE }
                        ]
                    }
                ],
                passives: []
            },
            // ============ 技能三 向您致敬！（4 阶: 6 / +6 ×2，攻击等级修正+4） ============
            {
                name: "向您致敬！",
                type: "attack", dmgType: "pierce", affinity: "pride",
                basePower: 6, coinPower: 6, coinCount: 2, attackWeight: 1,
                offenseOffset: 4,
                effects: [
                    // 若自身的速度值不低于10，则使本技能的硬币威力+3（4阶；3阶为+2）
                    { trigger: 'on_use', action: 'mod_coin_power', params: fixed(3), condition: condSpeed(10) },
                    // [拼点胜利] 根据拼点次数相应增加本技能所造成的伤害（每拼点1次+10%，最多100%）
                    { trigger: 'on_clash_win', action: 'mod_damage_mult',
                      params: { value_mode: 'clash_count', value_offset: 10, value_multiplier: 10, value_max_limit: 100 },
                      condition: NONE },
                    // [硬币2 击杀敌方时] 使自身恢复15点理智值
                    // （硬币级无 on_kill 触发器 → 提到技能级 on_kill，本技能击杀即回蓝 15）
                    { trigger: 'on_kill', action: 'heal_sp', params: fixed(15), condition: NONE }
                ],
                coins: [
                    {
                        coinType: 'plus', coinPower: 6, effects: []
                        // [硬币1 命中时] 对目标施加「决斗宣告-堂吉诃德」—— 引擎无此状态 id，未实现（见文件头说明 1）
                    },
                    {
                        coinType: 'plus', coinPower: 6, effects: []
                    }
                ],
                passives: []
            },
            // ============ 技能四 防守闪避（3/4 阶: 4 / +10 ×1） ============
            {
                name: "防守闪避",
                type: "evade", affinity: "pride",
                basePower: 4, coinPower: 10, coinCount: 1, attackWeight: 1,
                // [闪避成功时] 使目标失去3点理智值 —— 引擎 lose_sp 只作用于自身，未实现（见文件头说明 2）
                effects: [],
                coins: [
                    { coinType: 'plus', coinPower: 10, effects: [] }
                ],
                passives: []
            }
        ],
        passives: [
            // 战斗被动 1030501「崇高决斗」：按速度差每 1 点 +6% 伤害，上限 30%
            // （官方基线 script-map 生成的原实现，原样保留；Wiki 被动页与本条语义一致）
            {
                name: "崇高决斗",
                effects: [
                    { trigger: 'on_before_hit', action: 'mod_coin_dmg',
                      params: { value_mode: 'stat_diff', value_stat: 'speed', value_per_stack: 1, value_multiplier: 6, value_max_limit: 30 },
                      condition: { type: 'stat', target: 'self', stat: 'speed_diff', op: '>', value: 0 } }
                ]
            }
        ]
    };

    window.EXTRA_DEFAULT_UNITS = window.EXTRA_DEFAULT_UNITS || [];
    window.EXTRA_DEFAULT_UNITS.push(unit);
})();
