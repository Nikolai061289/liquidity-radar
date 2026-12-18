const fs = require("fs");

// 1. Чиним строку с derivBox в rebuild-clean.js
let reb = fs.readFileSync("./rebuild-clean.js", "utf8");
reb = reb.replace(
  /if\(d\.derivatives\)\{[\s\S]*?derivBox"\)[\s\S]*?;\}?/,
  `if(d.derivatives){const dv=d.derivatives;const fTxt=dv.fundingRate!==null?(dv.fundingRate+"%"):"—";const oiTxt=dv.openInterestUsd?(String.fromCharCode(36)+Math.round(dv.openInterestUsd/1000000)+"M"):"—";document.getElementById("derivBox").innerHTML="📊 <b>Фьючерсные метрики:</b> Funding Rate: <b>"+fTxt+"</b> &nbsp;|&nbsp; Open Interest (OI): <b>"+oiTxt+"</b>";}`
);
fs.writeFileSync("./rebuild-clean.js", reb, "utf8");

// 2. Добавляем расчёт score в liq-zones.js
let liq = fs.readFileSync("./liq-zones.js", "utf8");
if (!liq.includes("score = Math.min")) {
  liq = liq.replace(
    'return { side: "LONG", zoneLabel: active.label, entry, sl, tp1, tp2 };',
    'let score = 58 + (active.plus ? 15 : 0) + (lowestSweep ? 12 : 0) + (active.label && active.label.includes("$") ? 10 : 0); score = Math.min(98, score); return { side: "LONG", zoneLabel: active.label, entry, sl, tp1, tp2, score };'
  );
  liq = liq.replace(
    'return { side: "SHORT", zoneLabel: active.label, entry, sl, tp1, tp2 };',
    'let score = 58 + (active.plus ? 15 : 0) + (highestSweep ? 12 : 0) + (active.label && active.label.includes("$") ? 10 : 0); score = Math.min(98, score); return { side: "SHORT", zoneLabel: active.label, entry, sl, tp1, tp2, score };'
  );
  fs.writeFileSync("./liq-zones.js", liq, "utf8");
}
console.log("FIXED!");
