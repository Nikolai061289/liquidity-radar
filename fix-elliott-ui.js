const fs = require("fs");
let html = fs.readFileSync("public/index.html", "utf8");

if (!html.includes('id="elliottChart"')) {
  const sectionHtml = `
 <section>
  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:10px">
    <h3 style="margin:0">Волны Эллиотта (Log) + Сетка Фибоначчи (%)</h3>
    <div style="display:flex;gap:8px;align-items:center">
      <select id="elliottScaleMode">
        <option value="log" selected>Шкала: Логарифмическая (Log + Fibo %)</option>
        <option value="pct">Шкала: В процентах (%)</option>
      </select>
      <span id="elliottBadge" class="status" style="font-weight:bold;color:#38bdf8">Ожидание данных...</span>
    </div>
  </div>
  <div id="elliottChart" style="width:100%;height:320px"></div>
  <small class="muted">Жёлтая линия = волны (1)-(2)-(3)-(4) | Голубой пунктир = развивающаяся волна | Сетка Фибоначчи в % (включая 227.20% и 261.80%)</small>
 </section>
`;
  html = html.replace('<div class="cards">', sectionHtml.trim() + '\n <div class="cards">');
}

if (!html.includes("renderElliottChart")) {
  const jsCode = `
let elliottChartObj = null, elliottCandleSeries = null, elliottWaveLine = null, elliottProjLine = null, elliottFibLines = [];

function renderElliottChart(data) {
  if (!data || !data.candles || typeof LightweightCharts === "undefined") return;
  const el = $("elliottChart");
  if (!el) return;

  if (!elliottChartObj) {
    elliottChartObj = LightweightCharts.createChart(el, {
      layout: { background: { color: "#14202d" }, textColor: "#91a2b5" },
      grid: { vertLines: { color: "#1f2e3d" }, horzLines: { color: "#1f2e3d" } },
      rightPriceScale: { mode: LightweightCharts.PriceScaleMode.Logarithmic },
      timeScale: { timeVisible: true, secondsVisible: false },
      height: 320
    });
    elliottCandleSeries = elliottChartObj.addCandlestickSeries({
      upColor: "rgba(72, 214, 160, 0.45)", downColor: "rgba(255, 119, 119, 0.45)",
      borderUpColor: "#48d6a0", borderDownColor: "#ff7777",
      wickUpColor: "#48d6a0", wickDownColor: "#ff7777"
    });
    elliottWaveLine = elliottChartObj.addLineSeries({ color: "#f5c542", lineWidth: 3 });
    elliottProjLine = elliottChartObj.addLineSeries({ color: "#38bdf8", lineWidth: 2, lineStyle: 2 });

    $("elliottScaleMode").onchange = () => {
      const isPct = $("elliottScaleMode").value === "pct";
      elliottChartObj.applyOptions({
        rightPriceScale: { mode: isPct ? LightweightCharts.PriceScaleMode.Percentage : LightweightCharts.PriceScaleMode.Logarithmic }
      });
    };
  }

  elliottCandleSeries.setData(data.candles.map(c => ({ time: c.time, open: c.open, high: c.high, low: c.low, close: c.close })));

  const ew = data.elliott;
  if (!ew) return;

  $("elliottBadge").textContent = ew.pattern || "Анализ волн";

  elliottFibLines.forEach(l => elliottCandleSeries.removePriceLine(l));
  elliottFibLines = [];

  (ew.fibLevels || []).forEach(f => {
    elliottFibLines.push(elliottCandleSeries.createPriceLine({
      price: Number(f.price),
      color: f.title.includes("Отмена") ? "#ff7777" : "#38bdf8",
      lineWidth: 1,
      lineStyle: 2,
      axisLabelVisible: true,
      title: f.title
    }));
  });

  if (ew.pivots && ew.pivots.length) {
    elliottWaveLine.setData(ew.pivots.map(p => ({ time: p.time, value: p.value })));
    elliottWaveLine.setMarkers(ew.pivots.map((p, i) => ({
      time: p.time,
      position: i % 2 === 0 ? "belowBar" : "aboveBar",
      color: "#f5c542",
      shape: "circle",
      text: p.label
    })));
  }

  if (ew.projection && ew.projection.length) {
    elliottProjLine.setData(ew.projection.map(p => ({ time: p.time, value: p.value })));
  } else {
    elliottProjLine.setData([]);
  }
}
`;
  html = html.replace("let chartObj = null", jsCode.trim() + "\n\nlet chartObj = null");
  html = html.replace("drawWallLines();", "drawWallLines(); renderElliottChart(data);");
}

fs.writeFileSync("public/index.html", html, "utf8");
console.log("ELLIOTT_UI_FIXED_OK");
