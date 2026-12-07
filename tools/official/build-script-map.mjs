#!/usr/bin/env node
/**
 * build-script-map.mjs —— 官方「技能脚本名 → 引擎效果」映射台账生成器（零依赖）
 *
 * 背景：`skills.merged.json` 的每个硬币/技能都带 `abilityScriptList`，形如
 *   { scriptName:'GiveBuffOnSucceedAttack', buffData:{ buffKeyword:'Sinking', target:'Target', stack:2, turn:0 } }
 * 官方表**没有**任何文字描述，所以「脚本名 → 何时 / 对谁 / 做什么」是一条**语义映射**。
 * 本脚本只做**有证据的**那一档：
 *
 *   ① 脚本名文法（`GiveBuffOn<SucceedAttack|Use|WinDuel|...>`）直接给出时点；
 *   ② `buffData.target` 给出作用对象（Self → 自身 / Target → 目标）；
 *   ③ `buffKeyword` 经 **Wiki Data:Buff 表**（`wiki-cache/Data-Buff.tabx.full.json`）落到中文名/描述，
 *      再对齐 `js/constants.js` 的 STATUS_TYPES.id；
 *   ④ `stack`/`turn` 的**维度归属**由两条 Wiki 原文交叉锚定（见 NUMERIC_EVIDENCE）。
 *
 * 判据不满足的一律 `status:'pending'` 并写 `reason`，**绝不猜**。
 * 产出：
 *   data/official/maps/buff-keywords.json   buffKeyword ↔ 中文名/描述 ↔ 引擎状态 id
 *   data/official/maps/script-map.json      每个 scriptName 的 family / event / action / 可生成性
 *
 * 用法：node tools/official/build-script-map.mjs [--check]
 *   --check  只校验现有产物与本次重算一致（供 verifier 用），不写盘
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../..');
const OFFICIAL = path.join(ROOT, 'data/official');
const MAPS = path.join(OFFICIAL, 'maps');
const CHECK = process.argv.includes('--check');

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const writeJson = (p, obj) => fs.writeFileSync(p, JSON.stringify(obj, null, 1) + '\n', 'utf8');

/* ───────────────────────── 1. 维度归属的取证 ───────────────────────── */

/**
 * **官方 buffData 的 stack = 强度(级)，turn = 层数**。
 * 这个结论反直觉（字段名 turn 看起来像"回合数"），所以必须有原文锚点，不能凭字段名推断。
 *
 * 锚点 A —— 鸿璐 1061604「身轻如云」（wiki-cache/76458-honglu.md:12）
 *   原文「战斗开始 +3层Breath(每回合1次)」；官方 `GiveBuffOnBattleStart {buffKeyword:'Breath', stack:0, turn:3, turnLimit:1}`
 *   ⇒ +3层 落在 turn 上，stack 为 0。
 * 锚点 B —— 鸿璐 1061601「空间切断」（同文件:6）
 *   原文「+3层Breath / 币1 +1级Combustion」；
 *   官方 skill 级 `GiveBuffOnUse {Breath, stack:0, turn:3}` + 硬币1 `GiveBuffOnSucceedAttack {Combustion, stack:1, turn:0}`
 *   ⇒ 同一技能内「3层」= turn、「1级」= stack，两个维度同时在一条记录里被分开。
 * 锚点 C —— 鸿璐 1061603（同文件:10）
 *   原文「拼点胜利 +5级Breath」「命中1层Combustion」；
 *   官方 `GiveBuffOnWinDuelEastHonglu {Breath, stack:5, turn:0}` + 硬币3 `GiveBuffOnSucceedAttack {Combustion, stack:0, turn:1}` ✓
 */
const NUMERIC_EVIDENCE = {
  potency: 'buffData.stack',
  count: 'buffData.turn',
  anchors: [
    { unit: 1061604, wiki: '+3层Breath', official: 'GiveBuffOnBattleStart{Breath,stack:0,turn:3}', file: 'wiki-cache/76458-honglu.md:12' },
    { unit: 1061601, wiki: '+3层Breath / 币1 +1级Combustion', official: 'GiveBuffOnUse{Breath,stack:0,turn:3} + 硬币1{Combustion,stack:1,turn:0}', file: 'wiki-cache/76458-honglu.md:6' },
    { unit: 1061603, wiki: '拼点胜利 +5级Breath / 币3 1层Combustion', official: 'GiveBuffOnWinDuelEastHonglu{Breath,stack:5,turn:0} + 硬币3{Combustion,stack:0,turn:1}', file: 'wiki-cache/76458-honglu.md:10' },
  ],
};

/* ───────────────────────── 2. 时点文法（只承认白名单） ───────────────────────── */

/**
 * `GiveBuffOn<WHEN>` 的 WHEN 必须**整词命中**白名单 —— 带附加条件的一律 pending。
 * 例如 `SucceedAttackIfHasStack_Combustion6` / `UseByAccumulatedBloodDinner1091103`
 * 这类名字里塞了条件，句子结构不再是"何时→施加什么"，不能当无事发生。
 */
const WHEN_RULES = {
  SucceedAttack: { event: 'on_hit', note: '命中时' },
  SucceedAttackHead: { event: 'on_heads_hit', note: '正面命中时' },
  SucceedAttackTail: { event: 'on_tails_hit', note: '反面命中时' },
  SuccessCriticalAttack: { event: 'on_crit_hit', note: '暴击命中时' },
  WinDuel: { event: 'on_clash_win', note: '拼点胜利时' },
  LoseDuel: { event: 'on_clash_lose', note: '拼点失败时' },
  SucceedEvade: { event: 'on_evade_success', note: '闪避成功时' },
  BattleStart: { event: 'combat_start', note: '战斗开始时' },
  Use: { event: 'on_use', note: '使用技能时' },
  EndAttack: { event: 'after_attack', note: '攻击结束时' },
  EndSkill: { event: 'after_attack', note: '技能结束时' },
  KillTarget: { event: 'on_kill', note: '击杀目标时' },
};

/** 只接受这两种作用对象；EveryAlly / LowestHpRatioAlly / Custom 等需要目标选择器，引擎无对应表达 */
const TARGET_RULES = {
  Self: { action: 'gain_status', note: '自身' },
  Target: { action: 'apply_status', note: '目标' },
};

/* ───────────────────────── 3. buffKeyword → 状态 id ───────────────────────── */

/** 引擎状态表（从 constants.js 里解析，避免再抄一份） */
function loadStatusDefs() {
  const src = fs.readFileSync(path.join(ROOT, 'js/constants.js'), 'utf8');
  const start = src.indexOf('let STATUS_TYPES = {');
  const end = src.indexOf('\n};', start);
  if (start < 0 || end < 0) throw new Error('STATUS_TYPES 解析失败');
  const body = src.slice(start, end);
  const re = /^\s*["']?([a-zA-Z0-9_]+)["']?:\s*\{\s*name:\s*["']([^"']+)["']/gm;
  const out = {};
  let m;
  while ((m = re.exec(body))) out[m[1]] = m[2];
  if (Object.keys(out).length < 100) throw new Error('STATUS_TYPES 条数异常: ' + Object.keys(out).length);
  return out;
}

/**
 * 名字归一：项目状态名常带括注（如 `威力提升(强壮)`），Wiki 名不带。
 * 三种形态都参与匹配 —— 全名 / 去括注 / 括注内文本。
 */
function nameKeys(name) {
  const keys = new Set([name]);
  const m = name.match(/^([^(（]+)[(（]([^)）]+)[)）]$/);
  if (m) {
    keys.add(m[1].trim());
    keys.add(m[2].trim());
  }
  return [...keys];
}

/**
 * 手工别名 —— 只收「Wiki 名与项目名不同、但描述语义一一对应」的项。
 * 每条的 evidence 都必须能指到 Wiki 行，供人工审计；不允许空 evidence。
 */
const ALIAS = {
  Laceration: { id: 'bleed', evidence: 'Wiki 名「流血」；desc「下{1}次掷出硬币时受到{0}点固定伤害」= 流血' },
  Burst: { id: 'rupture', evidence: 'Wiki 名「破裂」；desc「下{1}次被攻击时额外受到{0}点固定伤害」' },
  Combustion: { id: 'burn', evidence: 'Wiki 名「烧伤」；desc「回合结束时受到{0}点固定伤害，持续{1}回合」' },
  Breath: { id: 'poise', evidence: 'Wiki 名「呼吸法」；desc「下{1}次攻击命中时有{0}x5%概率暴击」' },
  Vibration: { id: 'tremor', evidence: 'Wiki 名「震颤」；desc 引用「震颤引爆」' },
  Sinking: { id: 'sinking', evidence: 'Wiki 名「沉沦」；desc「额外受到{0}点固定理智伤害」' },
  Charge: { id: 'charge', evidence: 'Wiki 名「充能」；desc「特定技能附加效果所需的资源，最大20层」' },
  Agility: { id: 'haste', evidence: 'Wiki 名「迅捷」；desc「本回合内速度值+{0}」' },
  Binding: { id: 'bind', evidence: 'Wiki 名「束缚」；desc「本回合内速度值-{0}」' },
  Paralysis: { id: 'paralyze', evidence: 'Wiki 名「麻痹」；desc「使{0}枚硬币的变动值固定为0」' },
  DefenseUp: { id: 'defense_up', evidence: 'Wiki 名「防御等级提升」' },
  DefenseDown: { id: 'defense_down', evidence: 'Wiki 名「防御等级降低」' },
  AttackUp: { id: 'attack_up', evidence: 'Wiki 名「攻击等级提升」' },
  AttackDown: { id: 'offense_down', evidence: 'Wiki 名「攻击等级降低」= 项目 offense_down' },
  Enhancement: { id: 'power_up', evidence: 'Wiki 名「强壮」；项目 power_up 显示名「威力提升(强壮)」' },
  Reduction: { id: 'power_down', evidence: 'Wiki 名「虚弱」；项目 power_down 显示名「威力降低(虚弱)」' },
  Protection: { id: 'protection', evidence: 'Wiki 名「守护」；desc「受到的伤害-{0}0%」' },
  Vulnerable: { id: 'fragile', evidence: 'Wiki 名「易损」；desc「受到的伤害+{0}0%」' },
  Endurance: { id: 'endurance', evidence: 'Wiki 名「忍耐」；desc「守备技能最终威力+{0}」' },
  Disarming: { id: 'breach', evidence: 'Wiki 名「破绽」；项目 breach 显示名「破绽(守备威力降低)」' },
  SlashTakeDamageUp: { id: 'slash_fragile', evidence: 'Wiki 名「斩击易损」' },
  PenetrateTakeDamageUp: { id: 'pierce_fragile', evidence: 'Wiki 名「突刺易损」' },
  HitTakeDamageUp: { id: 'blunt_fragile', evidence: 'Wiki 名「打击易损」' },
  SlashDamageUp: { id: 'slash_dmg_up', evidence: 'Wiki 名「斩击伤害强化」' },
  PenetrateDamageUp: { id: 'pierce_dmg_up', evidence: 'Wiki 名「突刺伤害强化」' },
  HitDamageUp: { id: 'blunt_dmg_up', evidence: 'Wiki 名「打击伤害强化」' },
  AttackDmgUp: { id: 'dmg_up', evidence: 'Wiki 名「伤害强化」' },
  AttackDmgDown: { id: 'dmg_down', evidence: 'Wiki 名「伤害弱化」' },
  WrathDamageUp: { id: 'wrath_dmg_up', evidence: 'Wiki 名「暴怒伤害强化」' },
  LustDamageUp: { id: 'lust_dmg_up', evidence: 'Wiki 名「色欲伤害强化」' },
  SlothDamageUp: { id: 'sloth_dmg_up', evidence: 'Wiki 名「怠惰伤害强化」' },
  GluttonyDamageUp: { id: 'gluttony_dmg_up', evidence: 'Wiki 名「暴食伤害强化」' },
  GloomDamageUp: { id: 'gloom_dmg_up', evidence: 'Wiki 名「忧郁伤害强化」' },
  PrideDamageUp: { id: 'pride_dmg_up', evidence: 'Wiki 名「傲慢伤害强化」' },
  EnvyDamageUp: { id: 'envy_dmg_up', evidence: 'Wiki 名「嫉妒伤害强化」' },
  WrathProtection: { id: 'wrath_protection', evidence: 'Wiki 名「暴怒守护」' },
  SlashProtection: { id: 'slash_protection', evidence: 'Wiki 名「斩击守护」' },
  PenetrateProtection: { id: 'pierce_protection', evidence: 'Wiki 名「突刺守护」' },
  HitProtection: { id: 'blunt_protection', evidence: 'Wiki 名「打击守护」' },
};

function buildKeywordMap(statusDefs, wikiTable) {
  const wikiByKey = new Map();
  for (const row of wikiTable.data) {
    if (!row[1]) continue;
    wikiByKey.set(String(row[1]), { name: row[0], type: row[6], keyword: row[5], desc: row[7] });
  }
  // 项目状态名 → id（三种归一形态都进索引；冲突则记 null，不猜）
  const byName = new Map();
  for (const [id, name] of Object.entries(statusDefs)) {
    for (const k of nameKeys(name)) {
      if (byName.has(k) && byName.get(k) !== id) byName.set(k, null);
      else byName.set(k, id);
    }
  }
  // 收集实际出现过的 buffKeyword
  const skills = readJson(path.join(OFFICIAL, 'index/skills.merged.json')).skills;
  const refs = new Map();
  for (const sk of Object.values(skills)) {
    const walk = (a) => {
      if (!a) return;
      for (const x of a) {
        const k = x.buffData && x.buffData.buffKeyword;
        if (k) refs.set(k, (refs.get(k) || 0) + 1);
      }
    };
    for (const c of sk.coinList || []) walk(c.abilityScriptList);
    walk(sk.abilityScriptList);
  }

  const out = [];
  for (const [keyword, n] of [...refs.entries()].sort((a, b) => b[1] - a[1])) {
    const w = wikiByKey.get(keyword) || null;
    let statusId = null;
    let by = null;
    if (ALIAS[keyword]) {
      statusId = ALIAS[keyword].id;
      by = 'alias';
    } else if (w) {
      for (const k of nameKeys(w.name)) {
        const hit = byName.get(k);
        if (hit) { statusId = hit; by = 'wiki-name'; break; }
      }
    }
    if (statusId && !statusDefs[statusId]) statusId = null;   // 别名写错就降级，不静默生成
    out.push({
      keyword,
      refs: n,
      wikiName: w ? w.name : null,
      wikiDesc: w ? String(w.desc || '').replace(/\s+/g, ' ').slice(0, 160) : null,
      statusId,
      matchedBy: statusId ? by : null,
      evidence: statusId
        ? (ALIAS[keyword] ? ALIAS[keyword].evidence : `Wiki Data:Buff 行 name=「${w.name}」→ STATUS_TYPES.id=${statusId}`)
        : (w ? 'Wiki 有名但项目无对应状态 id' : 'Wiki Data:Buff 表无此 keyword'),
    });
  }
  return out;
}

/* ───────────────────────── 4. 脚本分类 ───────────────────────── */

function classify(name, kwMap) {
  const m = name.match(/^GiveBuffOn([A-Za-z0-9]+)$/);
  if (!m) return { family: guessFamily(name), status: 'pending', reason: '不属于 GiveBuffOn* 白名单文法（P9b 只收这一族）' };
  const when = m[1];
  const rule = WHEN_RULES[when];
  if (!rule) return { family: 'GiveBuffOn*', status: 'pending', reason: `when「${when}」含附加条件或未取证` };
  return { family: 'GiveBuffOn*', when, event: rule.event, note: rule.note, status: 'rule-ok' };
}

function guessFamily(name) {
  if (/^CoinScaleAdder/.test(name)) return 'CoinScaleAdder*';
  if (/^AttackDmgUp/.test(name)) return 'AttackDmgUp*';
  if (/^SkillPower(Result)?Adder/.test(name)) return 'SkillPowerAdder*';
  if (/^Parrying/.test(name)) return 'Parrying*';
  if (/^CriticalDmgUp/.test(name)) return 'CriticalDmgUp*';
  if (/^VibrationExplosion|^VEOn|^SwitchVibration|^ConvertVibration/.test(name)) return 'Vibration*';
  if (/^UseBuffAllStack/.test(name)) return 'UseBuffAllStack*';
  if (/^AddTauntOnUse/.test(name)) return 'AddTauntOnUse*';
  if (/^UseBullet/.test(name)) return 'UseBullet*';
  if (/^Hide|^Hidden/.test(name)) return 'Hidden*';
  if (/^\d+(_\d+)?$/.test(name)) return 'numeric-id';
  return 'other';
}

/* ───────────────────────── 5. 主流程 ───────────────────────── */

const statusDefs = loadStatusDefs();
const wikiTable = readJson(path.join(ROOT, 'wiki-cache/Data-Buff.tabx.full.json'));
const keywords = buildKeywordMap(statusDefs, wikiTable);
const kwIndex = new Map(keywords.map((k) => [k.keyword, k]));

const skills = readJson(path.join(OFFICIAL, 'index/skills.merged.json')).skills;
const scriptRefs = new Map();      // scriptName → { refs, keywords:Set, targets:Set, shapes:Set, occurrences:[] }
for (const sk of Object.values(skills)) {
  const walk = (arr) => {
    if (!arr) return;
    for (const x of arr) {
      if (!x || !x.scriptName) continue;
      const rec = scriptRefs.get(x.scriptName) || { refs: 0, keywords: new Set(), targets: new Set(), shapes: new Set(), occurrences: [] };
      rec.refs++;
      const b = x.buffData || {};
      if (b.buffKeyword) rec.keywords.add(b.buffKeyword);
      if (b.target) rec.targets.add(b.target);
      const dims = [];
      if (b.stack) dims.push('stack');
      if (b.turn) dims.push('turn');
      if (b.activeRound) dims.push('activeRound');
      if (x.turnLimit) dims.push('turnLimit');
      rec.shapes.add(dims.join('+') || 'none');
      rec.occurrences.push({ buffData: b, turnLimit: x.turnLimit || 0 });
      scriptRefs.set(x.scriptName, rec);
    }
  };
  for (const c of sk.coinList || []) walk(c.abilityScriptList);
  walk(sk.abilityScriptList);
}

/**
 * 逐**出现**判定可生成性。
 * 名字只决定「何时 / 动作种类」；关键字、作用对象、载荷是**每条 occurrence 自带的**，
 * 所以必须按出现逐条校验 —— 同名脚本在不同技能里挂不同 buff/目标是很常见的。
 */
function occurrenceBlocker(script) {
  const b = script.buffData || {};
  if (!b.buffKeyword) return '缺 buffKeyword';
  const k = kwIndex.get(b.buffKeyword);
  if (!k || !k.statusId) return `buffKeyword「${b.buffKeyword}」未落到引擎状态`;
  if (!b.target) return '缺 target';
  if (!TARGET_RULES[b.target]) return `作用对象「${b.target}」无引擎表达`;
  if (b.activeRound) return 'activeRound>0（延迟到下回合）无引擎表达';
  if (script.turnLimit) return 'turnLimit（每回合限次）无引擎表达';
  if (!b.stack && !b.turn) return 'stack/turn 全为 0，施加量为空';
  return null;
}

const scripts = [];
const skipHistogram = {};
let occurrences = 0;
let ruleOccurrences = 0;
let generatable = 0;
for (const [name, rec] of [...scriptRefs.entries()].sort((a, b) => b[1].refs - a[1].refs)) {
  const c = classify(name, kwIndex);
  const v = { scriptName: name, refs: rec.refs, family: c.family };
  if (c.when) v.when = c.when;
  if (c.event) v.event = c.event;
  if (c.note) v.note = c.note;
  v.keywords = [...rec.keywords];
  v.targets = [...rec.targets];
  v.shapes = [...rec.shapes];

  // 逐出现统计（同一 scriptName 的每条 occurrence 各自判定）
  let ok = 0;
  for (const occ of rec.occurrences) {
    occurrences++;
    if (c.status !== 'rule-ok') continue;      // 文法未过 → 不参与可生成统计（原因已记在脚本级）
    ruleOccurrences++;
    const blocker = occurrenceBlocker(occ);
    if (blocker) skipHistogram[blocker] = (skipHistogram[blocker] || 0) + 1;
    else { ok++; generatable++; }
  }
  v.generatable = ok;
  v.skipped = rec.refs - ok;

  if (c.status !== 'rule-ok') {
    v.status = 'pending';
    v.reason = c.reason;
  } else {
    v.status = 'approved';
    v.actionByTarget = { Self: 'gain_status', Target: 'apply_status' };
    v.evidence = [
      `文法: GiveBuffOn${c.when} → ${c.event}（${c.note}）`,
      '作用对象: buffData.target → Self:gain_status / Target:apply_status',
      '状态: buffData.buffKeyword → buff-keywords.json 的 statusId（Wiki Data:Buff 行 + 别名表）',
      '数值: stack→potency / turn→count（见 numericEvidence 三处原文锚点）',
    ];
    if (ok === 0) v.note2 = '本名字下没有任何一条 occurrence 满足生成条件（见 reasonByOccurrence 汇总）';
  }
  scripts.push(v);
}

const approved = scripts.filter((s) => s.status === 'approved');
const totalRefs = scripts.reduce((s, x) => s + x.refs, 0);

const kwOut = {
  schema: 1,
  generatedBy: 'tools/official/build-script-map.mjs',
  source: 'data/official/index/skills.merged.json + wiki-cache/Data-Buff.tabx.full.json + js/constants.js',
  numericEvidence: NUMERIC_EVIDENCE,
  count: keywords.length,
  resolved: keywords.filter((k) => k.statusId).length,
  unresolved: keywords.filter((k) => !k.statusId).length,
  keywords,
};

const mapOut = {
  schema: 1,
  generatedBy: 'tools/official/build-script-map.mjs',
  note: '只有 status=approved 的脚本会被 build-units.mjs 生成 effects；pending 一律留空并带 reason。',
  numericEvidence: NUMERIC_EVIDENCE,
  grammar: { when: WHEN_RULES, target: TARGET_RULES },
  counts: {
    scripts: scripts.length,
    approved: approved.length,
    pending: scripts.length - approved.length,
    occurrences,
    ruleOccurrences,
    refsTotal: totalRefs,
    refsGeneratable: generatable,
    coverage: ruleOccurrences ? Number((generatable / ruleOccurrences).toFixed(4)) : 0,
  },
  skipHistogram,
  byFamily: scripts.reduce((acc, s) => { acc[s.family] = (acc[s.family] || 0) + 1; return acc; }, {}),
  scripts,
};

if (CHECK) {
  const cur = readJson(path.join(MAPS, 'script-map.json'));
  const curKw = readJson(path.join(MAPS, 'buff-keywords.json'));
  const same = JSON.stringify(cur.counts) === JSON.stringify(mapOut.counts)
    && JSON.stringify(curKw.count) === JSON.stringify(kwOut.count)
    && cur.scripts.length === mapOut.scripts.length;
  if (!same) { console.error('❌ script-map 与重算结果不一致，请重跑 build-script-map.mjs'); process.exit(1); }
  console.log(`✅ script-map 一致：${mapOut.counts.approved} approved / ${mapOut.counts.pending} pending（覆盖引用 ${(mapOut.counts.coverage * 100).toFixed(1)}%）`);
  process.exit(0);
}

writeJson(path.join(MAPS, 'buff-keywords.json'), kwOut);
writeJson(path.join(MAPS, 'script-map.json'), mapOut);

console.log('script-map 生成完成');
console.log(`  脚本名 ${scripts.length} 个 / 引用 ${totalRefs} 次`);
console.log(`  规则 approved ${approved.length} 个（pending ${scripts.length - approved.length}）`);
console.log(`  逐出现可生成 ${generatable} / ${ruleOccurrences} 次（已过文法的出现）= ${(mapOut.counts.coverage * 100).toFixed(1)}%；全量 ${occurrences} 次的 ${(generatable / occurrences * 100).toFixed(1)}%`);
console.log(`  buffKeyword ${keywords.length} 个 → 已落引擎状态 ${kwOut.resolved} / 未落 ${kwOut.unresolved}`);
const top = approved.filter((s) => s.generatable).slice(0, 12).map((s) => `${s.scriptName}(${s.generatable}/${s.refs})`).join(' ');
console.log('  头部 approved: ' + top);
console.log('  跳过原因 Top5: ' + Object.entries(skipHistogram).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${k}×${v}`).join(' | '));
