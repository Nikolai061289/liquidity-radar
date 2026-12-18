const fs = require("fs");

// 1. Добавляем detectWhaleSetups + Анти-спуфинг в liq-zones.js
const liqPath = "./liq-zones.js";
let liq = fs.readFileSync(liqPath, "utf8");

if (!liq.includes("detectWhaleSetups")) {
  const whaleFn = `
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
`;
  liq = liq.replace("function analyzeElliottWaves", whaleFn + "\nfunction analyzeElliottWaves");
  liq = liq.replace(/analyzeElliottWaves\s*\};/, "detectWhaleSetups, analyzeElliottWaves };");
  fs.writeFileSync(liqPath, liq, "utf8");
  console.log("[OK] liq-zones.js: детектор китов и анти-спуфинг добавлены!");
}

// 2. Подключаем в server.js
const srvPath = "./server.js";
let srv = fs.readFileSync(srvPath, "utf8");
if (!srv.includes("detectWhaleSetups")) {
  srv = srv.replace(
    "data.derivatives = await getDerivativesMetrics(coin);",
    "data.derivatives = await getDerivativesMetrics(coin); data.whaleSetup = liqZones.detectWhaleSetups(data.candles, engine.results, data.wallHistory, data.smartZones, data.liqPools, data.derivatives);"
  );
  fs.writeFileSync(srvPath, srv, "utf8");
  console.log("[OK] server.js: передача статуса китов подключена!");
}

// 3. Выводим плашку в rebuild-clean.js
const rebPath = "./rebuild-clean.js";
let reb = fs.readFileSync(rebPath, "utf8");
if (!reb.includes("whaleBox")) {
  reb = reb.replace(
    '<div id="derivBox" style="margin-top:6px;font-size:12px;color:#7ae0ff">Funding Rate & Open Interest: загрузка...</div>',
    '<div id="derivBox" style="margin-top:6px;font-size:12px;color:#7ae0ff">Funding Rate & Open Interest: загрузка...</div><div id="whaleBox" style="margin-top:8px;padding:8px 10px;background:#0d182b;border:1px solid #2b4c7e;border-radius:6px;font-size:13px">🐋 <b>Сетапы китов:</b> анализ стаканов 12 бирж...</div>'
  );
  reb = reb.replace(
    "if(d.derivatives){",
    'if(d.whaleSetup){const w=d.whaleSetup;document.getElementById("whaleBox").style.borderColor=w.color;document.getElementById("whaleBox").innerHTML=\'<span style="background:\'+w.color+\';color:#05080f;font-weight:bold;padding:2px 7px;border-radius:4px;margin-right:8px;font-size:11px">\'+w.badge+\'</span><b style="color:\'+w.color+\'">\'+w.title+\'</b><div style="margin-top:4px;font-size:12px;color:#cfd8e3">\'+w.details+\'</div>\';} if(d.derivatives){'
  );
  fs.writeFileSync(rebPath, reb, "utf8");
  console.log("[OK] rebuild-clean.js: визуальная плашка китов добавлена!");
}
