const fs = require("fs");
let html = fs.readFileSync("public/index.html", "utf8");

html = html.replace(
  'Красные стрелки сверху = перекупленность (RSI &ge; 70) | Зелёные стрелки снизу = перепроданность (RSI &le; 30) | Линии на цене = крупные лимитки из стакана',
  'Жёлтые линии = зоны макс. объёма (история лимиток) | Фиолетовые/оранжевые линии = полки стоп-лоссов и тейк-профитов | Стрелки = RSI (70/30) | Точки = история крупных стенок из стакана'
);

const oldLoadChart = `    const markers = [];
    for (const c of data.candles) {
      if (c.rsi !== null && c.rsi >= 70) {
        markers.push({ time: c.time, position: "aboveBar", color: "#ff7777", shape: "arrowDown", text: "RSI " + Math.round(c.rsi) });
      } else if (c.rsi !== null && c.rsi <= 30) {
        markers.push({ time: c.time, position: "belowBar", color: "#48d6a0", shape: "arrowUp", text: "RSI " + Math.round(c.rsi) });
      }
    }
    candleSeries.setMarkers(markers);`;

const newLoadChart = `    if (window.histLines) window.histLines.forEach(l => candleSeries.removePriceLine(l));
    window.histLines = [];

    (data.volumeNodes || []).forEach((n, idx) => {
      window.histLines.push(candleSeries.createPriceLine({
        price: Number(n.price),
        color: "#f5c542",
        lineWidth: 2,
        lineStyle: 2,
        axisLabelVisible: true,
        title: "VOL POC #" + (idx + 1) + " (Лимитки)"
      }));
    });

    (data.stopPools || []).forEach(p => {
      const isShortStop = p.type === "SHORT_STOP_TP";
      window.histLines.push(candleSeries.createPriceLine({
        price: Number(p.price),
        color: isShortStop ? "#c084fc" : "#fb923c",
        lineWidth: 1,
        lineStyle: 3,
        axisLabelVisible: true,
        title: isShortStop ? "STOP/TP SHORT" : "STOP/TP LONG"
      }));
    });

    const markers = [];
    for (const c of data.candles) {
      if (c.rsi !== null && c.rsi >= 70) {
        markers.push({ time: c.time, position: "aboveBar", color: "#ff7777", shape: "arrowDown", text: "RSI " + Math.round(c.rsi) });
      } else if (c.rsi !== null && c.rsi <= 30) {
        markers.push({ time: c.time, position: "belowBar", color: "#48d6a0", shape: "arrowUp", text: "RSI " + Math.round(c.rsi) });
      }
    }

    const firstTime = data.candles[0]?.time || 0;
    for (const h of (data.wallHistory || [])) {
      if (h.time >= firstTime) {
        const nearest = data.candles.reduce((prev, curr) => Math.abs(curr.time - h.time) < Math.abs(prev.time - h.time) ? curr : prev);
        if (nearest) {
          markers.push({
            time: nearest.time,
            position: h.side === "BUY" ? "belowBar" : "aboveBar",
            color: h.side === "BUY" ? "#38bdf8" : "#f472b6",
            shape: "circle",
            text: "ЛИМ $" + Math.round(h.usdValue / 1000) + "k"
          });
        }
      }
    }

    markers.sort((a, b) => a.time - b.time);
    candleSeries.setMarkers(markers);`;

html = html.replace(oldLoadChart, newLoadChart);
fs.writeFileSync("public/index.html", html, "utf8");
console.log("HTML_LIQ_OK");
