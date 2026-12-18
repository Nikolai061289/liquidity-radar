const fs = require("fs");
const path = require("path");
let m = fs.readFileSync("market-engine.js", "utf8");
fs.writeFileSync("market-engine.before-liq.js", m, "utf8");

if (!m.includes("wallHistory")) {
  m = m.replace(
    'this.results = {};',
    'this.results = {};\n    this.wallHistoryFile = path.join(__dirname, "walls-history.json");\n    this.wallHistory = this.loadWallHistory();'
  );
  m = 'const fs = require("fs");\nconst path = require("path");\n' + m.replace('const fs = require("fs");', '').replace('const path = require("path");', '');
}

const helpers = `
  loadWallHistory() {
    try {
      if (fs.existsSync(this.wallHistoryFile)) {
        return JSON.parse(fs.readFileSync(this.wallHistoryFile, "utf8"));
      }
    } catch (e) {}
    return {};
  }

  recordWallHistory(coin, results) {
    if (!coin || !results) return;
    if (!this.wallHistory[coin]) this.wallHistory[coin] = [];
    const nowSec = Math.floor(Date.now() / 1000);
    let added = false;

    for (const [id, x] of Object.entries(results)) {
      if (x.status !== "CONNECTED") continue;
      const allWalls = [...(x.largeBids || []), ...(x.largeAsks || [])];
      for (const w of allWalls) {
        const exists = this.wallHistory[coin].some(
          item => item.exchange === id && item.side === w.side && Math.abs(item.price - w.price) / w.price < 0.0005 && (nowSec - item.time) < 900
        );
        if (!exists) {
          this.wallHistory[coin].push({
            time: nowSec,
            exchange: id,
            side: w.side,
            price: Number(w.price),
            usdValue: Math.round(w.usdValue)
          });
          added = true;
        }
      }
    }

    if (added) {
      if (this.wallHistory[coin].length > 300) {
        this.wallHistory[coin] = this.wallHistory[coin].slice(-300);
      }
      try {
        fs.writeFileSync(this.wallHistoryFile, JSON.stringify(this.wallHistory), "utf8");
      } catch (e) {}
    }
  }

  analyzeHistoricalZones(candles) {
    if (!candles || candles.length < 10) return { volumeNodes: [], stopPools: [] };

    const minPrice = Math.min(...candles.map(c => c.low));
    const maxPrice = Math.max(...candles.map(c => c.high));
    const bins = 24;
    const step = (maxPrice - minPrice) / bins || 1;
    const profile = Array.from({ length: bins }, (_, i) => ({
      price: minPrice + step * (i + 0.5),
      volume: 0
    }));

    for (const c of candles) {
      const idx = Math.min(bins - 1, Math.max(0, Math.floor((c.close - minPrice) / step)));
      profile[idx].volume += (c.volume || 1) * c.close;
    }

    const volumeNodes = [...profile]
      .sort((a, b) => b.volume - a.volume)
      .slice(0, 3)
      .map(n => ({ price: Number(n.price.toFixed(6)), volumeUsd: Math.round(n.volume) }));

    const stopPools = [];
    const lastClose = candles[candles.length - 1].close;

    for (let i = 3; i < candles.length - 3; i++) {
      const c = candles[i];
      const isSwingHigh = c.high > candles[i - 1].high && c.high > candles[i - 2].high && c.high > candles[i + 1].high && c.high > candles[i + 2].high;
      const isSwingLow = c.low < candles[i - 1].low && c.low < candles[i - 2].low && c.low < candles[i + 1].low && c.low < candles[i + 2].low;

      if (isSwingHigh && c.high > lastClose) {
        const swept = candles.slice(i + 1).some(next => next.high > c.high);
        if (!swept) stopPools.push({ type: "SHORT_STOP_TP", price: c.high, time: c.time });
      }
      if (isSwingLow && c.low < lastClose) {
        const swept = candles.slice(i + 1).some(next => next.low < c.low);
        if (!swept) stopPools.push({ type: "LONG_STOP_TP", price: c.low, time: c.time });
      }
    }

    const highs = stopPools.filter(p => p.type === "SHORT_STOP_TP").sort((a, b) => a.price - b.price).slice(0, 3);
    const lows = stopPools.filter(p => p.type === "LONG_STOP_TP").sort((a, b) => b.price - a.price).slice(0, 3);

    return { volumeNodes, stopPools: [...highs, ...lows] };
  }

  stopScanner() {`;

if (!m.includes("analyzeHistoricalZones")) {
  m = m.replace("stopScanner() {", helpers);
  m = m.replace(
    'this.results = Object.fromEntries(entries);',
    'this.results = Object.fromEntries(entries);\n    this.recordWallHistory(this.selectedCoin, this.results);'
  );
  m = m.replace(
    'volume: c[5],',
    'volume: c[5] || 0,'
  );
  m = m.replace(
    'candles: ohlcv.map((c, i) => ({',
    'const candlesList = ohlcv.map((c, i) => ({'
  );
  m = m.replace(
    'rsi: rsi[i] !== null ? Number(rsi[i].toFixed(2)) : null\n          }))\n        };',
    'volume: c[5] || 0, rsi: rsi[i] !== null ? Number(rsi[i].toFixed(2)) : null })); const zones = this.analyzeHistoricalZones(candlesList); return { coin, exchange: id, symbol: market.symbol, timeframe, candles: candlesList, volumeNodes: zones.volumeNodes, stopPools: zones.stopPools, wallHistory: (this.wallHistory[coin] || []).slice(-50) };'
  );
}

fs.writeFileSync("market-engine.js", m, "utf8");
console.log("ENGINE_LIQ_OK");
