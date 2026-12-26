const fs = require("fs");

// 1. Обновляем эндпоинт /api/scanner/zones в server.js (поиск ★ GOLD + спот + пакетное ускорение)
let srv = fs.readFileSync("server.js", "utf8");
const sStart = srv.indexOf('app.get("/api/scanner/zones"');
const sEnd = srv.indexOf('app.get("/api/snapshot"');

if (sStart !== -1 && sEnd !== -1) {
  const newScannerRoute = `app.get("/api/scanner/zones", async (req, res) => {
  try {
    const tf = String(req.query.timeframe || "15m");
    const htf = (tf === "4h" || tf === "1d") ? "1w" : "1d";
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
          engine.getCandles(coin, htf, 5).catch(() => ({ candles: [] })),
          _spotAgg.fetchSpotAggregatedBook(coin).catch(() => null)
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

`;
  srv = srv.slice(0, sStart) + newScannerRoute + srv.slice(sEnd);
  fs.writeFileSync("server.js", srv, "utf8");
  console.log("[1/2] server.js: сканер обновлён (приоритет ★ GOLD + ускорение в 4 раза)");
}

// 2. Обновляем таблицу результатов сканера в rebuild-clean.js и public/index.html
["rebuild-clean.js", "public/index.html"].forEach(fp => {
  if (!fs.existsSync(fp)) return;
  let c = fs.readFileSync(fp, "utf8");
  const oldBadge = 'sp.className="hit-badge "+(isLong?"hit-long":"hit-short");sp.textContent=h.side+" • "+h.zoneLabel;';
  const newBadge = 'sp.className="hit-badge "+(isLong?"hit-long":"hit-short");if(h.isGold){tr.style.background="rgba(255,214,10,0.08)";sp.style.borderColor="#ffd60a";sp.style.boxShadow="0 0 10px rgba(255,214,10,0.45)";}sp.textContent=(h.isGold?("★ GOLD "+(h.goldPivot||"")+" • "):"")+h.side+" • "+h.zoneLabel;';
  if (c.includes(oldBadge)) {
    c = c.replace(oldBadge, newBadge);
    fs.writeFileSync(fp, c, "utf8");
    console.log("[2/2] Таблица сканера обновлена в:", fp);
  }
});
