const fs = require("fs");
let srv = fs.readFileSync("server.js", "utf8");

// Проверяем, что после restore-srv.js в server.js не пропали строки для liq-zones и маршрута
if (!srv.includes("analyzeHistoricalZones")) {
  srv = srv.replace(
    "const data = await engine.getCandles(coin, timeframe, 120);",
    "const data = await engine.getCandles(coin, timeframe, 120); const z = liqZones.analyzeHistoricalZones(data.candles); data.volumeNodes = z.volumeNodes; data.stopPools = z.stopPools; data.wallHistory = liqZones.getWallHistory(coin); data.scenario = liqZones.buildMarketScenario(data.candles, engine.results, z.volumeNodes, z.stopPools); data.elliott = liqZones.analyzeElliottWaves(data.candles);"
  );
}

fs.writeFileSync("server.js", srv, "utf8");
console.log("WS_CHECK_DONE");
