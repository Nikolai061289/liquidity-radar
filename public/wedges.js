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
  function injectWedgeScannerButton() {
    if (document.getElementById("scanWedgesBtn")) return;
    const zoneBtn = document.getElementById("scanSmartZones");
    if (!zoneBtn || !zoneBtn.parentElement) return;

    const btn = document.createElement("button");
    btn.id = "scanWedgesBtn";
    btn.className = zoneBtn.className;
    btn.style.cssText = zoneBtn.style.cssText + ";margin-left:8px;border-color:#ffffff;color:#ffffff;";
    btn.textContent = "📐 Найти клинья";

    btn.addEventListener("click", async () => {
      const statusEl = document.getElementById("zoneScanStatus");
      const tbody = document.getElementById("zoneHitsBody");
      const tf = typeof curTf !== "undefined" ? curTf : "15m";
      if (statusEl) statusEl.textContent = "Поиск клиньев (" + tf + ")... подождите 10-15 сек.";
      btn.disabled = true;
      try {
        const r = await fetch("/api/scanner/wedges?timeframe=" + encodeURIComponent(tf));
        const d = await r.json();
        const hits = d.hits || [];
        if (statusEl) statusEl.textContent = "Проверено монет: " + (d.checked || 0) + " • Найдено клиньев (" + tf + "): " + hits.length;
        if (tbody) {
          tbody.replaceChildren();
          if (!hits.length) {
            const tr = document.createElement("tr");
            const td = document.createElement("td");
            td.colSpan = 7;
            td.textContent = "Сейчас монет с чётким клином на " + tf + " не найдено.";
            tr.appendChild(td);
            tbody.appendChild(tr);
            return;
          }
          if (typeof playAlertSound === "function") playAlertSound(true);
          for (const h of hits) {
            const tr = document.createElement("tr");
            const isLong = h.side === "LONG";
            const td1 = document.createElement("td"); td1.style.fontWeight = "bold"; td1.textContent = h.coin;
            const td2 = document.createElement("td");
            const sp = document.createElement("span");
            sp.className = "hit-badge " + (isLong ? "hit-long" : "hit-short");
            sp.style.borderColor = "#ffffff";
            sp.textContent = h.zoneLabel + " • " + h.touches + " касаний";
            td2.appendChild(sp);
            const td3 = document.createElement("td"); td3.textContent = h.price;
            const td4 = document.createElement("td"); td4.style.fontWeight = "bold"; td4.textContent = "Верх: " + h.upBound;
            const td5 = document.createElement("td"); td5.style.color = "#ff2a6d"; td5.textContent = "Низ: " + h.loBound;
            const td6 = document.createElement("td"); td6.style.color = "#00ff88"; td6.textContent = h.side;
            const td7 = document.createElement("td");
            const openBtn = document.createElement("button");
            openBtn.textContent = "Открыть";
            openBtn.onclick = () => {
  const inp = document.getElementById("coinSearch");
  const sBtn = document.getElementById("searchCoin");
  const sym = document.getElementById("symbol");
  if (inp && sBtn) {
    inp.value = h.coin;
    sBtn.click();
  } else if (sym) {
    sym.value = h.coin;
    sym.dispatchEvent(new Event("change"));
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
};
            td7.appendChild(openBtn);
            tr.append(td1, td2, td3, td4, td5, td6, td7);
            tbody.appendChild(tr);
          }
        }
      } catch (err) {
        if (statusEl) statusEl.textContent = "Ошибка сканера клиньев: " + err.message;
      } finally {
        btn.disabled = false;
      }
    });

    zoneBtn.parentElement.insertBefore(btn, zoneBtn.nextSibling);
  }

  setInterval(injectWedgeScannerButton, 1000);
})();


