const fs = require("fs");
let html = fs.readFileSync("public/index.html", "utf8");

html = html.replace("</head>", '<script src="/charts.js"></script>\n</head>');

html = html.replace(
  '<button id="startScanner">Запустить сканер</button>',
  '<button id="startScanner">Запустить сканер</button>\n    <button id="stopScanner" style="background:#5a1d1d;border-color:#ff7777">Остановить сканер</button>'
);

const chartBlock = `
 <section>
  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:10px">
    <h3 style="margin:0">График, зоны перекупленности / перепроданности (RSI) и лимитки</h3>
    <div style="display:flex;gap:8px;align-items:center">
      <span id="rsiBadge" class="status">RSI: —</span>
      <select id="timeframe">
        <option value="5m">5m</option>
        <option value="15m" selected>15m</option>
        <option value="1h">1h</option>
        <option value="4h">4h</option>
      </select>
      <button id="reloadChart">Обновить график</button>
    </div>
  </div>
  <div id="priceChart" style="width:100%;height:340px"></div>
  <div id="rsiChart" style="width:100%;height:120px;margin-top:6px;border-top:1px solid #293747"></div>
  <small class="muted">Красные стрелки сверху = перекупленность (RSI &ge; 70) | Зелёные стрелки снизу = перепроданность (RSI &le; 30) | Линии на цене = крупные лимитки из стакана</small>
 </section>
`;

html = html.replace('<div class="cards">', chartBlock + '\n <div class="cards">');

html = html.replace(
  'if(msg.type==="snapshot") render(msg.data);',
  'if(msg.type==="snapshot") render(msg.data); if(msg.type==="universeUpdate") renderScanner(msg.data);'
);

html = html.replace(
  '$("symbol").value = found;',
  '$("symbol").value = found; $("symbol").onchange();'
);

const jsAdd = `
function renderScanner(results, totalLimit = 1903) {
  if (!results) return;
  const entries = Object.entries(results);
  const completed = entries.length;
  const total = Math.max(totalLimit, completed);
  $("scannerCount").textContent = "Обработано: " + completed + " / " + total;
  $("scannerProgress").style.width = (total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0) + "%";
  const tbody = $("scannerResults");
  tbody.replaceChildren();
  if (!completed) {
    const tr = document.createElement("tr");
    const td = cell(tr, "Ожидание данных...");
    td.colSpan = 3;
    tbody.appendChild(tr);
    return;
  }
  for (const [coin, data] of entries) {
    const tr = document.createElement("tr");
    const exList = Object.values(data.exchanges || {});
    const connected = exList.filter(x => x.status === "CONNECTED").length;
    cell(tr, coin);
    cell(tr, connected + " / " + exList.length);
    cell(tr, connected > 0 ? "OK" : "НЕТ ПАР", connected > 0 ? "green" : "red");
    tbody.appendChild(tr);
  }
}

$("startScanner").onclick = async () => {
  $("scannerStatus").textContent = "Запуск сканера...";
  const res = await fetch("/api/scanner/start", { method: "POST" });
  const data = await res.json();
  $("scannerStatus").textContent = data.message || "Сканер запущен";
};

$("stopScanner").onclick = async () => {
  const res = await fetch("/api/scanner/stop", { method: "POST" });
  const data = await res.json();
  $("scannerStatus").textContent = data.message || "Остановлено";
};

$("refreshScanner").onclick = async () => {
  const res = await fetch("/api/scanner/status");
  const data = await res.json();
  $("scannerStatus").textContent = data.running ? "Сканер работает..." : "Сканер остановлен / завершён";
  renderScanner(data.results, data.coins || data.limit || 1903);
};

let chartObj = null, candleSeries = null, rsiChartObj = null, rsiSeries = null, wallLines = [];

function initCharts() {
  if (chartObj || typeof LightweightCharts === "undefined") return;
  const opts = {
    layout: { background: { color: "#14202d" }, textColor: "#91a2b5" },
    grid: { vertLines: { color: "#1f2e3d" }, horzLines: { color: "#1f2e3d" } },
    timeScale: { timeVisible: true, secondsVisible: false }
  };
  chartObj = LightweightCharts.createChart($("priceChart"), { ...opts, height: 340 });
  candleSeries = chartObj.addCandlestickSeries({
    upColor: "#48d6a0", downColor: "#ff7777",
    borderUpColor: "#48d6a0", borderDownColor: "#ff7777",
    wickUpColor: "#48d6a0", wickDownColor: "#ff7777"
  });
  rsiChartObj = LightweightCharts.createChart($("rsiChart"), { ...opts, height: 120 });
  rsiSeries = rsiChartObj.addLineSeries({ color: "#54d6ad", lineWidth: 2 });
  rsiSeries.createPriceLine({ price: 70, color: "#ff7777", lineWidth: 1, lineStyle: 2, title: "Перекупленность 70" });
  rsiSeries.createPriceLine({ price: 30, color: "#48d6a0", lineWidth: 1, lineStyle: 2, title: "Перепроданность 30" });
}

function drawWallLines() {
  if (!candleSeries || !latest || !latest.exchanges) return;
  wallLines.forEach(l => candleSeries.removePriceLine(l));
  wallLines = [];
  const walls = [];
  for (const [id, x] of Object.entries(latest.exchanges)) {
    if (x.status !== "CONNECTED") continue;
    (x.largeBids || []).forEach(w => walls.push({ ...w, id }));
    (x.largeAsks || []).forEach(w => walls.push({ ...w, id }));
  }
  walls.sort((a, b) => b.usdValue - a.usdValue);
  for (const w of walls.slice(0, 12)) {
    const isBuy = w.side === "BUY";
    wallLines.push(candleSeries.createPriceLine({
      price: Number(w.price),
      color: isBuy ? "#48d6a0" : "#ff7777",
      lineWidth: 1,
      lineStyle: 1,
      axisLabelVisible: true,
      title: w.side + " $" + Math.round(w.usdValue / 1000) + "k (" + w.id + ")"
    }));
  }
}

async function loadChart() {
  initCharts();
  if (!candleSeries) return;
  const coin = $("symbol").value === "ALL" ? "BTC" : $("symbol").value;
  const tf = $("timeframe").value;
  try {
    const res = await fetch("/api/candles?coin=" + encodeURIComponent(coin) + "&timeframe=" + encodeURIComponent(tf));
    const data = await res.json();
    if (!res.ok || !data.candles) return;
    candleSeries.setData(data.candles.map(c => ({ time: c.time, open: c.open, high: c.high, low: c.low, close: c.close })));
    const rsiData = data.candles.filter(c => c.rsi !== null).map(c => ({ time: c.time, value: c.rsi }));
    rsiSeries.setData(rsiData);
    const markers = [];
    for (const c of data.candles) {
      if (c.rsi !== null && c.rsi >= 70) {
        markers.push({ time: c.time, position: "aboveBar", color: "#ff7777", shape: "arrowDown", text: "RSI " + Math.round(c.rsi) });
      } else if (c.rsi !== null && c.rsi <= 30) {
        markers.push({ time: c.time, position: "belowBar", color: "#48d6a0", shape: "arrowUp", text: "RSI " + Math.round(c.rsi) });
      }
    }
    candleSeries.setMarkers(markers);
    const lastRsi = rsiData[rsiData.length - 1]?.value;
    if (lastRsi !== undefined) {
      $("rsiBadge").textContent = "RSI (" + coin + " " + tf + "): " + lastRsi + (lastRsi >= 70 ? " — ПЕРЕКУПЛЕННОСТЬ" : lastRsi <= 30 ? " — ПЕРЕПРОДАННОСТЬ" : "");
      $("rsiBadge").className = lastRsi >= 70 ? "red" : lastRsi <= 30 ? "green" : "status";
    }
    drawWallLines();
  } catch (e) {
    console.error("Ошибка графика:", e);
  }
}

$("reloadChart").onclick = loadChart;
$("timeframe").onchange = loadChart;
const origRender = render;
render = function(snapshot) {
  const prevSym = latest?.symbol;
  origRender(snapshot);
  drawWallLines();
  if (prevSym !== snapshot?.symbol) loadChart();
};
loadChart();
connect();
`;

html = html.replace("connect();", jsAdd);
fs.writeFileSync("public/index.html", html, "utf8");
console.log("CHART_ADDED_OK");
