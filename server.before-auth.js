const liqZones = require("./liq-zones");

const express = require("express");
const http = require("http");
const WebSocket = require("ws");
const path = require("path");
const MarketEngine = require("./market-engine");

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });
const engine = new MarketEngine();

const PORT = 3000;

app.use(express.static(path.join(__dirname, "public")));

function broadcast(data) {
  const message = JSON.stringify(data);

  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  });
}

app.get("/api/status", (req, res) => {
  res.json({
    exchanges: engine.results,
    configured: engine.exchangeList.length,
    connected: Object.values(engine.results)
      .filter(x => x.status === "CONNECTED").length
  });
});

const fs = require("fs");

app.get("/api/markets", (req, res) => {
  try {
    const file = path.join(
      __dirname,
      "markets-universe.json"
    );

    const data = JSON.parse(
      fs.readFileSync(file, "utf8")
    );

    res.json({
      totalContracts: data.totalContracts,
      totalCoins: data.totalCoins,
      coins: Object.keys(data.coins).sort()
    });

  } catch (error) {
    res.status(500).json({
      error: error.message
    });
  }
});

app.post("/api/symbol", express.json(), async (req, res) => {
  try {
    const coin = req.body.coin;

    if (!coin || typeof coin !== "string") {
      return res.status(400).json({
        error: "Не указана монета"
      });
    }

    engine.setSymbol(coin);

    res.json({
      success: true,
      selectedCoin: coin.toUpperCase()
    });

    // Запускаем обновление данных для выбранной монеты
    engine.scanAll().catch(error => {
      console.error("Ошибка сканирования:", error.message);
    });

  } catch (error) {
    res.status(400).json({
      error: error.message
    });
  }
});

app.get("/api/scanner/status", (req, res) => {
  res.json({
    running: engine.scanRunning,
    limit: engine.scanLimit,
    coins: engine.scanCoins.length,
    completed: Object.keys(engine.scanResults).length,
    results: engine.scanResults
  });
});

app.post("/api/scanner/start", async (req, res) => {
  if (engine.scanRunning) {
    return res.json({
      success: false,
      message: "Сканер уже работает"
    });
  }

  res.json({
    success: true,
    message: "ALL SCANNER запущен"
  });

  engine.scanUniverse().catch(console.error);
});
app.post("/api/scanner/stop", (req, res) => {
  engine.stopScanner();
  res.json({ success: true, message: "Сканер остановлен" });
});

app.get("/api/candles", async (req, res) => {
  try {
    const coin = String(req.query.coin || engine.selectedCoin).toUpperCase();
    const timeframe = String(req.query.timeframe || "15m");
    const data = await engine.getCandles(coin, timeframe, 120); const z = liqZones.analyzeHistoricalZones(data.candles); data.volumeNodes = z.volumeNodes; data.stopPools = z.stopPools; data.wallHistory = liqZones.getWallHistory(coin); data.scenario = liqZones.buildMarketScenario(data.candles, engine.results, z.volumeNodes, z.stopPools);
    res.json(data);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});


app.get("/api/snapshot", (req, res) => {
  res.json(engine.getSnapshot());
});

wss.on("connection", socket => {
  socket.send(JSON.stringify({
    type: "snapshot",
    data: engine.getSnapshot()
  }));
});

engine.on("update", snapshot => { liqZones.recordWallHistory(snapshot.symbol, snapshot.exchanges);
  broadcast({
    type: "snapshot",
    data: snapshot
  });
});
engine.on("universeUpdate", results => {
  broadcast({
    type: "universeUpdate",
    data: results
  });
});
server.listen(PORT, async () => {
  console.log("--------------------------------");
  console.log("LIQUIDITY RADAR PRO 3.0");
  console.log("http://localhost:" + PORT);
  console.log("--------------------------------");

  try {
    await engine.start();
  } catch (error) {
    console.error("Ошибка Market Engine:", error.message);
  }
});

process.on("SIGINT", () => {
  console.log("\nОстановка системы...");
  engine.stop();
  wss.close();
  server.close(() => process.exit(0));
});
