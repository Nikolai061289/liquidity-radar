module.exports = {
  INITIAL_BALANCE: 100, // Стартовый депозит USDT
  RISK_PER_TRADE: 0.01, // Риск 1% от текущего баланса
  MAX_LEVERAGE: 10, // Макс плечо
  FEE_RATE: 0.0005, // Комиссия 0.05% с каждой стороны
  MAX_OPEN_TRADES: 5, // Макс открытых сделок
  STOP_BUFFER_PCT: 0.0015, // Буфер стопа 0.15%
  TP_R_MULTIPLIER: 2.0, // Тейк 2R
  MAX_TRADE_HOURS: 72, // Автозакрытие через 72ч
  DAILY_REPORT_HOUR_CHISINAU: 9, // Отчёт в 09:00 Кишинёв
  CSV_FILE: "journal.csv",
  JSON_FILE: "journal.json"
};
