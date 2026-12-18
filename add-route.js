const fs = require("fs");
let lz = fs.readFileSync("liq-zones.js", "utf8");

const newScenarioFn = `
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
`;

const startIdx = lz.indexOf("function buildMarketScenario");
const endIdx = lz.indexOf("module.exports =");
if (startIdx !== -1 && endIdx !== -1) {
  lz = lz.slice(0, startIdx) + newScenarioFn.trim() + "\n\n" + lz.slice(endIdx);
  fs.writeFileSync("liq-zones.js", lz, "utf8");
}

let html = fs.readFileSync("public/index.html", "utf8");
if (!html.includes("scenarioRoute")) {
  html = html.replace(
    '<p id="scenarioText" style="margin:10px 0 6px 0;font-size:15px;line-height:1.45">Ожидание расчёта уровней...</p>',
    '<div id="scenarioRoute" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:8px;margin:10px 0"><div id="step1Box" style="background:#1c2a39;padding:10px;border-radius:7px;font-weight:bold;color:#54d6ad">1. СНАЧАЛА: —</div><div id="step2Box" style="background:#1c2a39;padding:10px;border-radius:7px;font-weight:bold;color:#f5c542">2. ПОТОМ: —</div></div><p id="scenarioText" style="margin:6px 0;font-size:14px;line-height:1.45">Ожидание расчёта уровней...</p>'
  );
  html = html.replace(
    '$("scenarioText").textContent = data.scenario.summary;',
    '$("scenarioText").textContent = data.scenario.summary; if(data.scenario.step1) $("step1Box").textContent = data.scenario.step1; if(data.scenario.step2) $("step2Box").textContent = data.scenario.step2;'
  );
  fs.writeFileSync("public/index.html", html, "utf8");
}
console.log("ROUTE_UI_OK");
