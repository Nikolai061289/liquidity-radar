const fs = require("fs");

const perTfCode = `function buildDeepMtfZones(c4h, c1d, price, local, tfMode = "15m") {
  c4h = Array.isArray(c4h) ? c4h : [];
  c1d = Array.isArray(c1d) ? c1d : [];
  local = Array.isArray(local) ? local : [];
  if (!price) return [];

  const tf = String(tfMode || "15m").toLowerCase();
  const is1D = tf === "1d";
  const is4H = tf === "4h";
  const is1H = tf === "1h";
  const is15m = tf === "15m";
  const is5m = tf === "5m";

  const minGapPct = is1D ? 0.08 : (is4H ? 0.055 : (is1H ? 0.035 : (is15m ? 0.022 : 0.012)));
  const raw = [];

  function scanTimeframe(candles, labelTf, tfBonus) {
    if (candles.length < 10) return;
    const avgVol = candles.reduce((s, c) => s + (Number(c.volume) || 0), 0) / candles.length;

    for (let i = 5; i < candles.length - 3; i++) {
      const h = Number(candles[i].high), l = Number(candles[i].low);
      const v = Number(candles[i].volume) || avgVol;
      const vr = avgVol > 0 ? Math.min(3.0, v / avgVol) : 1;

      const isSH = h >= candles[i - 1].high && h >= candles[i - 2].high && h > candles[i + 1].high && h > candles[i + 2].high;
      const isDeepH = isSH && h >= candles[i - 3].high && h >= candles[i - 4].high && h >= candles[i - 5].high;

      const isSL = l <= candles[i - 1].low && l <= candles[i - 2].low && l < candles[i + 1].low && l < candles[i + 2].low;
      const isDeepL = isSL && l <= candles[i - 3].low && l <= candles[i - 4].low && l <= candles[i - 5].low;

      if (isSH && Math.abs(h - price) / price > 0.004) {
        const touched = candles.slice(i + 1).some(x => Number(x.high) > h * 1.002);
        const side = h > price ? "SUPPLY" : "DEMAND";
        let str = 55 + vr * 14 + tfBonus + (isDeepH ? 18 : 0) + (!touched ? 14 : 0);
        raw.push({ price: h, side, tag: isDeepH ? (labelTf + " BASE") : (labelTf + " SWING"), strength: Math.min(100, Math.round(str)), spot: false });
      }
      if (isSL && Math.abs(l - price) / price > 0.004) {
        const touched = candles.slice(i + 1).some(x => Number(x.low) < l * 0.998);
        const side = l < price ? "DEMAND" : "SUPPLY";
        let str = 55 + vr * 14 + tfBonus + (isDeepL ? 18 : 0) + (!touched ? 14 : 0);
        raw.push({ price: l, side, tag: isDeepL ? (labelTf + " BASE") : (labelTf + " SWING"), strength: Math.min(100, Math.round(str)), spot: false });
      }
    }

    for (let i = 1; i < candles.length - 1; i++) {
      const prev = candles[i - 1], next = candles[i + 1];
      if (Number(next.low) > Number(prev.high) * 1.002) {
        const mid = (Number(next.low) + Number(prev.high)) / 2;
        const filled = candles.slice(i + 2).some(x => Number(x.close) < Number(prev.high));
        if (!filled && Math.abs(mid - price) / price > 0.004) {
          raw.push({ price: mid, side: mid < price ? "DEMAND" : "SUPPLY", tag: labelTf + " FVG", strength: Math.min(100, 72 + tfBonus), spot: false });
        }
      }
      if (Number(next.high) < Number(prev.low) * 0.998) {
        const mid = (Number(prev.low) + Number(next.high)) / 2;
        const filled = candles.slice(i + 2).some(x => Number(x.close) > Number(prev.low));
        if (!filled && Math.abs(mid - price) / price > 0.004) {
          raw.push({ price: mid, side: mid > price ? "SUPPLY" : "DEMAND", tag: labelTf + " FVG", strength: Math.min(100, 72 + tfBonus), spot: false });
        }
      }
    }

    let minP = Infinity, maxP = -Infinity;
    candles.forEach(c => {
      if (Number(c.low) < minP) minP = Number(c.low);
      if (Number(c.high) > maxP) maxP = Number(c.high);
    });
    if (maxP > minP) {
      const bins = 200, step = (maxP - minP) / bins, vols = new Array(bins).fill(0);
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
          if (r >= 0.48) {
            const p = minP + (idx + 0.5) * step;
            if (Math.abs(p - price) / price >= 0.004) {
              raw.push({ price: p, side: p > price ? "SUPPLY" : "DEMAND", tag: r >= 0.74 ? (labelTf + " POC") : (labelTf + " VOL"), strength: Math.min(100, Math.round(r * 78 + tfBonus)), spot: false });
            }
          }
        });
      }
    }
  }

  if (is1D) {
    scanTimeframe(c1d, "1D", 20);
  } else if (is4H) {
    scanTimeframe(c4h, "4H", 16);
  } else if (is1H) {
    scanTimeframe(c4h, "4H", 15);
    local.forEach(z => {
      if (z.hasStrongSpot || z.isSpotLiqCombo) {
        raw.push({ price: (Number(z.top) + Number(z.bottom)) / 2, side: z.side, tag: z.isSpotLiqCombo ? "SPOT+LIQ" : "SPOT WALL", strength: 95, spot: true });
      }
    });
  } else if (is15m) {
    scanTimeframe(c4h, "4H", 14);
    for (let i = raw.length - 1; i >= 0; i--) {
      if (Math.abs(raw[i].price - price) / price > 0.15) raw.splice(i, 1);
    }
    local.forEach(z => {
      if (z.hasStrongSpot || z.isSpotLiqCombo) {
        raw.push({ price: (Number(z.top) + Number(z.bottom)) / 2, side: z.side, tag: z.isSpotLiqCombo ? "SPOT+LIQ" : "SPOT WALL", strength: 96, spot: true });
      }
    });
  } else {
    local.forEach(z => {
      if (z.hasStrongSpot || z.isSpotLiqCombo) {
        raw.push({ price: (Number(z.top) + Number(z.bottom)) / 2, side: z.side, tag: z.isSpotLiqCombo ? "SPOT+LIQ" : "SPOT WALL", strength: 96, spot: true });
      }
    });
  }

  raw.sort((a, b) => a.price - b.price);
  const merged = [];
  for (const it of raw) {
    const pr = merged[merged.length - 1];
    if (pr && pr.side === it.side && Math.abs(it.price - pr.price) / pr.price < (is5m ? 0.008 : 0.02)) {
      pr.strength = Math.min(100, Math.max(pr.strength, it.strength) + 10);
      if (it.spot) pr.spot = true;
      if (!pr.tags.includes(it.tag)) pr.tags.push(it.tag);
      if (it.strength > pr.best) { pr.price = it.price; pr.best = it.strength; }
    } else {
      merged.push({ price: it.price, side: it.side, strength: it.strength, best: it.strength, tags: [it.tag], spot: it.spot });
    }
  }

  const byStrength = [...merged].filter(z => z.strength >= 80).sort((a, b) => b.strength - a.strength);
  const spaced = [];
  for (const cand of byStrength) {
    if (!spaced.some(kept => Math.abs(cand.price - kept.price) / kept.price < minGapPct)) spaced.push(cand);
  }

  const maxPerSide = (is1D || is4H) ? 5 : 4;
  const digits = price < 0.1 ? 5 : price < 1 ? 4 : price < 50 ? 2 : 1;
  const fmt = z => {
    const p = Number(z.price.toFixed(digits));
    const half = p * (is1D ? 0.007 : (is4H ? 0.0045 : (is1H ? 0.003 : 0.0018)));
    const s = Math.max(80, Math.min(100, z.strength));
    const topTag = z.tags.slice(0, 2).join("+") || "STRONG";
    return {
      side: z.side,
      top: Number((p + half).toFixed(digits)),
      bottom: Number((p - half).toFixed(digits)),
      price: p,
      strength: s,
      plus: true,
      hot: s >= 90 || z.spot,
      hasStrongSpot: z.spot,
      label: "Smart Zone + (" + topTag + ") [" + s + "%]"
    };
  };

  return [
    ...spaced.filter(z => z.side === "SUPPLY").sort((a, b) => a.price - b.price).slice(0, maxPerSide).map(fmt),
    ...spaced.filter(z => z.side === "DEMAND").sort((a, b) => b.price - a.price).slice(0, maxPerSide).map(fmt)
  ];
}

module.exports = { buildDeepMtfZones };`;
fs.writeFileSync("deep-mtf.js", perTfCode, "utf8");
console.log("[1/4] deep-mtf.js OK");
