const fs = require("fs");
let srv = fs.readFileSync("server.js", "utf8");
if (!srv.includes("liq-zones")) {
  srv = 'const liqZones = require("./liq-zones");\n' + srv;
  srv = srv.replace(
    'const data = await engine.getCandles(coin, timeframe, 120);',
    'const data = await engine.getCandles(coin, timeframe, 120); const z = liqZones.analyzeHistoricalZones(data.candles); data.volumeNodes = z.volumeNodes; data.stopPools = z.stopPools; data.wallHistory = liqZones.getWallHistory(coin);'
  );
  srv = srv.replace(
    'engine.on("update", snapshot => {',
    'engine.on("update", snapshot => { liqZones.recordWallHistory(snapshot.symbol, snapshot.exchanges);'
  );
  fs.writeFileSync("server.js", srv, "utf8");
}
console.log("SERVER_LIQ_LINKED");
