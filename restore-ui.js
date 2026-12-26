const fs = require("fs");

// 1. В deep-mtf.js увеличиваем минимальный зазор на 4H/1D до 5.5% (чтобы на широком масштабе BTC 24k-68k плашки вообще не касались друг друга!)
let mtf = fs.readFileSync("deep-mtf.js", "utf8");
mtf = mtf.replace(/const minGapPct\s*=\s*isHTF\s*\?\s*[0-9.]+\s*:\s*[0-9.]+;/, "const minGapPct = isHTF ? 0.055 : 0.018;");
fs.writeFileSync("deep-mtf.js", mtf, "utf8");
console.log("[1/4] deep-mtf.js: зазор между зонами 4H/1D увеличен до 5.5% (без наложения)");

// 2. В liq-zones.js гарантируем наличие buildStepPivots и экспорт
let lz = fs.readFileSync("liq-zones.js", "utf8");
if (!lz.includes("function buildStepPivots")) {
  const stepFn = `
function buildStepPivots(periodCandles, mainCandles, tfMode = "15m") {
  if (!Array.isArray(periodCandles) || periodCandles.length < 2 || !Array.isArray(mainCandles) || !mainCandles.length) return [];
  const firstMainT = Number(mainCandles[0].time);
  const lastMainT = Number(mainCandles[mainCandles.length - 1].time);
  const segments = [];
  const startIdx = Math.max(1, periodCandles.length - 3);
  for (let i = startIdx; i < periodCandles.length; i++) {
    const prev = periodCandles[i - 1], curr = periodCandles[i], next = periodCandles[i + 1];
    const tStart = Math.max(firstMainT, Number(curr.time));
    const tEnd = next ? Number(next.time) : (lastMainT + 86400 * 30);
    if (tEnd <= firstMainT) continue;
    const H = Number(prev.high), L = Number(prev.low), C = Number(prev.close);
    const range = H - L;
    if (range <= 0) continue;
    const P = (H + L + C) / 3;
    const R1 = 2 * P - L, S1 = 2 * P - H;
    const R2 = P + range, S2 = P - range;
    const R3 = H + 2 * (P - L), S3 = L - 2 * (H - P);
    const R4 = R3 + range, S4 = S3 - range;
    const R5 = R4 + range, S5 = S4 - range;
    const digits = C < 0.1 ? 5 : C < 1 ? 4 : C < 100 ? 2 : 1;
    const fmt = v => Number(v.toFixed(digits));
    const levels = [
      { code: "R5", price: fmt(R5), color: "#f87171" },
      { code: "R4", price: fmt(R4), color: "#f87171" },
      { code: "R3", price: fmt(R3), color: "#60a5fa" },
      { code: "R2", price: fmt(R2), color: "#fb923c" },
      { code: "R1", price: fmt(R1), color: "#ef4444" },
      { code: "P",  price: fmt(P),  color: "#ffffff" },
      { code: "S1", price: fmt(S1), color: "#facc15" },
      { code: "S2", price: fmt(S2), color: "#4ade80" },
      { code: "S3", price: fmt(S3), color: "#38bdf8" },
      { code: "S4", price: fmt(S4), color: "#22c55e" },
      { code: "S5", price: fmt(S5), color: "#16a34a" }
    ].filter(x => x.price > 0);
    segments.push({ tStart, tEnd, isCurrent: i === periodCandles.length - 1, levels });
  }
  return segments;
}
`;
  lz = lz.replace("module.exports = {", stepFn + "\nmodule.exports = {\n  buildStepPivots,");
  fs.writeFileSync("liq-zones.js", lz, "utf8");
  console.log("[2/4] liq-zones.js: buildStepPivots добавлена");
} else {
  console.log("[2/4] liq-zones.js: buildStepPivots уже есть");
}

// 3. В server.js проверяем вызов buildStepPivots (используем месячные свечи на 4H/1D для глубокой сетки)
let srv = fs.readFileSync("server.js", "utf8");
srv = srv.replace(
  /data\.stepPivots\s*=[^;]+;/g,
  'data.stepPivots = liqZones.buildStepPivots ? liqZones.buildStepPivots((typeof monthData !== "undefined" && monthData.candles && monthData.candles.length >= 2) ? monthData.candles : pivotSource, data.candles, timeframe) : [];'
);
fs.writeFileSync("server.js", srv, "utf8");
console.log("[3/4] server.js: расчёт ступенчатых пивотов проверен");

// 4. Чиним панель кнопок в rebuild-clean.js (восстанавливаем все переключатели в аккуратный ряд)
let reb = fs.readFileSync("rebuild-clean.js", "utf8");

// Убираем сломанную вставку и собираем чистый блок кнопок после #spotModeBtn
reb = reb.replace(/<button id="strong80Btn"[\s\S]*?<button id="mtfModeBtn"[^>]*>[^<]*<\/button>/g, "");
reb = reb.replace(/<button id="mtfModeBtn"[^>]*>[^<]*<\/button>/g, "");

const cleanButtons = `<button id="mtfModeBtn" onclick="window.mtfOnlyMode=!window.mtfOnlyMode;this.textContent=window.mtfOnlyMode?'Зоны: ТОЛЬКО 4H/1D':'Зоны: ВСЕ (Лок+4H/1D)';this.style.background=window.mtfOnlyMode?'rgba(122,224,255,0.18)':'transparent';if(typeof renderOverlay==='function')renderOverlay();" style="border-color:#7ae0ff;color:#7ae0ff;font-weight:bold">Зоны: ВСЕ (Лок+4H/1D)</button><button id="strong80Btn" onclick="window.strong80Mode=(window.strong80Mode===false);this.textContent=window.strong80Mode!==false?'Сила: 80%+':'Сила: ВСЕ';this.style.background=window.strong80Mode!==false?'rgba(0,255,136,0.18)':'transparent';if(typeof renderOverlay==='function')renderOverlay();" style="border-color:#00ff88;color:#00ff88;background:rgba(0,255,136,0.18);font-weight:bold">Сила: 80%+</button><button id="stepPivBtn" onclick="window.hideStepPivots=!window.hideStepPivots;this.textContent=window.hideStepPivots?'Пивоты: ВЫКЛ':'Пивоты: ЛИНИИ';this.style.background=!window.hideStepPivots?'rgba(255,209,102,0.18)':'transparent';if(typeof renderOverlay==='function')renderOverlay();" style="border-color:#ffd166;color:#ffd166;background:rgba(255,209,102,0.18);font-weight:bold">Пивоты: ЛИНИИ</button>`;

reb = reb.replace(
  /(<button id="spotModeBtn"[^>]*>[^<]*<\/button>)/,
  "$1" + cleanButtons
);

// Синхронизируем переменную mtfOnlyMode с window.mtfOnlyMode и учитываем hideStepPivots
reb = reb.replace(/if\(mtfOnlyMode && !isMtf\) continue;/g, "if((window.mtfOnlyMode || mtfOnlyMode) && !isMtf) continue;");
reb = reb.replace(/\(d\.stepPivots \|\| \[\]\)\.forEach/g, "if(!window.hideStepPivots)(d.stepPivots || []).forEach");

fs.writeFileSync("rebuild-clean.js", reb, "utf8");
console.log("[4/4] rebuild-clean.js: все переключатели восстановлены");
