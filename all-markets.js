
const ccxt = require("ccxt");
const fs = require("fs");

const exchangeIds = [
  "binanceusdm",
  "bybit",
  "okx",
  "bitget",
  "kucoinfutures",
  "mexc",
  "krakenfutures",
  "deribit",
  "hyperliquid"
];

const allowedQuotes = ["USDT", "USDC", "USD"];

async function scanExchange(id) {
  console.log("\nПроверяем:", id);

  try {
    const Exchange = ccxt[id];

    if (!Exchange) {
      throw new Error("Биржа не найдена в CCXT");
    }

    const exchange = new Exchange({
      enableRateLimit: true,
      timeout: 30000,
      options: {
        defaultType: "swap"
      }
    });

    const markets = await exchange.loadMarkets();

    const futures = Object.values(markets).filter(m =>
      m.active !== false &&
      (m.swap || m.future) &&
      allowedQuotes.includes(m.quote)
    );

    console.log("Найдено контрактов:", futures.length);

    const result = futures.map(m => ({
      exchange: id,
      symbol: m.symbol,
      base: m.base,
      quote: m.quote,
      type: m.swap ? "swap" : "future",
      active: m.active !== false,
      contractSize: m.contractSize || 1,
      linear: m.linear ?? null,
      inverse: m.inverse ?? null
    }));

    await exchange.close();

    return result;

  } catch (error) {
    console.log("Ошибка", id, ":", error.message);

    return [];
  }
}

async function main() {
  console.log("=================================");
  console.log("LIQUIDITY RADAR PRO 3.0");
  console.log("СКАНИРОВАНИЕ ВСЕХ ФЬЮЧЕРСОВ");
  console.log("=================================");

  const allMarkets = [];

  for (const id of exchangeIds) {
    const markets = await scanExchange(id);
    allMarkets.push(...markets);
  }

  // Группируем одинаковые базовые монеты
  const coins = {};

  for (const market of allMarkets) {
    const base = market.base;

    if (!base) continue;

    if (!coins[base]) {
      coins[base] = {
        coin: base,
        exchanges: [],
        contracts: []
      };
    }

    if (!coins[base].exchanges.includes(market.exchange)) {
      coins[base].exchanges.push(market.exchange);
    }

    coins[base].contracts.push(market);
  }

  const result = {
    updatedAt: new Date().toISOString(),
    exchanges: exchangeIds,
    totalContracts: allMarkets.length,
    totalCoins: Object.keys(coins).length,
    coins
  };

  fs.writeFileSync(
    "markets-universe.json",
    JSON.stringify(result, null, 2),
    "utf8"
  );

  console.log("\n=================================");
  console.log("СКАНИРОВАНИЕ ЗАВЕРШЕНО");
  console.log("Всего контрактов:", result.totalContracts);
  console.log("Уникальных монет:", result.totalCoins);
  console.log("Файл: markets-universe.json");
  console.log("=================================");
}

main().catch(error => {
  console.error("Критическая ошибка:", error);
});
