const fs = require("fs");
let lz = fs.readFileSync("liq-zones.js", "utf8");

const scenarioFn = `
function buildMarketScenario(candles, exchanges, volumeNodes, stopPools) {
  if (!candles || !candles.length) return { score: 0, bias: "ОЖИДАНИЕ", summary: "Недостаточно свечных данных.", shortSetup: null, longSetup: null };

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

  let shortScore = 0, shortReasons = [], shortEntry = null, shortStop = null;
  if (nearShortStops.length) {
    const sp = nearShortStops[0].price;
    if ((sp - price) / price < 0.03) { shortScore += 2; shortReasons.push("полка стопов шортистов на " + sp); shortEntry = sp; }
  }
  if (aboveAsks.length) {
    const topAsk = aboveAsks[0];
    if ((topAsk.price - price) / price < 0.03) {
      shortScore += 2;
      shortReasons.push("крупная лимитка SELL $" + Math.round(topAsk.usdValue / 1000) + "k (" + topAsk.exchange + ") на " + topAsk.price);
      shortEntry = shortEntry ? Math.max(shortEntry, topAsk.price) : topAsk.price;
    }
  }
  if (rsi !== null && rsi >= 68) { shortScore += 1; shortReasons.push("RSI в зоне перекупленности (" + rsi + ")"); }
  if (shortEntry) shortStop = Number((shortEntry * 1.004).toFixed(6));

  let longScore = 0, longReasons = [], longEntry = null, longStop = null;
  if (nearLongStops.length) {
    const lp = nearLongStops[0].price;
    if ((price - lp) / price < 0.03) { longScore += 2; longReasons.push("полка стопов лонгистов на " + lp); longEntry = lp; }
  }
  if (belowBids.length) {
    const topBid = belowBids[0];
    if ((price - topBid.price) / price < 0.03) {
      longScore += 2;
      longReasons.push("крупная лимитка BUY $" + Math.round(topBid.usdValue / 1000) + "k (" + topBid.exchange + ") на " + topBid.price);
      longEntry = longEntry ? Math.min(longEntry, topBid.price) : topBid.price;
    }
  }
  if (rsi !== null && rsi <= 32) { longScore += 1; longReasons.push("RSI в зоне перепроданности (" + rsi + ")"); }
  if (longEntry) longStop = Number((longEntry * 0.996).toFixed(6));

  let bias = "НЕЙТРАЛЬНО (ЖДАТЬ)";
  let summary = "Близких кластеров стопов и крупных стенок в пределах 3% от цены не обнаружено. Лучше дождаться подхода к уровням.";
  const maxScore = Math.max(shortScore, longScore);

  if (shortScore >= 2 && shortScore >= longScore) {
    bias = "СЦЕНАРИЙ ОТСКОКА ВНИЗ (SHORT-ЗОНА) • Сила: " + shortScore + "/5";
    summary = "Обнаружены факторы сопротивления: " + shortReasons.join(" + ") + ". Ориентир зоны реакции после закола: ~" + shortEntry + " (отмена сценария выше " + shortStop + ").";
  } else if (longScore >= 2 && longScore > shortScore) {
    bias = "СЦЕНАРИЙ ОТСКОКА ВВЕРХ (LONG-ЗОНА) • Сила: " + longScore + "/5";
    summary = "Обнаружены факторы поддержки: " + longReasons.join(" + ") + ". Ориентир зоны реакции после закола: ~" + longEntry + " (отмена сценария ниже " + longStop + ").";
  }

  return { score: maxScore, bias, summary, shortEntry, shortStop, longEntry, longStop };
}

module.exports = {`;

if (!lz.includes("buildMarketScenario")) {
  lz = lz.replace("module.exports = {", scenarioFn);
  lz = lz.replace("getWallHistory };", "getWallHistory, buildMarketScenario };");
  fs.writeFileSync("liq-zones.js", lz, "utf8");
}

let srv = fs.readFileSync("server.js", "utf8");
if (!srv.includes("buildMarketScenario")) {
  srv = srv.replace(
    "data.wallHistory = liqZones.getWallHistory(coin);",
    "data.wallHistory = liqZones.getWallHistory(coin); data.scenario = liqZones.buildMarketScenario(data.candles, engine.results, z.volumeNodes, z.stopPools);"
  );
  fs.writeFileSync("server.js", srv, "utf8");
}
console.log("SCENARIO_BACKEND_OK");
