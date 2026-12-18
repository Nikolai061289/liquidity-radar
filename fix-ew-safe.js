const fs = require("fs");

// 1. Гарантированно подключаем data.elliott в server.js
let srv = fs.readFileSync("server.js", "utf8");
if (!srv.includes("analyzeElliottWaves")) {
  srv = srv.replace(
    "const data = await engine.getCandles(coin, timeframe, 120);",
    "const data = await engine.getCandles(coin, timeframe, 120); data.elliott = liqZones.analyzeElliottWaves(data.candles);"
  );
  fs.writeFileSync("server.js", srv, "utf8");
}

// 2. Делаем отрисовку волн в public/index.html абсолютно безотказной
let html = fs.readFileSync("public/index.html", "utf8");
const startJs = html.indexOf("let elliottChartObj = null");
const endJs = html.indexOf("let chartObj = null");

const safeElliottJs = `let elliottChartObj = null, elliottCandleSeries = null, elliottWaveLine = null, elliottProjLine = null, elliottFibLines = [];

function renderElliottChart(data) {
  try {
    if (!data || !data.candles || typeof LightweightCharts === "undefined") return;
    const el = $("elliottChart");
    if (!el) return;

    if (!elliottChartObj) {
      elliottChartObj = LightweightCharts.createChart(el, {
        layout: { background: { color: "#14202d" }, textColor: "#91a2b5" },
        grid: { vertLines: { color: "#1f2e3d" }, horzLines: { color: "#1f2e3d" } },
        rightPriceScale: { mode: LightweightCharts.PriceScaleMode.Logarithmic },
        timeScale: { timeVisible: true, secondsVisible: false },
        height: 340
      });
      elliottCandleSeries = elliottChartObj.addCandlestickSeries({
        upColor: "rgba(72, 214, 160, 0.4)", downColor: "rgba(255, 119, 119, 0.4)",
        borderUpColor: "#48d6a0", borderDownColor: "#ff7777",
        wickUpColor: "#48d6a0", wickDownColor: "#ff7777"
      });
      elliottWaveLine = elliottChartObj.addLineSeries({ color: "#f5c542", lineWidth: 3, lastValueVisible: false, priceLineVisible: false });
      elliottProjLine = elliottChartObj.addLineSeries({ color: "#38bdf8", lineWidth: 2, lineStyle: 2, lastValueVisible: false, priceLineVisible: false });
    }

    elliottCandleSeries.setData(data.candles.map(c => ({ time: c.time, open: c.open, high: c.high, low: c.low, close: c.close })));

    const ew = data.elliott;
    if (!ew) {
      $("elliottBadge").textContent = "Нет данных волн от сервера (перезапустите сервер)";
      return;
    }

    $("elliottBadge").textContent = ew.pattern || "Волны Эллиотта";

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

    const uniquePivots = [];
    const seenT = new Set();
    for (const p of (ew.pivots || [])) {
      if (!seenT.has(p.time)) {
        seenT.add(p.time);
        uniquePivots.push(p);
      }
    }
    uniquePivots.sort((a, b) => a.time - b.time);

    if (uniquePivots.length >= 2) {
      elliottWaveLine.setData(uniquePivots.map(p => ({ time: p.time, value: Number(p.value) })));
      elliottWaveLine.setMarkers(uniquePivots.map((p, i) => ({
        time: p.time,
        position: i % 2 === 0 ? "belowBar" : "aboveBar",
        color: "#f5c542",
        shape: "circle",
        text: p.label
      })));
    } else {
      elliottWaveLine.setData([]);
    }

    const uniqueProj = [];
    const seenP = new Set();
    for (const p of (ew.projection || [])) {
      if (!seenP.has(p.time)) {
        seenP.add(p.time);
        uniqueProj.push(p);
      }
    }
    uniqueProj.sort((a, b) => a.time - b.time);

    if (uniqueProj.length >= 2) {
      elliottProjLine.setData(uniqueProj.map(p => ({ time: p.time, value: Number(p.value) })));
    } else {
      elliottProjLine.setData([]);
    }

    elliottChartObj.timeScale().fitContent();
  } catch (err) {
    console.error("Ошибка отрисовки волн:", err);
    $("elliottBadge").textContent = "Ошибка волн: " + err.message;
  }
}

`;

if (startJs !== -1 && endJs !== -1) {
  html = html.slice(0, startJs) + safeElliottJs + html.slice(endJs);
  fs.writeFileSync("public/index.html", html, "utf8");
}

console.log("SAFE_ELLIOTT_READY");
