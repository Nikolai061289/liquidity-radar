const fs = require('fs'), path = require('path');
if (!fs.existsSync('_backup_neon')) fs.mkdirSync('_backup_neon');
if (fs.existsSync('_backup_v35_mtf/server.js')) fs.copyFileSync('_backup_v35_mtf/server.js', 'server.js');
else fs.copyFileSync('server.js', '_backup_neon/server.js');
if (fs.existsSync('_backup_v35_mtf/public/index.html')) fs.copyFileSync('_backup_v35_mtf/public/index.html', 'public/index.html');
else fs.copyFileSync('public/index.html', '_backup_neon/index.html');

const mtfCode = `function buildDeepMtfZones(c4h, c1d, price, local) {
  c4h = c4h || []; c1d = c1d || []; local = local || [];
  if (!price) return local;
  const raw = [];
  function scan(candles, tf, bonus) {
    if (!Array.isArray(candles) || candles.length < 15) return;
    const avgV = candles.reduce((s, c) => s + (Number(c.volume) || 0), 0) / candles.length;
    for (let i = 2; i < candles.length - 2; i++) {
      const h = Number(candles[i].high), l = Number(candles[i].low), v = Number(candles[i].volume) || avgV;
      const vr = avgV > 0 ? Math.min(2.5, v / avgV) : 1;
      if (h >= candles[i-1].high && h >= candles[i-2].high && h > candles[i+1].high && h > candles[i+2].high && h > price * 1.003) {
        if (!candles.slice(i + 1).some(x => Number(x.high) > h * 1.001)) {
          raw.push({price: h, side: 'SUPPLY', tag: tf + ' SWING', strength: Math.min(100, Math.round(30 + vr * 22 + bonus))});
        }
      }
      if (l <= candles[i-1].low && l <= candles[i-2].low && l < candles[i+1].low && l < candles[i+2].low && l < price * 0.997) {
        if (!candles.slice(i + 1).some(x => Number(x.low) < l * 0.999)) {
          raw.push({price: l, side: 'DEMAND', tag: tf + ' SWING', strength: Math.min(100, Math.round(30 + vr * 22 + bonus))});
        }
      }
    }
    let minP = Infinity, maxP = -Infinity;
    candles.forEach(c => { if (Number(c.low) < minP) minP = Number(c.low); if (Number(c.high) > maxP) maxP = Number(c.high); });
    if (maxP > minP) {
      const bins = 48, step = (maxP - minP) / bins, vols = new Array(bins).fill(0);
      candles.forEach(c => {
        const vol = Number(c.volume) || Math.abs(Number(c.close) - Number(c.open)) || 1;
        const idx = Math.min(bins - 1, Math.max(0, Math.floor(((Number(c.high) + Number(c.low)) / 2 - minP) / step)));
        vols[idx] += vol;
      });
      const maxV = Math.max(...vols);
      if (maxV > 0) {
        vols.forEach((v, idx) => {
          const r = v / maxV;
          if (r >= 0.42) {
            const p = minP + (idx + 0.5) * step;
            if (Math.abs(p - price) / price >= 0.003) {
              raw.push({price: p, side: p > price ? 'SUPPLY' : 'DEMAND', tag: tf + (r >= 0.80 ? ' POC' : ' VOL'), strength: Math.min(100, Math.round(r * 80 + bonus))});
            }
          }
        });
      }
    }
  }
  scan(c4h, '4H', 8); scan(c1d, '1D', 18);
  local.forEach(z => raw.push({price: (Number(z.top) + Number(z.bottom)) / 2, side: z.side, tag: z.label || 'Smart Zone', strength: z.hot ? 92 : (z.plus ? 76 : 52)}));
  raw.sort((a, b) => a.price - b.price);
  const cl = [];
  for (const it of raw) {
    const pr = cl[cl.length - 1];
    if (pr && pr.side === it.side && Math.abs(it.price - pr.price) / pr.price < 0.0045) {
      pr.strength = Math.min(100, Math.max(pr.strength, it.strength) + 14);
      if (!pr.tags.includes(it.tag)) pr.tags.push(it.tag);
      if (it.strength > pr.best) { pr.price = it.price; pr.best = it.strength; }
    } else {
      cl.push({price: it.price, side: it.side, strength: it.strength, best: it.strength, tags: [it.tag]});
    }
  }
  const fmt = z => {
    const p = Number(z.price.toFixed(price < 1 ? 6 : (price < 50 ? 3 : 2)));
    const half = p * 0.0005;
    const s = Math.max(15, Math.min(100, z.strength));
    const tags = z.tags.filter(t => !t.startsWith('Smart Zone')).slice(0, 2);
    const label = (s >= 75 ? 'Smart Zone +' : 'Smart Zone') + (tags.length ? ' (' + tags.join(' + ') + ')' : '') + ' [' + s + '%]';
    return {side: z.side, top: Number((p + half).toFixed(6)), bottom: Number((p - half).toFixed(6)), price: p, strength: s, plus: s >= 70, hot: s >= 85, label: label};
  };
  return [...cl.filter(z => z.side === 'SUPPLY').sort((a, b) => a.price - b.price).slice(0, 9).map(fmt), ...cl.filter(z => z.side === 'DEMAND').sort((a, b) => b.price - a.price).slice(0, 9).map(fmt)];
}
module.exports = {buildDeepMtfZones};`;
fs.writeFileSync('deep-mtf.js', mtfCode, 'utf8');

let srv = fs.readFileSync('server.js', 'utf8');
srv = 'const mtfDeep = require("./deep-mtf");\n' + srv.replace('data.smartZones = liqZones.detectSmartZones(data.candles, engine.results, data.pivots, z.volumeNodes);', 'const localSmart = liqZones.detectSmartZones(data.candles, engine.results, data.pivots, z.volumeNodes); const [mtf4h, mtf1d] = await Promise.all([engine.getCandles(coin, "4h", 200).catch(() => ({candles: []})), engine.getCandles(coin, "1d", 200).catch(() => ({candles: []}))]); const curPrice = Number(data.candles[data.candles.length - 1]?.close || 0); data.smartZones = mtfDeep.buildDeepMtfZones(mtf4h.candles, mtf1d.candles, curPrice, localSmart);');
fs.writeFileSync('server.js', srv, 'utf8');

let html = fs.readFileSync('public/index.html', 'utf8');
const uiPatch = `\n<script id="neon-zone-styler">
(function() {
  function styleZones() {
    document.querySelectorAll('div, span').forEach(el => {
      const txt = el.textContent || '';
      if (txt.includes('Smart Zone') && txt.length < 60) {
        const m = txt.match(/\\[(\\d+)%/]);
        const str = m ? Number(m[1]) : (txt.includes('+') ? 80 : 50);
        const ratio = Math.max(0, Math.min(1, (str - 20) / 80));
        const box = el.parentElement && el.parentElement.getBoundingClientRect().width > 150 ? el.parentElement : el;
        const cs = window.getComputedStyle(box);
        const isRed = (cs.backgroundColor + cs.borderColor).match(/255|239|244|220|180/);
        box.style.height = '4px';
        box.style.maxHeight = '4px';
        box.style.minHeight = '4px';
        if (isRed) {
          const g = Math.round(160 * (1 - ratio)), b = Math.round(185 * (1 - ratio));
          box.style.backgroundColor = 'rgba(255,' + g + ',' + b + ',' + (0.35 + ratio * 0.55).toFixed(2) + ')';
          box.style.borderColor = 'rgb(255,' + g + ',' + b + ')';
          box.style.boxShadow = str >= 65 ? '0 0 ' + Math.round(6 + ratio * 12) + 'px rgba(255,23,68,0.9)' : 'none';
        } else {
          const r = Math.round(130 * (1 - ratio)), b = Math.round(175 * (1 - ratio * 0.6));
          box.style.backgroundColor = 'rgba(' + r + ',245,' + b + ',' + (0.35 + ratio * 0.55).toFixed(2) + ')';
          box.style.borderColor = 'rgb(' + r + ',255,' + b + ')';
          box.style.boxShadow = str >= 65 ? '0 0 ' + Math.round(6 + ratio * 12) + 'px rgba(0,230,118,0.9)' : 'none';
        }
      }
    });
  }
  setInterval(styleZones, 300);
})();
</script>`;
html = html.replace('</body>', uiPatch + '\n</body>');
fs.writeFileSync('0ublic/index.html', html, 'utf8');
constole.log('GOTOVO!! 4H+1D dalniye urovni podklyucheny i neon podstevka aktivirovana.');