const fs = require("fs");
const path = require("path");

// 1. Обновляем liq-zones.js: MTF-пивоты (Weekly/Daily), FVG + Order Blocks и автоудаление отработанных зон (Mitigation)
const liqPath = path.join(__dirname, "liq-zones.js");
let liqCode = fs.readFileSync(liqPath, "utf8");

const marker = "function calcPivotLevels";
const idx = liqCode.indexOf(marker);
if (idx !== -1) {
  liqCode = liqCode.slice(0, idx);
} else {
  liqCode = liqCode.replace(/module\.exports\s*=\s*\{[^}]+\};?\s*$/, "");
}

const newLiqBlock = `function calcPivotLevels(htfCandles) {
  if (!htfCandles || htfCandles.length < 2) return [];
  // Берём предпоследнюю ЗАКРЫТУЮ дневную/недельную свечу — точно как в TradingView Pivot Points Standard
  const prev = htfCandles[htfCandles.length - 2];
  const H = Number(prev.high);
  const L = Number(prev.low);
  const C = Number(prev.close);
  const range = H - L;
  if (range <= 0) return [];

  const P = (H + L + C) / 3;
  const R1 = 2 * P - L;
  const S1 = 2 * P - H;
  const R2 = P + range;
  const S2 = P - range;
  const R3 = H + 2 * (P - L);
  const S3 = L - 2 * (H - P);
  const R4 = R3 + range;
  const S4 = S3 - range;
  const R5 = R4 + range;
  const S5 = S4 - range;

  const digits = C < 0.1 ? 5 : C < 1 ? 4 : C < 100 ? 2 : 1;
  const fmt = v => Number(v.toFixed(digits));

  return [
    { code: "R5", price: fmt(R5), color: "#5c9ce6" },
    { code: "R4", price: fmt(R4), color: "#5c9ce6" },
    { code: "R3", price: fmt(R3), color: "#7aa7e8" },
    { code: "R2", price: fmt(R2), color: "#f59e0b" },
    { code: "R1", price: fmt(R1), color: "#ef4444" },
    { code: "P",  price: fmt(P),  color: "#ffffff" },
    { code: "S1", price: fmt(S1), color: "#f59e0b" },
    { code: "S2", price: fmt(S2), color: "#84cc16" },
    { code: "S3", price: fmt(S3), color: "#22c55e" },
    { code: "S4", price: fmt(S4), color: "#16a34a" },
    { code: "S5", price: fmt(S5), color: "#15803d" }
  ].filter(x => x.price > 0);
}

function calcChannelBands(candles) {
  if (!candles || candles.length < 15) return { upper: [], mid: [], lower: [] };
  const period = 20;
  const upper = [], mid = [], lower = [];

  for (let i = period; i < candles.length; i++) {
    const slice = candles.slice(i - period, i + 1);
    const mean = slice.reduce((s, c) => s + Number(c.close), 0) / slice.length;
    let atr = 0;
    for (let j = 1; j < slice.length; j++) {
      atr += Math.max(
        slice[j].high - slice[j].low,
        Math.abs(slice[j].high - slice[j - 1].close),
        Math.abs(slice[j].low - slice[j - 1].close)
      );
    }
    atr /= (slice.length - 1);
    const t = Number(candles[i].time);
    mid.push({ time: t, value: Number(mean.toFixed(6)) });
    upper.push({ time: t, value: Number((mean + atr * 2.3).toFixed(6)) });
    lower.push({ time: t, value: Number((mean - atr * 2.3).toFixed(6)) });
  }
  return { upper, mid, lower };
}

function detectSmartZones(candles, exchanges, pivots = [], volumeNodes = []) {
  if (!candles || candles.length < 15) return [];

  const lastClose = Number(candles[candles.length - 1].close);
  const avgVol = candles.reduce((s, c) => s + (Number(c.volume) || 0), 0) / candles.length;
  const minGap = lastClose * 0.0055;
  const rawZones = [];

  const liveWalls = [];
  for (const [id, x] of Object.entries(exchanges || {})) {
    if (x.status !== "CONNECTED") continue;
    (x.largeBids || []).forEach(w => liveWalls.push({ ...w, exchange: id }));
    (x.largeAsks || []).forEach(w => liveWalls.push({ ...w, exchange: id }));
  }

  // 1. Поиск истинных нетронутых FVG (Fair Value Gap) + Order Blocks на объёме
  for (let i = 1; i < candles.length - 3; i++) {
    const cPrev = candles[i - 1];
    const cImp = candles[i];
    const cNext = candles[i + 1];
    const volSpike = (Number(cImp.volume) || 0) >= avgVol * 1.15;

    // Бычий FVG -> зона спроса (ТВХ Long)
    if (cNext.low > cPrev.high && cImp.close > cImp.open && volSpike && cNext.low < lastClose) {
      const top = Number(cNext.low);
      const bottom = Number(cPrev.high);
      const mitigated = candles.slice(i + 2).some(x => x.close < bottom || x.low <= bottom + (top - bottom) * 0.25);
      if (!mitigated) {
        const mid = (top + bottom) / 2;
        let confluence = 0;
        if (pivots.some(p => Math.abs(p.price - mid) / mid < 0.012)) confluence++;
        if (volumeNodes.some(v => Math.abs(v.price - mid) / mid < 0.012)) confluence++;
        if (liveWalls.some(w => Math.abs(w.price - mid) / mid < 0.008)) confluence++;
        rawZones.push({ side: "DEMAND", top, bottom, plus: confluence >= 1, score: 20 + confluence * 10 });
      }
    }

    // Медвежий FVG -> зона предложения (ТВХ Short)
    if (cNext.high < cPrev.low && cImp.close < cImp.open && volSpike && cNext.high > lastClose) {
      const top = Number(cPrev.low);
      const bottom = Number(cNext.high);
      const mitigated = candles.slice(i + 2).some(x => x.close > top || x.high >= top - (top - bottom) * 0.25);
      if (!mitigated) {
        const mid = (top + bottom) / 2;
        let confluence = 0;
        if (pivots.some(p => Math.abs(p.price - mid) / mid < 0.012)) confluence++;
        if (volumeNodes.some(v => Math.abs(v.price - mid) / mid < 0.012)) confluence++;
        if (liveWalls.some(w => Math.abs(w.price - mid) / mid < 0.008)) confluence++;
        rawZones.push({ side: "SUPPLY", top, bottom, plus: confluence >= 1, score: 20 + confluence * 10 });
      }
    }
  }

  // 2. Уровни от реальных крупных стенок в стаканах 8 бирж
  liveWalls.sort((a, b) => b.usdValue - a.usdValue);
  for (const w of liveWalls.slice(0, 6)) {
    const p = Number(w.price);
    const pad = p * 0.002;
    const isSupply = w.side === "SELL" || p > lastClose;
    const hasPivot = pivots.some(pv => Math.abs(pv.price - p) / p < 0.01);
    rawZones.push({
      side: isSupply ? "SUPPLY" : "DEMAND",
      top: p + pad,
      bottom: p - pad,
      plus: hasPivot,
      score: hasPivot ? 25 : 14
    });
  }

  // 3. Ключевые старшие пивоты R1-R3 и S1-S3 как базовые зоны
  for (const pv of pivots) {
    if (!["R1", "R2", "R3", "S1", "S2", "S3"].includes(pv.code)) continue;
    const pad = pv.price * 0.0022;
    rawZones.push({
      side: pv.price > lastClose ? "SUPPLY" : "DEMAND",
      top: pv.price + pad,
      bottom: pv.price - pad,
      plus: pv.code === "R1" || pv.code === "S1",
      score: (pv.code === "R1" || pv.code === "S1") ? 18 : 10
    });
  }

  rawZones.sort((a, b) => b.score - a.score);
  const cleanZones = [];
  for (const z of rawZones) {
    const mid = (z.top + z.bottom) / 2;
    if (!cleanZones.some(ex => Math.abs((ex.top + ex.bottom) / 2 - mid) < minGap)) {
      cleanZones.push({
        side: z.side,
        top: Number(z.top.toFixed(6)),
        bottom: Number(z.bottom.toFixed(6)),
        plus: z.plus,
        label: z.plus ? "Smart Zone +" : "Smart Zone"
      });
    }
  }

  const supply = cleanZones.filter(z => z.side === "SUPPLY").sort((a, b) => a.bottom - b.bottom).slice(0, 4);
  const demand = cleanZones.filter(z => z.side === "DEMAND").sort((a, b) => b.top - a.top).slice(0, 4);
  return [...supply, ...demand];
}

function analyzeElliottWaves() {
  return { pivots: [], fibLevels: [], direction: "NONE", summary: "" };
}

module.exports = { recordWallHistory, analyzeHistoricalZones, getWallHistory, buildMarketScenario, calcPivotLevels, calcChannelBands, detectSmartZones, analyzeElliottWaves };
`;

fs.writeFileSync(liqPath, liqCode + newLiqBlock, "utf8");
console.log("[OK] liq-zones.js обновлён (MTF Пивоты + FVG + Mitigation)");

// 2. Обновляем server.js: добавляем подгрузку старшего таймфрейма (1w для 4h/1d и 1d для 5m/15m/1h)
const srvPath = path.join(__dirname, "server.js");
let srvCode = fs.readFileSync(srvPath, "utf8");

const candlesRouteRegex = /app\.get\("\/api\/candles"[\s\S]*?\n\}\);/;
const newCandlesRoute = `app.get("/api/candles", async (req, res) => {
  try {
    const coin = String(req.query.coin || engine.selectedCoin).toUpperCase();
    const timeframe = String(req.query.timeframe || "15m");
    const htf = (timeframe === "4h" || timeframe === "1d") ? "1w" : "1d";

    const [data, htfData] = await Promise.all([
      engine.getCandles(coin, timeframe, 120),
      engine.getCandles(coin, htf, 10).catch(() => ({ candles: [] }))
    ]);

    const z = liqZones.analyzeHistoricalZones(data.candles);
    data.volumeNodes = z.volumeNodes;
    data.stopPools = z.stopPools;
    data.wallHistory = liqZones.getWallHistory(coin);
    data.scenario = liqZones.buildMarketScenario(data.candles, engine.results, z.volumeNodes, z.stopPools);

    const pivotSource = (htfData.candles && htfData.candles.length >= 2) ? htfData.candles : data.candles;
    data.pivots = liqZones.calcPivotLevels(pivotSource);
    data.channel = liqZones.calcChannelBands(data.candles);
    data.smartZones = liqZones.detectSmartZones(data.candles, engine.results, data.pivots, z.volumeNodes);
    res.json(data);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});`;

if (candlesRouteRegex.test(srvCode)) {
  srvCode = srvCode.replace(candlesRouteRegex, newCandlesRoute);
  fs.writeFileSync(srvPath, srvCode, "utf8");
  console.log("[OK] server.js обновлён (подключены старшие свечи 1d/1w для пивотов)");
} else {
  console.log("[WARN] Не найден блок /api/candles в server.js");
}
