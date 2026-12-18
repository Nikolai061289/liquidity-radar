const fs = require("fs");

// 1. Обновляем liq-zones.js (адаптивный поиск волн Эллиотта на логарифмическом графике + Fibo в %)
let lz = fs.readFileSync("liq-zones.js", "utf8");
const startLz = lz.indexOf("function analyzeElliottWaves");
const endLz = lz.indexOf("module.exports =");

const elliottCode = `
function analyzeElliottWaves(candles) {
  if (!candles || candles.length < 20) {
    return { valid: false, pattern: "Недостаточно свечей", pivots: [], projection: [], fibLevels: [] };
  }

  // Адаптивный ZigZag (окно 3 свечи для стабильного поиска волн на любом ТФ)
  const rawPivots = [];
  const win = 3;
  for (let i = win; i < candles.length - win; i++) {
    const c = candles[i];
    let isHigh = true, isLow = true;
    for (let j = i - win; j <= i + win; j++) {
      if (j === i) continue;
      if (candles[j].high > c.high) isHigh = false;
      if (candles[j].low < c.low) isLow = false;
    }
    if (isHigh) rawPivots.push({ time: c.time, price: Number(c.high), type: "H" });
    else if (isLow) rawPivots.push({ time: c.time, price: Number(c.low), type: "L" });
  }

  const pivots = [];
  for (const p of rawPivots) {
    if (!pivots.length) { pivots.push(p); continue; }
    const last = pivots[pivots.length - 1];
    if (last.type === p.type) {
      if ((p.type === "H" && p.price > last.price) || (p.type === "L" && p.price < last.price)) {
        pivots[pivots.length - 1] = p;
      }
    } else {
      pivots.push(p);
    }
  }

  const lastCandle = candles[candles.length - 1];
  const stepSec = candles.length > 1 ? (candles[1].time - candles[0].time) : 900;

  if (pivots.length < 4) {
    return { valid: false, pattern: "Формирование волновой структуры...", pivots: [], projection: [], fibLevels: [] };
  }

  const recent = pivots.slice(-5);
  const p0 = recent[0], p1 = recent[1], p2 = recent[2], p3 = recent[3];
  const isBull = p1.price > p0.price;

  const logLen = (a, b) => Math.abs(Math.log(b.price) - Math.log(a.price));
  const w1 = logLen(p0, p1);
  const w3 = logLen(p2, p3);

  const rule2Ok = isBull ? (p2.price > p0.price) : (p2.price < p0.price);
  const rule3Ok = w3 >= w1 * 0.5;

  const labeled = [
    { time: p0.time, value: p0.price, label: "(0)" },
    { time: p1.time, value: p1.price, label: "(1)" },
    { time: p2.time, value: p2.price, label: "(2)" },
    { time: p3.time, value: p3.price, label: "(3)" }
  ];

  const fibLevels = [];
  const projection = [];
  let pattern = "";
  const expMove = (basePrice, logDelta, dir) => Number((basePrice * Math.exp(dir * logDelta)).toFixed(6));

  if (rule2Ok && rule3Ok) {
    const dir = isBull ? 1 : -1;

    if (recent.length >= 5) {
      const p4 = recent[4];
      const rule4Ok = isBull ? (p4.price > p1.price) : (p4.price < p1.price);
      if (rule4Ok) {
        labeled.push({ time: p4.time, value: p4.price, label: "(4)" });
        const t618 = expMove(p4.price, w1 * 0.618, dir);
        const t100 = expMove(p4.price, w1 * 1.000, dir);
        const t1618 = expMove(p4.price, w1 * 1.618, dir);
        const t2272 = expMove(p4.price, w1 * 2.272, dir);
        const t2618 = expMove(p4.price, w1 * 2.618, dir);

        fibLevels.push(
          { price: t618, title: "61.80% (Цель W5)" },
          { price: t100, title: "100.00% (W5 = W1)" },
          { price: t1618, title: "161.80% (Расш. W5)" },
          { price: t2272, title: "227.20% (Экстр. W5)" },
          { price: t2618, title: "261.80% (Макс. W5)" },
          { price: p1.price, title: "Отмена (Пик W1)" }
        );

        projection.push(
          { time: p4.time, value: p4.price },
          { time: lastCandle.time, value: lastCandle.close },
          { time: lastCandle.time + stepSec * 8, value: t100 }
        );
        pattern = (isBull ? "БЫЧИЙ ИМПУЛЬС: " : "МЕДВЕЖИЙ ИМПУЛЬС: ") + "Развивается Волна (5)";
      }
    }

    if (!pattern) {
      const fib382 = expMove(p3.price, w3 * 0.382, -dir);
      const fib500 = expMove(p3.price, w3 * 0.500, -dir);
      const fib618 = expMove(p3.price, w3 * 0.618, -dir);
      const t1618 = expMove(fib382, w1 * 1.618, dir);
      const t2272 = expMove(fib382, w1 * 2.272, dir);
      const t2618 = expMove(fib382, w1 * 2.618, dir);

      fibLevels.push(
        { price: fib382, title: "38.20% (Корр. W4)" },
        { price: fib500, title: "50.00% (Корр. W4)" },
        { price: fib618, title: "61.80% (Глуб. W4)" },
        { price: t1618, title: "161.80% (Проекц. W5)" },
        { price: t2272, title: "227.20% (Проекц. W5)" },
        { price: t2618, title: "261.80% (Проекц. W5)" }
      );

      projection.push(
        { time: p3.time, value: p3.price },
        { time: lastCandle.time, value: lastCandle.close },
        { time: lastCandle.time + stepSec * 5, value: fib382 },
        { time: lastCandle.time + stepSec * 12, value: t1618 }
      );
      pattern = (isBull ? "БЫЧИЙ ЦИКЛ: " : "МЕДВЕЖИЙ ЦИКЛ: ") + "Коррекция W(4) -> Проекция W(5)";
    }
  } else {
    const wA = logLen(p1, p2);
    const dirC = p2.price < p1.price ? -1 : 1;
    const t618 = expMove(p3.price, wA * 0.618, dirC);
    const t100 = expMove(p3.price, wA * 1.000, dirC);
    const t1618 = expMove(p3.price, wA * 1.618, dirC);
    const t2272 = expMove(p3.price, wA * 2.272, dirC);
    const t2618 = expMove(p3.price, wA * 2.618, dirC);

    labeled[0].label = "(X)";
    labeled[1].label = "(A)";
    labeled[2].label = "(B)";
    labeled[3].label = "(C?)";

    fibLevels.push(
      { price: t618, title: "61.80% (Цель C)" },
      { price: t100, title: "100.00% (C = A)" },
      { price: t1618, title: "161.80% (Удлин. C)" },
      { price: t2272, title: "227.20% (Экстр. C)" },
      { price: t2618, title: "261.80% (Макс. C)" }
    );

    projection.push(
      { time: p3.time, value: p3.price },
      { time: lastCandle.time, value: lastCandle.close },
      { time: lastCandle.time + stepSec * 8, value: t100 }
    );
    pattern = "КОРРЕКЦИЯ A-B-C: Развивается волна C";
  }

  return { valid: true, pattern, pivots: labeled, projection, fibLevels };
}
`;

if (startLz !== -1 && endLz !== -1) {
  lz = lz.slice(0, startLz) + elliottCode.trim() + "\n\n" + lz.slice(endLz);
  fs.writeFileSync("liq-zones.js", lz, "utf8");
}

// 2. Чистим и перезаписываем JS-блок волн в public/index.html (Log шкала + Fibo в %)
let html = fs.readFileSync("public/index.html", "utf8");
html = html.replace(/<select id="elliottScaleMode">[\s\S]*?<\/select>/g, "");

const startJs = html.indexOf("let elliottChartObj = null");
const endJs = html.indexOf("let chartObj = null");

const cleanElliottJs = `let elliottChartObj = null, elliottCandleSeries = null, elliottWaveLine = null, elliottProjLine = null, elliottFibLines = [];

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
  } else {
    elliottWaveLine.setData([]);
  }

  if (ew.projection && ew.projection.length) {
    elliottProjLine.setData(ew.projection.map(p => ({ time: p.time, value: p.value })));
  } else {
    elliottProjLine.setData([]);
  }
}

`;

if (startJs !== -1 && endJs !== -1) {
  html = html.slice(0, startJs) + cleanElliottJs + html.slice(endJs);
  fs.writeFileSync("public/index.html", html, "utf8");
}

console.log("ELLIOTT_FIXED_OK");
