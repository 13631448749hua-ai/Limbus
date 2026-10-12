/**
 * js/icons.js - 简易内联 SVG 图标库
 * 所有图标为 24x24 描边风格，颜色继承 currentColor。
 * 用法: icon('slash') 或 ICONS.slash
 * 已内嵌 <svg> 标签，可直接插入 innerHTML。
 */
(function () {
    const W = (inner, vb) =>
        `<svg class="ic" viewBox="${vb || '0 0 24 24'}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;

    const ICONS = {
        // 伤害类型
        slash:  W('<path d="M14.5 3.5 20.5 9.5 9 21l-5.5 1.5L5 17 16.5 5.5z"/><path d="M13 8l3 3"/>'),
        pierce: W('<path d="M3 18 19 4"/><path d="M13 4h6v6"/><path d="M3 21l3-3"/>'),
        blunt:  W('<rect x="4" y="3" width="12" height="7" rx="1" transform="rotate(45 10 6.5)"/><path d="M11 13 5 19"/><path d="M14 16l4 4"/>'),
        // 战斗/结果
        swords: W('<path d="M3 3l7 7"/><path d="M3 3v4h1"/><path d="M21 3l-7 7"/><path d="M21 3v4h-1"/><path d="M6 14l4 4"/><path d="M14 14l-4 4 2 2 4-4z"/><path d="M18 10l-4 4 2 2"/>'),
        skull:  W('<circle cx="12" cy="10" r="7"/><path d="M8 21v-3"/><path d="M12 21v-4"/><path d="M16 21v-3"/><circle cx="9.2" cy="9.5" r="1.3" fill="currentColor" stroke="none"/><circle cx="14.8" cy="9.5" r="1.3" fill="currentColor" stroke="none"/>'),
        trophy: W('<path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 5H4a3 3 0 0 0 3 4"/><path d="M17 5h3a3 3 0 0 1-3 4"/><path d="M12 14v3"/><path d="M8 21h8"/><path d="M10 17h4v4h-4z"/>'),
        shield: W('<path d="M12 3l8 3v6c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V6z"/>'),
        wind:   W('<path d="M3 8h9a3 3 0 1 0-3-3"/><path d="M3 12h13a3 3 0 1 1-3 3"/><path d="M3 16h6a2.5 2.5 0 1 1-2.5 2.5"/>'),
        swap:   W('<path d="M17 3l4 4-4 4"/><path d="M21 7H8"/><path d="M7 21l-4-4 4-4"/><path d="M3 17h13"/>'),
        coin:   W('<circle cx="12" cy="12" r="8"/><path d="M12 8v8"/><path d="M9 10.5h6M9 13.5h6"/>'),
        drop:   W('<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>'),
        // 编辑器 / 导航
        wrench: W('<path d="M14.7 6.3a4.5 4.5 0 0 0-6 6L3 18l3 3 5.7-5.7a4.5 4.5 0 0 0 6-6L14 13l-3-3z"/>'),
        users:  W('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 5a3.5 3.5 0 0 1 0 7"/><path d="M17.5 14.5a6.5 6.5 0 0 1 4 5.5"/>'),
        spark:  W('<path d="M12 2l1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8z"/><path d="M19 17l.9 2.1L22 20l-2.1.9L19 23l-.9-2.1L16 20l2.1-.9z"/>'),
        data:   W('<ellipse cx="12" cy="5.5" rx="8" ry="2.8"/><path d="M4 5.5V18c0 1.6 3.6 2.9 8 2.9s8-1.3 8-2.9V5.5"/><path d="M4 11.8c0 1.6 3.6 2.9 8 2.9s8-1.3 8-2.9"/>'),
        home:   W('<path d="M3 11l9-8 9 8"/><path d="M5 9.5V21h5v-6h4v6h5V9.5"/>'),
        // 操作
        save:   W('<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v5h7V3"/><path d="M8 21v-7h8v7"/>'),
        download: W('<path d="M12 3v12"/><path d="M7 11l5 5 5-5"/><path d="M4 21h16"/>'),
        upload: W('<path d="M12 17V5"/><path d="M7 9l5-5 5 5"/><path d="M4 21h16"/>'),
        refresh: W('<path d="M20 8a8 8 0 1 0 2 6"/><path d="M20 3v5h-5"/>'),
        warn:   W('<path d="M12 3 2.5 20h19z"/><path d="M12 9v5"/><circle cx="12" cy="17.2" r="0.6" fill="currentColor" stroke="none"/>'),
        tip:    W('<path d="M9 18h6"/><path d="M10 21h4"/><path d="M12 3a6 6 0 0 1 3.5 10.9c-.8.6-1.5 1.2-1.5 2.1h-4c0-.9-.7-1.5-1.5-2.1A6 6 0 0 1 12 3z"/>'),
        lock:   W('<rect x="5" y="11" width="14" height="9" rx="1.5"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
        close:  W('<path d="M6 6l12 12"/><path d="M18 6 6 18"/>'),
        plus:   W('<path d="M12 5v14"/><path d="M5 12h14"/>'),
        search: W('<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/>'),
        edit:   W('<path d="M4 20h4L20.5 7.5a2.1 2.1 0 0 0-3-3L5 17z"/><path d="M13.5 6.5l3 3"/>'),
        trash:  W('<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v6M14 11v6"/>'),
        crown:  W('<path d="M3 18h18"/><path d="M4 18 3 7l5 4 4-6 4 6 5-4-1 11z"/>'),
        target: W('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="0.8" fill="currentColor" stroke="none"/>'),
        book:   W('<path d="M4 4h7a3 3 0 0 1 3 3v13a2.5 2.5 0 0 0-2.5-2.5H4z"/><path d="M20 4h-4a3 3 0 0 0-2 .8"/><path d="M20 4v13.5h-6.5"/>'),
    };

    window.ICONS = ICONS;
    window.icon = function (name, cls) {
        const svg = ICONS[name] || '';
        return cls ? svg.replace('class="ic"', `class="ic ${cls}"`) : svg;
    };
})();
