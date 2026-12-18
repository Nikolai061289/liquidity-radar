const fs = require("fs");
const path = require("path");

const liqPath = path.join(__dirname, "liq-zones.js");
let liq = fs.readFileSync(liqPath, "utf8");

const startIdx = liq.indexOf("function buildTradePlan");
const endIdx = liq.indexOf("function analyzeElliottWaves");

if (startIdx !== -1 && endIdx !== -1) {
  const improvedPlan = `function buildTradePlan(candles, smartZones = [], volumeNodes = [], pivots = [], liqPools = []) {
  if (!candles || !candles.length || !smartZones.length) return null;
  const lastClose = Number(candles[candles.length - 1].close);
  const digits = lastClose < 0.1 ? 5 : lastClose < 1 ? 4 : 2;
  const fmt = v => Number(Number(v).toFixed(digits));

  const demand = smartZones.filter(z => z.side === "DEMAND").sort((a, b) => b.top - a.top);
  const supply = smartZones.filter(z => z.side === "SUPPLY").sort((a, b) => a.bottom - b.bottom);

  const bestLong = demand.find(z => z.plus) || demand[0];
  const bestShort = supply.find(z => z.plus) || supply[0];

  let active = null;
  if (bestLong && bestShort) {
    const distL = Math.abs(lastClose - (bestLong.top + bestLong.bottom) / 2);
    const distS = Math.abs((bestShort.top + bestShort.bottom) / 2 - lastClose);
    active = distL <= distS ? bestLong : bestShort;
  } else {
    active = bestLong || bestShort;
  }
  if (!active) return null;

  const isLong = active.side === "DEMAND";
  const mid = (active.top + active.bottom) / 2;
  const zoneWidth = Math.max(Math.abs(active.top - active.bottom), lastClose * 0.0015);

  if (isLong) {
    const sweepBelow = liqPools.find(p => p.side === "LONG" && p.price <= active.top && p.price >= active.bottom - zoneWidth * 1.5);
    const entry = fmt(mid);
    const sl = fmt((sweepBelow ? Math.min(active.bottom, sweepBelow.price) : active.bottom) - zoneWidth * 0.35);
    const minTarget = entry + (entry - sl) * 1.2;

    const tp1Cand = [
      ...volumeNodes.map(v => Number(v.price)).filter(p => p >= minTarget),
      ...pivots.filter(p => p.code === "P" || p.code === "R1").map(p => Number(p.price)).filter(p => p >= minTarget),
      ...supply.map(z => z.bottom).filter(p => p >= minTarget)
    ].sort((a, b) => a - b)[0];

    const tp1 = fmt(tp1Cand || (entry + (entry - sl) * 2.0));
    const tp2Cand = supply.map(z => (z.top + z.bottom) / 2).find(p => p > tp1 * 1.002);
    const tp2 = fmt(tp2Cand || (entry + (entry - sl) * 3.2));

    return { side: "LONG", zoneLabel: active.label, entry, sl, tp1, tp2 };
  } else {
    const sweepAbove = liqPools.find(p => p.side === "SHORT" && p.price >= active.bottom && p.price <= active.top + zoneWidth * 1.5);
    const entry = fmt(mid);
    const sl = fmt((sweepAbove ? Math.max(active.top, sweepAbove.price) : active.top) + zoneWidth * 0.35);
    const maxTarget = entry - (sl - entry) * 1.2;

    const tp1Cand = [
      ...volumeNodes.map(v => Number(v.price)).filter(p => p <= maxTarget),
      ...pivots.filter(p => p.code === "P" || p.code === "S1").map(p => Number(p.price)).filter(p => p <= maxTarget),
      ...demand.map(z => z.top).filter(p => p <= maxTarget)
    ].sort((a, b) => b - a)[0];

    const tp1 = fmt(tp1Cand || (entry - (sl - entry) * 2.0));
    const tp2Cand = demand.map(z => (z.top + z.bottom) / 2).find(p => p < tp1 * 0.998);
    const tp2 = fmt(tp2Cand || (entry - (sl - entry) * 3.2));

    return { side: "SHORT", zoneLabel: active.label, entry, sl, tp1, tp2 };
  }
}

`;
  liq = liq.slice(0, startIdx) + improvedPlan + liq.slice(endIdx);
  fs.writeFileSync(liqPath, liq, "utf8");
  console.log("[OK] Расчёт Тейк-профита 1 и 2 улучшен!");
}
