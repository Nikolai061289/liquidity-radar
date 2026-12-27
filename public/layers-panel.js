window.hideStepPivots = true;
(function () {
  function initLayersPanel() {
    const drawBar = document.getElementById("neonDrawBar");
    const chartLayout = document.querySelector(".chart-layout");
    const anchor = drawBar || chartLayout;
    if (!anchor || document.getElementById("radarLayersBar")) return;

    let state = { zones: true, liq: true, pivots: true, pivotMode: "AUTO", channel: true, route16: true, drawings: true };
    try {
      state = Object.assign(state, JSON.parse(localStorage.getItem("radar_layers_v2") || "{}"));
    } catch (e) {}

    const bar = document.createElement("div");
    bar.id = "radarLayersBar";
    bar.style.cssText = "display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:6px 0 4px 0;padding:5px 10px;background:#08101e;border:1px solid #1e3252;border-radius:8px;font-size:12px;";

    const items = [
      { key: "zones", label: "🟩 Зоны", col: "#00ff88" },
      { key: "liq", label: "🟧 Ликвидации", col: "#ff9f1c" },
      { key: "pivots", label: "📍 Пивоты", col: "#ffd166" },
      { key: "channel", label: "〰️ Канал", col: "#7ae0ff" },
      
      
    ];

    const title = document.createElement("span");
    title.textContent = "Слои:";
    title.style.cssText = "color:#8fa6c2;font-weight:bold;margin-right:2px;";
    bar.appendChild(title);

    function applyLayers() {
      window.pivotBaseMode = state.pivotMode || "AUTO";
      try { localStorage.setItem("radar_layers_v2", JSON.stringify(state)); } catch (e) {}

      const ov = document.getElementById("zoneOverlay");
      if (ov) {
        ov.querySelectorAll(".smart-zone").forEach(el => (el.style.display = state.zones ? "" : "none"));
        ov.querySelectorAll(".pivot-label, .pivot-tick").forEach(el => (el.style.display = state.pivots ? "" : "none"));
      }

      if (typeof mLines !== "undefined" && Array.isArray(mLines)) {
        mLines.forEach(line => {
          try {
            const opts = line.options ? line.options() : {};
            if (String(opts.title || "").includes("LIQ")) {
              line.applyOptions({ lineVisible: state.liq, axisLabelVisible: state.liq });
            }
          } catch (e) {}
        });
      }

      if (typeof upperBand !== "undefined" && upperBand) upperBand.applyOptions({ visible: state.channel });
      if (typeof midBand !== "undefined" && midBand) midBand.applyOptions({ visible: state.channel });
      if (typeof lowerBand !== "undefined" && lowerBand) lowerBand.applyOptions({ visible: state.channel });

      
      const r16 = document.getElementById("r16Layer");
      if (r16) r16.style.display = state.route16 ? "" : "none";

      const nd = document.getElementById("neonDrawCanvas");
      if (nd) nd.style.display = state.drawings ? "" : "none";
    }

    items.forEach((it) => {
      const btn = document.createElement("button");
      const paint = () => {
        const on = !!state[it.key];
        btn.textContent = it.label + ": " + (on ? "ВКЛ" : "ВЫКЛ");
        btn.style.cssText =
          "padding:4px 9px;border-radius:6px;font-weight:bold;cursor:pointer;" +
          "border:1px solid " + (on ? it.col : "#2a3950") + ";" +
          "color:" + (on ? it.col : "#64748b") + ";" +
          "background:" + (on ? "rgba(255,255,255,0.04)" : "transparent") + ";";
      };
      paint();
      btn.addEventListener("click", () => {
        state[it.key] = !state[it.key];
        paint();
        applyLayers();
        if (typeof renderOverlay === "function") renderOverlay();
      });
      bar.appendChild(btn);
    });

    const modeBtn = document.createElement("button");
    const paintMode = () => {
      const is1W = (state.pivotMode === "1W");
      modeBtn.textContent = is1W ? "📅 База: 1W (Неделя)" : "📅 База: АВТО (1W/1D)";
      modeBtn.title = "Переключение расчёта пивотов на 5m/15m: АВТО (дневные) или 1W (недельные со старших ТФ)";
      modeBtn.style.cssText =
        "padding:4px 9px;border-radius:6px;font-weight:bold;cursor:pointer;" +
        "border:1px solid " + (is1W ? "#00f5d4" : "#3b5275") + ";" +
        "color:" + (is1W ? "#00f5d4" : "#cbd5e1") + ";" +
        "background:" + (is1W ? "rgba(0,245,212,0.12)" : "rgba(255,255,255,0.03)") + ";";
    };
    paintMode();
    modeBtn.addEventListener("click", () => {
      state.pivotMode = (state.pivotMode === "1W") ? "AUTO" : "1W";
      window.pivotBaseMode = state.pivotMode;
      paintMode();
      applyLayers();
      if (typeof window._applyPivotBaseMode === "function") window._applyPivotBaseMode();
    });
    bar.appendChild(modeBtn);

    anchor.parentNode.insertBefore(bar, anchor);

    const ovEl = document.getElementById("zoneOverlay");
    if (ovEl) {
      new MutationObserver(() => applyLayers()).observe(ovEl, { childList: true });
    }
    setInterval(applyLayers, 1000);
    setTimeout(applyLayers, 300);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initLayersPanel);
  else setTimeout(initLayersPanel, 150);
})();


