const fs = require("fs");

// 1. Обновляем функцию расчёта в liq-zones.js
let lz = fs.readFileSync("liq-zones.js", "utf8");
const newElliottFn = `
function analyzeElliottWaves(candles) {
  if (!candles || candles.length < 30) {
    return { valid: false, pattern: "Недостаточно свечей", pivots: [], projection: [], fibLevels: [], invalidation: null };
  }

  const rawPivots = [];
  const win = 4;
  for (let i = win; i < candles.length - win; i++) {
    const c = candles[i];
    let isHigh = true, isLow = true;
    for (let j = i - win; j <= i + win; j++) {
      if (j === i) continue;
      if (candles[j].high >= c.high) isHigh = false;
      if (candles[j].low <= c.low) isLow = false;
    }
    if (isHigh) rawPivots.push({ time: c.time, price: Number(c.high), type: "H", idx: i });
    else if (isLow) rawPivots.push({ time: c.time, price: Number(c.low), type: "L", idx: i });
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
    return { valid: false, pattern: "Формирование первичной структуры", pivots, projection: [], fibLevels: [], invalidation: null };
  }

  const recent = pivots.slice(-5);
  const p0 = recent[0], p1 = recent[1], p2 = recent[2], p3 = recent[3];
  const isBull = p1.price > p0.price;

  const logLen = (a, b) => Math.abs(Math.log(b.price) - Math.log(a.price));
  const w1 = logLen(p0, p1);
  const w3 = logLen(p2, p3);

  const rule2Ok = isBull ? (p2.price > p0.price) : (p2.price < p0.price);
  const rule3Ok = w3 >= w1 * 0.618;

  const labeled = [
    { time: p0.time, value: p0.price, label: "(0)" },
    { time: p1.time, value: p1.price, label: "(1)" },
    { time: p2.time, value: p2.price, label: "(2)" },
    { time: p3.time, value: p3.price, label: "(3)" }
  ];

  const fibLevels = [];
  const projection = [];
  let pattern = "";
  let invalidation = p0.price;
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
        invalidation = p1.price;

        fibLevels.push(
          { price: t618, title: "Fibo 61.80% — Цель W(5)" },
          { price: t100, title: "Fibo 100.00% — W(5)=W(1)" },
          { price: t1618, title: "Fibo 161.80% — Расш. W(5)" },
          { price: t2272, title: "Fibo 227.20% — Экстр. W(5)" },
          { price: t2618, title: "Fibo 261.80% — Макс. W(5)" },
          { price: p1.price, title: "Отмена разметки (W1)" }
        );

        projection.push(
          { time: p4.time, value: p4.price },
          { time: lastCandle.time, value: lastCandle.close },
          { time: lastCandle.time + stepSec * 8, value: t100 }
        );
        pattern = (isBull ? "БЫЧИЙ ИМПУЛЬС: " : "МЕДВЕЖИЙ ИМПУЛЬС: ") + "Развивается Волна (5) (Fibo %)";
      }
    }

    if (!pattern) {
      const fib382 = expMove(p3.price, w3 * 0.382, -dir);
      const fib500 = expMove(p3.price, w3 * 0.500, -dir);
      const fib618 = expMove(p3.price, w3 * 0.618, -dir);
      const t1618 = expMove(fib382, w1 * 1.618, dir);
      const t2272 = expMove(fib382, w1 * 2.272, dir);
      const t2618 = expMove(fib382, w1 * 2.618, dir);
      invalidation = p1.price;

      fibLevels.push(
        { price: fib382, title: "Fibo 38.20% — Корр. W(4)" },
        { price: fib500, title: "Fibo 50.00% — Корр. W(4)" },
        { price: fib618, title: "Fibo 61.80% — Глуб. W(4)" },
        { price: t1618, title: "Fibo 161.80% — Проекц. W(5)" },
        { price: t2272, title: "Fibo 227.20% — Проекц. W(5)" },
        { price: t2618, title: "Fibo 261.80% — Проекц. W(5)" }
      );

      projection.push(
        { time: p3.time, value: p3.price },
        { time: lastCandle.time, value: lastCandle.close },
        { time: lastCandle.time + stepSec * 5, value: fib382 },
        { time: lastCandle.time + stepSec * 12, value: t1618 }
      );
      pattern = (isBull ? "БЫЧИЙ ЦИКЛ: " : "МЕДВЕЖИЙ ЦИКЛ: ") + "Коррекция W(4) ➔ Проекция W(5)";
    }
  } else {
    const wA = logLen(p1, p2);
    const dirC = p2.price < p1.price ? -1 : 1;
    const t618 = expMove(p3.price, wA * 0.618, dirC);
    const t100 = expMove(p3.price, wA * 1.000, dirC);
    const t1618 = expMove(p3.price, wA * 1.618, dirC);
    const t2272 = expMove(p3.price, wA * 2.272, dirC);
    const t2618 = expMove(p3.price, wA * 2.618, dirC);
    invalidation = p1.price;

    labeled[0].label = "(X)";
    labeled[1].label = "(A)";
    labeled[2].label = "(B)";
    labeled[3].label = "(C?)";

    fibLevels.push(
      { price: t618, title: "Fibo 61.80% — Цель C" },
      { price: t100, title: "Fibo 100.00% — C=A" },
      { price: t1618, title: "Fibo 161.80% — Удлин. C" },
      { price: t2272, title: "Fibo 227.20% — Экстр. C" },
      { price: t2618, title: "Fibo 261.80% — Макс. C" }
    );

    projection.push(
      { time: p3.time, value: p3.price },
      { time: lastCandle.time, value: lastCandle.close },
      { time: lastCandle.time + stepSec * 8, value: t100 }
    );
    pattern = "КОРРЕКЦИЯ A-B-C: Развивается волна C (Fibo %)";
  }

  return { valid: true, pattern, pivots: labeled, projection, fibLevels, invalidation };
}
`;

const startIdx = lz.indexOf("function analyzeElliottWaves");
const endIdx = lz.indexOf("module.exports =");
if (startIdx !== -1 && endIdx !== -1) {
  lz = lz.slice(0, startIdx) + newElliottFn.trim() + "\n\n" + lz.slice(endIdx);
  fs.writeFileSync("liq-zones.js", lz, "utf8");
}

// 2. Добавляем переключатель шкалы (Log / Процентная %) в public/index.html
let html = fs.readFileSync("public/index.html", "utf8");
if (!html.includes("elliottScaleMode")) {
  html = html.replace(
    '<span id="elliottBadge" class="status" style="font-weight:bold;color:#38bdf8">Расчёт волн...</span>',
    '<div style="display:flex;gap:8px;align-items:center"><select id="elliottScaleMode"><option value="log" selected>Шкала: Логарифмическая (Log + Fibo %)</option><option value="pct">Шкала: В процентах (%)</option></select><span id="elliottBadge" class="status" style="font-weight:bold;color:#38bdf8">Расчёт волн...</span></div>'
  );
  html = html.replace(
    "elliottProjLine.setData([]);\n  }\n}",
    "elliottProjLine.setData([]);\n  }\n  $(\"elliottScaleMode\").onchange = () => {\n    const isPct = $(\"elliottScaleMode\").value === \"pct\";\n    elliottChartObj.applyOptions({ rightPriceScale: { mode: isPct ? LightweightCharts.PriceScaleMode.Percentage : LightweightCharts.PriceScaleMode.Logarithmic } });\n  };\n}"
  );
  fs.writeFileSync("public/index.html", html, "utf8");
}
console.log("SEPARATE_ELLIOTT_PCT_OK");
