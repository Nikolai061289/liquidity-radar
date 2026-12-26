const fs = require("fs");

// 1. Полностью обновляем deep-mtf.js: строгий отбор зон >= 80% + дистанция 3.2% + ступенчатые пивоты
const deepCode = `function buildDeepMtfZones(c4h, c1d, price, local, tfMode = "15m") {
  c4h = Array.isArray(c4h) ? c4h : [];
  c1d = Array.isArray(c1d) ? c1d : [];
  local = Array.isArray(local) ? local : [];
  if (!price) return [];

  const isHTF = (tfMode === "4h" || tfMode === "1d");
  const minGapPct = isHTF ? 0.032 : 0.015;
  const raw = [];

  function scanTimeframe(candles, tf, tfBonus) {
    if (candles.length < 10) return;
    const avgVol = candles.reduce((s, c) => s + (Number(c.volume) || 0), 0) / candles.length;

    // 1. Крупные свинги на всю глубину истории
    for (let i = 4; i < candles.length - 3; i++) {
      const h = Number(candles[i].high);
      const l = Number(candles[i].low);
      const v = Number(candles[i].volume) || avgVol;
      const vr = avgVol > 0 ? Math.min(3.0, v / avgVol) : 1;

      const isSH = h >= candles[i - 1].high && h >= candles[i - 2].high && h > candles[i + 1].high && h > candles[i + 2].high;
      const isMajorH = isSH && h >= candles[i - 3].high && h >= candles[i - 4].high;

      const isSL = l <= candles[i - 1].low && l <= candles[i - 2].low && l < candles[i + 1].low && l < candles[i + 2].low;
      const isMajorL = isSL && l <= candles[i - 3].low && l <= candles[i - 4].low;

      if (isSH && Math.abs(h - price) / price > 0.004) {
        const touched = candles.slice(i + 1).some(x => Number(x.high) > h * 1.001);
        const side = h > price ? "SUPPLY" : "DEMAND";
        let str = 50 + vr * 15 + tfBonus + (isMajorH ? 15 : 0) + (!touched ? 14 : 0);
        raw.push({ price: h, side, tag: isMajorH ? (tf + " MAJOR") : (tf + " SWING"), strength: Math.min(100, Math.round(str)) });
      }

      if (isSL && Math.abs(l - price) / price > 0.004) {
        const touched = candles.slice(i + 1).some(x => Number(x.low) < l * 0.999);
        const side = l < price ? "DEMAND" : "SUPPLY";
        let str = 50 + vr * 15 + tfBonus + (isMajorL ? 15 : 0) + (!touched ? 14 : 0);
        raw.push({ price: l, side, tag: isMajorL ? (tf + " MAJOR") : (tf + " SWING"), strength: Math.min(100, Math.round(str)) });
      }
    }

    // 2. Немитигированные FVG
    for (let i = 1; i < candles.length - 1; i++) {
      const prev = candles[i - 1], next = candles[i + 1];
      if (Number(next.low) > Number(prev.high) * 1.002) {
        const mid = (Number(next.low) + Number(prev.high)) / 2;
        const filled = candles.slice(i + 2).some(x => Number(x.close) < Number(prev.high));
        if (!filled && Math.abs(mid - price) / price > 0.004) {
          raw.push({ price: mid, side: mid < price ? "DEMAND" : "SUPPLY", tag: tf + " FVG", strength: Math.min(100, 68 + tfBonus) });
        }
      }
      if (Number(next.high) < Number(prev.low) * 0.998) {
        const mid = (Number(prev.low) + Number(next.high)) / 2;
        const filled = candles.slice(i + 2).some(x => Number(x.close) > Number(prev.low));
        if (!filled && Math.abs(mid - price) / price > 0.004) {
          raw.push({ price: mid, side: mid > price ? "SUPPLY" : "DEMAND", tag: tf + " FVG", strength: Math.min(100, 68 + tfBonus) });
        }
      }
    }

    // 3. Volume Profile (160 уровней)
    let minP = Infinity, maxP = -Infinity;
    candles.forEach(c => {
      if (Number(c.low) < minP) minP = Number(c.low);
      if (Number(c.high) > maxP) maxP = Number(c.high);
    });
    if (maxP > minP) {
      const bins = 160;
      const step = (maxP - minP) / bins;
      const vols = new Array(bins).fill(0);
      candles.forEach(c => {
        const vol = Number(c.volume) || Math.abs(Number(c.close) - Number(c.open)) || 1;
        const mid = (Number(c.high) + Number(c.low)) / 2;
        const idx = Math.min(bins - 1, Math.max(0, Math.floor((mid - minP) / step)));
        vols[idx] += vol;
      });
      const maxV = Math.max(...vols);
      if (maxV > 0) {
        vols.forEach((v, idx) => {
          const r = v / maxV;
          if (r >= 0.45) {
            const p = minP + (idx + 0.5) * step;
            if (Math.abs(p - price) / price >= 0.004) {
              raw.push({
                price: p,
                side: p > price ? "SUPPLY" : "DEMAND",
                tag: r >= 0.72 ? (tf + " POC") : (tf + " VOL"),
                strength: Math.min(100, Math.round(r * 78 + tfBonus))
              });
            }
          }
        });
      }
    }
  }

  scanTimeframe(c4h, "4H", 12);
  scanTimeframe(c1d, "1D", 20);

  if (!isHTF) {
    local.forEach(z => {
      raw.push({
        price: (Number(z.top) + Number(z.bottom)) / 2,
        side: z.side,
        tag: "LOCAL",
        strength: z.hot ? 90 : (z.plus ? 80 : 50)
      });
    });
  }

  // Кластеризация близких уровней
  raw.sort((a, b) => a.price - b.price);
  const merged = [];
  for (const it of raw) {
    const pr = merged[merged.length - 1];
    if (pr && pr.side === it.side && Math.abs(it.price - pr.price) / pr.price < 0.009) {
      pr.strength = Math.min(100, Math.max(pr.strength, it.strength) + 12);
      if (!pr.tags.includes(it.tag)) pr.tags.push(it.tag);
      if (it.strength > pr.best) {
        pr.price = it.price;
        pr.best = it.strength;
      }
    } else {
      merged.push({ price: it.price, side: it.side, strength: it.strength, best: it.strength, tags: [it.tag] });
    }
  }

  // Строгий отбор: ТОЛЬКО зоны >= 80% + защита от наложения
  const byStrength = [...merged].filter(z => z.strength >= 80).sort((a, b) => b.strength - a.strength);
  const spaced = [];
  for (const cand of byStrength) {
    const tooClose = spaced.some(kept => Math.abs(cand.price - kept.price) / kept.price < minGapPct);
    if (!tooClose) spaced.push(cand);
  }

  const maxPerSide = isHTF ? 10 : 6;
  const digits = price < 0.1 ? 5 : price < 1 ? 4 : price < 50 ? 2 : 1;
  const fmt = z => {
    const p = Number(z.price.toFixed(digits));
    const half = p * (isHTF ? 0.005 : 0.0025);
    const s = Math.max(80, Math.min(100, z.strength));
    const topTag = z.tags[0] || "STRONG";
    return {
      side: z.side,
      top: Number((p + half).toFixed(digits)),
      bottom: Number((p - half).toFixed(digits)),
      price: p,
      strength: s,
      plus: true,
      hot: s >= 90,
      label: "Smart Zone + (" + topTag + ") [" + s + "%]"
    };
  };

  return [
    ...spaced.filter(z => z.side === "SUPPLY").sort((a, b) => a.price - b.price).slice(0, maxPerSide).map(fmt),
    ...spaced.filter(z => z.side === "DEMAND").sort((a, b) => b.price - a.price).slice(0, maxPerSide).map(fmt)
  ];
}

module.exports = { buildDeepMtfZones };`;

fs.writeFileSync("deep-mtf.js", deepCode, "utf8");
console.log("[1/3] deep-mtf.js перезаписан (строгий фильтр >= 80% и шаг 3.2%)");

// 2. Проверяем и подключаем stepPivots в server.js
let srv = fs.readFileSync("server.js", "utf8");
if (!srv.includes("buildStepPivots")) {
  srv = srv.replace(
    "data.pivots = liqZones.calcPivotLevels(pivotSource);",
    'data.pivots = liqZones.calcPivotLevels(pivotSource); data.stepPivots = liqZones.buildStepPivots ? liqZones.buildStepPivots(pivotSource, data.candles, timeframe) : [];'
  );
  fs.writeFileSync("server.js", srv, "utf8");
  console.log("[2/3] server.js обновлён");
} else {
  console.log("[2/3] server.js уже содержит stepPivots");
}

// 3. Патчим rebuild-clean.js (оверлей + кнопка Сила: 80%+)
let reb = fs.readFileSync("rebuild-clean.js", "utf8");
let rebChanged = false;

if (!reb.includes("strong80Mode")) {
  // Добавляем флаг и фильтр прямо внутрь отрисовки зон
  reb = reb.replace(
    "const isMtf =",
    "const zStr = Number(z.strength || (z.hot ? 90 : (z.plus ? 80 : 50))); if(window.strong80Mode !== false && zStr < 80) continue; const isMtf ="
  );
  // Добавляем кнопку на панель возле mtfModeBtn
  reb = reb.replace(
    'id="mtfModeBtn"',
    'id="strong80Btn" onclick="window.strong80Mode=(window.strong80Mode===false);this.textContent=window.strong80Mode!==false?\'Сила: 80%+\':\'Сила: ВСЕ\';this.style.background=window.strong80Mode!==false?\'rgba(0,255,136,0.18)\':\'transparent\';if(typeof renderOverlay===\'function\')renderOverlay();" style="border-color:#00ff88;color:#00ff88;background:rgba(0,255,136,0.18);font-weight:bold">Сила: 80%+</button><button id="mtfModeBtn"'
  );
  rebChanged = true;
}

if (!reb.includes("stepPivots")) {
  const stepDraw = `(d.stepPivots || []).forEach(seg => { const x1 = mChart.timeScale().timeToCoordinate(Number(seg.tStart)); const x2raw = mChart.timeScale().timeToCoordinate(Number(seg.tEnd)); const left = x1 === null ? 0 : Math.max(0, x1); const right = x2raw === null ? w : Math.min(w, x2raw); if (right <= left + 8) return; (seg.levels || []).forEach(lv => { const y = mCandles.priceToCoordinate(Number(lv.price)); if (y === null || y < 5 || y > h - 5) return; const line = document.createElement("div"); line.style.cssText = "position:absolute;left:" + left + "px;width:" + (right - left) + "px;top:" + y + "px;height:" + (lv.code === "P" ? "1.5px" : "1px") + ";background:" + lv.color + ";opacity:" + (seg.isCurrent ? "0.8" : "0.42") + ";pointer-events:none;"; const lbl = document.createElement("span"); lbl.textContent = lv.code + " (" + lv.price + ")"; lbl.style.cssText = "position:absolute;left:6px;top:-13px;font-size:10px;font-weight:bold;color:" + lv.color + ";text-shadow:0 1px 2px #000;white-space:nowrap;"; line.appendChild(lbl); ov.appendChild(line); }); }); `;
  reb = reb.replace("(d.pivots||", stepDraw + "(d.pivots||");
  rebChanged = true;
}

if (rebChanged) {
  fs.writeFileSync("rebuild-clean.js", reb, "utf8");
  console.log("[3/3] rebuild-clean.js обновлён");
} else {
  console.log("[3/3] rebuild-clean.js без изменений (проверьте вывод ниже)");
}
