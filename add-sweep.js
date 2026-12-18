const fs = require("fs");
const path = require("path");

const liqPath = path.join(__dirname, "liq-zones.js");
let liq = fs.readFileSync(liqPath, "utf8");
if (!liq.includes("detectLiquidationPools")) {
  const fn = [
    "function detectLiquidationPools(candles) {",
    "  if (!candles || candles.length < 15) return [];",
    "  const lastClose = Number(candles[candles.length - 1].close);",
    "  const pools = [];",
    "  for (let i = 3; i < candles.length - 3; i++) {",
    "    const c = candles[i], h = Number(c.high), l = Number(c.low), t = Number(c.time);",
    "    const isH = h >= Number(candles[i-1].high) && h >= Number(candles[i-2].high) && h > Number(candles[i+1].high) && h > Number(candles[i+2].high);",
    "    const isL = l <= Number(candles[i-1].low) && l <= Number(candles[i-2].low) && l < Number(candles[i+1].low) && l < Number(candles[i+2].low);",
    "    if (isH && h > lastClose && !candles.slice(i+1).some(x => Number(x.high) > h)) {",
    "      const eq = pools.some(p => p.side === 'SHORT' && Math.abs(p.price - h) / h < 0.0025);",
    "      pools.push({ side: 'SHORT', price: Number(h.toFixed(6)), time: t, equal: eq, label: eq ? '⚡ EQH LIQ SWEEP' : '⚡ LIQ SWEEP' });",
    "    }",
    "    if (isL && l < lastClose && !candles.slice(i+1).some(x => Number(x.low) < l)) {",
    "      const eq = pools.some(p => p.side === 'LONG' && Math.abs(p.price - l) / l < 0.0025);",
    "      pools.push({ side: 'LONG', price: Number(l.toFixed(6)), time: t, equal: eq, label: eq ? '⚡ EQL LIQ SWEEP' : '⚡ LIQ SWEEP' });",
    "    }",
    "  }",
    "  const top = pools.filter(p => p.side === 'SHORT').sort((a,b) => (b.equal - a.equal) || (a.price - b.price)).slice(0, 3);",
    "  const bot = pools.filter(p => p.side === 'LONG').sort((a,b) => (b.equal - a.equal) || (b.price - a.price)).slice(0, 3);",
    "  return [...top, ...bot];",
    "}"
  ].join("\n");
  liq = liq.replace(/function analyzeElliottWaves/, fn + "\n\nfunction analyzeElliottWaves");
  liq = liq.replace(/detectSmartZones,\s*analyzeElliottWaves/, "detectSmartZones, detectLiquidationPools, analyzeElliottWaves");
  fs.writeFileSync(liqPath, liq, "utf8");
}

const srvPath = path.join(__dirname, "server.js");
let srv = fs.readFileSync(srvPath, "utf8");
if (!srv.includes("detectLiquidationPools")) {
  srv = srv.replace(/data\.smartZones = liqZones\.detectSmartZones\([^;]+;/, "$& data.liqPools = liqZones.detectLiquidationPools(data.candles);");
  fs.writeFileSync(srvPath, srv, "utf8");
}

const rebPath = path.join(__dirname, "rebuild-clean.js");
let reb = fs.readFileSync(rebPath, "utf8");
if (!reb.includes("liqPools")) {
  reb = reb.replace(
    /\(d\.volumeNodes \|\| new Array\(\)\)\.slice\(0, 2\)\.forEach/,
    '(d.liqPools || new Array()).forEach(lp => { mLines.push(mCandles.createPriceLine({ price: Number(lp.price), color: lp.equal ? "#ff9f1c" : "rgba(255, 159, 28, 0.65)", lineWidth: lp.equal ? 2 : 1, lineStyle: 2, axisLabelVisible: true, title: lp.label })); }); (d.volumeNodes || new Array()).slice(0, 2).forEach'
  );
  fs.writeFileSync(rebPath, reb, "utf8");
}

console.log("ALL 3 FILES UPDATED!");
