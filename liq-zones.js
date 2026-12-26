const fs = require("fs");
const path = require("path");

const historyFile = path.join(__dirname, "walls-history.json");
let wallHistory = {};
try {
  if (fs.existsSync(historyFile)) wallHistory = JSON.parse(fs.readFileSync(historyFile, "utf8"));
} catch (e) {}

function recordWallHistory(coin, results) {
  if (!coin || !results) return;
  if (!wallHistory[coin]) wallHistory[coin] = [];
  const nowSec = Math.floor(Date.now() / 1000);
  let added = false;

  for (const [id, x] of Object.entries(results)) {
    if (x.status !== "CONNECTED") continue;
    for (const w of [...(x.largeBids || []), ...(x.largeAsks || [])]) {
      const exists = wallHistory[coin].some(
        item => item.exchange === id && item.side === w.side && Math.abs(item.price - w.price) / w.price < 0.0005 && (nowSec - item.time) < 900
      );
      if (!exists) {
        wallHistory[coin].push({
          time: nowSec,
          exchange: id,
          side: w.side,
          price: Number(w.price),
          usdValue: Math.round(w.usdValue)
        });
        added = true;
      }
    }
  }

  if (added) {
    if (wallHistory[coin].length > 300) wallHistory[coin] = wallHistory[coin].slice(-300);
    try { fs.writeFileSync(historyFile, JSON.stringify(wallHistory), "utf8"); } catch (e) {}
  }
}

function analyzeHistoricalZones(candles) {
  if (!candles || candles.length < 10) return { volumeNodes: [], stopPools: [] };

  const minPrice = Math.min(...candles.map(c => c.low));
  const maxPrice = Math.max(...candles.map(c => c.high));
  const bins = 24;
  const step = (maxPrice - minPrice) / bins || 1;
  const profile = Array.from({ length: bins }, (_, i) => ({
    price: minPrice + step * (i + 0.5),
    volume: 0
  }));

  for (const c of candles) {
    const idx = Math.min(bins - 1, Math.max(0, Math.floor((c.close - minPrice) / step)));
    profile[idx].volume += (c.volume || 1) * c.close;
  }

  const volumeNodes = [...profile]
    .sort((a, b) => b.volume - a.volume)
    .slice(0, 3)
    .map(n => ({ price: Number(n.price.toFixed(6)), volumeUsd: Math.round(n.volume) }));

  const stopPools = [];
  const lastClose = candles[candles.length - 1].close;

  for (let i = 3; i < candles.length - 3; i++) {
    const c = candles[i];
    const isHigh = c.high > candles[i - 1].high && c.high > candles[i - 2].high && c.high > candles[i + 1].high && c.high > candles[i + 2].high;
    const isLow = c.low < candles[i - 1].low && c.low < candles[i - 2].low && c.low < candles[i + 1].low && c.low < candles[i + 2].low;

    if (isHigh && c.high > lastClose) {
      if (!candles.slice(i + 1).some(n => n.high > c.high)) {
        stopPools.push({ type: "SHORT_STOP_TP", price: c.high, time: c.time });
      }
    }
    if (isLow && c.low < lastClose) {
      if (!candles.slice(i + 1).some(n => n.low < c.low)) {
        stopPools.push({ type: "LONG_STOP_TP", price: c.low, time: c.time });
      }
    }
  }

  const highs = stopPools.filter(p => p.type === "SHORT_STOP_TP").sort((a, b) => a.price - b.price).slice(0, 3);
  const lows = stopPools.filter(p => p.type === "LONG_STOP_TP").sort((a, b) => b.price - a.price).slice(0, 3);

  return { volumeNodes, stopPools: [...highs, ...lows] };
}

function getWallHistory(coin) {
  return (wallHistory[coin] || []).slice(-50);
}


function buildMarketScenario(candles, exchanges, volumeNodes, stopPools) {
  if (!candles || !candles.length) {
    return { score: 0, bias: "ОЖИДАНИЕ", summary: "Недостаточно свечных данных.", step1: "—", step2: "—" };
  }

  const last = candles[candles.length - 1];
  const price = Number(last.close);
  const rsi = last.rsi;

  const liveBids = [], liveAsks = [];
  for (const [id, x] of Object.entries(exchanges || {})) {
    if (x.status !== "CONNECTED") continue;
    (x.largeBids || []).forEach(w => liveBids.push({ ...w, exchange: id }));
    (x.largeAsks || []).forEach(w => liveAsks.push({ ...w, exchange: id }));
  }

  const nearShortStops = (stopPools || []).filter(p => p.type === "SHORT_STOP_TP" && p.price > price).sort((a, b) => a.price - b.price);
  const nearLongStops = (stopPools || []).filter(p => p.type === "LONG_STOP_TP" && p.price < price).sort((a, b) => b.price - a.price);

  const aboveAsks = liveAsks.filter(w => w.price >= price).sort((a, b) => a.price - b.price);
  const belowBids = liveBids.filter(w => w.price <= price).sort((a, b) => b.price - a.price);
  const pocPrices = (volumeNodes || []).map(n => Number(n.price)).sort((a, b) => Math.abs(a - price) - Math.abs(b - price));

  const upTarget = nearShortStops[0]?.price || aboveAsks[0]?.price || Number((price * 1.012).toFixed(4));
  const downTarget = nearLongStops[0]?.price || belowBids[0]?.price || Number((price * 0.988).toFixed(4));
  const mainPoc = pocPrices[0] || price;

  const distUp = Math.abs(upTarget - price) / price;
  const distDown = Math.abs(price - downTarget) / price;

  let shortScore = 0, shortReasons = [];
  if (nearShortStops.length && distUp < 0.03) { shortScore += 2; shortReasons.push("стопы шортистов на " + upTarget); }
  if (aboveAsks.length && (aboveAsks[0].price - price) / price < 0.03) {
    shortScore += 2;
    shortReasons.push("стенка SELL $" + Math.round(aboveAsks[0].usdValue / 1000) + "k на " + aboveAsks[0].price);
  }
  if (rsi !== null && rsi >= 65) { shortScore += 1; shortReasons.push("RSI высокий (" + rsi + ")"); }

  let longScore = 0, longReasons = [];
  if (nearLongStops.length && distDown < 0.03) { longScore += 2; longReasons.push("стопы лонгистов на " + downTarget); }
  if (belowBids.length && (price - belowBids[0].price) / price < 0.03) {
    longScore += 2;
    longReasons.push("стенка BUY $" + Math.round(belowBids[0].usdValue / 1000) + "k на " + belowBids[0].price);
  }
  if (rsi !== null && rsi <= 35) { longScore += 1; longReasons.push("RSI низкий (" + rsi + ")"); }

  let step1 = "", step2 = "", bias = "", summary = "";
  const goUpFirst = distUp <= distDown || (rsi !== null && rsi <= 32);

  if (goUpFirst) {
    const bounceTarget = mainPoc < upTarget ? mainPoc : downTarget;
    const stopLoss = Number((upTarget * 1.004).toFixed(4));
    step1 = "1. СНАЧАЛА ВВЕРХ к ~" + upTarget + " (магнит стопов / лимиток SELL)";
    step2 = "2. ПОТОМ ОТСКОК ВНИЗ к ~" + bounceTarget + " (если удержат стенку; отмена выше " + stopLoss + ")";
    bias = "МАРШРУТ: ВВЕРХ (" + upTarget + ") ➔ ОТСКОК ВНИЗ (" + bounceTarget + ")";
    summary = shortReasons.length
      ? "Сверху скоплена ликвидность: " + shortReasons.join(", ") + ". Цена тяготеет сначала забрать этот уровень, а при удержании лимиток — развернуться вниз."
      : "Ближайший магнит ликвидности находится сверху на " + upTarget + ". Ожидается тест этой зоны с последующей реакцией к " + bounceTarget + ".";
  } else {
    const bounceTarget = mainPoc > downTarget ? mainPoc : upTarget;
    const stopLoss = Number((downTarget * 0.996).toFixed(4));
    step1 = "1. СНАЧАЛА ВНИЗ к ~" + downTarget + " (магнит стопов / лимиток BUY)";
    step2 = "2. ПОТОМ ОТСКОК ВВЕРХ к ~" + bounceTarget + " (если удержат стенку; отмена ниже " + stopLoss + ")";
    bias = "МАРШРУТ: ВНИЗ (" + downTarget + ") ➔ ОТСКОК ВВЕРХ (" + bounceTarget + ")";
    summary = longReasons.length
      ? "Снизу скоплена ликвидность: " + longReasons.join(", ") + ". Цена тяготеет сначала снять эти стопы, а от крупной поддержки — отскочить вверх."
      : "Ближайший магнит ликвидности находится снизу на " + downTarget + ". Ожидается спуск к этой зоне с последующим отскоком к " + bounceTarget + ".";
  }

  return { score: Math.max(shortScore, longScore), bias, summary, step1, step2 };
}
  function calcPivotLevels(htfCandles) {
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
  const R4 = R3 + (R3 - R2);
  const S4 = S3 - (S2 - S3);
  const R5 = R4 + (R3 - R2);
  const S5 = S4 - (S2 - S3);

  const digits = C < 0.1 ? 5 : C < 1 ? 4 : C < 100 ? 2 : 1;
  const fmt = v => Number(v.toFixed(digits));

  return [
            { code: "R5", price: fmt(R5), color: "#ef4444" },
    { code: "R4", price: fmt(R4), color: "#38bdf8" },
    { code: "R3", price: fmt(R3), color: "#7aa7e8" },
    { code: "R2", price: fmt(R2), color: "#f59e0b" },
    { code: "R1", price: fmt(R1), color: "#ef4444" },
    { code: "P",  price: fmt(P),  color: "#ffffff" },
    { code: "S1", price: fmt(S1), color: "#f59e0b" },
    { code: "S2", price: fmt(S2), color: "#84cc16" },
    { code: "S3", price: fmt(S3), color: "#22c55e" },
    { code: "S4", price: fmt(S4), color: "#38bdf8" },
    { code: "S5", price: fmt(S5), color: "#ef4444" },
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
  if (!candles || candles.length < 20) return [];

  const lastClose = Number(candles[candles.length - 1].close);
  const avgVol = candles.reduce((s, c) => s + (Number(c.volume) || 0), 0) / candles.length;

  // Считаем ATR для адаптивного зазора между зонами (чтобы зоны не слипались)
  let atrSum = 0;
  for (let i = 1; i < candles.length; i++) {
    atrSum += Math.max(
      candles[i].high - candles[i].low,
      Math.abs(candles[i].high - candles[i - 1].close),
      Math.abs(candles[i].low - candles[i - 1].close)
    );
  }
  const avgAtr = atrSum / (candles.length - 1);
  const minGap = Math.max(lastClose * 0.0018, avgAtr * 1.1);

  const rawZones = [];
  const liveWalls = [];
  for (const [id, x] of Object.entries(exchanges || {})) {
    if (x.status !== "CONNECTED") continue;
    (x.largeBids || []).forEach(w => liveWalls.push({ ...w, exchange: id }));
    (x.largeAsks || []).forEach(w => liveWalls.push({ ...w, exchange: id }));
  }

  // 1. Поиск зон со сломом структуры (BOS) + ценовым разрывом (FVG) на объёме
  for (let i = 4; i < candles.length - 3; i++) {
    const cPrev = candles[i - 1];
    const cImp = candles[i];
    const cNext = candles[i + 1];

    const prevSwingHigh = Math.max(...candles.slice(i - 4, i).map(x => Number(x.high)));
    const prevSwingLow = Math.min(...candles.slice(i - 4, i).map(x => Number(x.low)));
    const volSpike = (Number(cImp.volume) || 0) >= avgVol * 1.45;

    // Бычий FVG + слом локального хая (BOS вверх) -> Зона спроса (LONG)
    if (cNext.low > cPrev.high && cImp.close > prevSwingHigh && volSpike && cNext.low < lastClose) {
      const top = Number(cNext.low);
      const bottom = Number(cPrev.high);
      const mitigated = candles.slice(i + 2).some(x => x.close < bottom || x.low <= bottom + (top - bottom) * 0.25);
      if (!mitigated) {
        const mid = (top + bottom) / 2;
        const tags = [];
        const nearPiv = pivots.find(p => Math.abs(p.price - mid) / mid < 0.012);
        if (nearPiv) tags.push(nearPiv.code);
        if (volumeNodes.some(v => Math.abs(v.price - mid) / mid < 0.012)) tags.push("POC");
        const nearWall = liveWalls.find(w => Math.abs(w.price - mid) / mid < 0.009);
        if (nearWall) tags.push("$" + Math.round(nearWall.usdValue / 1000) + "k");

        rawZones.push({
          side: "DEMAND",
          top,
          bottom,
          plus: tags.length >= 1,
          tags,
          score: 25 + tags.length * 12
        });
      }
    }

    // Медвежий FVG + слом локального лоя (BOS вниз) -> Зона предложения (SHORT)
    if (cNext.high < cPrev.low && cImp.close < prevSwingLow && volSpike && cNext.high > lastClose) {
      const top = Number(cPrev.low);
      const bottom = Number(cNext.high);
      const mitigated = candles.slice(i + 2).some(x => x.close > top || x.high >= top - (top - bottom) * 0.25);
      if (!mitigated) {
        const mid = (top + bottom) / 2;
        const tags = [];
        const nearPiv = pivots.find(p => Math.abs(p.price - mid) / mid < 0.012);
        if (nearPiv) tags.push(nearPiv.code);
        if (volumeNodes.some(v => Math.abs(v.price - mid) / mid < 0.012)) tags.push("POC");
        const nearWall = liveWalls.find(w => Math.abs(w.price - mid) / mid < 0.009);
        if (nearWall) tags.push("$" + Math.round(nearWall.usdValue / 1000) + "k");

        rawZones.push({
          side: "SUPPLY",
          top,
          bottom,
          plus: tags.length >= 1,
          tags,
          score: 25 + tags.length * 12
        });
      }
    }
  }

  // 2. Добавляем сильные стенки из стаканов 8 бирж (если рядом с пивотом или объёмом)
  liveWalls.sort((a, b) => b.usdValue - a.usdValue);
  for (const w of liveWalls.slice(0, 6)) {
    const p = Number(w.price);
    const pad = Math.min(p * 0.0015, Math.max(p * 0.00035, avgAtr * 0.22));
    const isSupply = w.side === "SELL" || p > lastClose;
    const tags = ["$" + Math.round(w.usdValue / 1000) + "k"];
    const nearPiv = pivots.find(pv => Math.abs(pv.price - p) / p < 0.01);
    if (nearPiv) tags.push(nearPiv.code);

    rawZones.push({
      side: isSupply ? "SUPPLY" : "DEMAND",
      top: p + pad,
      bottom: p - pad,
      plus: tags.length >= 2,
      tags,
      score: tags.length >= 2 ? 32 : 0
    });
  }

  // 3. Пустые пивоты без объёма и стакана больше не создают отдельные зоны
  const filteredRaw = rawZones.filter(z => z.score >= 25);
  rawZones.length = 0;
  rawZones.push(...filteredRaw);

  // 4. Умное слияние (Merge) близких зон, чтобы полосы никогда не наезжали друг на друга
  rawZones.sort((a, b) => b.score - a.score);
  const merged = [];

  for (const z of rawZones) {
    const mid = (z.top + z.bottom) / 2;
    const neighbor = merged.find(ex => ex.side === z.side && Math.abs((ex.top + ex.bottom) / 2 - mid) < minGap);

    if (neighbor) {
      // Объединяем в одну усиленную зону Smart Zone +
      neighbor.top = Math.max(neighbor.top, z.top);
      neighbor.bottom = Math.min(neighbor.bottom, z.bottom);
      neighbor.plus = true;
      for (const t of z.tags) {
        if (!neighbor.tags.includes(t)) neighbor.tags.push(t);
      }
    } else if (!merged.some(ex => Math.abs((ex.top + ex.bottom) / 2 - mid) < minGap * 0.85)) {
      merged.push({ ...z });
    }
  }

  const finalZones = merged.map(z => {
    const mid = (z.top + z.bottom) / 2;
    const nearPrice = Math.abs(mid - lastClose) / lastClose < 0.005; // Цена вплотную к зоне (< 0.5%)
    const extra = z.tags.length ? " (" + z.tags.slice(0, 2).join(" + ") + ")" : "";
    return {
      side: z.side,
      top: Number(z.top.toFixed(6)),
      bottom: Number(z.bottom.toFixed(6)),
      plus: z.plus,
      hot: nearPrice,
      label: (z.plus ? "Smart Zone +" : "Smart Zone") + extra
    };
  });

  const supply = finalZones.filter(z => z.side === "SUPPLY" && (z.plus || z.hot)).sort((a, b) => a.bottom - b.bottom).slice(0, 4);
  const demand = finalZones.filter(z => z.side === "DEMAND" && (z.plus || z.hot)).sort((a, b) => b.top - a.top).slice(0, 4);
  return [...supply, ...demand];
}

function detectLiquidationPools(candles) {
  if (!candles || candles.length < 15) return [];
  const lastClose = Number(candles[candles.length - 1].close);
  const pools = [];
  for (let i = 3; i < candles.length - 3; i++) {
    const c = candles[i], h = Number(c.high), l = Number(c.low), t = Number(c.time);
    const isH = h >= Number(candles[i-1].high) && h >= Number(candles[i-2].high) && h > Number(candles[i+1].high) && h > Number(candles[i+2].high);
    const isL = l <= Number(candles[i-1].low) && l <= Number(candles[i-2].low) && l < Number(candles[i+1].low) && l < Number(candles[i+2].low);
    if (isH && h > lastClose && !candles.slice(i+1).some(x => Number(x.high) > h)) {
      const eq = pools.some(p => p.side === 'SHORT' && Math.abs(p.price - h) / h < 0.0025);
      pools.push({ side: 'SHORT', price: Number(h.toFixed(6)), time: t, equal: eq, label: eq ? '⚡ EQH LIQ SWEEP' : '⚡ LIQ SWEEP' });
    }
    if (isL && l < lastClose && !candles.slice(i+1).some(x => Number(x.low) < l)) {
      const eq = pools.some(p => p.side === 'LONG' && Math.abs(p.price - l) / l < 0.0025);
      pools.push({ side: 'LONG', price: Number(l.toFixed(6)), time: t, equal: eq, label: eq ? '⚡ EQL LIQ SWEEP' : '⚡ LIQ SWEEP' });
    }
  }
  const top = pools.filter(p => p.side === 'SHORT').sort((a,b) => (b.equal - a.equal) || (a.price - b.price)).slice(0, 3);
  const bot = pools.filter(p => p.side === 'LONG').sort((a,b) => (b.equal - a.equal) || (b.price - a.price)).slice(0, 3);
  return [...top, ...bot];
}


function buildTradePlan(candles, smartZones = [], volumeNodes = [], pivots = [], liqPools = [], forcedZone = null, whaleSetup = null) {
  if (!candles || !candles.length || !smartZones.length) return null;
  const lastC = candles[candles.length - 1];
  const prevC = candles.length >= 2 ? candles[candles.length - 2] : lastC;
  const lastClose = Number(lastC.close);
  const digits = lastClose < 0.1 ? 5 : lastClose < 1 ? 4 : (lastClose < 1 ? 4 : (lastClose < 50 ? 3 : 2) === 2 ? 3 : 2);
  const fmt = v => Number(Number(v).toFixed(digits));

  const avgVol = candles.slice(-20).reduce((s, c) => s + (Number(c.volume) || 0), 0) / Math.min(20, candles.length);
  const volRatio = avgVol > 0 ? Math.max(Number(lastC.volume), Number(prevC.volume)) / avgVol : 1;

  const demand = smartZones.filter(z => z.side === "DEMAND").sort((a, b) => b.top - a.top);
  const supply = smartZones.filter(z => z.side === "SUPPLY").sort((a, b) => a.bottom - b.bottom);

  let active = forcedZone;
  if (!active) {
    const bestLong = demand.find(z => z.plus) || demand[0];
    const bestShort = supply.find(z => z.plus) || supply[0];
    if (bestLong && bestShort) {
      const distL = Math.abs(lastClose - (bestLong.top + bestLong.bottom) / 2);
      const distS = Math.abs((bestShort.top + bestShort.bottom) / 2 - lastClose);
      active = distL <= distS ? bestLong : bestShort;
    } else {
      active = bestLong || bestShort;
    }
  }
  if (!active) return null;

  const isLong = active.side === "DEMAND";
  const mid = (active.top + active.bottom) / 2;
  const zoneWidth = Math.max(Math.abs(active.top - active.bottom), lastClose * 0.0018);

  const body = Math.max(Math.abs(Number(lastC.close) - Number(lastC.open)), lastClose * 0.0001);
  const lowerWick = Math.min(Number(lastC.open), Number(lastC.close)) - Number(lastC.low);
  const upperWick = Number(lastC.high) - Math.max(Number(lastC.open), Number(lastC.close));

  const wBadge = (whaleSetup && whaleSetup.badge) ? whaleSetup.badge : "";
  const isSpoof = wBadge.includes("ФЕЙК");
  const whaleAgainst = (isLong && wBadge.includes("КИТ SELL")) || (!isLong && wBadge.includes("КИТ BUY"));
  const whaleSupport = (isLong && wBadge.includes("КИТ BUY")) || (!isLong && wBadge.includes("КИТ SELL"));

  let entry, sl, tp1, tp2, score = 58, sweptConfirmed = false;

  if (isLong) {
    const nearbyLongSweeps = liqPools.filter(p => p.side === "LONG" && p.price <= active.top * 1.002 && p.price >= active.bottom * 0.988);
    const lowestSweep = nearbyLongSweeps.length ? Math.min(...nearbyLongSweeps.map(p => Number(p.price))) : null;
    entry = fmt(lowestSweep && lowestSweep < mid ? (lowestSweep + active.bottom) / 2 : mid);
    const guardLow = lowestSweep ? Math.min(active.bottom, lowestSweep) : active.bottom;
    sl = fmt(guardLow - zoneWidth * 0.45);

    if (lowestSweep && Math.min(Number(lastC.low), Number(prevC.low)) <= lowestSweep * 1.001 && lastClose > lowestSweep) {
      sweptConfirmed = true;
    }

    const risk = Math.max(entry - sl, lastClose * 0.0015);
    const minTp1 = entry + risk * 1.4;
    const shortSweeps = liqPools.filter(p => p.side === "SHORT").map(p => Number(p.price)).filter(p => p >= minTp1);
    const otherTargets = [
      ...volumeNodes.map(v => Number(v.price)).filter(p => p >= minTp1),
      ...pivots.filter(p => ["P", "R1", "R2"].includes(p.code)).map(p => Number(p.price)).filter(p => p >= minTp1),
      ...supply.map(z => Number(z.bottom)).filter(p => p >= minTp1)
    ];
    const allTargets = [...shortSweeps, ...otherTargets].sort((a, b) => a - b);
    tp1 = fmt(shortSweeps.sort((a, b) => a - b)[0] || allTargets[0] || (entry + risk * 2.0));
    tp2 = fmt(allTargets.find(p => p >= tp1 + risk * 1.1) || (entry + risk * 3.5));

    if (active.plus) score += 14;
    if (lowestSweep) score += 10;
    if (active.label && active.label.includes("$")) score += 8;
  } else {
    const nearbyShortSweeps = liqPools.filter(p => p.side === "SHORT" && p.price >= active.bottom * 0.998 && p.price <= active.top * 1.012);
    const highestSweep = nearbyShortSweeps.length ? Math.max(...nearbyShortSweeps.map(p => Number(p.price))) : null;
    entry = fmt(highestSweep && highestSweep > mid ? (highestSweep + active.top) / 2 : mid);
    const guardHigh = highestSweep ? Math.max(active.top, highestSweep) : active.top;
    sl = fmt(guardHigh + zoneWidth * 0.45);

    if (highestSweep && Math.max(Number(lastC.high), Number(prevC.high)) >= highestSweep * 0.999 && lastClose < highestSweep) {
      sweptConfirmed = true;
    }

    const risk = Math.max(sl - entry, lastClose * 0.0015);
    const maxTp1 = entry - risk * 1.4;
    const longSweeps = liqPools.filter(p => p.side === "LONG").map(p => Number(p.price)).filter(p => p <= maxTp1);
    const otherTargets = [
      ...volumeNodes.map(v => Number(v.price)).filter(p => p <= maxTp1),
      ...pivots.filter(p => ["P", "S1", "S2"].includes(p.code)).map(p => Number(p.price)).filter(p => p <= maxTp1),
      ...demand.map(z => Number(z.top)).filter(p => p <= maxTp1)
    ];
    const allTargets = [...longSweeps, ...otherTargets].sort((a, b) => b - a);
    tp1 = fmt(longSweeps.sort((a, b) => b - a)[0] || allTargets[0] || (entry - risk * 2.0));
    tp2 = fmt(allTargets.find(p => p <= tp1 - risk * 1.1) || (entry - risk * 3.5));

    if (active.plus) score += 14;
    if (highestSweep) score += 10;
    if (active.label && active.label.includes("$")) score += 8;
  }

  if (whaleSupport) score += 8;
  if (whaleAgainst) score -= 18;

  const inZone = isLong
    ? (Math.min(Number(lastC.low), Number(prevC.low)) <= active.top * 1.0015 && lastClose >= sl)
    : (Math.max(Number(lastC.high), Number(prevC.high)) >= active.bottom * 0.9985 && lastClose <= sl);

  const hasWick = isLong ? (lowerWick >= body * 0.65) : (upperWick >= body * 0.65);
  const hasEngulf = isLong
    ? (Number(lastC.close) > Number(lastC.open) && Number(lastC.close) > Number(prevC.open))
    : (Number(lastC.close) < Number(lastC.open) && Number(lastC.close) < Number(prevC.open));
  const hasVolume = volRatio >= 1.1;

  const distPct = ((Math.abs(lastClose - entry) / lastClose) * 100).toFixed(2);
  let triggerState = "WAIT";
  let triggerText = "⏳ ЖДЁМ В ЗОНУ (" + distPct + "%)";

  if (isSpoof && inZone) {
    triggerState = "BLOCK";
    triggerText = "⚠️ БЛОК: СПУФИНГ В ЗОНЕ";
  } else if (whaleAgainst && inZone) {
    triggerState = "BLOCK";
    triggerText = isLong ? "⚠️ БЛОК: СВЕРХУ КИТ SELL" : "⚠️ БЛОК: СНИЗУ КИТ BUY";
  } else if (inZone && (hasWick || hasEngulf || sweptConfirmed) && hasVolume) {
    triggerState = "FIRE";
    triggerText = sweptConfirmed ? "🎯 ВХОД СЕЙЧАС (SWEEP + ОТБОЙ)" : "🎯 ТОЧНАЯ ТВХ (ВХОД СЕЙЧАС!)";
    score = Math.min(99, score + 7);
  } else if (inZone && (hasWick || hasEngulf)) {
    triggerState = "WAIT";
    triggerText = "👀 ЕСТЬ ОТБОЙ — ЖДЁМ ОБЪЁМ (x" + volRatio.toFixed(1) + ")";
  } else if (inZone) {
    triggerState = "WAIT";
    triggerText = "👀 В ЗОНЕ — ЖДЁМ РАЗВОРОТ СВЕЧИ";
  } else if (whaleAgainst) {
    triggerText = (isLong ? "⏳ ЖДЁМ (" + distPct + "%) • ВНИМАНИЕ: КИТ SELL" : "⏳ ЖДЁМ (" + distPct + "%) • ВНИМАНИЕ: КИТ BUY");
  }

  score = Math.max(40, Math.min(99, score));
  return { side: isLong ? "LONG" : "SHORT", zoneLabel: active.label, entry, sl, tp1, tp2, score, triggerState, triggerText };
}

function detectWhaleSetups(candles, exchanges, wallHistory = [], smartZones = [], liqPools = [], derivatives = null) {
  if (!candles || candles.length < 15) return { title: "Ожидание данных...", badge: "НЕЙТРАЛЬНО", color: "#7ae0ff", details: "Недостаточно свечей" };
  const lastC = candles[candles.length - 1];
  const lastClose = Number(lastC.close);
  const avgVol = candles.slice(-20).reduce((s, c) => s + (Number(c.volume) || 0), 0) / Math.min(20, candles.length);
  const volRatio = avgVol > 0 ? Number((Number(lastC.volume) / avgVol).toFixed(2)) : 1;

  let totalBidUsd = 0, totalAskUsd = 0, maxBid = null, maxAsk = null;
  const allBids = [], allAsks = [];

  for (const [id, x] of Object.entries(exchanges || {})) {
    if (x.status !== "CONNECTED") continue;
    (x.largeBids || []).forEach(w => {
      totalBidUsd += w.usdValue;
      allBids.push({ ...w, ex: id });
      if (!maxBid || w.usdValue > maxBid.usdValue) maxBid = { ...w, ex: id };
    });
    (x.largeAsks || []).forEach(w => {
      totalAskUsd += w.usdValue;
      allAsks.push({ ...w, ex: id });
      if (!maxAsk || w.usdValue > maxAsk.usdValue) maxAsk = { ...w, ex: id };
    });
  }

  const fmtM = v => v >= 1e6 ? ("$" + (v / 1e6).toFixed(2) + "M") : ("$" + Math.round(v / 1000) + "k");
  const hist = Array.isArray(wallHistory) ? wallHistory : [];

  function checkWallReliability(wall, side) {
    if (!wall) return { isReal: false, isSpoof: false, multiEx: false, hits: 0 };
    const p = Number(wall.price);
    const sameLevelHistory = hist.filter(h => Math.abs(Number(h.price) - p) / p < 0.002 && (!h.side || h.side === side));
    const list = side === "BUY" ? allBids : allAsks;
    const exchangesAtLevel = new Set(list.filter(w => Math.abs(Number(w.price) - p) / p < 0.0025).map(w => w.ex));
    const multiEx = exchangesAtLevel.size >= 2;
    const distPct = Math.abs(p - lastClose) / lastClose;

    const isSpoof = wall.usdValue >= 500000 && !multiEx && sameLevelHistory.length <= 1 && distPct < 0.008 && volRatio < 0.85;
    const isReal = multiEx || sameLevelHistory.length >= 2 || (distPct < 0.006 && volRatio >= 1.3);
    return { isReal, isSpoof, multiEx, hits: sameLevelHistory.length, exCount: exchangesAtLevel.size };
  }

  const bidCheck = checkWallReliability(maxBid, "BUY");
  const askCheck = checkWallReliability(maxAsk, "SELL");

  if (bidCheck.isSpoof && totalBidUsd > totalAskUsd) {
    return {
      title: "⚠️ ОСТОРОЖНО: ПОДОЗРЕНИЕ НА СПУФИНГ BUY (Загон цены)",
      badge: "ФЕЙК-СТЕНКА (НЕ ВХОДИТЬ)",
      color: "#ff9f1c",
      details: "Плита " + fmtM(maxBid.usdValue) + " на " + maxBid.price + " стоит только на " + maxBid.ex.toUpperCase() + " без объёма (x" + volRatio + "). Кит может убрать её перед ударом!"
    };
  }
  if (askCheck.isSpoof && totalAskUsd > totalBidUsd) {
    return {
      title: "⚠️ ОСТОРОЖНО: ПОДОЗРЕНИЕ НА СПУФИНГ SELL (Загон цены)",
      badge: "ФЕЙК-СТЕНКА (НЕ ВХОДИТЬ)",
      color: "#ff9f1c",
      details: "Плита " + fmtM(maxAsk.usdValue) + " на " + maxAsk.price + " висит только на " + maxAsk.ex.toUpperCase() + " без объёма (x" + volRatio + "). Возможен прострел вверх!"
    };
  }

  if (maxBid && bidCheck.isReal && totalBidUsd > totalAskUsd * 1.2) {
    const proof = bidCheck.multiEx ? ("синхронно на " + bidCheck.exCount + " биржах") : ("удерживается в стакане (" + Math.max(2, bidCheck.hits) + " среза)");
    return {
      title: "🛡️ РЕАЛЬНЫЙ КИТ ЗАЩИЩАЕТ LONG (" + proof + ")",
      badge: "ПОДТВЕРЖДЁННЫЙ КИТ BUY",
      color: "#00ff88",
      details: "Настоящая плита " + fmtM(maxBid.usdValue) + " на " + maxBid.price + " (" + maxBid.ex.toUpperCase() + "). Объём свечи: x" + volRatio + " | Всего BUY: " + fmtM(totalBidUsd)
    };
  }

  if (maxAsk && askCheck.isReal && totalAskUsd > totalBidUsd * 1.2) {
    const proof = askCheck.multiEx ? ("синхронно на " + askCheck.exCount + " биржах") : ("удерживается в стакане (" + Math.max(2, askCheck.hits) + " среза)");
    return {
      title: "🛡️ РЕАЛЬНЫЙ КИТ ДЕРЖИТ SHORT (" + proof + ")",
      badge: "ПОДТВЕРЖДЁННЫЙ КИТ SELL",
      color: "#ff2a6d",
      details: "Настоящая плита " + fmtM(maxAsk.usdValue) + " на " + maxAsk.price + " (" + maxAsk.ex.toUpperCase() + "). Объём свечи: x" + volRatio + " | Всего SELL: " + fmtM(totalAskUsd)
    };
  }

  const sweptLow = liqPools.find(p => p.side === "LONG" && Number(lastC.low) <= p.price * 1.001 && lastClose > p.price);
  if (sweptLow) {
    return {
      title: "⚡ STOP-HUNT ВНИЗ: Кит собрал стопы и выкупает",
      badge: "ВЫКУП ПОСЛЕ ВЫНОСА",
      color: "#00ff88",
      details: "Прокол полки " + sweptLow.price + " с возвратом выше. Объём: x" + volRatio + " | Стаканы BUY: " + fmtM(totalBidUsd)
    };
  }
  const sweptHigh = liqPools.find(p => p.side === "SHORT" && Number(lastC.high) >= p.price * 0.999 && lastClose < p.price);
  if (sweptHigh) {
    return {
      title: "⚡ STOP-HUNT ВВЕРХ: Кит снял стопы и продаёт",
      badge: "СБРОС ПОСЛЕ ВЫНОСА",
      color: "#ff2a6d",
      details: "Прокол полки " + sweptHigh.price + " с возвратом ниже. Объём: x" + volRatio + " | Стаканы SELL: " + fmtM(totalAskUsd)
    };
  }

  return {
    title: "⚖️ ОЖИДАНИЕ ПОДТВЕРЖДЕНИЯ ОТ КИТОВ",
    badge: "НЕЙТРАЛЬНО",
    color: "#ffd60a",
    details: "BUY: " + fmtM(totalBidUsd) + " vs SELL: " + fmtM(totalAskUsd) + " | Объём свечи: x" + volRatio + " — ждём устойчивую плиту на 2+ биржах или всплеск объёма"
  };
}

function analyzeElliottWaves() {
  return { pivots: [], fibLevels: [], direction: "NONE", summary: "" };
}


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
    const R4 = R3 + (R3 - R2), S4 = S3 - (S2 - S3);
    const R5 = R4 + (R3 - R2), S5 = S4 - (S2 - S3);
    const digits = C < 0.1 ? 5 : C < 1 ? 4 : C < 100 ? 2 : 1;
    const fmt = v => Number(v.toFixed(digits));
    const levels = [
                  { code: "R5", price: fmt(R5), color: "#ef4444" },
    { code: "R4", price: fmt(R4), color: "#38bdf8" },
    { code: "R3", price: fmt(R3), color: "#60a5fa" },
      { code: "R2", price: fmt(R2), color: "#fb923c" },
      { code: "R1", price: fmt(R1), color: "#ef4444" },
      { code: "P",  price: fmt(P),  color: "#ffffff" },
      { code: "S1", price: fmt(S1), color: "#facc15" },
      { code: "S2", price: fmt(S2), color: "#4ade80" },
      { code: "S3", price: fmt(S3), color: "#38bdf8" },
    { code: "S4", price: fmt(S4), color: "#38bdf8" },
    { code: "S5", price: fmt(S5), color: "#ef4444" },
                ].filter(x => x.price > 0);
    segments.push({ tStart, tEnd, isCurrent: i === periodCandles.length - 1, levels });
  }
  return segments;
}

module.exports = {
  buildStepPivots, recordWallHistory, analyzeHistoricalZones, getWallHistory, buildMarketScenario, calcPivotLevels, calcChannelBands, detectSmartZones, detectLiquidationPools, buildTradePlan, detectWhaleSetups, analyzeElliottWaves };




