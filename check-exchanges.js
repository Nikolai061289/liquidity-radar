
const ccxt = require("ccxt");

const exchanges = [
  { id: "binanceusdm", name: "Binance Futures" },
  { id: "bybit", name: "Bybit Futures" },
  { id: "okx", name: "OKX Futures" },
  { id: "bitget", name: "Bitget Futures" },
  { id: "gateio", name: "Gate.io Futures" },
  { id: "kucoinfutures", name: "KuCoin Futures" },
  { id: "mexc", name: "MEXC Futures" },
  { id: "krakenfutures", name: "Kraken Futures" },
  { id: "deribit", name: "Deribit Futures" },
  { id: "hyperliquid", name: "Hyperliquid" }
];

async function checkExchange(item) {
  try {
    const Exchange = ccxt[item.id];

    if (!Exchange) {
      throw new Error("Биржа не поддерживается библиотекой");
    }

    const exchange = new Exchange({
      enableRateLimit: true,
      timeout: 20000,
      options: {
        defaultType: "swap"
      }
    });

    const markets = await exchange.loadMarkets();

    const futures = Object.values(markets).filter(m =>
      m.active !== false && (m.swap || m.future)
    );

    console.log("\n--------------------------------");
    console.log(item.name);
    console.log("СТАТУС: ПОДКЛЮЧЕНА");
    console.log("Фьючерсных инструментов:", futures.length);
    console.log(
      "Примеры:",
      futures.slice(0, 5).map(m => m.symbol).join(", ")
    );

  } catch (error) {
    console.log("\n--------------------------------");
    console.log(item.name);
    console.log("СТАТУС: ОШИБКА");
    console.log(error.message);
  }
}

async function main() {
  console.log("LIQUIDITY RADAR PRO 3.0");
  console.log("Проверка 10 фьючерсных бирж...\n");

  for (const exchange of exchanges) {
    await checkExchange(exchange);
  }

  console.log("\nПроверка завершена.");
}

main();
