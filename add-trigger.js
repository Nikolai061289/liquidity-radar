const fs = require("fs");

// 1. Обновляем buildTradePlan в liq-zones.js (добавляем триггер входа по свече и китам)
const liqPath = "./liq-zones.js";
let liq = fs.readFileSync(liqPath, "utf8");

const sIdx = liq.indexOf("function buildTradePlan");
const eIdx = liq.indexOf("function detectWhaleSetups");

if (sIdx !== -1 && eIdx !== -1) {
  const triggerPlanFn = `function buildTradePlan(candles, smartZones = [], volumeNodes = [], pivots = [], liqPools = [], forcedZone = null, whaleSetup = null) {
  if (!candles || !candles.length || !smartZones.length) return null;
  const lastC = candles[candles.length - 1];
  const prevC = candles.length >= 2 ? candles[candles.length - 2] : lastC;
  const lastClose = Number(lastC.close);
  const digits = lastClose < 0.1 ? 5 : lastClose < 1 ? 4 : 2;
  const fmt = v => Number(Number(v).toFixed(digits));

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

  // Анализ формы свечи (фитиль отбоя / поглощение)
  const body = Math.max(Math.abs(Number(lastC.close) - Number(lastC.open)), lastClose * 0.0001);
  const lowerWick = Math.min(Number(lastC.open), Number(lastC.close)) - Number(lastC.low);
  const upperWick = Number(lastC.high) - Math.max(Number(lastC.open), Number(lastC.close));
  const isSpoof = whaleSetup && whaleSetup.badge && whaleSetup.badge.includes("ФЕЙК");

  let entry, sl, tp1, tp2, score = 58;

  if (isLong) {
    const nearbyLongSweeps = liqPools.filter(p => p.side === "LONG" && p.price <= active.top * 1.002 && p.price >= active.bottom * 0.988);
    const lowestSweep = nearbyLongSweeps.length ? Math.min(...nearbyLongSweeps.map(p => Number(p.price))) : null;
    entry = fmt(lowestSweep && lowestSweep < mid ? (lowestSweep + active.bottom) / 2 : mid);
    const guardLow = lowestSweep ? Math.min(active.bottom, lowestSweep) : active.bottom;
    sl = fmt(guardLow - zoneWidth * 0.45);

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

    if (active.plus) score += 15;
    if (lowestSweep) score += 12;
    if (active.label && active.label.includes("$")) score += 10;
  } else {
    const nearbyShortSweeps = liqPools.filter(p => p.side === "SHORT" && p.price >= active.bottom * 0.998 && p.price <= active.top * 1.012);
    const highestSweep = nearbyShortSweeps.length ? Math.max(...nearbyShortSweeps.map(p => Number(p.price))) : null;
    entry = fmt(highestSweep && highestSweep > mid ? (highestSweep + active.top) / 2 : mid);
    const guardHigh = highestSweep ? Math.max(active.top, highestSweep) : active.top;
    sl = fmt(guardHigh + zoneWidth * 0.45);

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

    if (active.plus) score += 15;
    if (highestSweep) score += 12;
    if (active.label && active.label.includes("$")) score += 10;
  }

  // Вычисляем статус «Курка ТВХ» (вход сейчас / ждём / блок)
  const inZone = isLong
    ? (Number(lastC.low) <= active.top * 1.0015 && lastClose >= sl)
    : (Number(lastC.high) >= active.bottom * 0.9985 && lastClose <= sl);

  const hasRejection = isLong
    ? (lowerWick >= body * 0.6 || (Number(lastC.close) > Number(lastC.open) && Number(prevC.low) <= active.top * 1.0015))
    : (upperWick >= body * 0.6 || (Number(lastC.close) < Number(lastC.open) && Number(prevC.high) >= active.bottom * 0.9985));

  const distPct = ((Math.abs(lastClose - entry) / lastClose) * 100).toFixed(2);
  let triggerState = "WAIT";
  let triggerText = "⏳ ЖДЁМ ЦЕНУ В ЗОНУ (" + distPct + "%)";

  if (isSpoof && inZone) {
    triggerState = "BLOCK";
    triggerText = "⚠️ БЛОК: СПУФИНГ В ЗОНЕ (НЕ ВХОДИТЬ)";
  } else if (inZone && hasRejection) {
    triggerState = "FIRE";
    triggerText = "🎯 ТОЧНАЯ ТВХ (ВХОД СЕЙЧАС!)";
    score = Math.min(99, score + 6);
  } else if (inZone) {
    triggerState = "WAIT";
    triggerText = "👀 В ЗОНЕ — ЖДЁМ ОТБОЙ СВЕЧИ";
  }

  score = Math.min(99, score);
  return { side: isLong ? "LONG" : "SHORT", zoneLabel: active.label, entry, sl, tp1, tp2, score, triggerState, triggerText };
}

`;
  liq = liq.slice(0, sIdx) + triggerPlanFn + liq.slice(eIdx);
  fs.writeFileSync(liqPath, liq, "utf8");
  console.log("[OK] Курок ТВХ внедрён в liq-zones.js!");
}

// 2. Передаём whaleSetup в buildTradePlan в server.js
const srvPath = "./server.js";
let srv = fs.readFileSync(srvPath, "utf8");
srv = srv.replace(
  "data.tradePlan = liqZones.buildTradePlan(data.candles, data.smartZones, z.volumeNodes, data.pivots, data.liqPools);",
  "data.whaleSetup = liqZones.detectWhaleSetups(data.candles, engine.results, data.wallHistory, data.smartZones, data.liqPools, data.derivatives); data.tradePlan = liqZones.buildTradePlan(data.candles, data.smartZones, z.volumeNodes, data.pivots, data.liqPools, null, data.whaleSetup);"
);
fs.writeFileSync(srvPath, srv, "utf8");

// 3. Выводим статус «Курка ТВХ» и включаем звуковой сигнал при появлении «ТОЧНАЯ ТВХ» в rebuild-clean.js
const rebPath = "./rebuild-clean.js";
let reb = fs.readFileSync(rebPath, "utf8");
reb = reb.replace(
  'const sc=tp.score||75,badge=sc>=85?"🔥 A+ СЕТАП ("+sc+"%)":"СИЛА ТВХ: "+sc+"%";document.getElementById("tradePlanBox").innerHTML=\'<span style="background:#1d2d3e;border:1px solid #ffd60a;color:#ffd60a;padding:2px 7px;border-radius:4px;margin-right:8px">\'+badge+\'</span><span style="color:\'+c+\'">План \'+tp.side+\':</span> ТВХ <b>\'+tp.entry+\'</b> &nbsp;|&nbsp; <span style="color:#ff2a6d">SL: \'+tp.sl+\'</span> &nbsp;|&nbsp; <span style="color:#00ff88">TP1: \'+tp.tp1+\'</span> &nbsp;|&nbsp; <span style="color:#ffd60a">TP2: \'+tp.tp2+\'</span>\';',
  'const sc=tp.score||75,badge=sc>=85?"🔥 A+ ("+sc+"%)":"ТВХ "+sc+"%";const tBg=tp.triggerState==="FIRE"?"#00ff88":(tp.triggerState==="BLOCK"?"#ff9f1c":"#1d2d3e");const tCol=tp.triggerState==="FIRE"||tp.triggerState==="BLOCK"?"#05080f":"#ffd60a";const tBox=tp.triggerState==="FIRE"?"0 0 14px #00ff88":"none";document.getElementById("tradePlanBox").innerHTML=\'<span style="background:\'+tBg+\';color:\'+tCol+\';box-shadow:\'+tBox+\';font-weight:bold;padding:3px 9px;border-radius:5px;margin-right:8px">\'+(tp.triggerText||badge)+\'</span><span style="color:#7ae0ff;margin-right:8px">[\'+badge+\']</span><span style="color:\'+c+\'">\'+tp.side+\':</span> ТВХ <b>\'+tp.entry+\'</b> &nbsp;|&nbsp; <span style="color:#ff2a6d">SL: \'+tp.sl+\'</span> &nbsp;|&nbsp; <span style="color:#00ff88">TP1: \'+tp.tp1+\'</span> &nbsp;|&nbsp; <span style="color:#ffd60a">TP2: \'+tp.tp2+\'</span>\'; if(tp.triggerState==="FIRE"){const fKey="FIRE*"+curCoin+"*"+curTf+"*"+tp.entry;if(fKey!==lastAlertKey){lastAlertKey=fKey;triggerVisualAlert("🎯 ТОЧНАЯ ТВХ СЕЙЧАС: "+curCoin+" ("+curTf+") "+tp.side+" по "+tp.entry,tp.side==="LONG");}}'
);
fs.writeFileSync(rebPath, reb, "utf8");
console.log("[OK] Интерфейс «Курка ТВХ» обновлён!");
