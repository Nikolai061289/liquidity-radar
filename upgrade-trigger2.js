const fs = require("fs");

// 1. Усиливаем логику Курка ТВХ 2.0 в liq-zones.js
const liqPath = "./liq-zones.js";
let liq = fs.readFileSync(liqPath, "utf8");

const sIdx = liq.indexOf("function buildTradePlan");
const eIdx = liq.indexOf("function detectWhaleSetups");

if (sIdx !== -1 && eIdx !== -1) {
  const smartTriggerFn = `function buildTradePlan(candles, smartZones = [], volumeNodes = [], pivots = [], liqPools = [], forcedZone = null, whaleSetup = null) {
  if (!candles || !candles.length || !smartZones.length) return null;
  const lastC = candles[candles.length - 1];
  const prevC = candles.length >= 2 ? candles[candles.length - 2] : lastC;
  const lastClose = Number(lastC.close);
  const digits = lastClose < 0.1 ? 5 : lastClose < 1 ? 4 : 2;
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

`;
  liq = liq.slice(0, sIdx) + smartTriggerFn + liq.slice(eIdx);
  fs.writeFileSync(liqPath, liq, "utf8");
  console.log("[OK] Курок ТВХ 2.0 (с фильтром объёма, Sweep-возвратом и защитой от китов) обновлён!");
}

// 2. Передаём whaleSetup и в сканер зон в server.js
const srvPath = "./server.js";
let srv = fs.readFileSync(srvPath, "utf8");
srv = srv.replace(
  /plan:\s*liqZones\.buildTradePlan\(data\.candles,\s*zones,\s*z\.volumeNodes,\s*pivots,\s*liqZones\.detectLiquidationPools\(data\.candles\),\s*hotZone\)/,
  "plan: liqZones.buildTradePlan(data.candles, zones, z.volumeNodes, pivots, liqZones.detectLiquidationPools(data.candles), hotZone, liqZones.detectWhaleSetups(data.candles, engine.results, [], zones, liqZones.detectLiquidationPools(data.candles), null))"
);
fs.writeFileSync(srvPath, srv, "utf8");

// 3. Добавляем вывод статуса Курка в таблицу сканера в rebuild-clean.js
let reb = fs.readFileSync("./rebuild-clean.js", "utf8");
reb = reb.replace(
  'const td4=document.createElement("td");td4.style.fontWeight="bold";td4.textContent=pObj.entry;',
  'const td4=document.createElement("td");td4.style.fontWeight="bold";td4.innerHTML=pObj.entry+(pObj.triggerText?\'<div style="font-size:10px;color:\'+(pObj.triggerState==="FIRE"?"#00ff88":(pObj.triggerState==="BLOCK"?"#ff9f1c":"#ffd60a"))+\'">\'+pObj.triggerText+\'</div>\':"");'
);
fs.writeFileSync("./rebuild-clean.js", reb, "utf8");
