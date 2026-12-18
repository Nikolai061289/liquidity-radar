const fs = require("fs");
const path = require("path");

const liqPath = path.join(__dirname, "liq-zones.js");
let liq = fs.readFileSync(liqPath, "utf8");

const sIdx = liq.indexOf("function buildTradePlan");
const eIdx = liq.indexOf("function analyzeElliottWaves");

if (sIdx !== -1 && eIdx !== -1) {
  const newFn = `function buildTradePlan(candles, smartZones = [], volumeNodes = [], pivots = [], liqPools = [], forcedZone = null) {
  if (!candles || !candles.length || !smartZones.length) return null;
  const lastClose = Number(candles[candles.length - 1].close);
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

  if (isLong) {
    // 1. Ищем все полки ликвидаций LONG вблизи или чуть глубже зоны (в пределах 1.2%)
    const nearbyLongSweeps = liqPools.filter(p => p.side === "LONG" && p.price <= active.top * 1.002 && p.price >= active.bottom * 0.988);
    const lowestSweep = nearbyLongSweeps.length ? Math.min(...nearbyLongSweeps.map(p => Number(p.price))) : null;

    // Если есть полка ликвидаций чуть ниже середины зоны — сдвигаем ТВХ ближе к ней, а стоп прячем за неё
    const entry = fmt(lowestSweep && lowestSweep < mid ? (lowestSweep + active.bottom) / 2 : mid);
    const guardLow = lowestSweep ? Math.min(active.bottom, lowestSweep) : active.bottom;
    const sl = fmt(guardLow - zoneWidth * 0.45);

    const risk = Math.max(entry - sl, lastClose * 0.0015);
    const minTp1 = entry + risk * 1.4;

    // 2. В приоритете целей — верхние полки ликвидаций (особенно EQH), затем POC, пивоты и красные зоны
    const shortSweeps = liqPools.filter(p => p.side === "SHORT").map(p => Number(p.price)).filter(p => p >= minTp1);
    const otherTargets = [
      ...volumeNodes.map(v => Number(v.price)).filter(p => p >= minTp1),
      ...pivots.filter(p => ["P", "R1", "R2"].includes(p.code)).map(p => Number(p.price)).filter(p => p >= minTp1),
      ...supply.map(z => Number(z.bottom)).filter(p => p >= minTp1)
    ];

    const allTargets = [...shortSweeps, ...otherTargets].sort((a, b) => a - b);
    const tp1 = fmt(shortSweeps.sort((a, b) => a - b)[0] || allTargets[0] || (entry + risk * 2.0));
    const tp2 = fmt(allTargets.find(p => p >= tp1 + risk * 1.1) || (entry + risk * 3.5));

    return { side: "LONG", zoneLabel: active.label, entry, sl, tp1, tp2 };
  } else {
    // 1. Ищем все полки ликвидаций SHORT вблизи или чуть выше зоны (в пределах 1.2%)
    const nearbyShortSweeps = liqPools.filter(p => p.side === "SHORT" && p.price >= active.bottom * 0.998 && p.price <= active.top * 1.012);
    const highestSweep = nearbyShortSweeps.length ? Math.max(...nearbyShortSweeps.map(p => Number(p.price))) : null;

    // Сдвигаем ТВХ ближе к полке ликвидаций сверху, а стоп прячем выше неё
    const entry = fmt(highestSweep && highestSweep > mid ? (highestSweep + active.top) / 2 : mid);
    const guardHigh = highestSweep ? Math.max(active.top, highestSweep) : active.top;
    const sl = fmt(guardHigh + zoneWidth * 0.45);

    const risk = Math.max(sl - entry, lastClose * 0.0015);
    const maxTp1 = entry - risk * 1.4;

    // 2. В приоритете целей — нижние полки ликвидаций (особенно EQL), затем POC, пивоты и зелёные зоны
    const longSweeps = liqPools.filter(p => p.side === "LONG").map(p => Number(p.price)).filter(p => p <= maxTp1);
    const otherTargets = [
      ...volumeNodes.map(v => Number(v.price)).filter(p => p <= maxTp1),
      ...pivots.filter(p => ["P", "S1", "S2"].includes(p.code)).map(p => Number(p.price)).filter(p => p <= maxTp1),
      ...demand.map(z => Number(z.top)).filter(p => p <= maxTp1)
    ];

    const allTargets = [...longSweeps, ...otherTargets].sort((a, b) => b - a);
    const tp1 = fmt(longSweeps.sort((a, b) => b - a)[0] || allTargets[0] || (entry - risk * 2.0));
    const tp2 = fmt(allTargets.find(p => p <= tp1 - risk * 1.1) || (entry - risk * 3.5));

    return { side: "SHORT", zoneLabel: active.label, entry, sl, tp1, tp2 };
  }
}

`;
  liq = liq.slice(0, sIdx) + newFn + liq.slice(eIdx);
  fs.writeFileSync(liqPath, liq, "utf8");
  console.log("[OK] Расчёт ТВХ, SL и TP1/TP2 теперь полностью учитывает зоны ликвидаций!");
}
