function buildDeepMtfZones(c4h, c1d, price, local) {
  c4h = Array.isArray(c4h) ? c4h : [];
  c1d = Array.isArray(c1d) ? c1d : [];
  local = Array.isArray(local) ? local : [];
  if (!price) return local;

  const raw = [];

  function scanTimeframe(candles, tf, tfBonus) {
    if (candles.length < 10) return;
    const avgVol = candles.reduce((s, c) => s + (Number(c.volume) || 0), 0) / candles.length;

    // 1. Все исторические Swing High / Swing Low (не удаляем протестированные, а учитываем их статус)
    for (let i = 2; i < candles.length - 2; i++) {
      const h = Number(candles[i].high);
      const l = Number(candles[i].low);
      const v = Number(candles[i].volume) || avgVol;
      const vr = avgVol > 0 ? Math.min(2.5, v / avgVol) : 1;

      const isSH = h >= candles[i - 1].high && h >= candles[i - 2].high && h > candles[i + 1].high && h > candles[i + 2].high;
      const isSL = l <= candles[i - 1].low && l <= candles[i - 2].low && l < candles[i + 1].low && l < candles[i + 2].low;

      if (isSH && Math.abs(h - price) / price > 0.002) {
        const after = candles.slice(i + 1);
        const broken = after.some(x => Number(x.close) > h * 1.003);
        const touched = after.some(x => Number(x.high) > h * 1.0005);
        const side = h > price ? "SUPPLY" : "DEMAND";
        const isEq = raw.some(r => r.side === side && Math.abs(r.price - h) / h < 0.004);

        let baseStr = 36 + vr * 18 + tfBonus;
        if (!touched) baseStr += 14;       // Чистый неснятый пул ликвидности
        else if (broken) baseStr -= 8;     // Зеркальный исторический уровень

        const tag = isEq ? (tf + " LIQ") : (!touched ? (tf + " SWING") : (tf + " HIST"));
        raw.push({ price: h, side, tag, strength: Math.min(100, Math.round(baseStr)) });
      }

      if (isSL && Math.abs(l - price) / price > 0.002) {
        const after = candles.slice(i + 1);
        const broken = after.some(x => Number(x.close) < l * 0.997);
        const touched = after.some(x => Number(x.low) < l * 0.9995);
        const side = l < price ? "DEMAND" : "SUPPLY";
        const isEq = raw.some(r => r.side === side && Math.abs(r.price - l) / l < 0.004);

        let baseStr = 36 + vr * 18 + tfBonus;
        if (!touched) baseStr += 14;
        else if (broken) baseStr -= 8;

        const tag = isEq ? (tf + " LIQ") : (!touched ? (tf + " SWING") : (tf + " HIST"));
        raw.push({ price: l, side, tag, strength: Math.min(100, Math.round(baseStr)) });
      }
    }

    // 2. Исторические зоны дисбаланса (FVG) на 4H и 1D на любом расстоянии
    for (let i = 1; i < candles.length - 1; i++) {
      const prev = candles[i - 1];
      const next = candles[i + 1];
      // Бычий FVG
      if (Number(next.low) > Number(prev.high) * 1.002) {
        const mid = (Number(next.low) + Number(prev.high)) / 2;
        const filled = candles.slice(i + 2).some(x => Number(x.low) <= Number(prev.high));
        if (!filled && Math.abs(mid - price) / price > 0.002) {
          raw.push({
            price: mid,
            side: mid < price ? "DEMAND" : "SUPPLY",
            tag: tf + " FVG",
            strength: Math.min(100, Math.round(54 + tfBonus))
          });
        }
      }
      // Медвежий FVG
      if (Number(next.high) < Number(prev.low) * 0.998) {
        const mid = (Number(prev.low) + Number(next.high)) / 2;
        const filled = candles.slice(i + 2).some(x => Number(x.high) >= Number(prev.low));
        if (!filled && Math.abs(mid - price) / price > 0.002) {
          raw.push({
            price: mid,
            side: mid > price ? "SUPPLY" : "DEMAND",
            tag: tf + " FVG",
            strength: Math.min(100, Math.round(54 + tfBonus))
          });
        }
      }
    }

    // 3. Многоуровневый Volume Profile (120 корзин по всей истории + последние 80 свечей)
    const windows = [candles, candles.slice(-80)];
    windows.forEach((win, wIdx) => {
      if (win.length < 10) return;
      let minP = Infinity, maxP = -Infinity;
      win.forEach(c => {
        if (Number(c.low) < minP) minP = Number(c.low);
        if (Number(c.high) > maxP) maxP = Number(c.high);
      });
      if (maxP <= minP) return;

      const bins = 120;
      const step = (maxP - minP) / bins;
      const vols = new Array(bins).fill(0);
      win.forEach(c => {
        const vol = Number(c.volume) || Math.abs(Number(c.close) - Number(c.open)) || 1;
        const mid = (Number(c.high) + Number(c.low)) / 2;
        const idx = Math.min(bins - 1, Math.max(0, Math.floor((mid - minP) / step)));
        vols[idx] += vol;
      });
      const maxV = Math.max(...vols);
      if (maxV <= 0) return;

      vols.forEach((v, idx) => {
        const r = v / maxV;
        if (r >= 0.35) {
          const p = minP + (idx + 0.5) * step;
          if (Math.abs(p - price) / price >= 0.0025) {
            const side = p > price ? "SUPPLY" : "DEMAND";
            const isPoc = r >= 0.78;
            const str = Math.min(100, Math.round(r * 76 + tfBonus - (wIdx * 5)));
            raw.push({
              price: p,
              side,
              tag: tf + (isPoc ? " POC" : " VOL"),
              strength: str
            });
          }
        }
      });
    });
  }

  scanTimeframe(c4h, "4H", 8);
  scanTimeframe(c1d, "1D", 16);

  local.forEach(z => {
    raw.push({
      price: (Number(z.top) + Number(z.bottom)) / 2,
      side: z.side,
      tag: z.label || "Smart Zone",
      strength: z.hot ? 92 : (z.plus ? 76 : 55)
    });
  });

  // Кластеризация близких уровней (шаг 0.65%)
  raw.sort((a, b) => a.price - b.price);
  const cl = [];
  for (const it of raw) {
    const pr = cl[cl.length - 1];
    if (pr && pr.side === it.side && Math.abs(it.price - pr.price) / pr.price < 0.0065) {
      pr.strength = Math.min(100, Math.max(pr.strength, it.strength) + 12);
      if (!pr.tags.includes(it.tag)) pr.tags.push(it.tag);
      if (it.strength > pr.best) {
        pr.price = it.price;
        pr.best = it.strength;
      }
    } else {
      cl.push({ price: it.price, side: it.side, strength: it.strength, best: it.strength, tags: [it.tag] });
    }
  }

  const fmt = z => {
    const p = Number(z.price.toFixed(price < 1 ? 6 : (price < 50 ? 3 : 2)));
    const half = p * 0.0004;
    const s = Math.max(20, Math.min(100, z.strength));
    const tags = z.tags.filter(t => !t.startsWith("Smart Zone")).slice(0, 2);
    const label = (s >= 75 ? "Smart Zone +" : "Smart Zone") + (tags.length ? " (" + tags.join(" + ") + ")" : "") + " [" + s + "%]";
    return {
      side: z.side,
      top: Number((p + half).toFixed(6)),
      bottom: Number((p - half).toFixed(6)),
      price: p,
      strength: s,
      plus: s >= 72,
      hot: s >= 85,
      label
    };
  };

  return [
    ...cl.filter(z => z.side === "SUPPLY").sort((a, b) => a.price - b.price).slice(0, 25).map(fmt),
    ...cl.filter(z => z.side === "DEMAND").sort((a, b) => b.price - a.price).slice(0, 25).map(fmt)
  ];
}

module.exports = { buildDeepMtfZones };
