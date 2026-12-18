const ccxt = require('ccxt');

const spotExchanges = {
  binance: new ccxt.binance({ enableRateLimit: true, timeout: 4500 }),
  bybit: new ccxt.bybit({ enableRateLimit: true, timeout: 4500, options: { defaultType: 'spot' } }),
  okx: new ccxt.okx({ enableRateLimit: true, timeout: 4500, options: { defaultType: 'spot' } })
};

const spotCache = new Map();
const wallTracker = new Map();
const CACHE_TTL_MS = 4000;
const MIN_PERSIST_MS = 25000;
const STALE_MS = 18000;

function normalizeSpotSymbol(rawCoin) {
  const clean = String(rawCoin || 'BTC')
    .toUpperCase()
    .replace(/\/USDT.*$/i, '')
    .replace(/USDT$/i, '')
    .replace(/[^A-Z0-9]/g, '');
  return clean ? (clean + '/USDT') : 'BTC/USDT';
}

function getTierThresholds(refPrice) {
  if (refPrice >= 1000) return { t1: 120000, t2: 350000, t3: 900000 };
  if (refPrice >= 10) return { t1: 40000, t2: 120000, t3: 320000 };
  return { t1: 20000, t2: 65000, t3: 180000 };
}

function classifyTier(usd, th) {
  if (usd >= th.t3) return 3;
  if (usd >= th.t2) return 2;
  if (usd >= th.t1) return 1;
  return 0;
}

async function fetchSpotAggregatedBook(rawCoin) {
  const symbol = normalizeSpotSymbol(rawCoin);
  const now = Date.now();
  const cached = spotCache.get(symbol);
  if (cached && (now - cached.ts) < CACHE_TTL_MS) return cached.data;

  const tasks = Object.entries(spotExchanges).map(async ([name, ex]) => {
    try {
      const ob = await ex.fetchOrderBook(symbol, 100);
      return { name, bids: ob.bids || [], asks: ob.asks || [] };
    } catch (e) {
      return null;
    }
  });

  const results = await Promise.allSettled(tasks);
  const bids = [];
  const asks = [];
  let activeSpotCount = 0;

  for (const r of results) {
    if (r.status === 'fulfilled' && r.value) {
      activeSpotCount++;
      for (const [p, q] of r.value.bids) {
        if (p > 0 && q > 0) bids.push({ price: p, usd: p * q, ex: r.value.name });
      }
      for (const [p, q] of r.value.asks) {
        if (p > 0 && q > 0) asks.push({ price: p, usd: p * q, ex: r.value.name });
      }
    }
  }

  const data = { symbol, activeSpotCount, bids, asks };
  spotCache.set(symbol, { ts: now, data });
  return data;
}

function extractPersistentSpotWalls(spotBook, midPrice) {
  const now = Date.now();
  const sym = (spotBook && spotBook.symbol) ? spotBook.symbol : 'GLOBAL';
  const refPrice = Number(midPrice) || 1;
  const th = getTierThresholds(refPrice);
  const step = refPrice * 0.0012 || 0.0001;
  const buckets = new Map();

  const addOrders = (list, side) => {
    for (const o of list) {
      const bIdx = Math.round(o.price / step);
      const key = sym + '_' + side + '_' + bIdx;
      const cur = buckets.get(key) || { side, priceSum: 0, usd: 0, count: 0 };
      cur.priceSum += o.price * o.usd;
      cur.usd += o.usd;
      cur.count++;
      buckets.set(key, cur);
    }
  };

  if (spotBook && spotBook.activeSpotCount > 0) {
    addOrders(spotBook.bids || [], 'BUY');
    addOrders(spotBook.asks || [], 'SELL');
  }

  for (const [k, b] of buckets.entries()) {
    if (b.usd < th.t1) continue;
    const avgPrice = b.priceSum / b.usd;
    const prev = wallTracker.get(k);
    if (prev) {
      prev.lastSeen = now;
      prev.hits += 1;
      prev.usd = Math.round(b.usd);
      prev.price = avgPrice;
    } else {
      wallTracker.set(k, {
        symbol: sym,
        side: b.side,
        price: avgPrice,
        usd: Math.round(b.usd),
        firstSeen: now,
        lastSeen: now,
        hits: 1
      });
    }
  }

  const liveWalls = [];
  for (const [k, w] of wallTracker.entries()) {
    if (now - w.lastSeen > STALE_MS) {
      wallTracker.delete(k);
      continue;
    }
    if (w.symbol !== sym) continue;
    const aliveMs = now - w.firstSeen;
    if (aliveMs < MIN_PERSIST_MS && w.hits < 3) continue;
    const tier = classifyTier(w.usd, th);
    if (tier === 0) continue;
    liveWalls.push({
      side: w.side,
      price: Number(w.price.toFixed(refPrice < 1 ? 5 : 2)),
      usd: w.usd,
      tier,
      aliveSec: Math.round(aliveMs / 1000)
    });
  }

  return liveWalls.sort((a, b) => b.usd - a.usd);
}

function enrichZonesWithSpotAndLiq(zones, liqPools, spotBook, midPrice) {
  if (!Array.isArray(zones)) return [];
  const pools = Array.isArray(liqPools) ? liqPools : [];
  const refPrice = Number(midPrice) || 1;
  const th = getTierThresholds(refPrice);
  const liveWalls = extractPersistentSpotWalls(spotBook, refPrice);

  return zones.map(z => {
    const zLow = Math.min(Number(z.bottom), Number(z.top));
    const zHigh = Math.max(Number(z.bottom), Number(z.top));
    const zSpan = Math.max(zHigh - zLow, refPrice * 0.004);
    const searchLow = zLow - zSpan * 0.6;
    const searchHigh = zHigh + zSpan * 0.6;

    const matchedLiq = pools.filter(lp => {
      const p = Number(lp.price);
      return p >= searchLow && p <= searchHigh;
    });

    const sideFilter = z.side === 'DEMAND' ? 'BUY' : 'SELL';
    const matchedWalls = liveWalls.filter(w => w.side === sideFilter && w.price >= searchLow && w.price <= searchHigh);
    const totalWallUsd = matchedWalls.reduce((acc, w) => acc + w.usd, 0);
    const tier = classifyTier(totalWallUsd, th);
    const hasStrongSpot = tier >= 1;
    const isSpotLiqCombo = hasStrongSpot && matchedLiq.length > 0;

    let label = (z.label || 'Smart Zone').replace(/^⚠️ СПОТ СНЯТ[^|]*\|\s*/g, '').replace(/^💎 SPOT[^|]*\|\s*/g, '');
    if (hasStrongSpot) {
      const kVal = Math.round(totalWallUsd / 1000);
      const dirWord = sideFilter === 'BUY' ? 'SPOT BUY' : 'SPOT SELL';
      const badge = '💎 ' + dirWord + ' $' + kVal + 'k (T' + tier + ')' + (isSpotLiqCombo ? ' + LIQ' : '');
      label = badge + ' | ' + label;
    }

    return Object.assign({}, z, {
      spotUsd: totalWallUsd,
      spotTier: tier,
      hasStrongSpot,
      hasLiqMatch: matchedLiq.length > 0,
      isSpotLiqCombo,
      isSpotRemoved: false,
      label
    });
  });
}

module.exports = {
  fetchSpotAggregatedBook,
  extractPersistentSpotWalls,
  enrichZonesWithSpotAndLiq,
  getTierThresholds,
  classifyTier
};
