const mtfDeep = require("./deep-mtf");
const deepLevels = require("./deep-levels");
﻿const liqZones = require("./liq-zones");

const express = require("express");
const http = require("http");
const WebSocket = require("ws");
const path = require("path");
const MarketEngine = require("./market-engine");

const app = express();




const server = http.createServer(app);
const wss = new WebSocket.Server({ server });
const engine = new MarketEngine();

const PORT = process.env.PORT || 3000;

const SITE_USER = "admin";
const SITE_PASS = "radar2026";

function checkAuth(req) {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Basic ")) return false;
  const decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
  const idx = decoded.indexOf(":");
  if (idx === -1) return false;
  return decoded.slice(0, idx) === SITE_USER && decoded.slice(idx + 1) === SITE_PASS;
}

app.use((req, res, next) => {
  if (checkAuth(req)) return next();
  res.set("WWW-Authenticate", 'Basic realm="LIQUIDITY RADAR PRO 3.0"');
  res.status(401).send("Доступ закрыт. Введите логин и пароль.");
});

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


async function getDerivativesMetrics(coin) {
  try {
    const ex = engine.exchanges && (engine.exchanges.binanceusdm || engine.exchanges.bybit);
    if (!ex) return null;
    const sym = coin + "/USDT:USDT";
    const [fr, oi] = await Promise.all([
      ex.fetchFundingRate(sym).catch(() => null),
      ex.fetchOpenInterest(sym).catch(() => null)
    ]);
    return {
      fundingRate: fr && fr.fundingRate !== undefined ? Number((fr.fundingRate * 100).toFixed(4)) : null,
      openInterestUsd: oi && oi.openInterestValue ? Math.round(oi.openInterestValue) : null
    };
  } catch (e) {
    return null;
  }
}


const _spotAgg = require('./spot-aggregator');
app.use('/api/candles', (req, res, next) => {
  const origJson = res.json.bind(res);
  res.json = function(payload) {
    if (!payload || !Array.isArray(payload.candles) || !payload.candles.length) return origJson(payload);
    const coinParam = (req.query && (req.query.symbol || req.query.coin)) || payload.symbol || payload.coin || 'BTC';
    const tfParam = (req.query && req.query.timeframe) || '15m';
    const lastC = payload.candles[payload.candles.length - 1];
    const lastPrice = Number(lastC.close);
    let sent = false;
    const sendOnce = (sb) => {
      if (sent) return;
      sent = true;
      try {
        const spotWalls = sb ? _spotAgg.extractPersistentSpotWalls(sb, lastPrice, tfParam) : [];
        payload.spotWalls = spotWalls;
        payload.liqPools = liqZones.detectLiquidationPools(payload.candles, tfParam, spotWalls);
        if (Array.isArray(payload.smartZones)) {
          payload.smartZones = _spotAgg.enrichZonesWithSpotAndLiq(payload.smartZones, payload.liqPools, sb, lastPrice, tfParam);
        }
        payload.spotActiveExchanges = sb ? sb.activeSpotCount : 0;
        const sweptLow = payload.liqPools.find(p => p.side === 'LONG' && Number(lastC.low) <= p.price * 1.001 && lastPrice >= p.price * 0.998);
        const buyWall = spotWalls.find(w => w.side === 'BUY' && w.tier >= 2 && Math.abs(w.price - lastPrice) / lastPrice <= 0.0035);
        const sweptHigh = payload.liqPools.find(p => p.side === 'SHORT' && Number(lastC.high) >= p.price * 0.999 && lastPrice <= p.price * 1.002);
        const sellWall = spotWalls.find(w => w.side === 'SELL' && w.tier >= 2 && Math.abs(w.price - lastPrice) / lastPrice <= 0.0035);
        if (sweptLow && buyWall) payload.comboSignal = { side: 'LONG', price: buyWall.price, text: '🎯 ТВХ LONG: СНЯТ LIQ ' + sweptLow.price + ' + ' + buyWall.label };
        else if (sweptHigh && sellWall) payload.comboSignal = { side: 'SHORT', price: sellWall.price, text: '🎯 ТВХ SHORT: СНЯТ LIQ ' + sweptHigh.price + ' + ' + sellWall.label };
      } catch (e) { console.error('HYBRID_ERR:', e.message); }
      return origJson(payload);
    };
    const t = setTimeout(() => sendOnce(null), 2500);
    _spotAgg.fetchSpotAggregatedBook(coinParam).then(sb => { clearTimeout(t); sendOnce(sb); }).catch(() => { clearTimeout(t); sendOnce(null); });
    return res;
  };
  next();
});

app.get("/api/candles", async (req, res) => {
  try {
    const coin = String(req.query.coin || engine.selectedCoin).toUpperCase();
    const timeframe = String(req.query.timeframe || "15m");
    const htf = (timeframe === "4h" || timeframe === "1d") ? "1w" : "1d";

    const [data, htfData] = await Promise.all([
      engine.getCandles(coin, timeframe, 120),
      engine.getCandles(coin, htf, 10).catch(() => ({ candles: [] }))
    ]);

    const z = liqZones.analyzeHistoricalZones(data.candles);
    data.volumeNodes = z.volumeNodes;
    data.stopPools = z.stopPools;
    data.wallHistory = liqZones.getWallHistory(coin);
    data.scenario = liqZones.buildMarketScenario(data.candles, engine.results, z.volumeNodes, z.stopPools);

    const pivotSource = (htfData.candles && htfData.candles.length >= 2) ? htfData.candles : data.candles;
    data.pivots = liqZones.calcPivotLevels(pivotSource);
    data.channel = liqZones.calcChannelBands(data.candles);
    const [c4h, c1d] = await Promise.all([
      engine.getCandles(coin, "4h", 300).catch(() => ({ candles: [] })),
      engine.getCandles(coin, "1d", 365).catch(() => ({ candles: [] }))
    ]);
    const lastClosePrice = Number(data.candles[data.candles.length - 1]?.close || 0);
    data.deepLevels = deepLevels.calcDeepHistoricalLevels(c4h.candles, c1d.candles, lastClosePrice);
    const localSmart = liqZones.detectSmartZones(data.candles, engine.results, data.pivots, z.volumeNodes); const [mtf4h, mtf1d] = await Promise.all([engine.getCandles(coin, "4h", 300).catch(() => ({candles: []})), engine.getCandles(coin, "1d", 365).catch(() => ({candles: []}))]); const curPrice = Number(data.candles[data.candles.length - 1]?.close || 0); data.smartZones = mtfDeep.buildDeepMtfZones(mtf4h.candles, mtf1d.candles, curPrice, localSmart); data.liqPools = liqZones.detectLiquidationPools(data.candles); data.whaleSetup = liqZones.detectWhaleSetups(data.candles, engine.results, data.wallHistory, data.smartZones, data.liqPools, data.derivatives); data.tradePlan = liqZones.buildTradePlan(data.candles, data.smartZones, z.volumeNodes, data.pivots, data.liqPools, null, data.whaleSetup);
    data.derivatives = await getDerivativesMetrics(coin); data.whaleSetup = liqZones.detectWhaleSetups(data.candles, engine.results, data.wallHistory, data.smartZones, data.liqPools, data.derivatives);
    if (data.tradePlan && data.derivatives && data.derivatives.fundingRate !== null) {
      const f = data.derivatives.fundingRate;
      if ((data.tradePlan.side === "LONG" && f < -0.005) || (data.tradePlan.side === "SHORT" && f > 0.015)) {
        data.tradePlan.score = Math.min(99, (data.tradePlan.score || 70) + 7);
      }
    }
    res.json(data);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.get("/api/scanner/zones", async (req, res) => {
  try {
    const tf = String(req.query.timeframe || "15m");
    const htf = (tf === "4h" || tf === "1d") ? "1w" : "1d";
    let coins = Object.keys(engine.scanResults || {});
    if (!coins.length) {
      coins = ["BTC", "ETH", "SOL", "XRP", "DOGE", "NEAR", "ADA", "AVAX", "LINK", "DOT", "SUI", "APT", "TON", "ARB", "OP", "PEPE", "WIF", "AVAX", "TRX", "LTC", "BCH", "UNI", "ATOM", "FIL", "INJ"];
    }
    coins = [...new Set(coins)].slice(0, 35);

    const hits = [];
    for (const coin of coins) {
      try {
        const [data, htfData] = await Promise.all([
          engine.getCandles(coin, tf, 100),
          engine.getCandles(coin, htf, 5).catch(() => ({ candles: [] }))
        ]);
        if (!data.candles || data.candles.length < 20) continue;

        const pools = liqZones.detectLiquidationPools(data.candles);
        const lastC = data.candles[data.candles.length - 1];
        const prevC = data.candles[data.candles.length - 2] || lastC;
        const lastClose = Number(lastC.close);
        const digits = lastClose < 0.1 ? 5 : lastClose < 1 ? 4 : lastClose < 50 ? 3 : 2;
        const fmt = v => Number(Number(v).toFixed(digits));

        // Ищем пулы EQH LIQ SWEEP (equal === true && side === "SHORT")
        const eqhPools = pools
          .filter(p => p.side === "SHORT" && (p.equal || String(p.label || "").includes("EQH")))
          .sort((a, b) => Math.abs(a.price - lastClose) - Math.abs(b.price - lastClose));

        const targetEqh = eqhPools[0];
        if (!targetEqh) continue;

        const distPct = Math.abs(targetEqh.price - lastClose) / lastClose;
        const recentHigh = Math.max(Number(lastC.high), Number(prevC.high));
        const isSweeping = recentHigh >= targetEqh.price * 0.9985;

        // Берём монеты, где EQH LIQ SWEEP в пределах 1.5% от цены или уже идёт прокол
        if (distPct <= 0.015 || isSweeping) {
          const z = liqZones.analyzeHistoricalZones(data.candles);
          const pivotSrc = (htfData.candles && htfData.candles.length >= 2) ? htfData.candles : data.candles;
          const pivots = liqZones.calcPivotLevels(pivotSrc);
          const zones = liqZones.detectSmartZones(data.candles, {}, pivots, z.volumeNodes);

          const eqhZone = {
            side: "SUPPLY",
            top: targetEqh.price * 1.0015,
            bottom: targetEqh.price * 0.9985,
            plus: true,
            label: targetEqh.label || "⚡ EQH LIQ SWEEP"
          };

          const plan = liqZones.buildTradePlan(data.candles, [...zones, eqhZone], z.volumeNodes, pivots, pools, eqhZone);
          const entry = plan ? plan.entry : fmt(targetEqh.price);
          const sl = plan ? plan.sl : fmt(targetEqh.price * 1.0045);
          const tp1 = plan ? plan.tp1 : fmt(lastClose * 0.988);

          hits.push({
            coin,
            price: lastClose,
            side: "SHORT",
            zoneLabel: (targetEqh.label || "⚡ EQH LIQ SWEEP") + " (" + fmt(targetEqh.price) + ")",
            zoneMid: fmt(targetEqh.price),
            distPct: Number((distPct * 100).toFixed(2)),
            plan: {
              entry,
              sl,
              tp1,
              triggerState: isSweeping ? "FIRE" : "WAIT",
              triggerText: isSweeping ? "🎯 СНЯТИЕ EQH СЕЙЧАС!" : ("⏳ До EQH: " + (distPct * 100).toFixed(2) + "%")
            }
          });
        }
      } catch (e) {}
    }

    hits.sort((a, b) => a.distPct - b.distPct);
    res.json({ timeframe: tf, checked: coins.length, hits });
  } catch (error) {
    res.status(500).json({ error: error.message });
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

