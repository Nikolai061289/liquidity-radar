const fs = require("fs");

function fixZoneVisibility(filePath) {
  if (!fs.existsSync(filePath)) return;
  let c = fs.readFileSync(filePath, "utf8");

  // 1. Гарантируем минимальную высоту зоны 6px (чтобы при любом зуме 4H/1D зона не схлопывалась в 0 пикселей)
  // и добавляем цветную плашку цены на правую ось (createPriceLine)
  const oldDraw = 'const hBox=Math.max(4,Math.abs(y2-y1));';
  const newDraw = `const hBox=Math.max(7,Math.abs(y2-y1));
  const midP=((Number(z.top)+Number(z.bottom))/2);
  mLines.push(mCandles.createPriceLine({
    price: midP,
    color: z.side==="SUPPLY"?"#ff2a6d":"#00ff88",
    lineWidth: 1,
    lineStyle: 2,
    axisLabelVisible: true,
    title: z.label || "Smart Zone +"
  }));`;

  if (c.includes(oldDraw)) {
    c = c.replace(oldDraw, newDraw);
    console.log("[OK] Высота зон (мин 7px) и метки цены на шкале добавлены в:", filePath);
  } else {
    console.log("[WARN] Не найдена строка hBox в:", filePath);
  }

  fs.writeFileSync(filePath, c, "utf8");
}

fixZoneVisibility("rebuild-clean.js");
fixZoneVisibility("public/index.html");
