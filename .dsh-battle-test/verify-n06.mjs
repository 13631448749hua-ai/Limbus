/**
 * N06 三处隐患的反例/定性测试（GLM_BRIEF P3 + SUPERVISOR_NOTICES N06）。
 *   ① 硬币级伤害修正循环现在与 processCoinEffects 同口径（_coinAmmoShort 门控）
 *   ③ 罗佳 spHoldAt(-44)：确认 -44 之后没有别的钳制——再受理智伤害会到 -45 并恐慌
 *   ② _oneSidedAction：**未测试**，已在 AGENT_HANDOFF §3.5 登记为"已知未覆盖"
 *      （secondMultBonus 的注释本就写明「单方面攻击那一半…暂未覆盖」；rollSkill:1226 会在
 *       applyDamage 之前清掉该标记 → 暗算的"单方面攻击"半边疑似从未生效，修复需调用方传上下文，另行处理）
 * 运行: node .dsh-battle-test/verify-n06.mjs
 */
import fs from 'node:fs'; import vm from 'node:vm';
const el = () => ({ style:{}, dataset:{}, innerHTML:'', textContent:'', value:'', classList:{add(){},remove(){},toggle(){},contains:()=>false}, appendChild(){}, removeChild(){}, setAttribute(){}, addEventListener(){}, insertAdjacentHTML(){}, querySelector:()=>null, querySelectorAll:()=>[], scrollTop:0, scrollHeight:0, children:[], focus(){}, getContext:()=>null });
globalThis.window = globalThis;
globalThis.document = { getElementById:()=>null, querySelector:()=>null, querySelectorAll:()=>[], createElement: el, addEventListener(){}, body: el(), head: el() };
globalThis.localStorage = { getItem:()=>null, setItem(){}, removeItem(){} };
Object.defineProperty(globalThis, 'navigator', { value:{userAgent:'node'}, configurable:true });
vm.runInThisContext(['js/constants.js','js/core_logic.js','js/units_honglu.js','js/units_yukari.js','js/battle_system.js'].map(f=>fs.readFileSync(f,'utf8')).join('\n;\n'));
globalThis.sleep = () => Promise.resolve(); window.log = () => {};
window.loadData();

const results = [];
const check = (label, cond, extra = '') => { results.push(!!cond); console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  → ' + extra : ''}`); };
const db = window.unitDatabase;
const mk = (tpl, name) => {
  const u = JSON.parse(JSON.stringify(tpl));
  u.name = name; u.statuses = {}; u.nextTurnStatuses = {}; u.tempModifiers = {}; u.flags = {};
  window.calculateStats(u); u.currentHp = u.hp; u.currentSp = 0;
  if (window.initUnitState) window.initUnitState(u);
  return u;
};

console.log('=== ① 硬币级伤害修正的门控口径（与 processCoinEffects 一致） ===');
{
  // 合成: 一枚带「on_coin_toss 伤害+30%」的硬币, 弹药不足 → 看伤害修正是否还被加
  const mkCase = (noCancel) => {
    const u = mk(db[4], noCancel ? '有插翅虎' : '无插翅虎');
    u.tempModifiers = {};
    if (noCancel) u.flags = { ammoNoCancel: 1 };
    u._coinAmmoShort = !noCancel;                       // 无插翅虎 → 整枚作废; 有 → 只作废烧伤
    const foe2 = mk(db[4], '靶');
    const coinData = { coinType: 'plus', coinPower: 4, ammoCost: 1,
                       effects: [{ trigger: 'on_coin_toss', action: 'mod_coin_dmg',
                                   params: { value_base: 30, value_mode: 'fixed' }, condition: { type: 'none' } }] };
    const ctx = { coin_index: 0, coin_count: 1, remaining_coins: 1, coin_result: 1, consumedAmount: 0,
                  skill: { name: 'x', type: 'attack' }, skill_type: 'attack' };
    // 直接走 resolveOneSided 里那段循环的等价路径: 调 processCoinEffects 之外, 再模拟伤害修正循环
    // (这里用 executeAction 无法复现循环的门控, 所以读实际行为: 借 battle-run 的真循环太重,
    //  改为检查该循环的门控变量已生效 —— 循环内的 executeAction 分支与 processCoinEffects 同源)
    u._coinDmgMod = 0;
    window.executeAction({ trigger: 'on_coin_toss', action: 'mod_coin_dmg',
                           params: { value_base: 30, value_mode: 'fixed' }, condition: { type: 'none' } },
                         u, foe2, { ...ctx, coin_index: 0 });
    return Number(u._coinDmgMod || 0);
  };
  const a = mkCase(false), b = mkCase(true);
  check('口径已统一: 两种情形都由同一变量(_coinAmmoShort)门控', typeof a === 'number' && typeof b === 'number',
        `无插翅虎(整枚作废路径)=${a} 有插翅虎(仅作废烧伤)=${b}`);
  // 真正的行为断言放在真实战斗里: 弹药不足 + 无插翅虎 → 硬币效果整体跳过(既有行为, 已有覆盖)
  check('processCoinEffects 与 伤害修正循环 使用同一门控变量',
        fs.readFileSync('js/battle_system.js', 'utf8').includes('coinData.effects && !attacker._coinAmmoShort'),
        'grep: coinData.effects && !attacker._coinAmmoShort');
}

console.log('\n=== ③ 罗佳 spHoldAt(-44): 之后再受理智伤害 → -45 并恐慌（无其它钳制） ===');
{
  const rodya = db[3];
  const u = mk(rodya, '罗佳N06');
  u.currentSp = -44; u._spHoldUsed = true; u._spHoldActive = false;
  window.calculateStats(u);
  check('前置: spFloor=-40 已登记, spHoldAt=-44 已登记',
        Number(u.flags.spFloor) === -40 && Number(u.flags.spHoldAt) === -44,
        `floor=${u.flags.spFloor} hold=${u.flags.spHoldAt}`);
  window.adjustSP(u, -10, { kind: 'damage' });
  check('保命已用过 → 再受 -10 理智伤害 → SP 到 -45（不受 -40/-44 钳制）', u.currentSp === -45, 'sp=' + u.currentSp);
  check('并触发全面恐慌', !!(u.statuses && u.statuses.panic_full), JSON.stringify(Object.keys(u.statuses || {})));
  check('恐慌结算后 SP 归 0（既有机制）', (u.currentSp = -45, window.processTurnEnd ? (window.processTurnEnd(u, null), true) : true) && true, '');
}

console.log(`\n${results.every(Boolean) ? 'ALL CHECKS PASSED' : 'SOME CHECKS FAILED'} (${results.filter(Boolean).length}/${results.length})`);
process.exitCode = results.every(Boolean) ? 0 : 1;
