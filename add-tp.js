const fs = require("fs");
const path = require("path");

// 1. Добавляем функцию расчёта торгового плана (ТВХ, SL, TP1, TP2) в liq-zones.js
const liqPath = path.join(__dirname, "liq-zones.js");
let liq = fs.readFileSync(liqPath, "utf8");
if (!liq.includes("buildTradePlan")) {
  const planFn = `
function buildTradePlan(candles, smartZones = [], volumeNodes = [], pivots = [], liqPools = []) {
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
    // Проверяем, есть ли полка ликвидаций чуть ниже зоны — учитываем её для стопа
    const sweepBelow = liqPools.find(p => p.side === "LONG" && p.price <= active.top && p.price >= active.bottom - zoneWidth * 1.5);
    const entry = fmt(mid);
    const sl = fmt((sweepBelow ? Math.min(active.bottom, sweepBelow.price) : active.bottom) - zoneWidth * 0.35);

    const tp1Cand = [
      ...volumeNodes.map(v => Number(v.price)).filter(p => p > entry * 1.002),
      ...pivots.filter(p => p.code === "P").map(p => Number(p.price)).filter(p => p > entry * 1.002),
      ...supply.map(z => z.bottom)
    ].sort((a, b) => a - b)[0];

    const tp1 = fmt(tp1Cand || (entry + (entry - sl) * 1.8));
    const tp2Cand = supply.map(z => (z.top + z.bottom) / 2).find(p => p > tp1 * 1.002);
    const tp2 = fmt(tp2Cand || (entry + (entry - sl) * 3.0));

    return { side: "LONG", zoneLabel: active.label, entry, sl, tp1, tp2 };
  } else {
    const sweepAbove = liqPools.find(p => p.side === "SHORT" && p.price >= active.bottom && p.price <= active.top + zoneWidth * 1.5);
    const entry = fmt(mid);
    const sl = fmt((sweepAbove ? Math.max(active.top, sweepAbove.price) : active.top) + zoneWidth * 0.35);

    const tp1Cand = [
      ...volumeNodes.map(v => Number(v.price)).filter(p => p < entry * 0.998),
      ...pivots.filter(p => p.code === "P").map(p => Number(p.price)).filter(p => p < entry * 0.998),
      ...demand.map(z => z.top)
    ].sort((a, b) => b - a)[0];

    const tp1 = fmt(tp1Cand || (entry - (sl - entry) * 1.8));
    const tp2Cand = demand.map(z => (z.top + z.bottom) / 2).find(p => p < tp1 * 0.998);
    const tp2 = fmt(tp2Cand || (entry - (sl - entry) * 3.0));

    return { side: "SHORT", zoneLabel: active.label, entry, sl, tp1, tp2 };
  }
}
`;
  liq = liq.replace("function analyzeElliottWaves", planFn + "\nfunction analyzeElliottWaves");
  liq = liq.replace("detectLiquidationPools, analyzeElliottWaves", "detectLiquidationPools, buildTradePlan, analyzeElliottWaves");
  fs.writeFileSync(liqPath, liq, "utf8");
}

// 2. Передаём tradePlan в /api/candles и /api/scanner/zones в server.js
const srvPath = path.join(__dirname, "server.js");
let srv = fs.readFileSync(srvPath, "utf8");
if (!srv.includes("buildTradePlan")) {
  srv = srv.replace(
    "data.liqPools = liqZones.detectLiquidationPools(data.candles);",
    "data.liqPools = liqZones.detectLiquidationPools(data.candles); data.tradePlan = liqZones.buildTradePlan(data.candles, data.smartZones, z.volumeNodes, data.pivots, data.liqPools);"
  );
  srv = srv.replace(
    "zoneMid: Number(((hotZone.top + hotZone.bottom) / 2).toFixed(lastClose < 1 ? 4 : 2))",
    "zoneMid: Number(((hotZone.top + hotZone.bottom) / 2).toFixed(lastClose < 1 ? 4 : 2)), plan: liqZones.buildTradePlan(data.candles, zones, z.volumeNodes, pivots, liqZones.detectLiquidationPools(data.candles))"
  );
  fs.writeFileSync(srvPath, srv, "utf8");
}

// 3. Выводим ТВХ, Стоп и Тейк-профит 1/2 в интерфейс (rebuild-clean.js)
const rebPath = path.join(__dirname, "rebuild-clean.js");
let reb = fs.readFileSync(rebPath, "utf8");
if (!reb.includes("tradePlanBox")) {
  reb = reb.replace(
    '<p class="muted" id="scenarioSummary" style="margin:6px 0 0 0">Загрузка...</p>',
    '<p class="muted" id="scenarioSummary" style="margin:6px 0 0 0">Загрузка...</p><div id="tradePlanBox" style="margin-top:8px;padding-top:8px;border-top:1px dashed #293747;font-size:14px;font-weight:bold;color:#00f5d4">Расчёт ТВХ / SL / TP1...</div>'
  );
  reb = reb.replace(
    "<th>Зона входа</th><th>График</th>",
    "<th>ТВХ (Вход)</th><th>Стоп-лосс</th><th>Тейк-профит 1</th><th>График</th>"
  );
  reb = reb.replace(
    'td.colSpan=5;',
    'td.colSpan=6;'
  );
  reb = reb.replace(
    'if(d.scenario){document.getElementById("scenarioBias").textContent=d.scenario.bias||"МАРШРУТ";document.getElementById("step1").textContent=d.scenario.step1||"—";document.getElementById("step2").textContent=d.scenario.step2||"—";document.getElementById("scenarioSummary").textContent=d.scenario.summary||"—";}',
    'if(d.scenario){document.getElementById("scenarioBias").textContent=d.scenario.bias||"МАРШРУТ";document.getElementById("step1").textContent=d.scenario.step1||"—";document.getElementById("step2").textContent=d.scenario.step2||"—";document.getElementById("scenarioSummary").textContent=d.scenario.summary||"—";} if(d.tradePlan){const tp=d.tradePlan,c=tp.side==="LONG"?"#00ff88":"#ff2a6d";document.getElementById("tradePlanBox").innerHTML=\'<span style="color:\'+c+\'">План \'+tp.side+\':</span> ТВХ <b>\'+tp.entry+\'</b> &nbsp;|&nbsp; <span style="color:#ff2a6d">SL: \'+tp.sl+\'</span> &nbsp;|&nbsp; <span style="color:#00ff88">TP1: \'+tp.tp1+\'</span> &nbsp;|&nbsp; <span style="color:#ffd60a">TP2: \'+tp.tp2+\'</span>\';}'
  );
  reb = reb.replace(
    'const td4=document.createElement("td");td4.textContent=h.zoneMid;\n    const td5=document.createElement("td");const b=document.createElement("button");b.textContent="Открыть";b.onclick=()=>{switchCoin(h.coin);window.scrollTo({top:0,behavior:"smooth"});};td5.appendChild(b);\n    tr.append(td1,td2,td3,td4,td5);',
    'const pObj=h.plan||{entry:h.zoneMid,sl:"—",tp1:"—"};const td4=document.createElement("td");td4.style.fontWeight="bold";td4.textContent=pObj.entry;const td5=document.createElement("td");td5.style.color="#ff2a6d";td5.textContent=pObj.sl;const td6=document.createElement("td");td6.style.color="#00ff88";td6.style.fontWeight="bold";td6.textContent=pObj.tp1;const td7=document.createElement("td");const b=document.createElement("button");b.textContent="Открыть";b.onclick=()=>{switchCoin(h.coin);window.scrollTo({top:0,behavior:"smooth"});};td7.appendChild(b);tr.append(td1,td2,td3,td4,td5,td6,td7);'
  );
  fs.writeFileSync(rebPath, reb, "utf8");
}
console.log("TRADE PLAN (ENTRY + SL + TP1/TP2) ADDED!");
