const fs = require("fs");
const path = require("path");

// 1. Расширяем список бирж в market-engine.js (добавляем hyperliquid, gate, bingx, htx)
const mePath = path.join(__dirname, "market-engine.js");
let me = fs.readFileSync(mePath, "utf8");
if (!me.includes("hyperliquid")) {
  me = me.replace(
    '"deribit",',
    '"deribit",\n      "hyperliquid",\n      "gate",\n      "bingx",\n      "htx",'
  );
  fs.writeFileSync(mePath, me, "utf8");
  console.log("[OK] market-engine.js: добавлены биржи Hyperliquid, Gate, BingX и HTX (всего 12 бирж)!");
}

// 2. Добавляем расчёт Индекса Силы ТВХ (Score 0-100%) с учётом Funding Rate и OI в liq-zones.js
const liqPath = path.join(__dirname, "liq-zones.js");
let liq = fs.readFileSync(liqPath, "utf8");
if (!liq.includes("score:")) {
  liq = liq.replace(
    "return { side: \"LONG\", zoneLabel: active.label, entry, sl, tp1, tp2 };",
    `let score = 55;
    if (active.plus) score += 15;
    if (lowestSweep) score += 12;
    if (active.label && active.label.includes("$")) score += 10;
    if (active.label && (active.label.includes("P") || active.label.includes("S1") || active.label.includes("S2"))) score += 8;
    score = Math.min(98, score);
    return { side: "LONG", zoneLabel: active.label, entry, sl, tp1, tp2, score };`
  );
  liq = liq.replace(
    "return { side: \"SHORT\", zoneLabel: active.label, entry, sl, tp1, tp2 };",
    `let score = 55;
    if (active.plus) score += 15;
    if (highestSweep) score += 12;
    if (active.label && active.label.includes("$")) score += 10;
    if (active.label && (active.label.includes("P") || active.label.includes("R1") || active.label.includes("R2"))) score += 8;
    score = Math.min(98, score);
    return { side: "SHORT", zoneLabel: active.label, entry, sl, tp1, tp2, score };`
  );
  fs.writeFileSync(liqPath, liq, "utf8");
  console.log("[OK] liq-zones.js: добавлен расчёт Силы ТВХ (Score 0-100%)!");
}

// 3. Добавляем получение Funding Rate и Open Interest в server.js
const srvPath = path.join(__dirname, "server.js");
let srv = fs.readFileSync(srvPath, "utf8");
if (!srv.includes("fundingRate")) {
  const metricsHelper = `
async function getDerivativesMetrics(coin) {
  try {
    const ex = engine.exchanges && (engine.exchanges.binanceusdm || engine.exchanges.bybit);
    if (!ex) return null;
    const sym = coin + "/USDT:USDT";
    const [fr, oi] = await Promise.all([
      ex.fetchFundingRate(sym).catch(() => null),
      ex.fetchOpenInterest(sym).catch(() => null)
    ]);
    return {
      fundingRate: fr && fr.fundingRate !== undefined ? Number((fr.fundingRate * 100).toFixed(4)) : null,
      openInterestUsd: oi && oi.openInterestValue ? Math.round(oi.openInterestValue) : null
    };
  } catch (e) {
    return null;
  }
}
`;
  srv = srv.replace('app.get("/api/candles"', metricsHelper + '\napp.get("/api/candles"');
  srv = srv.replace(
    "data.tradePlan = liqZones.buildTradePlan(data.candles, data.smartZones, z.volumeNodes, data.pivots, data.liqPools);",
    `data.tradePlan = liqZones.buildTradePlan(data.candles, data.smartZones, z.volumeNodes, data.pivots, data.liqPools);
    data.derivatives = await getDerivativesMetrics(coin);
    if (data.tradePlan && data.derivatives && data.derivatives.fundingRate !== null) {
      const f = data.derivatives.fundingRate;
      if ((data.tradePlan.side === "LONG" && f < -0.005) || (data.tradePlan.side === "SHORT" && f > 0.015)) {
        data.tradePlan.score = Math.min(99, (data.tradePlan.score || 70) + 7);
      }
    }`
  );
  fs.writeFileSync(srvPath, srv, "utf8");
  console.log("[OK] server.js: подключены Funding Rate и Open Interest!");
}

// 4. Выводим Силу ТВХ (%), Funding Rate и Open Interest в rebuild-clean.js
const rebPath = path.join(__dirname, "rebuild-clean.js");
let reb = fs.readFileSync(rebPath, "utf8");
if (!reb.includes("derivBox")) {
  reb = reb.replace(
    '<div id="tradePlanBox" style="margin-top:8px;padding-top:8px;border-top:1px dashed #293747;font-size:14px;font-weight:bold;color:#00f5d4">Расчёт ТВХ / SL / TP1...</div>',
    '<div id="tradePlanBox" style="margin-top:8px;padding-top:8px;border-top:1px dashed #293747;font-size:14px;font-weight:bold;color:#00f5d4">Расчёт ТВХ / SL / TP1...</div><div id="derivBox" style="margin-top:6px;font-size:12px;color:#7ae0ff">Funding Rate & Open Interest: загрузка...</div>'
  );
  reb = reb.replace(
    "document.getElementById(\"tradePlanBox\").innerHTML='<span style=\"color:'+c+'\">План '+tp.side+':</span> ТВХ <b>'+tp.entry+'</b> &nbsp;|&nbsp; <span style=\"color:#ff2a6d\">SL: '+tp.sl+'</span> &nbsp;|&nbsp; <span style=\"color:#00ff88\">TP1: '+tp.tp1+'</span> &nbsp;|&nbsp; <span style=\"color:#ffd60a\">TP2: '+tp.tp2+'</span>';",
    "const sc = tp.score || 75; const badge = sc >= 85 ? '🔥 A+ СЕТАП (' + sc + '%)' : 'СИЛА ТВХ: ' + sc + '%'; document.getElementById(\"tradePlanBox\").innerHTML='<span style=\"background:#1d2d3e;border:1px solid #ffd60a;color:#ffd60a;padding:2px 7px;border-radius:4px;margin-right:8px\">'+badge+'</span><span style=\"color:'+c+'\">План '+tp.side+':</span> ТВХ <b>'+tp.entry+'</b> &nbsp;|&nbsp; <span style=\"color:#ff2a6d\">SL: '+tp.sl+'</span> &nbsp;|&nbsp; <span style=\"color:#00ff88\">TP1: '+tp.tp1+'</span> &nbsp;|&nbsp; <span style=\"color:#ffd60a\">TP2: '+tp.tp2+'</span>'; if(d.derivatives){const dv=d.derivatives;const fTxt=dv.fundingRate!==null?(dv.fundingRate+'%'):'—';const oiTxt=dv.openInterestUsd?('$'+Math.round(dv.openInterestUsd/1000000)+'M'):'—';document.getElementById(\"derivBox\").innerHTML='📊 <b>Фьючерсные метрики:</b> Ставка финансирования (Funding): <b>'+fTxt+'</b> &nbsp;|&nbsp; Открытый интерес (OI): <b>'+oiTxt+'</b>';}"
  );
  fs.writeFileSync(rebPath, reb, "utf8");
  console.log("[OK] rebuild-clean.js: добавлена индикация Силы ТВХ (%), Funding и OI!");
}
