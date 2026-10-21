/**
 * tools/official/build-passive-effects.mjs — P9c-b 被动逐条取证 → 效果生成
 *
 * 输入：
 *   data/official/maps/passive-index.json        台账（665 个唯一被动 / 920 引用）
 *   wiki-cache/passives/<prefix>-<sinner>.json   逐罪人取证原文（Data:Personalitypassives.json）
 *   data/official/maps/passive-authored.json     人工手写效果（**唯一**允许出现 effects 的地方）
 *   data/official/maps/buff-keywords.json        中文状态名 → statusId（只认已落地的 50 个）
 *
 * 输出：
 *   data/official/maps/passive-effects.json
 *
 * 铁律：
 *   · 没有原文（no row）→ not-on-wiki，**不猜**
 *   · 引用项目未落地状态 → status-missing，**不新建状态**
 *   · 引擎没有的能力 → engine-gap:<tag>，**不硬挂成近似效果**
 *   · 只有 passive-authored.json 里显式写了 effects 的条目才会成为 approved / partial
 *   · partial 必须带非空 missing（写明哪几条条款没落地），否则视为不诚实 → 报错
 *
 * 用法：
 *   node tools/official/build-passive-effects.mjs            # 生成
 *   node tools/official/build-passive-effects.mjs --check     # 只校验输出与重算一致
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const P = (...a) => path.join(ROOT, ...a);
const J = (p) => JSON.parse(fs.readFileSync(P(p), 'utf8'));
const CHECK = process.argv.includes('--check');

const OUT_REL = 'data/official/maps/passive-effects.json';
const AUTH_REL = 'data/official/maps/passive-authored.json';
const EVID_DIR = 'wiki-cache/passives';

/* ---------- 引擎能力清单（从源码提取，避免手抄漂移） ---------- */
function extractCaseNames(src, anchor) {
  const i = src.indexOf(anchor);
  if (i < 0) throw new Error('找不到锚点: ' + anchor);
  const start = src.indexOf('{', i);
  let depth = 0;
  let end = start;
  for (let k = start; k < src.length; k++) {
    const c = src[k];
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) { end = k; break; } }
  }
  const body = src.slice(start, end);
  const set = new Set();
  for (const m of body.matchAll(/case '([a-z_0-9]+)':/g)) set.add(m[1]);
  return set;
}
// ⚠ 锚点必须是 switch 本身：`window.executeAction = function(evt, u, target, context = {})`
//   的参数默认值 `{}` 会被大括号配对算法当成函数体，导致 extractCaseNames 返回空集
const coreSrc = fs.readFileSync(P('js/core_logic.js'), 'utf8');
const ACTIONS = extractCaseNames(coreSrc, 'switch (evt.action)');
const CONDS = extractCaseNames(coreSrc, 'switch (condObj.type)');
// ★ 条件组合 any/all 是**在 switch 之前**提前 return 的（checkCondition 头部），
//   所以 case 提取拿不到它们。它们确实是引擎能力，与 verify-official-passives ⑧ 同口径放行。
for (const t of ['any', 'all']) {
  if (coreSrc.includes(`condObj.type === '${t}'`)) CONDS.add(t);
}
if (!ACTIONS.size || !CONDS.size) {
  console.error(`❌ 引擎能力提取失败：actions=${ACTIONS.size} conditions=${CONDS.size}`);
  process.exit(1);
}

/* ---------- 词表 ---------- */
const kw = J('data/official/maps/buff-keywords.json');
const nameToStatusId = new Map();
for (const k of kw.keywords) {
  if (!k.statusId) continue;
  if (k.wikiName) nameToStatusId.set(k.wikiName, k.statusId);
  if (k.keyword) nameToStatusId.set(k.keyword, k.statusId);
}
const LANDED = new Set(kw.keywords.filter((k) => k.statusId).map((k) => k.statusId));

/* ---------- 证据汇总 ---------- */
const evidFiles = fs.existsSync(P(EVID_DIR))
  ? fs.readdirSync(P(EVID_DIR)).filter((f) => f.endsWith('.json')).sort()
  : [];
const evidence = new Map();   // passiveId → row
const evidenceMeta = [];
for (const f of evidFiles) {
  const data = J(path.join(EVID_DIR, f));
  evidenceMeta.push({ file: f, sinner: data.sinner, count: (data.rows || []).length });
  for (const r of data.rows || []) evidence.set(Number(r.id), { ...r, _sinner: data.sinner, _file: f });
}

/* ---------- 人工效果 ---------- */
const authored = fs.existsSync(P(AUTH_REL)) ? J(AUTH_REL) : { entries: [] };
const authoredById = new Map(authored.entries.map((e) => [Number(e.passiveId), e]));

/* ---------- 原文归一化（证据文件保真，口径统一在这里做） ---------- */
// {{状态2|名称|2=别名|3=…|4=…}} → [名称]；名称位为空时取 |2= 的别名
function normalizeDesc(s) {
  if (!s) return '';
  let t = String(s).replace(/\{\{状态2\|([^}]*)\}\}/g, (_, inner) => {
    const parts = inner.split('|').map((x) => x.trim());
    let name = parts[0];
    if (!name) {
      for (const p of parts.slice(1)) {
        const m = /^2=(.+)$/.exec(p);
        if (m) { name = m[1]; break; }
      }
    }
    return '[' + name + ']';
  });
  t = t.replace(/<br\s*\/?>/gi, '\n');
  t = t.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1');
  return t.trim();
}

/* ---------- 分类 ---------- */
const TOKEN_RE = /\[([^\[\]]+)\]/g;
// 方括号里的「不是状态」的词：抗性档次（[脆弱]/[致命]/[×1] 之类）
const NON_STATUS = new Set(['脆弱', '致命', '普通', '抵抗', '耐性', '免疫', '无效', '吸收']);
const isNonStatusToken = (t) => NON_STATUS.has(t) || /^[×xX]/.test(t) || /^[\d.]+$/.test(t);

// 引擎没有的能力（描述里出现即判 gap；tag → 正则）
// ★ 顺序即优先级（reason 取 flags 里第一个 engine-gap:*）：已有标签在前，P9d 新增的在后。
const GAPS = [
  ['messy-threshold-move', /混乱阈值/],
  ['sin-fragments', /罪孽碎片/],
  ['resonance-count', /共鸣数/],
  ['keyword-attribution', /视作|关键词/],
  ['discard-skill', /丢弃/],
  ['assist-attack', /援护攻击/],
  ['shield-condition', /护盾/],
  ['random-weapon', /武器均会随机决定/],
  ['delayed-unless-branch', /本场战斗中|每场关卡/],
  /* ── P9d-b 新增：每条都对应一处引擎缺失通道，不是"写不动就换个名字" ── */
  // 拼点阶段降对手拼点威力：mod_clash_power 只写 unit.tempModifiers（自身）
  ['target-clash-power', /(使|令)[^。\n]{0,15}拼点威力-\d/],
  // 「目标抗性为[脆弱]/[致命]」：引擎没有抗性档次条件（抵抗表存在，但没有 condObj）
  ['resistance-tier', /抗性为|\[脆弱\]|\[致命\]/],
  // 「攻击N名及以上的目标」：没有"本次技能目标数"条件
  ['multi-target-count', /攻击\d+名及以上的目标/],
  // 「有N%的概率」：p.chance 只被 trigger_reuse_coin 消费，apply_status 等无概率口
  ['random-chance', /\d+%的概率/],
  // 「技能X每回合最多使用N次」：引擎没有技能使用次数限制
  ['skill-use-limit', /每回合最多使用\d+次/],
  // 「自身恢复的理智值减少N%」：没有 spGainMult 标记（adjustSP 不读任何增益倍率）
  ['sp-gain-modifier', /恢复的?理智值减少\d+%/],
  // 「队伍中属于X的友方单位不低于N名」：没有按阵营标签统计友方
  ['faction-member-count', /属于[^，。\n]{0,12}的友方单位不低于\d+名/],
  // 「对本回合使用守备技能的目标」：_turnDefenseSkill 只存在于 battle_system 内部，无 condition
  ['target-defense-skill', /使用守备技能的目标/],
  // 罗佳 1090201：use_skill_as_counter 只写 _forcedCounterSkill，全库无读取点（空壳）
  ['counter-skill-override', /改为使用[^。\n]{0,24}进行反击/],
  // 「随机1种效果的强度」：没有随机挑状态的通道
  ['random-debuff-pick', /随机效果的强度/],
  // 最大速度值提升：STATUS_TYPES 有 max_speed_up 且 core 会读，但不在 buff-keywords 的 LANDED 白名单
  ['status-not-landed', /最大速度值\+\d/],
  // 「使施加的X额外+1」：施加状态时没有钩子（只能改成"命中时直接施加"，范围更宽 → 由手写条目承担）
  ['apply-time-bonus', /额外增加1(级|层)|额外\+1(级|层)/],
];
// 需要"按某属性挑队友/挑敌人"的目标选择器（引擎只有 first_ally / fastest_ally / all_allies / all_enemies）
const SELECTORS = [
  [/理智值最低的/, 'lowest-sp-ally'],
  [/理智值最高的/, 'highest-sp-ally'],
  [/体力上限最高的/, 'highest-maxhp'],
  [/体力上限最低的/, 'lowest-maxhp'],
  [/现存体力最低的/, 'lowest-hp'],
  [/现存体力比例最低的/, 'lowest-hp-ratio'],
  [/速度值最高的/, 'fastest'],
  [/速度值最低的/, 'slowest'],
  [/位于自身之后的/, 'positional'],
  [/层数最低的1名敌方单位/, 'lowest-status-enemy'],
];

function classify(id) {
  const row = evidence.get(id);
  if (!row) {
    return { status: 'deferred', reason: 'not-on-wiki', flags: ['not-on-wiki'], evidence: null };
  }
  // 升阶：官方技能合并规则是「高阶为准」，被动同口径 —— desc2 非空即取 desc2
  const useDesc2 = !!(row.desc2 && row.desc2.trim());
  const desc = normalizeDesc(useDesc2 ? row.desc2 : row.desc1);
  const ev = {
    sinner: row._sinner,
    where: row.where || null,
    trigger: row.trigger || null,
    level1: row.level1 === undefined ? null : row.level1,
    level2: row.level2 === undefined ? null : row.level2,
    formChosen: useDesc2 ? 2 : 1,
    desc: desc,
    desc1: normalizeDesc(row.desc1),
    desc2: normalizeDesc(row.desc2 || ''),
    source: `huijiwiki Data:Personalitypassives.json id::${id}`,
  };
  const flags = [];
  if (row.where === '支援') flags.push('supporter');

  const tokens = [...desc.matchAll(TOKEN_RE)].map((m) => m[1]).filter((t) => !isNonStatusToken(t));
  const missingStatus = [];
  for (const t of tokens) {
    const sid = nameToStatusId.get(t);
    if (!sid) {
      if (!missingStatus.includes(t)) missingStatus.push(t);
    }
  }
  for (const g of GAPS) if (g[1].test(desc)) flags.push('engine-gap:' + g[0]);
  const sel = [];
  for (const s of SELECTORS) if (s[0].test(desc)) sel.push(s[1]);

  let reason;
  if (flags.includes('supporter')) reason = 'supporter';
  else if (missingStatus.length) reason = 'status-missing';
  else if (flags.some((f) => f.startsWith('engine-gap:'))) {
    reason = flags.find((f) => f.startsWith('engine-gap:'));
  } else if (sel.length) reason = 'target-selector';
  else reason = 'needs-authoring';

  return {
    status: 'deferred',
    reason,
    flags,
    missingStatus,
    selectors: sel,
    evidence: ev,
  };
}

/* ---------- 组装 ---------- */
const idx = J('data/official/maps/passive-index.json');
const entries = [];
const hist = {};
let approved = 0; let partial = 0; let deferred = 0;
const errors = [];

for (const p of idx.passives) {
  const id = Number(p.passiveId);
  const base = {
    passiveId: id,
    name: null,
    refs: p.refs,
    kinds: p.kinds,
    personalityIds: p.personalityIds,
  };
  const a = authoredById.get(id);
  const cls = classify(id);
  if (cls.evidence) base.name = evidence.get(id).name;

  if (a) {
    // 人工效果必须自证：带 evidence 摘要 + 合法 action
    if (!a.evidence || !a.evidence.rule) errors.push(`${id} 缺少 evidence.rule（手写效果必须写依据）`);
    const effs = a.effects || [];
    if (!effs.length) errors.push(`${id} 手写条目 effects 为空`);
    for (const e of effs) {
      if (!ACTIONS.has(e.action)) errors.push(`${id} 未知 action: ${e.action}`);
      if (e.condition && e.condition.type && e.condition.type !== 'none' && !CONDS.has(e.condition.type)) {
        errors.push(`${id} 未知 condition: ${e.condition.type}`);
      }
      const sid = e.params && e.params.status_id;
      if (sid && !LANDED.has(sid)) errors.push(`${id} status_id 未落地: ${sid}`);
    }
    const missing = a.missing || [];
    const st = missing.length ? 'partial' : 'approved';
    if (st === 'partial') partial++; else approved++;
    hist[st] = (hist[st] || 0) + 1;
    entries.push({
      ...base,
      status: st,
      reason: missing.length ? 'partial' : 'complete',
      flags: cls.flags,
      evidence: {
        ...(cls.evidence || {}),
        rule: a.evidence ? a.evidence.rule : null,
        clauses: a.evidence ? (a.evidence.clauses || null) : null,
      },
      effects: effs,
      missing,
    });
    continue;
  }

  deferred++;
  hist[cls.reason] = (hist[cls.reason] || 0) + 1;
  entries.push({
    ...base,
    status: 'deferred',
    reason: cls.reason,
    flags: cls.flags,
    missingStatus: cls.missingStatus || [],
    selectors: cls.selectors || [],
    evidence: cls.evidence,
    effects: [],
    missing: [],
  });
}

if (errors.length) {
  console.error('❌ 手写条目校验失败：');
  errors.forEach((e) => console.error('   · ' + e));
  process.exit(1);
}

const out = {
  schema: 'passive-effects/1',
  generatedBy: 'tools/official/build-passive-effects.mjs',
  note: '每个被动都有终态：approved=全条款落地 / partial=部分条款（missing 列明未落地）/ deferred=有 reason 的原因码。没有原文的记 not-on-wiki，不猜。',
  engine: { actions: ACTIONS.size, conditions: CONDS.size },
  coverage: {
    totalPassives: idx.passives.length,
    coveredByEvidence: entries.filter((e) => e.evidence && e.evidence.desc).length,
    evidenceFiles: evidenceMeta,
  },
  counts: {
    total: entries.length,
    approved,
    partial,
    deferred,
    withEffects: entries.filter((e) => e.effects.length > 0).length,
  },
  reasonHistogram: hist,
  entries,
};

const body = JSON.stringify(out, null, 1) + '\n';

if (CHECK) {
  const cur = fs.existsSync(P(OUT_REL)) ? fs.readFileSync(P(OUT_REL), 'utf8') : '';
  const ok = cur === body;
  console.log(ok ? '✅ --check 一致' : '❌ --check 不一致（需重新生成）');
  process.exit(ok ? 0 : 1);
}

fs.mkdirSync(path.dirname(P(OUT_REL)), { recursive: true });
fs.writeFileSync(P(OUT_REL), body, 'utf8');

console.log('=== build-passive-effects ===');
console.log(`  引擎能力: actions=${ACTIONS.size} conditions=${CONDS.size}`);
console.log(`  证据文件: ${evidenceFilesLabel()}`);
console.log(`  覆盖: ${out.coverage.coveredByEvidence}/${idx.passives.length} 个被动有原文`);
console.log(`  终态: approved=${approved} partial=${partial} deferred=${deferred}`);
console.log('  原因分布: ' + Object.entries(hist).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}×${v}`).join(' | '));
console.log(`  → ${OUT_REL}`);

function evidenceFilesLabel() {
  return evidenceMeta.map((m) => `${m.sinner}(${m.count})`).join(' + ') || '（无）';
}
