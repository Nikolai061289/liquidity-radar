
const ccxt = require("ccxt");
const EventEmitter = require("events");

class MarketEngine extends EventEmitter {
  constructor() {
    super();

    this.threshold = 250000;
    this.interval = 10000;
    this.running = false;

    this.selectedCoin = "BTC";
this.scanLimit = 1903;
this.scanCoins = [];
this.scanResults = {};
this.scanInterval = 30000;
this.scanRunning = false;


    this.exchanges = {};
    this.results = {};

    this.exchangeList = [
      "binanceusdm",
      "bybit",
      "okx",
      "bitget",
      "kucoinfutures",
      "mexc",
      "krakenfutures",
      "deribit",
      "hyperliquid",
      "gate",
      "bingx",
      "htx",
      
    ];
  }

async loadCoinUniverse() {
  const fs = require("fs");
  const path = require("path");

  try {
    const file = path.join(
      __dirname,
      "markets-universe.json"
    );

    const data = JSON.parse(
      fs.readFileSync(file, "utf8")
    );

    const coins = Array.isArray(data.coins)
      ? data.coins
      : Object.keys(data.coins || {});

    this.scanCoins = coins
      .filter(coin => typeof coin === "string")
      .filter(coin => /^[A-Z0-9._-]{1,30}$/.test(coin))
      .filter(coin => !["ALL"].includes(coin))
      .sort()
      .slice(0, this.scanLimit);

    console.log(
      "ALL SCANNER: подготовлено монет:",
      this.scanCoins.length
    );

    return this.scanCoins;

  } catch (error) {
    console.log(
      "Ошибка загрузки базы монет:",
      error.message
    );

    this.scanCoins = [];
    return [];
  }
}

  async initialize() {
    console.log("Инициализация LIQUIDITY RADAR PRO 3.0");

    for (const id of this.exchangeList) {
      try {
        const Exchange = ccxt[id];

        if (!Exchange) {
          console.log(id, "не поддерживается");
          continue;
        }

        const exchange = new Exchange({
          enableRateLimit: true,
          timeout: 7000,
          options: {
            defaultType: "swap"
          }
        });

        this.exchanges[id] = exchange;

        console.log(id, "готова к работе");

      } catch (error) {
        console.log(id, "Ошибка:", error.message);
      }
    }

    return Object.keys(this.exchanges).length;
  }

  setSymbol(coin) {
    coin = String(coin).trim().toUpperCase();

    if (!/^[A-Z0-9._-]{1,30}$/.test(coin)) {
      throw new Error("Некорректное название монеты");
    }

    this.selectedCoin = coin;
    this.results = {};

    console.log("\nВыбран инструмент:", coin);

    this.emit("update", this.getSnapshot());

    return true;
  }


async findMarket(exchange, coin = this.selectedCoin) {
  const markets = await exchange.loadMarkets();

  const candidates = Object.values(markets).filter(m =>
    m.base === coin &&
    m.active !== false &&
    (m.swap || m.future) &&
    ["USDT", "USDC", "USD"].includes(m.quote)
  );

  candidates.sort((a, b) => {
    const score = m =>
      (m.swap ? 100 : 0) +
      (m.quote === "USDT" ? 30 : 0) +
      (m.quote === "USDC" ? 20 : 0) +
      (m.quote === "USD" ? 10 : 0) +
      (m.linear ? 5 : 0);

    return score(b) - score(a);
  });

  return candidates[0] || null;
}


    

  calculateBook(id, market, book) {
    const bid = Number(book.bids?.[0]?.[0] || 0);
    const ask = Number(book.asks?.[0]?.[0] || 0);

    if (!bid || !ask) return null;

    const price = (bid + ask) / 2;
    const contractSize = Number(market.contractSize || 1);

    const convert = (orders, side) =>
      (orders || []).map(order => {
        const levelPrice = Number(order[0]);
        const quantity = Number(order[1]);

        let usdValue;

        if (market.inverse === true) {
          usdValue = quantity * contractSize;
        } else {
          usdValue = levelPrice * quantity * contractSize;
        }

        return {
          exchange: id,
          side,
          price: levelPrice,
          quantity,
          usdValue
        };
      });

    const bids = convert(book.bids, "BUY");
    const asks = convert(book.asks, "SELL");

    const largeBids = bids.filter(
      x => x.usdValue >= this.threshold
    );

    const largeAsks = asks.filter(
      x => x.usdValue >= this.threshold
    );

    const bidVolume = bids
      .filter(x => x.price >= price * 0.99)
      .reduce((sum, x) => sum + x.usdValue, 0);

    const askVolume = asks
      .filter(x => x.price <= price * 1.01)
      .reduce((sum, x) => sum + x.usdValue, 0);

    const total = bidVolume + askVolume;

    return {
      exchange: id,
      symbol: market.symbol,
      price,
      bidVolume,
      askVolume,

      imbalance: total
        ? ((bidVolume - askVolume) / total) * 100
        : 0,

      largeBids,
      largeAsks,

      quote: market.quote,
      contractType: market.inverse
        ? "inverse"
        : market.linear
          ? "linear"
          : "unknown",

      timestamp: Date.now()
    };
  }

async scanExchange(id, exchange, coin = this.selectedCoin) {
  try {
    const market = await this.findMarket(exchange, coin);

    if (!market) {
      throw new Error(coin + " Futures не найден");
    }

    const book = await exchange.fetchOrderBook(
      market.symbol,
      20
    );

    const result = this.calculateBook(
      id,
      market,
      book
    );

    if (!result) {
      throw new Error("Пустой стакан");
    }

    if (market.base !== coin) {
      throw new Error("Несовпадение торговой монеты");
    }

    return {
      status: "CONNECTED",
      ...result,
      requestedCoin: coin
    };

  } catch (error) {
    return {
      exchange: id,
      requestedCoin: coin,
      status: "ERROR",
      error: error.message,
      timestamp: Date.now()
    };
  }
}
  stopScanner() {
    this.scanRunning = false;
  }

  calculateRSI(closes, period = 14) {
    const rsi = new Array(closes.length).fill(null);
    if (closes.length <= period) return rsi;
    let gains = 0, losses = 0;
    for (let i = 1; i <= period; i++) {
      const diff = closes[i] - closes[i - 1];
      if (diff >= 0) gains += diff; else losses -= diff;
    }
    let avgGain = gains / period, avgLoss = losses / period;
    rsi[period] = avgLoss === 0 ? 100 : 100 - (100 / (1 + avgGain / avgLoss));
    for (let i = period + 1; i < closes.length; i++) {
      const diff = closes[i] - closes[i - 1];
      avgGain = (avgGain * (period - 1) + (diff >= 0 ? diff : 0)) / period;
      avgLoss = (avgLoss * (period - 1) + (diff < 0 ? -diff : 0)) / period;
      rsi[i] = avgLoss === 0 ? 100 : 100 - (100 / (1 + avgGain / avgLoss));
    }
    return rsi;
  }

  async getCandles(coin = this.selectedCoin, timeframe = "15m", limit = 120) {
    const order = ["okx", "kucoinfutures", "mexc", "bitget", "binanceusdm", "bybit"];
    for (const id of order) {
      const exchange = this.exchanges[id];
      if (!exchange || !exchange.has?.fetchOHLCV) continue;
      try {
        const market = await this.findMarket(exchange, coin);
        if (!market) continue;
        const ohlcv = await exchange.fetchOHLCV(market.symbol, timeframe, undefined, limit);
        if (!ohlcv || !ohlcv.length) continue;
        const rsi = this.calculateRSI(ohlcv.map(c => c[4]), 14);
        return {
          coin, exchange: id, symbol: market.symbol, timeframe,
          candles: ohlcv.map((c, i) => ({
            time: Math.floor(c[0] / 1000), open: c[1], high: c[2], low: c[3], close: c[4],
            rsi: rsi[i] !== null ? Number(rsi[i].toFixed(2)) : null
          }))
        };
      } catch (e) {}
    }
    throw new Error("Свечи не найдены");
  }


      getSnapshot() {
    return {
      timestamp: Date.now(),
      symbol: this.selectedCoin,
      exchanges: this.results
    };
  }

  async scanUniverse() {
    if (this.scanRunning) return;

    this.scanRunning = true;

    try {
      if (!this.scanCoins.length) {
        await this.loadCoinUniverse();
      }

      this.scanResults = {};

      console.log("========== ALL SCANNER ==========");

      for (const coin of this.scanCoins) {
        if (!this.running) break;

        const entries = await Promise.all(
          Object.entries(this.exchanges).map(
            async ([id, exchange]) => [
              id,
              await this.scanExchange(id, exchange, coin)
            ]
          )
        );

        this.scanResults[coin] = {
          timestamp: Date.now(),
          symbol: coin,
          exchanges: Object.fromEntries(entries)
        };

        console.log(
          "Монета:",
          coin,
          "| Обработано:",
          Object.keys(this.scanResults).length,
          "/",
          this.scanCoins.length
        );

        this.emit("universeUpdate", this.scanResults);

        await new Promise(resolve =>
          setTimeout(resolve, 1000)
        );
      }

      console.log("ALL SCANNER завершён");

    } catch (error) {
      console.log("ALL SCANNER ERROR:", error.message);
    } finally {
      this.scanRunning = false;
    }
  }



    
  async scanAll() {
    const entries = await Promise.all(
      Object.entries(this.exchanges).map(
        async ([id, exchange]) => [
          id,
          await this.scanExchange(
            id,
            exchange,
            this.selectedCoin
          )
        ]
      )
    );

    this.results = Object.fromEntries(entries);

    this.emit("update", this.getSnapshot());
  }
  
  async start() {
    if (this.running) return;

    this.running = true;

    await this.initialize();

    while (this.running) {
      await this.scanAll();

      if (!this.running) break;

      await new Promise(resolve =>
        setTimeout(resolve, this.interval)
      );
    }
  }

  stop() {
    this.running = false;

    for (const exchange of Object.values(this.exchanges)) {
      exchange.close?.();
    }

    console.log("Market Engine остановлен");
  }
}

module.exports = MarketEngine;

if (require.main === module) {
  const engine = new MarketEngine();

  engine.on("update", snapshot => {
    const connected = Object.values(snapshot.exchanges)
      .filter(x => x.status === "CONNECTED").length;

    console.log(
      "\nМонета:", snapshot.symbol,
      "| Бирж:", connected,
      "из", engine.exchangeList.length
    );
  });

  engine.start().catch(console.error);

  process.on("SIGINT", () => {
    engine.stop();
    process.exit(0);
  });
}



