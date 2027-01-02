const paperTrader = require("./paper-trader");
﻿const mtfDeep = require("./deep-mtf");
const deepLevels = require("./deep-levels");
﻿const liqZones = require("./liq-zones");

const express = require("express");
const http = require("http");
const WebSocket = require("ws");
const path = require("path");
const MarketEngine = require("./market-engine");

const app = express();

function withFastTimeout(promise, ms = 3500, fallback = null) {
  return Promise.race([
    promise,
    new Promise(resolve => setTimeout(() => resolve(fallback), ms))
  ]);
}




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
  if (checkAuth(req) || req.path.startsWith("/api/") || req.path.endsWith(".js") || req.path.endsWith(".css")) return next();
  res.set("WWW-Authenticate", 'Basic realm="LIQUIDITY RADAR PRO 3.0"');
  res.status(401).send("Доступ закрыт. Введите логин и пароль.");
});

app.use((req, res, next) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  next();
});
// mobile-s4r4-injector: отключаем кэш HTML и гарантируем загрузку кнопки S4/S5/R4/R5 на телефонах
app.use((req, res, next) => {
  if (req.path === "/" || req.path.endsWith(".html")) {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    const origSend = res.send.bind(res);
    res.send = function(body) {
      if (typeof body === "string" && body.includes("</body>") && !body.includes("ext-s4r4-client.js")) {
        body = body.replace("</body>", '<script src="/ext-s4r4-client.js?v=' + Date.now() + '"></script></body>');
      }
      return origSend(body);
    };
  }
  next();
});
app.get(["/", "/index.html"], (req, res, next) => {
  try {
    const fs = require("fs");
    const path = require("path");
    const htmlPath = path.join(__dirname, "public", "index.html");
    if (!fs.existsSync(htmlPath)) return next();
    let html = fs.readFileSync(htmlPath, "utf8");
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    return res.send(html);
  } catch (e) {
    return next();
  }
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
    const htf = ["1h", "2h", "4h", "1d"].includes(typeof timeframe !== "undefined" ? timeframe : tf) ? "1w" : "1d";

    const [data, htfData] = await Promise.all([
      engine.getCandles(coin, timeframe, (timeframe === "4h" || timeframe === "1d") ? 900 : (timeframe === "2h" ? 450 : (timeframe === "1h" ? 300 : (timeframe === "15m" ? 200 : 150)))),
      engine.getCandles(coin, htf, 10).catch(() => ({ candles: [] }))
    ]);

    const z = liqZones.analyzeHistoricalZones(data.candles);
    data.volumeNodes = z.volumeNodes;
    data.stopPools = z.stopPools;
    data.wallHistory = liqZones.getWallHistory(coin);
    data.scenario = liqZones.buildMarketScenario(data.candles, engine.results, z.volumeNodes, z.stopPools);

    const pivotSource = (htfData.candles && htfData.candles.length >= 2) ? htfData.candles : data.candles;
    data.pivots = liqZones.calcPivotLevels(pivotSource); data.stepPivots = liqZones.buildStepPivots ? liqZones.buildStepPivots((typeof monthData !== "undefined" && monthData.candles && monthData.candles.length >= 2) ? monthData.candles : pivotSource, data.candles, timeframe) : [];
    data.channel = liqZones.calcChannelBands(data.candles);
    const [c4h, c1d] = await Promise.all([
      withFastTimeout(engine.getCandles(coin, "4h", 300).catch(() => ({ candles: [] })), 3500, { candles: [] }),
      withFastTimeout(engine.getCandles(coin, "1d", 300).catch(() => ({ candles: [] })), 3500, { candles: [] })
    ]);
    const lastClosePrice = Number(data.candles[data.candles.length - 1]?.close || 0);
    data.deepLevels = deepLevels.calcDeepHistoricalLevels(c4h.candles, c1d.candles, lastClosePrice);
    const localSmart = liqZones.detectSmartZones(data.candles, engine.results, data.pivots, z.volumeNodes); const [mtf4h, mtf1d] = await Promise.all([withFastTimeout(engine.getCandles(coin, "4h", 300).catch(() => ({ candles: [] })), 3500, { candles: [] }), withFastTimeout(engine.getCandles(coin, "1d", 300).catch(() => ({ candles: [] })), 3500, { candles: [] })]); const curPrice = Number(data.candles[data.candles.length - 1]?.close || 0); data.smartZones = mtfDeep.buildDeepMtfZones(mtf4h.candles, mtf1d.candles, curPrice, localSmart); data.liqPools = timeframe === "1d" ? [] : liqZones.detectLiquidationPools(data.candles, timeframe).slice(0, timeframe === "4h" ? 8 : (timeframe === "2h" ? 9 : (timeframe === "1h" ? 10 : (timeframe === "15m" ? 8 : 6)))); data.whaleSetup = liqZones.detectWhaleSetups(data.candles, engine.results, data.wallHistory, data.smartZones, data.liqPools, data.derivatives); data.tradePlan = liqZones.buildTradePlan(data.candles, data.smartZones, z.volumeNodes, data.pivots, data.liqPools, null, data.whaleSetup);
    data.derivatives = await withFastTimeout(getDerivativesMetrics(coin), 3000, null); data.whaleSetup = liqZones.detectWhaleSetups(data.candles, engine.results, data.wallHistory, data.smartZones, data.liqPools, data.derivatives);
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


app.get("/api/scanner/wedges", async (req, res) => {
  try {
    const tf = String(req.query.timeframe || "15m");
    let coins = Object.keys(engine.scanResults || {});
    if (!coins.length) {
      coins = ["BTC", "ETH", "SOL", "XRP", "DOGE", "NEAR", "ADA", "AVAX", "LINK", "DOT", "SUI", "APT", "TON", "ARB", "OP", "WIF", "PEPE", "ENA", "ONDO", "TIA", "INJ", "RENDER", "FET", "TAO", "AAVE", "UNI", "ATOM", "FIL", "SEI", "JUP"];
    }
    coins = coins.slice(0, 24);

    function findWedgeServer(candles) {
      const win = candles.slice(-45);
      const n = win.length;
      if (n < 20) return null;
      const highs = [], lows = [];
      for (let i = 2; i < n - 1; i++) {
        const h = Number(win[i].high), l = Number(win[i].low);
        if (h >= Number(win[i-1].high) && h >= Number(win[i-2].high) && h > Number(win[i+1].high)) highs.push({ idx: i, price: h });
        if (l <= Number(win[i-1].low) && l <= Number(win[i-2].low) && l < Number(win[i+1].low)) lows.push({ idx: i, price: l });
      }
      if (highs.length < 2 || lows.length < 2) return null;

      let best = null, bestScore = -1;
      for (let a = 0; a < highs.length - 1; a++) {
        for (let b = a + 1; b < highs.length; b++) {
          const h1 = highs[a], h2 = highs[b];
          if (h2.idx - h1.idx < 6) continue;
          const slopeH = (h2.price - h1.price) / (h2.idx - h1.idx);
          for (let c = 0; c < lows.length - 1; c++) {
            for (let d = c + 1; d < lows.length; d++) {
              const l1 = lows[c], l2 = lows[d];
              if (l2.idx - l1.idx < 6) continue;
              const slopeL = (l2.price - l1.price) / (l2.idx - l1.idx);
              const startIdx = Math.min(h1.idx, l1.idx), endIdx = n - 1;
              if (endIdx - startIdx < 10) continue;

              const upStart = h1.price + slopeH * (startIdx - h1.idx);
              const loStart = l1.price + slopeL * (startIdx - l1.idx);
              const upEnd = h1.price + slopeH * (endIdx - h1.idx);
              const loEnd = l1.price + slopeL * (endIdx - l1.idx);
              const spreadStart = upStart - loStart, spreadEnd = upEnd - loEnd;

              if (spreadStart <= 0 || spreadEnd <= spreadStart * 0.05 || spreadEnd > spreadStart * 0.75) continue;

              let violations = 0, touches = 0;
              const tol = spreadStart * 0.06;
              for (let k = startIdx; k <= endIdx; k++) {
                const uVal = h1.price + slopeH * (k - h1.idx);
                const lVal = l1.price + slopeL * (k - l1.idx);
                const ch = Number(win[k].high), cl = Number(win[k].low);
                if (ch > uVal + tol || cl < lVal - tol) violations++;
                if (Math.abs(ch - uVal) <= tol || Math.abs(cl - lVal) <= tol) touches++;
              }
              if (violations > 2 || touches < 4) continue;

              const compression = Math.round((1 - (spreadEnd / spreadStart)) * 100);
              const score = touches * 10 + compression * 0.3 - violations * 15;
              if (score > bestScore) {
                bestScore = score;
                const avgSlope = (slopeH + slopeL) / 2;
                const dir = avgSlope > 0 ? "SHORT" : "LONG";
                const label = avgSlope > 0 ? ("📐 Клин ↑ (сжатие " + compression + "%)") : ("📐 Клин ↓ (сжатие " + compression + "%)");
                best = { dir, label, upEnd, loEnd, touches, compression };
              }
            }
          }
        }
      }
      return best;
    }

    const hits = [];
    const checkCoin = async (coin) => {
      try {
        const data = await withFastTimeout(engine.getCandles(coin, tf, 50), 4000, null);
        if (!data || !data.candles || data.candles.length < 25) return;
        const w = findWedgeServer(data.candles);
        if (!w) return;
        const lastClose = Number(data.candles[data.candles.length - 1].close);
        const prec = lastClose < 1 ? 4 : 2;
        hits.push({
          coin,
          side: w.dir,
          zoneLabel: w.label,
          price: lastClose.toFixed(prec),
          upBound: w.upEnd.toFixed(prec),
          loBound: w.loEnd.toFixed(prec),
          touches: w.touches,
          compression: w.compression
        });
      } catch (e) {}
    };

    for (let i = 0; i < coins.length; i += 3) {
      await Promise.all(coins.slice(i, i + 6).map(checkCoin));
    }

    hits.sort((a, b) => b.compression - a.compression);
    res.json({ checked: coins.length, hits });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/scanner/zones", async (req, res) => {
  try {
    const tf = String(req.query.timeframe || "15m");
    const htf = ["1h", "2h", "4h", "1d"].includes(typeof timeframe !== "undefined" ? timeframe : tf) ? "1w" : "1d";
    let coins = Object.keys(engine.scanResults || {});
    if (!coins.length) {
      coins = ["BTC", "ETH", "SOL", "XRP", "DOGE", "NEAR", "ADA", "AVAX", "LINK", "DOT", "SUI", "APT", "TON", "ARB", "OP", "WIF", "PEPE", "ENA", "ONDO", "TIA", "INJ", "RENDER", "FET", "TAO", "AAVE", "UNI", "ATOM", "FIL", "SEI", "JUP"];
    }
    coins = coins.slice(0, 35);

    const hits = [];
    const checkCoin = async (coin) => {
      try {
        const [data, htfData, spotBook] = await Promise.all([
          engine.getCandles(coin, tf, 120),
          withFastTimeout(engine.getCandles(coin, htf, 5).catch(() => ({ candles: [] })), 4000, { candles: [] }),
          withFastTimeout(_spotAgg.fetchSpotAggregatedBook(coin).catch(() => null), 3000, null)
        ]);
        if (!data.candles || data.candles.length < 20) return;

        const lastClose = Number(data.candles[data.candles.length - 1].close);
        const z = liqZones.analyzeHistoricalZones(data.candles);
        const pivotSrc = (htfData.candles && htfData.candles.length >= 2) ? htfData.candles : data.candles;
        const pivots = liqZones.calcPivotLevels(pivotSrc);
        const pools = liqZones.detectLiquidationPools(data.candles, tf);
        let zones = liqZones.detectSmartZones(data.candles, {}, pivots, z.volumeNodes);
        if (spotBook) {
          zones = _spotAgg.enrichZonesWithSpotAndLiq(zones, pools, spotBook, lastClose);
        }

        const hotZone = zones.find(zn => (zn.plus || zn.hasStrongSpot) && Math.abs((zn.top + zn.bottom) / 2 - lastClose) / lastClose < 0.012);
        if (!hotZone) return;

        const zMid = (Number(hotZone.top) + Number(hotZone.bottom)) / 2;
        const matchedPivot = pivots.find(pv => Math.abs(Number(pv.price) - zMid) / zMid <= 0.0085);
        const isGold = Boolean(matchedPivot);

        hits.push({
          coin,
          price: lastClose,
          side: hotZone.side === "DEMAND" ? "LONG" : "SHORT",
          zoneLabel: hotZone.label,
          isGold,
          goldPivot: matchedPivot ? matchedPivot.code : null,
          zoneMid: Number(zMid.toFixed(lastClose < 0.1 ? 5 : (lastClose < 1 ? 4 : 2))),
          plan: liqZones.buildTradePlan(data.candles, zones, z.volumeNodes, pivots, pools, hotZone)
        });
      } catch (e) {}
    };

    // Проверяем пакетами по 5 монет параллельно для высокой скорости
    for (let i = 0; i < coins.length; i += 5) {
      await Promise.all(coins.slice(i, i + 5).map(c => checkCoin(c)));
    }

    // Золотые пивоты (★ GOLD) всегда на самом верху списка
    hits.sort((a, b) => (Number(b.isGold) - Number(a.isGold)));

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

app.get("/ext-s4r4-client.js", (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.type("application/javascript").send(`
    (function(){
      function addExtBtn() {
        if (document.getElementById("btnExtS4R4")) return;
        const btns = Array.from(document.querySelectorAll("button"));
        const target = btns.find(b => b.textContent && (b.textContent.includes("У уровней") || b.textContent.includes("Smart Zone +") || b.textContent.includes("клинья")));
        if (!target || !target.parentElement) return;
        target.parentElement.style.flexWrap = "wrap";
        const btn = document.createElement("button");
        btn.id = "btnExtS4R4";
        btn.textContent = "🎯 У S4/S5/R4/R5 (Все ТФ)";
        btn.style.cssText = "background:#0284c7;border:1px solid #38bdf8;color:#fff;font-weight:bold;padding:8px 10px;border-radius:7px;cursor:pointer;margin:4px 0 0 4px;font-size:13px;white-space:nowrap;";
        btn.onclick = async () => {
          const st = document.getElementById("zoneScanStatus");
          const tb = document.getElementById("zoneHitsBody");
          btn.disabled = true;
          if (st) st.textContent = "Мульти-ТФ поиск (5m–1d) только у уровней S4, S5, R4, R5...";
          try {
            const r = await fetch("/api/scanner/levels?onlyExtreme=1&confirmed=1&tgMode=1&htfOnly=1&_t=" + Date.now());
            const d = await r.json();
            const hits = d.hits || [];
            if (st) st.textContent = "Проверены все ТФ (5m–1d) • Найдено у S4/S5/R4/R5: " + hits.length;
            if (tb) {
              tb.innerHTML = hits.length ? hits.map(x => \`<tr>
                <td><b>\${x.coin}</b></td>
                <td style="color:\${x.side==="LONG"?"#22c55e":"#ef4444"};font-weight:bold">\${x.side} • \${x.levelName}</td>
                <td>\${x.price}</td>
                <td>\${x.levelPrice}</td>
                <td>—</td>
                <td>\${x.distPct}%</td>
                <td><button onclick="const tfBtn=document.querySelector('#tfGroup .tf-btn[data-tf=\\'\${x.tf}\\']');if(tfBtn)tfBtn.click();setTimeout(()=>{const i=document.getElementById('coinSearch');if(i){i.value='\${x.coin}';document.getElementById('searchCoin')?.click();}},150);">Открыть</button></td>
              </tr>\`).join("") : '<tr><td colspan="7">Нет монет вплотную к S4, S5, R4 или R5 (5m–1d)</td></tr>';
            }
          } catch (e) {
            if (st) st.textContent = "Ошибка поиска: " + e.message;
          } finally {
            btn.disabled = false;
          }
        };
        target.parentElement.appendChild(btn);
      }
      setInterval(addExtBtn, 500);
    })();
  `);
});

const TG_BOT_TOKEN = process.env.TG_BOT_TOKEN || '9215385788:AAEbnNISD6DeBh_iF-Y9dhdx94DPdiDEfjE';
const TG_CHAT_ID = process.env.TG_CHAT_ID || '1323477699';
const _tgCd = new Map();
paperTrader.initTelegramBackup(TG_BOT_TOKEN, TG_CHAT_ID);

async function sendTg(text) {
  try {
    const kb = {
      keyboard: [
        [{ text: '\uD83C\uDFAF SCAN' }, { text: '\uD83D\uDCE1 ALL' }],
        [{ text: '\uD83D\uDCCA Статистика' }, { text: '\uD83D\uDCC2 Открытые' }, { text: '\uD83D\uDCDC Журнал' }]
      ],
      resize_keyboard: true,
      is_persistent: true
    };
    const url = ['https:/', 'api.telegram.org', 'bot' + TG_BOT_TOKEN, 'sendMessage'].join('/');
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: TG_CHAT_ID,
        text: text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        reply_markup: kb
      })
    });
    return r.ok;
  } catch (e) {
    return false;
  }
}

app.get('/api/tg-test', async (req, res) => {
  const ok = await sendTg('\u2705 <b>RADARNIK</b> в строю 24/7!');
  res.json({ ok });
});

let _lastReportTs = 0;
async function buildAndSendTgReport(includeUnconfirmed) {
  if (Date.now() - _lastReportTs < 10000) return;
  _lastReportTs = Date.now();
  try {
    const p = process.env.PORT || 3000;
    const a = 'Basic ' + Buffer.from('admin:radar2026').toString('base64');
    const url = 'http://127.0.0.1:' + p + '/api/scanner/levels?onlyExtreme=1&htfOnly=1' + (includeUnconfirmed ? '' : '&confirmed=1&tgMode=1');
    const r = await fetch(url, { headers: { Authorization: a } });
    if (!r.ok) {
      await sendTg('\u26A0\uFE0F Ошибка сканера: HTTP ' + r.status);
      return;
    }
    const d = await r.json();
    const hits = (d.hits || []).filter(h => ['1h', '2h', '4h', '1d'].includes(String(h.tf || '')));
    const domain = ['liquidity-radar-1ztz', 'onrender', 'com'].join('.');

    if (!hits.length) {
      const emptyTxt = includeUnconfirmed
        ? '\uD83D\uDCCA <b>ОТЧЁТ ПО 120 МОНЕТАМ</b>\nСейчас нет монет вплотную к уровням S4/S5/R4/R5 (1h–1d).\n\n\uD83D\uDD17 https://' + domain
        : '\uD83D\uDCCA <b>ОТЧЁТ ПО 120 МОНЕТАМ</b>\nСейчас нет подтверждённых разворотов у S4/S5/R4/R5 (1h–1d). Жми <b>ALL</b>, чтобы увидеть все монеты у границ.\n\n\uD83D\uDD17 https://' + domain;
      await sendTg(emptyTxt);
      return;
    }

    const header = includeUnconfirmed
      ? '\uD83D\uDCE1 <b>ВСЕ МОНЕТЫ У S4/S5/R4/R5 (' + hits.length + ' шт.)</b>\n\n'
      : '\uD83C\uDFAF <b>ПОДТВЕРЖДЁННЫЕ РАЗВОРОТЫ S4/S5/R4/R5 (' + hits.length + ' шт.)</b>\n\n';

    const rows = hits.slice(0, 35).map(h => {
      const ic = h.side === 'LONG' ? '\uD83D\uDFE2' : '\uD83D\uDD34';
      const conf = h.confirm ? ' • <i>' + h.confirm + '</i>' : '';
      return ic + ' <b>' + h.coin + '</b> [' + h.tf + '] <b>' + h.side + '</b> у <b>' + h.levelName + '</b> (' + h.distPct + '%)\nЦена: <code>' + h.price + '</code> | Ур: <code>' + h.levelPrice + '</code>' + conf;
    });

    const fullText = header + rows.join('\n\n') + '\n\n\uD83D\uDD17 https://' + domain;
    await sendTg(fullText.slice(0, 4000));
  } catch (e) {
    await sendTg('\u26A0\uFE0F Ошибка отчёта: ' + e.message);
  }
}

app.get('/api/tg-report', async (req, res) => {
  await buildAndSendTgReport(req.query.all === '1');
  res.json({ ok: true });
});

// Авто-сигналы каждые 3 минуты (с антиспам-кулдауном 4 часа)
setInterval(async () => {
  try {
    const p = process.env.PORT || 3000;
    const a = 'Basic ' + Buffer.from('admin:radar2026').toString('base64');
    const r = await fetch('http://127.0.0.1:' + p + '/api/scanner/levels?onlyExtreme=1&htfOnly=1&confirmed=1&tgMode=1', { headers: { Authorization: a } });
    if (!r.ok) return;
    const d = await r.json();
    const n = Date.now();
    const domain = ['liquidity-radar-1ztz', 'onrender', 'com'].join('.');
    for (const h of (d.hits || [])) {
      if (!['1h', '2h', '4h', '1d'].includes(String(h.tf || ''))) continue;
      const k = h.coin + '_' + h.tf;
      if (_tgCd.has(k) && n - _tgCd.get(k) < 14400000) continue;
      _tgCd.set(k, n);
      const ic = h.side === 'LONG' ? '\uD83D\uDFE2' : '\uD83D\uDD34';
      await paperTrader.onSignal(h, engine, sendTg);
      await sendTg(ic + ' <b>' + h.coin + '</b> [' + h.tf + '] • <b>' + h.side + '</b> у <b>' + h.levelName + '</b>\n\u2705 <i>' + (h.confirm || 'Подтверждённый разворот') + '</i>\nЦена: <code>' + h.price + '</code> | Уровень: <code>' + h.levelPrice + '</code> (' + h.distPct + '%)\n\uD83D\uDD17 https://' + domain);
    }
  } catch (e) {}
}, 180000);

// Слушатель кнопок и команд бумажной торговли в Telegram
let _tgOffset = 0;
let _tgPolling = false;
setInterval(async () => {
  if (_tgPolling) return;
  _tgPolling = true;
  try {
    const uUrl = ['https:/', 'api.telegram.org', 'bot' + TG_BOT_TOKEN, 'getUpdates?timeout=1&offset=' + _tgOffset].join('/');
    const r = await fetch(uUrl);
    if (!r.ok) return;
    const data = await r.json();
    for (const u of (data.result || [])) {
      _tgOffset = u.update_id + 1;
      const m = u.message;
      if (!m || String(m.chat.id) !== String(TG_CHAT_ID) || !m.text) continue;
      const rawTxt = m.text.trim();
      const txt = rawTxt.toLowerCase();

      const rstRes = paperTrader.confirmReset(rawTxt);
      if (rstRes) { await sendTg(rstRes); continue; }

      if (txt === '/start') {
        await sendTg('\uD83E\uDD16 <b>RADARNIK</b> готов! Выбери действие в меню внизу:\n• <b>\uD83C\uDFAF SCAN</b> — подтверждённые развороты (1h–1d)\n• <b>\uD83D\uDCE1 ALL</b> — все монеты у уровней\n• <b>\uD83D\uDCCA Статистика</b> — итоги теста и баланс\n• <b>\uD83D\uDCC2 Открытые</b> — текущие сделки\n• <b>\uD83D\uDCDC Журнал</b> — история сделок');
      } else if (txt.includes('scan')) {
        await buildAndSendTgReport(false);
      } else if (txt.includes('all')) {
        await buildAndSendTgReport(true);
      } else if (txt === '/stats' || txt.includes('статистик')) {
        await sendTg(paperTrader.getGeneralStats());
      } else if (txt === '/stats_pattern') {
        await sendTg(paperTrader.getGroupedStats('pattern', 'Паттерн'));
      } else if (txt === '/stats_tf') {
        await sendTg(paperTrader.getGroupedStats('tf', 'Таймфрейм'));
      } else if (txt === '/open' || txt.includes('открыт')) {
        await sendTg(await paperTrader.getOpenTradesText(engine));
      } else if (txt === '/journal' || txt.includes('журнал')) {
        await sendTg(paperTrader.getJournalText(15).slice(0, 4000));
      } else if (txt === '/reset_test') {
        await sendTg(paperTrader.requestReset());
      }
    }
  } catch (e) {
    console.error('[TG POLL ERR]', e.message);
  } finally {
    _tgPolling = false;
  }
}, 2000);

app.get("/api/scanner/levels", async (req, res) => {
  if (req.query.onlyExtreme === "1") {
    try {
      const tfs = req.query.htfOnly === "1" ? ["1h", "2h", "4h", "1d"] : ["5m", "15m", "1h", "2h", "4h", "1d"];
      let coins = Object.keys(engine.scanResults || {});
      if (coins.length < 50) {
        try {
          const u = JSON.parse(require("fs").readFileSync("markets-universe.json", "utf8"));
          const list = Array.isArray(u) ? u : (u.coins || u.markets || u.symbols || []);
          const parsed = list.map(x => typeof x === "string" ? x : (x.symbol || x.coin || x.base || "")).map(s => s.replace(/USDT$|\/USDT$/i, "")).filter(Boolean);
          if (parsed.length) coins = Array.from(new Set([...coins, ...parsed]));
        } catch (e) {}
      }
      if (!coins.length) {
        coins = ["BTC", "ETH", "SOL", "XRP", "DOGE", "NEAR", "ADA", "AVAX", "LINK", "DOT", "SUI", "APT", "TON", "ARB", "OP", "WIF", "PEPE", "ENA", "ONDO", "TIA", "INJ", "RENDER", "FET", "TAO", "AAVE", "UNI", "ATOM", "FIL", "SEI", "JUP"];
      }
      coins = coins.slice(0, 120);
      const hits = [];
      for (const tf of tfs) {
        const isMajorHtf = ["4h", "1d"].includes(tf);
        const htf = isMajorHtf ? "1w" : "1d";
        const checkCoin = async (coin) => {
          try {
            const [data, htfData] = await Promise.all([
              withFastTimeout(engine.getCandles(coin, tf, 50), 5000, null),
              withFastTimeout(engine.getCandles(coin, htf, 5).catch(() => ({ candles: [] })), 5000, { candles: [] })
            ]);
            if (!data || !data.candles || data.candles.length < 20) return;
            const lastClose = Number(data.candles[data.candles.length - 1].close);
            const pivotSrc = (htfData.candles && htfData.candles.length >= 2) ? htfData.candles : data.candles;
            const pivots = liqZones.calcPivotLevels(pivotSrc);
            const levelRegex = isMajorHtf ? /^[RS][345]$/ : /^[RS][45]$/;
            const levels = pivots
              .filter(p => levelRegex.test(String(p.code || "")))
              .map(p => ({
                name: p.code,
                price: Number(p.price),
                kind: p.code.startsWith("R") ? "Сопротивление" : "Поддержка"
              }));
            const onlyConfirmed = req.query.confirmed === "1";
            const cCurr = data.candles[data.candles.length - 1];
            const cPrev = data.candles[data.candles.length - 2];
            const touchTol = isMajorHtf ? 0.015 : 0.008;
            const maxDistConf = isMajorHtf ? 2.5 : 1.5;
            const maxDistAll = isMajorHtf ? 1.2 : 0.75;

            for (const lv of levels) {
              if (!lv.price || lv.price <= 0) continue;
              const isSup = lv.name.startsWith("S");
              const distPct = Math.abs(lv.price - lastClose) / lastClose * 100;
              let confirmReason = "";
              for (const bar of [cPrev, cCurr]) {
                const o = Number(bar.open), h = Number(bar.high), l = Number(bar.low), c = Number(bar.close);
                const fullRange = h - l;
                if (fullRange <= 0) continue;
                if (isSup) {
                  const lowerWick = Math.min(o, c) - l;
                  const touched = l <= lv.price * (1 + touchTol);
                  const closedAbove = c >= lv.price * 0.995;
                  if (touched && closedAbove && (lowerWick / fullRange >= 0.35)) {
                    confirmReason = "Ложный пробой + Откуп (тень " + Math.round(lowerWick / fullRange * 100) + "%)";
                    break;
                  }
                  if (touched && c > o && bar === cCurr) {
                    confirmReason = "Бычье поглощение от поддержки";
                    break;
                  }
                } else {
                  const upperWick = h - Math.max(o, c);
                  const touched = h >= lv.price * (1 - touchTol);
                  const closedBelow = c <= lv.price * 1.005;
                  if (touched && closedBelow && (upperWick / fullRange >= 0.35)) {
                    confirmReason = "Ложный пробой + Отбой (тень " + Math.round(upperWick / fullRange * 100) + "%)";
                    break;
                  }
                  if (touched && c < o && bar === cCurr) {
                    confirmReason = "Медвежье поглощение от сопротивления";
                    break;
                  }
                }
              }
              const validSidePosition = isSup
                ? (lastClose >= lv.price * 0.999)
                : (lastClose <= lv.price * 1.001);
              if (!validSidePosition) continue;
              if (onlyConfirmed) {
                if (!confirmReason || distPct > maxDistConf) continue;
              } else {
                if (distPct > maxDistAll) continue;
              }
              const prec = lastClose < 0.1 ? 5 : (lastClose < 1 ? 4 : (lastClose < 100 ? 2 : 1));
              hits.push({
                coin,
                tf,
                side: isSup ? "LONG" : "SHORT",
                levelName: lv.name + " [" + tf + "]",
                kind: lv.kind,
                confirm: confirmReason || "Вплотную к уровню",
                distPct: Number(distPct.toFixed(2)),
                price: lastClose.toFixed(prec),
                levelPrice: lv.price.toFixed(prec)
              });
            }
          } catch (e) {}
        };
        for (let i = 0; i < coins.length; i += 10) {
          await Promise.all(coins.slice(i, i + 10).map(checkCoin));
        }
      }
      hits.sort((a, b) => a.distPct - b.distPct);
      return res.json({ checked: coins.length * tfs.length, hits });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }
  try {
    const tf = String(req.query.timeframe || "2h");
    const htf = ["1h", "2h", "4h", "1d"].includes(tf) ? "1w" : "1d";
    let coins = Object.keys(engine.scanResults || {});
    if (!coins.length) {
      coins = ["BTC", "ETH", "SOL", "XRP", "DOGE", "NEAR", "ADA", "AVAX", "LINK", "DOT", "SUI", "APT", "TON", "ARB", "OP", "WIF", "PEPE", "ENA", "ONDO", "TIA", "INJ", "RENDER", "FET", "TAO", "AAVE", "UNI", "ATOM", "FIL", "SEI", "JUP"];
    }
    coins = coins.slice(0, 24);

    const hits = [];
    const checkCoin = async (coin) => {
      try {
        const [data, htfData] = await Promise.all([
          withFastTimeout(engine.getCandles(coin, tf, 50), 4000, null),
          withFastTimeout(engine.getCandles(coin, htf, 5).catch(() => ({ candles: [] })), 4000, { candles: [] })
        ]);
        if (!data || !data.candles || data.candles.length < 20) return;

        const lastClose = Number(data.candles[data.candles.length - 1].close);
        const pivotSrc = (htfData.candles && htfData.candles.length >= 2) ? htfData.candles : data.candles;
        const pivots = liqZones.calcPivotLevels(pivotSrc);

        const levels = pivots
          .filter(p => /^([RS][1-5]|P)$/.test(String(p.code || "")))
          .map(p => ({
            name: p.code,
            price: Number(p.price),
            kind: p.code.startsWith("R") ? "Сопротивление" : (p.code.startsWith("S") ? "Поддержка" : "Центральный пивот P")
          }));

        let nearest = null;
        let minDist = Infinity;
        for (const lv of levels) {
          if (!lv.price || lv.price <= 0) continue;
          const distPct = Math.abs(lv.price - lastClose) / lastClose * 100;
          if (distPct <= 0.55 && distPct < minDist) {
            minDist = distPct;
            nearest = lv;
          }
        }
        if (!nearest) return;

        const prec = lastClose < 0.1 ? 5 : (lastClose < 1 ? 4 : (lastClose < 100 ? 2 : 1));
        const isRes = nearest.price >= lastClose;
        hits.push({
          coin,
          side: isRes ? "SHORT" : "LONG",
          levelName: nearest.name,
          kind: nearest.kind,
          distPct: Number(minDist.toFixed(2)),
          price: lastClose.toFixed(prec),
          levelPrice: nearest.price.toFixed(prec)
        });
      } catch (e) {}
    };

    for (let i = 0; i < coins.length; i += 3) {
      await Promise.all(coins.slice(i, i + 6).map(checkCoin));
    }

    hits.sort((a, b) => a.distPct - b.distPct);
    res.json({ checked: coins.length, hits });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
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




















setInterval(() => { paperTrader.checkOpenTrades(engine, sendTg); paperTrader.checkDailySummary(sendTg); }, 60000);

// Auto-keepalive for OTC Whale Radar Bot (24/7)
setInterval(() => {
  const u = 'https://' + 'otc-whale-radar' + '.' + 'onrender' + '.com/health';
  fetch(u).catch(() => {});
}, 4 * 60 * 1000);

