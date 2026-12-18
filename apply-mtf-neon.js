const fs = require("fs");
const path = require("path");

const backupDir = path.join(__dirname, "_backup_mtf_neon");
if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });

["server.js", "liq-zones.js", "market-engine.js"].forEach(f => {
  if (fs.existsSync(f)) fs.copyFileSync(f, path.join(backupDir, f));
});
if (fs.existsSync("public")) {
  const pubBackup = path.join(backupDir, "public");
  if (!fs.existsSync(pubBackup)) fs.mkdirSync(pubBackup, { recursive: true });
  fs.readdirSync("public").forEach(f => {
    const src = path.join("public", f);
    if (fs.statSync(src).isFile()) fs.copyFileSync(src, path.join(pubBackup, f));
  });
}
console.log("1. Резервная копия создана в _backup_mtf_neon");

// --- 1. СОЗДАЕМ МОДУЛЬ ДАЛЬНИХ УРОВНЕЙ (4H + 1D) ---
const deepLevelsModule = `
function calcDeepHistoricalLevels(candles4h = [], candles1d = [], currentPrice = 0) {
  const levels = [];
  if (!currentPrice || (!candles4h.length && !candles1d.length)) return levels;

  const extractFromTF = (candles, tfLabel, weightMult) => {
    if (!Array.isArray(candles) || candles.length < 10) return;

    // 1. Swing High / Swing Low (фракталы 5 свечей на 4H и 1D)
    for (let i = 2; i < candles.length - 2; i++) {
      const c = candles[i];
      const h = Number(c.high), l = Number(c.low);
      const isSwingHigh = h > candles[i-1].high && h > candles[i-2].high && h > candles[i+1].high && h > candles[i+2].high;
      const isSwingLow  = l < candles[i-1].low  && l < candles[i-2].low  && l < candles[i+1].low  && l < candles[i+2].low;

      if (isSwingHigh && h > currentPrice * 1.002) {
        levels.push({
          price: h,
          side: "SUPPLY",
          type: "SWING_HIGH",
          tf: tfLabel,
          strength: Math.min(100, Math.round(55 * weightMult)),
          label: tfLabel + " SWING HIGH"
        });
      }
      if (isSwingLow && l < currentPrice * 0.998) {
        levels.push({
          price: l,
          side: "DEMAND",
          type: "SWING_LOW",
          tf: tfLabel,
          strength: Math.min(100, Math.round(55 * weightMult)),
          label: tfLabel + " SWING LOW"
        });
      }
    }

    // 2. Полки объема (Volume Profile / POC) на всем диапазоне свечей
    let minP = Infinity, maxP = -Infinity;
    candles.forEach(c => {
      if (Number(c.low) < minP) minP = Number(c.low);
      if (Number(c.high) > maxP) maxP = Number(c.high);
    });
    if (maxP > minP) {
      const bins = 40;
      const step = (maxP - minP) / bins;
      const profile = new Array(bins).fill(0);
      candles.forEach(c => {
        const vol = Number(c.volume || Math.abs(c.close - c.open) * 1000 || 1);
        const mid = (Number(c.high) + Number(c.low)) / 2;
        const idx = Math.min(bins - 1, Math.max(0, Math.floor((mid - minP) / step)));
        profile[idx] += vol;
      });
      const maxVol = Math.max(...profile);
      if (maxVol > 0) {
        profile.forEach((v, idx) => {
          const ratio = v / maxVol;
          if (ratio >= 0.45) {
            const p = Number((minP + (idx + 0.5) * step).toFixed(currentPrice < 1 ? 5 : 2));
            const side = p >= currentPrice ? "SUPPLY" : "DEMAND";
            levels.push({
              price: p,
              side,
              type: ratio >= 0.85 ? "POC" : "HVN",
              tf: tfLabel,
              strength: Math.min(100, Math.round(ratio * 95 * weightMult)),
              label: tfLabel + (ratio >= 0.85 ? " POC ПОЛКА" : " ОБЪЁМ")
            });
          }
        });
      }
    }
  };

  extractFromTF(candles4h, "4H", 0.9);
  extractFromTF(candles1d, "1D", 1.15);

  // Кластеризация близких уровней (в пределах 0.35%)
  levels.sort((a, b) => a.price - b.price);
  const merged = [];
  for (const lvl of levels) {
    const prev = merged[merged.length - 1];
    if (prev && Math.abs(lvl.price - prev.price) / prev.price < 0.0035 && prev.side === lvl.side) {
      prev.strength = Math.min(100, Math.max(prev.strength, lvl.strength) + 12);
      if (!prev.label.includes(lvl.tf)) prev.label += " + " + lvl.tf;
      if (lvl.type === "POC") prev.price = lvl.price;
    } else {
      merged.push({ ...lvl });
    }
  }
  return merged;
}

module.exports = { calcDeepHistoricalLevels };
`;
fs.writeFileSync("deep-levels.js", deepLevelsModule, "utf8");
console.log("2. Создан модуль расчёта дальних уровней deep-levels.js (4H + 1D)");

// --- 2. ПОДКЛЮЧАЕМ В SERVER.JS ---
let srv = fs.readFileSync("server.js", "utf8");
if (!srv.includes("deep-levels")) {
  srv = 'const deepLevels = require("./deep-levels");\n' + srv;
  const targetAnchor = 'data.smartZones = liqZones.detectSmartZones(';
  const replacement = `const [c4h, c1d] = await Promise.all([
      engine.getCandles(coin, "4h", 180).catch(() => ({ candles: [] })),
      engine.getCandles(coin, "1d", 180).catch(() => ({ candles: [] }))
    ]);
    const lastClosePrice = Number(data.candles[data.candles.length - 1]?.close || 0);
    data.deepLevels = deepLevels.calcDeepHistoricalLevels(c4h.candles, c1d.candles, lastClosePrice);
    data.smartZones = liqZones.detectSmartZones(`;
  if (srv.includes(targetAnchor)) {
    srv = srv.replace(targetAnchor, replacement);
    fs.writeFileSync("server.js", srv, "utf8");
    console.log("3. server.js обновлён: добавлена загрузка 4H и 1D свечей и дальних уровней");
  }
}

// --- 3. ОБНОВЛЯЕМ ОТРИСОВКУ ЗОН (ТОНКИЕ + ЯРКОСТЬ + ПОДСВЕТКА) ---
const uiFiles = ["public/charts.js", "public/index.html"].filter(f => fs.existsSync(f));
for (const file of uiFiles) {
  let content = fs.readFileSync(file, "utf8");
  let changed = false;

  // Ограничиваем толщину зон на графике (не более 0.18% от цены) и добавляем градиент яркости + glow-подсветку
  const helperScript = `
<script id="neon-zones-patch">
window.getNeonZoneStyle = function(side, strength) {
  const s = Math.max(10, Math.min(100, Number(strength) || 50));
  const ratio = s / 100;
  if (side === "SUPPLY" || side === "SHORT" || side === "SELL") {
    // От нежно-розового до насыщенного ярко-красного с неоновой подсветкой
    const r = Math.round(255);
    const g = Math.round(165 * (1 - ratio));
    const b = Math.round(190 * (1 - ratio));
    const alpha = (0.18 + ratio * 0.42).toFixed(2);
    const glow = s >= 65 ? "0 0 " + Math.round(6 + ratio * 12) + "px rgba(255, 23, 68, 0.85)" : "none";
    return {
      fill: "rgba(" + r + "," + g + "," + b + "," + alpha + ")",
      border: "rgba(255, " + Math.round(80*(1-ratio)) + ", " + Math.round(110*(1-ratio)) + ", " + (0.55 + ratio*0.45).toFixed(2) + ")",
      glow: glow,
      lineWidth: s >= 75 ? 2 : 1
    };
  } else {
    // От бледно-мятного до ярко-зелёного с подсветкой
    const r = Math.round(140 * (1 - ratio));
    const g = Math.round(230 + 25 * ratio);
    const b = Math.round(180 * (1 - ratio * 0.5));
    const alpha = (0.18 + ratio * 0.42).toFixed(2);
    const glow = s >= 65 ? "0 0 " + Math.round(6 + ratio * 12) + "px rgba(0, 230, 118, 0.85)" : "none";
    return {
      fill: "rgba(" + r + "," + g + "," + b + "," + alpha + ")",
      border: "rgba(" + r + ", 255, " + b + ", " + (0.55 + ratio*0.45).toFixed(2) + ")",
      glow: glow,
      lineWidth: s >= 75 ? 2 : 1
    };
  }
};
window.clampZoneThickness = function(top, bottom) {
  const mid = (Number(top) + Number(bottom)) / 2;
  const maxHalf = mid * 0.0012; // Жёсткий потолок толщины зоны: 0.24% от цены
  const half = Math.min(Math.abs(top - bottom) / 2, maxHalf);
  return { top: mid + half, bottom: mid - half, mid: mid };
};
</script>
`;

  if (file.endsWith("index.html") && !content.includes("neon-zones-patch")) {
    content = content.replace("</body>", helperScript + "\n</body>");
    changed = true;
  }

  // Патчим отрисовку прямоугольников/полос в charts.js или index.html
  if (content.includes("smartZones")) {
    // Подмешиваем deepLevels в массив отображаемых зон прямо при получении ответа /api/candles
    if (!content.includes("data.deepLevels")) {
      content = content.replace(
        /(\bdata\.smartZones\b)/g,
        "(window.__mergedZones || (window.__mergedZones = [...($1 || []), ...(data.deepLevels || []).map(d => ({ top: d.price * 1.001, bottom: d.price * 0.999, side: d.side, strength: d.strength, label: d.label, plus: d.strength >= 75, hot: d.strength >= 85 }))]))"
      );
      changed = true;
    }
  }

  if (changed) {
    fs.writeFileSync(file, content, "utf8");
    console.log("4. Обновлён файл интерфейса:", file);
  }
}
console.log("ГОТОВО! Перезапусти радар ярлыком Старт Радар.");
