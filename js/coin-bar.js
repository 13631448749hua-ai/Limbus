/**
 * js/coin-bar.js — 拼点/攻击硬币条可视化（任务 #13，纯渲染层）
 * 原则：只读一个记录数组 window.coinVisualLog，不反向触碰战斗逻辑。
 * 战斗侧只需在硬币结算处调用 window.coinVisualRecord({...})（模块缺席时为空操作）。
 *
 * 记录条目格式：
 *   { unit:'罗佳', coins:[ { side:'heads'|'tails',
 *                           type:'normal'|'red'|'severed'|'indestructible',
 *                           destroyed:false } ] }
 *   · type:'red'   = 赤红/不可摧毁硬币（coin-red.png 基准，✦ 由 indestructible 标注）
 *   · type:'severed' = 截除硬币（绿）
 *   · destroyed = 拼点失败被摧毁 → 硬币直接消失（不渲染，符合 Wiki「摧毁即失效」）
 * 渲染：在 #coin-bar（不存在则自动创建于 #battle-log 之前）输出一排真实素材硬币。
 * 反面/碎红等外观全部是 CSS 滤镜派生（见 .cb-coin 变体类），素材只有三张。
 */
(function () {
  if (window.coinVisualLog === undefined) window.coinVisualLog = [];

  const CSS = `
  #coin-bar { display:flex; gap:14px; flex-wrap:wrap; align-items:flex-end; margin:8px 0 10px; }
  .cb-group { display:flex; gap:10px; align-items:flex-end; padding:6px 10px; border:1px solid #2e2e44;
              border-radius:10px; background:rgba(0,0,0,.25); }
  .cb-unit { font-size:.68rem; color:#c9a35c; margin-right:4px; align-self:center; }
  .cb-coin { width:46px; height:46px; position:relative; }
  .cb-coin img { width:46px; height:46px; object-fit:contain; mix-blend-mode:screen;
                 filter:drop-shadow(0 2px 4px #000); }
  .cb-coin.tails img { filter:grayscale(1) sepia(.55) hue-rotate(-12deg) brightness(.34); }          /* 普通·反面 = 深褐 */
  .cb-coin.red.tails img { filter:grayscale(1) sepia(.55) hue-rotate(-12deg) brightness(.34); }      /* 红·反面 = 暗红 */
  .cb-coin.red.shatter img { filter:hue-rotate(-16deg) saturate(1.3) brightness(.34); }              /* 红·碎裂反面 = 暗红 */
  .cb-coin.shatter::after { content:""; position:absolute; inset:0;
      background:linear-gradient(128deg, transparent 42%, rgba(18,8,4,.9) 44%, rgba(18,8,4,.9) 47%, transparent 49%),
                 linear-gradient(52deg, transparent 40%, rgba(18,8,4,.9) 42%, rgba(18,8,4,.9) 45%, transparent 47%),
                 linear-gradient(100deg, transparent 60%, rgba(18,8,4,.8) 62%, rgba(18,8,4,.8) 64%, transparent 66%); }
  .cb-coin.indestructible::before { content:"✦"; position:absolute; top:-8px; right:-5px;
                                    color:#7fd4ff; font-size:.7rem; z-index:2; }
  .cb-coin .cb-i { position:absolute; bottom:-13px; left:50%; transform:translateX(-50%);
                   font-size:.58rem; color:#9a9ab8; white-space:nowrap; }`;

  function ensureStyle() {
    if (document.getElementById('coin-bar-style')) return;
    const st = document.createElement('style');
    st.id = 'coin-bar-style';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function ensureContainer() {
    let bar = document.getElementById('coin-bar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'coin-bar';
      const log = document.getElementById('battle-log');
      (log && log.parentNode) ? log.parentNode.insertBefore(bar, log)
                              : document.body.appendChild(bar);
    }
    return bar;
  }

  const IMG = {
    normal: 'assets/coins/coin-normal.png',
    red: 'assets/coins/coin-red.png',
    severed: 'assets/coins/coin-severed.png',
    indestructible: 'assets/coins/coin-indestructible.png'
  };

  /** 渲染 window.coinVisualLog 里**最近一条**记录（每次攻击/拼点覆盖上一条） */
  function render() {
    ensureStyle();
    const bar = ensureContainer();
    const entry = window.coinVisualLog[window.coinVisualLog.length - 1];
    if (!entry || !Array.isArray(entry.coins)) { bar.innerHTML = ''; return; }
    let html = `<div class="cb-group"><span class="cb-unit">${entry.unit || ''}</span>`;
    entry.coins.forEach((c, i) => {
      if (c.destroyed) return;                               // 被摧毁 → 直接消失
      const cls = ['cb-coin', c.side === 'tails' ? 'tails' : '', c.type === 'red' ? 'red' : '',
                   c.type === 'indestructible' ? 'indestructible' : '',
                   c.shatter ? 'shatter' : ''].filter(Boolean).join(' ');
      const img = IMG[c.type] || IMG.normal;
      const idx = (c.side === 'tails' ? '反' : '正') + (i + 1);
      html += `<div class="${cls}"><img src="${img}" alt=""><span class="cb-i">${idx}</span></div>`;
    });
    html += '</div>';
    bar.innerHTML = html;
  }

  /** 战斗侧调用：记录并立即刷新 */
  window.coinVisualRecord = function (entry) {
    window.coinVisualLog.push(entry);
    if (window.coinVisualLog.length > 50) window.coinVisualLog.shift();
    try { render(); } catch (e) { /* 渲染失败不影响战斗 */ }
  };
  window.renderCoinBar = render;
})();
