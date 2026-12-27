(function() {
  "use strict";
  window.__showWedges = true;
  let wedgeUpperSeries = null;
  let wedgeLowerSeries = null;
  let lastCandlesCache = [];

  // Перехватываем данные свечей из /api/candles без изменения server.js
  const origFetch = window.fetch;
  window.fetch = async function(...args) {
    const res = await origFetch.apply(this, args);
    try {
      const url = typeof args[0] === "string" ? args[0] : (args[0] && args[0].url) || "";
      if (url.includes("/api/candles")) {
        const clone = res.clone();
        clone.json().then(d => {
          if (d && Array.isArray(d.candles) && d.candles.length >= 25) {
            lastCandlesCache = d.candles;
            setTimeout(() => drawDetectedWedge(lastCandlesCache), 180);
          }
        }).catch(() => {});
      }
    } catch (e) {}
    return res;
  };

  // Алгоритм поиска сужающегося клина / треугольника на последних 45 свечах
  function detectWedge(candles) {
    const win = candles.slice(-45);
    const n = win.length;
    if (n < 20) return null;

    const highs = [];
    const lows = [];
    for (let i = 2; i < n - 1; i++) {
      const h = Number(win[i].high), l = Number(win[i].low);
      if (h >= Number(win[i-1].high) && h >= Number(win[i-2].high) && h > Number(win[i+1].high)) {
        highs.push({ idx: i, time: Number(win[i].time), price: h });
      }
      if (l <= Number(win[i-1].low) && l <= Number(win[i-2].low) && l < Number(win[i+1].low)) {
        lows.push({ idx: i, time: Number(win[i].time), price: l });
      }
    }

    if (highs.length < 2 || lows.length < 2) return null;

    let best = null;
    let bestScore = -1;

    // Перебираем пары опорных пиков и впадин для поиска сходящегося сужения
    for (let a = 0; a < highs.length - 1; a++) {
      for (let b = a + 1; b < highs.length; b++) {
        const h1 = highs[a], h2 = highs[b];
        if (h2.idx - h1.idx < 6) continue;
        const slopeH = (h2.price - h1.price) / (h2.idx - h1.idx);

        for (let c = 0; c < lows.length - 1; c++) {
          for (let d = c + 1; d < lows.length; d++) {
            const l1 = lows[c], l2 = lows[d];
            if (l2.idx - l1.idx < 6) continue;
            const slopeL = (l2.price - l1.price) / (l2.idx - l1.idx);

            const startIdx = Math.min(h1.idx, l1.idx);
            const endIdx = n - 1;
            if (endIdx - startIdx < 10) continue;

            const upStart = h1.price + slopeH * (startIdx - h1.idx);
            const loStart = l1.price + slopeL * (startIdx - l1.idx);
            const upEnd = h1.price + slopeH * (endIdx - h1.idx);
            const loEnd = l1.price + slopeL * (endIdx - l1.idx);

            const spreadStart = upStart - loStart;
            const spreadEnd = upEnd - loEnd;

            // Проверяем, что верхняя линия выше нижней и диапазон реально сужается минимум на 25%
            if (spreadStart <= 0 || spreadEnd <= spreadStart * 0.05) continue;
            if (spreadEnd > spreadStart * 0.75) continue;

            // Проверяем, чтобы свечи внутри коридора не пробивали границы массово
            let violations = 0;
            let touches = 0;
            const tol = spreadStart * 0.06;
            for (let k = startIdx; k <= endIdx; k++) {
              const uVal = h1.price + slopeH * (k - h1.idx);
              const lVal = l1.price + slopeL * (k - l1.idx);
              const ch = Number(win[k].high), cl = Number(win[k].low);
              if (ch > uVal + tol || cl < lVal - tol) violations++;
              if (Math.abs(ch - uVal) <= tol || Math.abs(cl - lVal) <= tol) touches++;
            }

            if (violations > 2 || touches < 4) continue;

            const compression = 1 - (spreadEnd / spreadStart);
            const score = touches * 10 + compression * 30 - violations * 15;
            if (score > bestScore) {
              bestScore = score;
              best = { win, startIdx, endIdx, h1, slopeH, l1, slopeL, touches };
            }
          }
        }
      }
    }

    if (!best) return null;

    const { win: w, startIdx, endIdx, h1, slopeH, l1, slopeL } = best;
    const stepTime = Number(w[n - 1].time) - Number(w[n - 2].time);
    const extBars = 3;

    const upperPts = [];
    const lowerPts = [];
    for (let k = startIdx; k <= endIdx; k++) {
      upperPts.push({ time: Number(w[k].time), value: h1.price + slopeH * (k - h1.idx) });
      lowerPts.push({ time: Number(w[k].time), value: l1.price + slopeL * (k - l1.idx) });
    }
    // Продлеваем линии на 3 свечи вперёд к точке сужения
    for (let e = 1; e <= extBars; e++) {
      const futIdx = endIdx + e;
      const futTime = Number(w[endIdx].time) + stepTime * e;
      const uF = h1.price + slopeH * (futIdx - h1.idx);
      const lF = l1.price + slopeL * (futIdx - l1.idx);
      if (uF <= lF) break;
      upperPts.push({ time: futTime, value: uF });
      lowerPts.push({ time: futTime, value: lF });
    }

    return { upperPts, lowerPts };
  }

  function ensureSeries() {
    const chartRef = window.mChart || (typeof mChart !== "undefined" ? mChart : null); if (!chartRef) return false;
    if (!wedgeUpperSeries) {
      wedgeUpperSeries = chartRef.addLineSeries({
        color: "#ffffff",
        lineWidth: 2,
        lineStyle: 0,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false
      });
    }
    if (!wedgeLowerSeries) {
      wedgeLowerSeries = chartRef.addLineSeries({
        color: "#ffffff",
        lineWidth: 2,
        lineStyle: 0,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false
      });
    }
    return true;
  }

  function drawDetectedWedge(candles) {
    if (!ensureSeries()) return;
    if (!window.__showWedges || !candles || !candles.length) {
      wedgeUpperSeries.setData([]);
      wedgeLowerSeries.setData([]);
      wedgeUpperSeries.setMarkers([]);
      return;
    }

    const res = detectWedge(candles);
    if (!res) {
      wedgeUpperSeries.setData([]);
      wedgeLowerSeries.setData([]);
      wedgeUpperSeries.setMarkers([]);
      return;
    }

    wedgeUpperSeries.setData(res.upperPts);
    wedgeLowerSeries.setData(res.lowerPts);

    const midIdx = Math.floor(res.upperPts.length / 2);
    wedgeUpperSeries.setMarkers([{
      time: res.upperPts[midIdx].time,
      position: "aboveBar",
      color: "#ffffff",
      shape: "circle",
      text: "📐 Клин"
    }]);
  }

  // Добавляем кнопку "📐 Клинья: ВКЛ/ВЫКЛ" в панель слоёв
  function injectWedgeButton() {
    if (document.getElementById("toggleWedgesBtn")) return;
    const btns = Array.from(document.querySelectorAll("button"));
    const anchor = btns.find(b => /Зоны:|Пивоты:|Ликвидации:|Рисунки:/.test(b.textContent));
    if (!anchor || !anchor.parentElement) return;

    const btn = document.createElement("button");
    btn.id = "toggleWedgesBtn";
    btn.className = anchor.className;
    btn.style.cssText = anchor.style.cssText;
    const updateBtnStyle = () => {
      btn.textContent = window.__showWedges ? "📐 Клинья: ВКЛ" : "📐 Клинья: ВЫКЛ";
      btn.style.color = window.__showWedges ? "#ffffff" : "#91a2b5";
      btn.style.borderColor = window.__showWedges ? "#ffffff" : "#35475a";
    };
    updateBtnStyle();

    btn.addEventListener("click", () => {
      window.__showWedges = !window.__showWedges;
      updateBtnStyle();
      drawDetectedWedge(lastCandlesCache);
    });

    anchor.parentElement.appendChild(btn);
  }

  setInterval(injectWedgeButton, 1000);

  // Добавляем кнопку сканера "📐 Найти клинья" рядом с кнопкой "Найти монеты в Smart Zone +"
  
  function createScannerBtn(id, text, color, endpoint, emptyMsg, rowBuilder) {
    if (document.getElementById(id)) return;
    const zoneBtn = document.getElementById("scanSmartZones");
    if (!zoneBtn || !zoneBtn.parentElement) return;

    const btn = document.createElement("button");
    btn.id = id;
    btn.className = zoneBtn.className;
    btn.style.cssText = zoneBtn.style.cssText + ";margin-left:8px;border-color:" + color + ";color:" + color + ";";
    btn.textContent = text;

    btn.addEventListener("click", async () => {
      const statusEl = document.getElementById("zoneScanStatus");
      const tbody = document.getElementById("zoneHitsBody");
      const tf = typeof curTf !== "undefined" ? curTf : "2h";
      if (statusEl) statusEl.textContent = "Сканирование (" + tf + ")... подождите 10-15 сек.";
      btn.disabled = true;
      try {
        const r = await fetch(endpoint + "?timeframe=" + encodeURIComponent(tf));
        const d = await r.json();
        const hits = d.hits || [];
        if (statusEl) statusEl.textContent = "Проверено монет: " + (d.checked || 0) + " • Найдено (" + tf + "): " + hits.length;
        if (tbody) {
          tbody.replaceChildren();
          if (!hits.length) {
            const tr = document.createElement("tr");
            const td = document.createElement("td");
            td.colSpan = 7;
            td.textContent = emptyMsg + " (" + tf + ").";
            tr.appendChild(td);
            tbody.appendChild(tr);
            return;
          }
          if (typeof playAlertSound === "function") playAlertSound(true);
          for (const h of hits) {
            tbody.appendChild(rowBuilder(h));
          }
        }
      } catch (err) {
        if (statusEl) statusEl.textContent = "Ошибка сканера: " + err.message;
      } finally {
        btn.disabled = false;
      }
    });

    zoneBtn.parentElement.appendChild(btn);
  }

  function makeOpenCell(coin) {
    const td = document.createElement("td");
    const openBtn = document.createElement("button");
    openBtn.textContent = "Открыть";
    openBtn.onclick = () => {
      const inp = document.getElementById("coinSearch");
      const sBtn = document.getElementById("searchCoin");
      const sym = document.getElementById("symbol");
      if (inp && sBtn) { inp.value = coin; sBtn.click(); }
      else if (sym) { sym.value = coin; sym.dispatchEvent(new Event("change")); }
      window.scrollTo({ top: 0, behavior: "smooth" });
    };
    td.appendChild(openBtn);
    return td;
  }

  setInterval(() => {
    createScannerBtn("scanWedgesBtn", "📐 Найти клинья", "#ffffff", "/api/scanner/wedges", "Сейчас клиньев не найдено", (h) => {
      const tr = document.createElement("tr");
      const isLong = h.side === "LONG";
      tr.innerHTML = `<td style="font-weight:bold">${h.coin}</td><td><span class="hit-badge ${isLong ? "hit-long" : "hit-short"}" style="border-color:#fff">${h.zoneLabel} • ${h.touches} касаний</span></td><td>${h.price}</td><td style="font-weight:bold">Верх: ${h.upBound}</td><td style="color:#ff2a6d">Низ: ${h.loBound}</td><td style="color:#00ff88">${h.side}</td>`;
      tr.appendChild(makeOpenCell(h.coin));
      return tr;
    });

    createScannerBtn("scanLevelsBtn", "🎯 У уровней (P/R/S)", "#ffd60a", "/api/scanner/levels", "Сейчас монет вплотную к P, R1–R5 или S1–S5 не найдено", (h) => {
      const tr = document.createElement("tr");
      const isLong = h.side === "LONG";
      tr.innerHTML = `<td style="font-weight:bold">${h.coin}</td><td><span class="hit-badge ${isLong ? "hit-long" : "hit-short"}" style="border-color:#ffd60a">${h.levelName} (${h.kind}) • до уровня ${h.distPct}%</span></td><td>${h.price}</td><td style="font-weight:bold;color:#ffd60a">Уровень: ${h.levelPrice}</td><td>${h.distPct}%</td><td style="color:${isLong ? "#00ff88" : "#ff2a6d"};font-weight:bold">${h.side}</td>`;
      tr.appendChild(makeOpenCell(h.coin));
      return tr;
    });
  }, 800);
})();
