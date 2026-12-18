
function calcDeepHistoricalLevels(candles4h = [], candles1d = [], currentPrice = 0) {
  const levels = [];
  if (!currentPrice || (!candles4h.length && !candles1d.length)) return levels;

  const extractFromTF = (candles, tfLabel, weightMult) => {
    if (!Array.isArray(candles) || candles.length < 10) return;

    // 1. Swing High / Swing Low (фракталы 5 свечей на 4H и 1D)
    for (let i = 2; i < candles.length - 2; i++) {
      const c = candles[i];
      const h = Number(c.high), l = Number(c.low);
      const isSwingHigh = h > candles[i-1].high && h > candles[i-2].high && h > candles[i+1].high && h > candles[i+2].high;
      const isSwingLow  = l < candles[i-1].low  && l < candles[i-2].low  && l < candles[i+1].low  && l < candles[i+2].low;

      if (isSwingHigh && h > currentPrice * 1.002) {
        levels.push({
          price: h,
          side: "SUPPLY",
          type: "SWING_HIGH",
          tf: tfLabel,
          strength: Math.min(100, Math.round(55 * weightMult)),
          label: tfLabel + " SWING HIGH"
        });
      }
      if (isSwingLow && l < currentPrice * 0.998) {
        levels.push({
          price: l,
          side: "DEMAND",
          type: "SWING_LOW",
          tf: tfLabel,
          strength: Math.min(100, Math.round(55 * weightMult)),
          label: tfLabel + " SWING LOW"
        });
      }
    }

    // 2. Полки объема (Volume Profile / POC) на всем диапазоне свечей
    let minP = Infinity, maxP = -Infinity;
    candles.forEach(c => {
      if (Number(c.low) < minP) minP = Number(c.low);
      if (Number(c.high) > maxP) maxP = Number(c.high);
    });
    if (maxP > minP) {
      const bins = 40;
      const step = (maxP - minP) / bins;
      const profile = new Array(bins).fill(0);
      candles.forEach(c => {
        const vol = Number(c.volume || Math.abs(c.close - c.open) * 1000 || 1);
        const mid = (Number(c.high) + Number(c.low)) / 2;
        const idx = Math.min(bins - 1, Math.max(0, Math.floor((mid - minP) / step)));
        profile[idx] += vol;
      });
      const maxVol = Math.max(...profile);
      if (maxVol > 0) {
        profile.forEach((v, idx) => {
          const ratio = v / maxVol;
          if (ratio >= 0.45) {
            const p = Number((minP + (idx + 0.5) * step).toFixed(currentPrice < 1 ? 5 : 2));
            const side = p >= currentPrice ? "SUPPLY" : "DEMAND";
            levels.push({
              price: p,
              side,
              type: ratio >= 0.85 ? "POC" : "HVN",
              tf: tfLabel,
              strength: Math.min(100, Math.round(ratio * 95 * weightMult)),
              label: tfLabel + (ratio >= 0.85 ? " POC ПОЛКА" : " ОБЪЁМ")
            });
          }
        });
      }
    }
  };

  extractFromTF(candles4h, "4H", 0.9);
  extractFromTF(candles1d, "1D", 1.15);

  // Кластеризация близких уровней (в пределах 0.35%)
  levels.sort((a, b) => a.price - b.price);
  const merged = [];
  for (const lvl of levels) {
    const prev = merged[merged.length - 1];
    if (prev && Math.abs(lvl.price - prev.price) / prev.price < 0.0035 && prev.side === lvl.side) {
      prev.strength = Math.min(100, Math.max(prev.strength, lvl.strength) + 12);
      if (!prev.label.includes(lvl.tf)) prev.label += " + " + lvl.tf;
      if (lvl.type === "POC") prev.price = lvl.price;
    } else {
      merged.push({ ...lvl });
    }
  }
  return merged;
}

module.exports = { calcDeepHistoricalLevels };
