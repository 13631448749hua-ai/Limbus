/**
 * 模块：系统入口 (Main Entry) - Ver 44.0 (Faust Refined)
 * 说明：浮士德已经清理了所有不必要的补丁，并将功能整合至核心模块。
 * 现在，这个入口仅仅负责初始化。
 */
window.onload = function() {
    console.log("Limbus Sim System Booting... Ver 2.0 (Team Combat)");

    // 初始化数据
    if (window.loadData) window.loadData();
    if (window.loadStatusData) window.loadStatusData();

    // 路由判断
    if (document.getElementById('battlefield')) {
        console.log("Mode: Battle");
        if (window.initBattlePage) window.initBattlePage();
    } 
    else if (document.getElementById('unit-list-container')) {
        console.log("Mode: Editor (Unit)");
        if (window.initEditorPage) window.initEditorPage();
    }
    // ★ 2026-10-25（任务 #9）：人格编辑器改为 LCT 式单页（editor.html），
    //   列表与编辑同屏 → 原来的 unit_editor.html 独立页分支已删除。
    else if (document.getElementById('status-list-container')) {
        console.log("Mode: Status Editor");
        if (window.renderStatusList) window.renderStatusList();
    }
    else if (document.getElementById('export-area')) {
        console.log("Mode: Data Manager");
        if (window.updateStats) window.updateStats();
    }
};