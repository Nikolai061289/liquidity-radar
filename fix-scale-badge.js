const fs = require("fs");
let reb = fs.readFileSync("./rebuild-clean.js", "utf8");

reb = reb.replace(
  'mCandles.applyOptions({priceFormat:{type:"price",precision:p,minMove:mm}});',
  'const pf={type:"price",precision:p,minMove:mm};mCandles.applyOptions({priceFormat:pf});upperBand.applyOptions({priceFormat:pf});midBand.applyOptions({priceFormat:pf});lowerBand.applyOptions({priceFormat:pf});'
);

fs.writeFileSync("./rebuild-clean.js", reb, "utf8");
console.log("[OK] Правая шкала и бейдж текущей цены теперь с тысячными/десятитысячными!");
