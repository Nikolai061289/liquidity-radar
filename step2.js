const fs = require("fs");

let srv = fs.readFileSync("server.js", "utf8");
srv = srv.replace(/const mainLimit\s*=\s*[^;]+;/, 'const mainLimit = (timeframe === "4h" || timeframe === "1d") ? 900 : (timeframe === "1h" ? 300 : (timeframe === "15m" ? 200 : 150));');
srv = srv.replace(/engine\.getCandles\(coin,\s*timeframe,\s*\d+\)/g, 'engine.getCandles(coin, timeframe, (timeframe === "4h" || timeframe === "1d") ? 900 : (timeframe === "1h" ? 300 : (timeframe === "15m" ? 200 : 150)))');
srv = srv.replace(/engine\.getCandles\(coin,\s*"4h",\s*\d+\)/g, 'engine.getCandles(coin, "4h", 900)');
srv = srv.replace(/engine\.getCandles\(coin,\s*"1d",\s*\d+\)/g, 'engine.getCandles(coin, "1d", 900)');
srv = srv.replace(/data\.liqPools\s*=\s*[^;]+;/, 'data.liqPools = timeframe === "1d" ? [] : liqZones.detectLiquidationPools(data.candles, timeframe).slice(0, timeframe === "4h" ? 8 : (timeframe === "1h" ? 10 : (timeframe === "15m" ? 8 : 6)));');
fs.writeFileSync("server.js", srv, "utf8");
console.log("[2/4] server.js OK");

let lz = fs.readFileSync("liq-zones.js", "utf8");
lz = lz.replace(/\{ code: "R5"[^\n]+\n/g, "");
lz = lz.replace(/\{ code: "R4"[^\n]+\n/g, "");
lz = lz.replace(/\{ code: "S4"[^\n]+\n/g, "");
lz = lz.replace(/\{ code: "S5"[^\n]+\n/g, "");
fs.writeFileSync("liq-zones.js", lz, "utf8");
console.log("[3/4] liq-zones.js OK");

["rebuild-clean.js", "public/index.html"].forEach(fp => {
  if (!fs.existsSync(fp)) return;
  let c = fs.readFileSync(fp, "utf8");
  c = c.replace(/<button id="(spotModeBtn|mtfModeBtn|strong80Btn|stepPivBtn)"[\s\S]*?<\/button>/g, "");
  c = c.replace(/spotOnlyMode\s*=\s*true/g, "spotOnlyMode=false");
  c = c.replace(/window\.mtfOnlyMode\s*=\s*true/g, "window.mtfOnlyMode=false");
  c = c.replace(/if\(d\.channel\)\{/g, "if(false && d.channel){");
  c = c.replace(/if\(d\.channel && d\.channel\.upper\)/g, "if(false && d.channel && d.channel.upper)");
  c = c.replace(/id="scenarioBox"/g, 'id="scenarioBox" style="display:none"');
  fs.writeFileSync(fp, c, "utf8");
  console.log("[4/4] UI cleaned:", fp);
});
