const fs = require("fs");

// 1. Обновляем deep-mtf.js: поиск глубоких исторических баз (до 500 свечей 4H и 1D, включая уровни ~13.7) + зазор 5.5% без слипания
const deepCode = `function buildDeepMtfZones(c4h, c1d, price, local, tfMode = "15m") {
  c4h = Array.isArray(c4h) ? c4h : [];
  c1d = Array.isArray(c1d) ? c1d : [];
  local = Array.isArray(local) ? local : [];
  if (!price) return [];

  const isHTF = (tfMode === "4h" || tfMode === "1d");
  const minGapPct = isHTF ? 0.055 : 0.022;
  const raw = [];

  function scanTimeframe(candles, tf, tfBonus) {
    if (candles.length < 10) return;
    const avgVol = candles.reduce((s, c) => s + (Number(c.volume) || 0), 0) / candles.length;

    // 1. Глубокие структурные свинги и исторические минимумы/максимумы на всю глубину истории (до 500 свечей)
    for (let i = 5; i < candles.length - 3; i++) {
      const h = Number(candles[i].high);
      const l = Number(candles[i].low);
      const v = Number(candles[i].volume) || avgVol;
      const vr = avgVol > 0 ? Math.min(3.0, v / avgVol) : 1;

      const isSH = h >= candles[i - 1].high && h >= candles[i - 2].high && h > candles[i + 1].high && h > candles[i + 2].high;
      const isDeepH = isSH && h >= candles[i - 3].high && h >= candles[i - 4].high && h >= candles[i - 5].high;

      const isSL = l <= candles[i - 1].low && l <= candles[i - 2].low && l < candles[i + 1].low && l < candles[i + 2].low;
      const isDeepL = isSL && l <= candles[i - 3].low && l <= candles[i - 4].low && l <= candles[i - 5].low;

      if (isSH && Math.abs(h - price) / price > 0.005) {
        const touched = candles.slice(i + 1).some(x => Number(x.high) > h * 1.002);
        const side = h > price ? "SUPPLY" : "DEMAND";
        let str = 54 + vr * 14 + tfBonus + (isDeepH ? 18 : 0) + (!touched ? 14 : 0);
        raw.push({ price: h, side, tag: isDeepH ? (tf + " DEEP-BASE") : (tf + " SWING"), strength: Math.min(100, Math.round(str)) });
      }

      if (isSL && Math.abs(l - price) / price > 0.005) {
        const touched = candles.slice(i + 1).some(x => Number(x.low) < l * 0.998);
        const side = l < price ? "DEMAND" : "SUPPLY";
        let str = 54 + vr * 14 + tfBonus + (isDeepL ? 18 : 0) + (!touched ? 14 : 0);
        raw.push({ price: l, side, tag: isDeepL ? (tf + " DEEP-BASE") : (tf + " SWING"), strength: Math.min(100, Math.round(str)) });
      }
    }

    // 2. Немитигированные FVG на всю глубину истории
    for (let i = 1; i < candles.length - 1; i++) {
      const prev = candles[i - 1], next = candles[i + 1];
      if (Number(next.low) > Number(prev.high) * 1.002) {
        const mid = (Number(next.low) + Number(prev.high)) / 2;
        const filled = candles.slice(i + 2).some(x => Number(x.close) < Number(prev.high));
        if (!filled && Math.abs(mid - price) / price > 0.005) {
          raw.push({ price: mid, side: mid < price ? "DEMAND" : "SUPPLY", tag: tf + " FVG", strength: Math.min(100, 70 + tfBonus) });
        }
      }
      if (Number(next.high) < Number(prev.low) * 0.998) {
        const mid = (Number(prev.low) + Number(next.high)) / 2;
        const filled = candles.slice(i + 2).some(x => Number(x.close) > Number(prev.low));
        if (!filled && Math.abs(mid - price) / price > 0.005) {
          raw.push({ price: mid, side: mid > price ? "SUPPLY" : "DEMAND", tag: tf + " FVG", strength: Math.min(100, 70 + tfBonus) });
        }
      }
    }

    // 3. Volume Profile на всю глубину истории (160 уровней)
    let minP = Infinity, maxP = -Infinity;
    candles.forEach(c => {
      if (Number(c.low) < minP) minP = Number(c.low);
      if (Number(c.high) > maxP) maxP = Number(c.high);
    });
    if (maxP > minP) {
      const bins = 160;
      const step = (maxP - minP) / bins;
      const vols = new Array(bins).fill(0);
      candles.forEach(c => {
        const vol = Number(c.volume) || Math.abs(Number(c.close) - Number(c.open)) || 1;
        const mid = (Number(c.high) + Number(c.low)) / 2;
        const idx = Math.min(bins - 1, Math.max(0, Math.floor((mid - minP) / step)));
        vols[idx] += vol;
      });
      const maxV = Math.max(...vols);
      if (maxV > 0) {
        vols.forEach((v, idx) => {
          const r = v / maxV;
          if (r >= 0.42) {
            const p = minP + (idx + 0.5) * step;
            if (Math.abs(p - price) / price >= 0.005) {
              raw.push({
                price: p,
                side: p > price ? "SUPPLY" : "DEMAND",
                tag: r >= 0.72 ? (tf + " POC") : (tf + " VOL"),
                strength: Math.min(100, Math.round(r * 78 + tfBonus))
              });
            }
          }
        });
      }
    }
  }

  scanTimeframe(c4h, "4H", 12);
  scanTimeframe(c1d, "1D", 20);

  if (!isHTF) {
    local.forEach(z => {
      raw.push({
        price: (Number(z.top) + Number(z.bottom)) / 2,
        side: z.side,
        tag: "LOCAL",
        strength: z.hot ? 90 : (z.plus ? 80 : 50)
      });
    });
  }

  // Кластеризация в радиусе 2.2% (чтобы не плодить 4 одинаковые плашки рядом)
  raw.sort((a, b) => a.price - b.price);
  const merged = [];
  for (const it of raw) {
    const pr = merged[merged.length - 1];
    if (pr && pr.side === it.side && Math.abs(it.price - pr.price) / pr.price < 0.022) {
      pr.strength = Math.min(100, Math.max(pr.strength, it.strength) + 10);
      if (!pr.tags.includes(it.tag)) pr.tags.push(it.tag);
      if (it.strength > pr.best) {
        pr.price = it.price;
        pr.best = it.strength;
      }
    } else {
      merged.push({ price: it.price, side: it.side, strength: it.strength, best: it.strength, tags: [it.tag] });
    }
  }

  // Отбор сильных зон >= 80% с обязательным расстоянием >= 5.5% друг от друга
  const byStrength = [...merged].filter(z => z.strength >= 80).sort((a, b) => b.strength - a.strength);
  const spaced = [];
  for (const cand of byStrength) {
    const tooClose = spaced.some(kept => Math.abs(cand.price - kept.price) / kept.price < minGapPct);
    if (!tooClose) spaced.push(cand);
  }

  const maxPerSide = isHTF ? 10 : 6;
  const digits = price < 0.1 ? 5 : price < 1 ? 4 : price < 50 ? 2 : 1;
  const fmt = z => {
    const p = Number(z.price.toFixed(digits));
    const half = p * (isHTF ? 0.005 : 0.0025);
    const s = Math.max(80, Math.min(100, z.strength));
    const topTag = z.tags[0] || "STRONG";
    return {
      side: z.side,
      top: Number((p + half).toFixed(digits)),
      bottom: Number((p - half).toFixed(digits)),
      price: p,
      strength: s,
      plus: true,
      hot: s >= 90,
      label: "Smart Zone + (" + topTag + ") [" + s + "%]"
    };
  };

  return [
    ...spaced.filter(z => z.side === "SUPPLY").sort((a, b) => a.price - b.price).slice(0, maxPerSide).map(fmt),
    ...spaced.filter(z => z.side === "DEMAND").sort((a, b) => b.price - a.price).slice(0, maxPerSide).map(fmt)
  ];
}

module.exports = { buildDeepMtfZones };`;

fs.writeFileSync("deep-mtf.js", deepCode, "utf8");
console.log("[1/2] deep-mtf.js: подключен глубокий поиск баз на всю историю + разнесены дубли в центре");

// 2. В server.js увеличиваем запрашиваемую глубину свечей до 500 и сбрасываем старый кеш при запуске
let srv = fs.readFileSync("server.js", "utf8");
srv = srv.replace(/engine\.getCandles\(coin,\s*timeframe,\s*120\)/g, "engine.getCandles(coin, timeframe, 500)");
srv = srv.replace(/engine\.getCandles\(coin,\s*"4h",\s*180\)/g, 'engine.getCandles(coin, "4h", 500)');
srv = srv.replace(/engine\.getCandles\(coin,\s*"1d",\s*180\)/g, 'engine.getCandles(coin, "1d", 500)');
fs.writeFileSync("server.js", srv, "utf8");
console.log("[2/2] server.js: глубина истории увеличена до 500 свечей");
