const fs = require("fs");

// 1. Чиним rebuild-clean.js по точному якорю soundBtn (который гарантированно есть на экране)
let reb = fs.readFileSync("rebuild-clean.js", "utf8");

// Удаляем любые остатки сломанных кнопок, если они были
reb = reb.replace(/<button id="(mtfModeBtn|strong80Btn|stepPivBtn)"[\s\S]*?<\/button>/g, "");

const panelButtons = `<button id="mtfModeBtn" onclick="window.mtfOnlyMode=!window.mtfOnlyMode;this.textContent=window.mtfOnlyMode?'Зоны: ТОЛЬКО 4H/1D':'Зоны: ВСЕ (Лок+4H/1D)';this.style.background=window.mtfOnlyMode?'rgba(122,224,255,0.18)':'transparent';if(typeof renderOverlay==='function')renderOverlay();" style="border-color:#7ae0ff;color:#7ae0ff;font-weight:bold">Зоны: ВСЕ (Лок+4H/1D)</button><button id="strong80Btn" onclick="window.strong80Mode=(window.strong80Mode===false);this.textContent=window.strong80Mode!==false?'Сила: 80%+':'Сила: ВСЕ';this.style.background=window.strong80Mode!==false?'rgba(0,255,136,0.18)':'transparent';if(typeof renderOverlay==='function')renderOverlay();" style="border-color:#00ff88;color:#00ff88;background:rgba(0,255,136,0.18);font-weight:bold">Сила: 80%+</button><button id="stepPivBtn" onclick="window.hideStepPivots=!window.hideStepPivots;this.textContent=window.hideStepPivots?'Пивоты: ВЫКЛ':'Пивоты: ЛИНИИ';this.style.background=!window.hideStepPivots?'rgba(255,209,102,0.18)':'transparent';if(typeof renderOverlay==='function')renderOverlay();" style="border-color:#ffd166;color:#ffd166;background:rgba(255,209,102,0.18);font-weight:bold">Пивоты: ЛИНИИ</button>`;

if (reb.includes('id="soundBtn"')) {
  reb = reb.replace('<button id="soundBtn"', panelButtons + '<button id="soundBtn"');
  console.log("[OK] Кнопки вставлены перед soundBtn!");
} else {
  console.log("[ERR] Не найден soundBtn в rebuild-clean.js");
}

// 2. Проверяем и чиним вызов buildStepPivots в server.js (чтобы пивоты рисовались длинными линиями через весь период)
let srv = fs.readFileSync("server.js", "utf8");
if (!srv.includes("data.stepPivots")) {
  srv = srv.replace(
    "data.pivots = liqZones.calcPivotLevels(pivotSource);",
    'data.pivots = liqZones.calcPivotLevels(pivotSource); data.stepPivots = liqZones.buildStepPivots ? liqZones.buildStepPivots(pivotSource, data.candles, timeframe) : [];'
  );
  fs.writeFileSync("server.js", srv, "utf8");
  console.log("[OK] server.js обновлён");
}

fs.writeFileSync("rebuild-clean.js", reb, "utf8");
