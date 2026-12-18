window.__showRoute16 = true;
window.__route16Mode = "SUPER";
window.__lockedRoutes = {};

function replaceOldRouteBtn() {
  document.querySelectorAll("button").forEach(btn => {
    if (btn.textContent && btn.textContent.includes("Маршрут 1-6")) {
      btn.style.display = "none";
    }
  });

  const testBtn = document.getElementById("testSound");
  if (!testBtn || document.getElementById("routeSuperBtn")) return;

  const sBtn = document.createElement("button");
  sBtn.id = "routeSuperBtn";
  sBtn.textContent = "🌌 Супер Глоб";

  const gBtn = document.createElement("button");
  gBtn.id = "routeGlobBtn";
  gBtn.textContent = "🌍 Глоб";

  const dBtn = document.createElement("button");
  dBtn.id = "routeDayBtn";
  dBtn.textContent = "⚡ Днев";

  testBtn.parentNode.insertBefore(sBtn, testBtn);
  testBtn.parentNode.insertBefore(gBtn, testBtn);
  testBtn.parentNode.insertBefore(dBtn, testBtn);
  window.syncRoute16Btns();
}

window.syncRoute16Btns = function () {
  const sBtn = document.getElementById("routeSuperBtn");
  const gBtn = document.getElementById("routeGlobBtn");
  const dBtn = document.getElementById("routeDayBtn");

  const sOn = window.__showRoute16 && window.__route16Mode === "SUPER";
  const gOn = window.__showRoute16 && window.__route16Mode === "GLOBAL";
  const dOn = window.__showRoute16 && window.__route16Mode === "INTRADAY";

  if (sBtn) {
    sBtn.style.cssText = "padding:6px 10px;font-weight:bold;border-color:" + (sOn ? "#e040fb" : "#2b4c7e") + ";color:" + (sOn ? "#e040fb" : "#7a8ba6") + ";background:" + (sOn ? "rgba(224,64,251,0.18)" : "transparent");
  }
  if (gBtn) {
    gBtn.style.cssText = "padding:6px 10px;font-weight:bold;border-color:" + (gOn ? "#ffd166" : "#2b4c7e") + ";color:" + (gOn ? "#ffd166" : "#7a8ba6") + ";background:" + (gOn ? "rgba(255,209,102,0.18)" : "transparent");
  }
  if (dBtn) {
    dBtn.style.cssText = "padding:6px 10px;font-weight:bold;border-color:" + (dOn ? "#00ff88" : "#2b4c7e") + ";color:" + (dOn ? "#00ff88" : "#7a8ba6") + ";background:" + (dOn ? "rgba(0,255,136,0.18)" : "transparent");
  }
};

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", replaceOldRouteBtn);
else replaceOldRouteBtn();
setTimeout(replaceOldRouteBtn, 300);

function getRouteCoin() {
  const el = document.getElementById("activeCoinTitle");
  const c = (el && el.textContent ? el.textContent.trim() : (typeof curCoin !== "undefined" ? curCoin : "BTC"));
  return String(c || "BTC").toUpperCase();
}

function toggleRouteMode(mode) {
  if (window.__showRoute16 && window.__route16Mode === mode) {
    window.__showRoute16 = false;
  } else {
    window.__showRoute16 = true;
    window.__route16Mode = mode;
  }
  window.syncRoute16Btns();
  if (typeof renderOverlay === "function") renderOverlay();
}

document.addEventListener("click", (e) => {
  if (!e.target) return;
  if (e.target.id === "routeSuperBtn") toggleRouteMode("SUPER");
  if (e.target.id === "routeGlobBtn") toggleRouteMode("GLOBAL");
  if (e.target.id === "routeDayBtn") toggleRouteMode("INTRADAY");
  if (e.target.id === "routeResetBtn") {
    delete window.__lockedRoutes[getRouteCoin() + "_" + window.__route16Mode];
    if (typeof renderOverlay === "function") renderOverlay();
  }
});

function buildSeq16(price, zones) {
  const mode = window.__route16Mode;
  const isSuper = mode === "SUPER";
  const isGlob = mode === "GLOBAL";
  const minStepPct = isSuper ? 0.095 : (isGlob ? 0.042 : 0.007); // 9.5% шаг для Супер Глоб!

  let candidates = [];
  (Array.isArray(zones) ? zones : []).forEach(z => {
    const mid = (Number(z.top) + Number(z.bottom)) / 2;
    const str = Number(z.strength || 50);
    const lbl = String(z.label || "");
    if (isSuper) {
      if (/1D/i.test(lbl) && str >= 78) candidates.push({ p: mid, str: str + 10 });
    } else if (isGlob) {
      if (/1D|4H/i.test(lbl) || str >= 72) candidates.push({ p: mid, str });
    } else {
      candidates.push({ p: mid, str });
    }
  });

  // Подключаем пивоты: для Супер Глоб — все S1-S5 и R1-R5, для Глоб — S1-S4 и R1-R4
  if ((isSuper || isGlob) && typeof currentPivots !== "undefined" && Array.isArray(currentPivots)) {
    const rx = isSuper ? /^[RS][1-5]$/ : /^[RS][1-4]$/;
    currentPivots.forEach(pv => {
      if (rx.test(String(pv.code || ""))) {
        candidates.push({ p: Number(pv.price), str: isSuper ? 95 : 82 });
      }
    });
  }

  const pickSpaced = (arr) => {
    const res = [];
    let lastP = price;
    for (const item of arr) {
      if (Math.abs(item.p - lastP) / lastP >= minStepPct) {
        res.push(item);
        lastP = item.p;
      }
    }
    return res;
  };

  const upAll = candidates.filter(x => x.p > price * (1 + minStepPct * 0.5)).sort((a, b) => a.p - b.p);
  const dnAll = candidates.filter(x => x.p < price * (1 - minStepPct * 0.5)).sort((a, b) => b.p - a.p);

  const up = pickSpaced(upAll);
  const dn = pickSpaced(dnAll);

  // В режиме Супер Глоб учитываем положение цены относительно P (Central Pivot) для определения глобального тренда
  let bUp = up.length && (!dn.length || (up[0].str || 50) >= (dn[0].str || 50));
  if (isSuper && typeof currentPivots !== "undefined" && Array.isArray(currentPivots)) {
    const pNode = currentPivots.find(x => x.code === "P");
    if (pNode) bUp = price >= Number(pNode.price);
  }

  const seq = [];
  const add = (item, dir) => {
    if (item) seq.push({ p: item.p, dir, hit: false });
  };

  if (bUp) {
    add(up[0], "UP");
    add(dn[0], "DN");
    add(up[1], "UP");
    add(up[2], "UP");
    add(dn[1], "DN");
    add(up[3], "UP");
  } else {
    add(dn[0], "DN");
    add(up[0], "UP");
    add(dn[1], "DN");
    add(dn[2], "DN");
    add(up[1], "UP");
    add(dn[3], "DN");
  }

  const extra = [...dn, ...up].filter(x => !seq.some(s => Math.abs(s.p - x.p) / x.p < minStepPct * 0.4));
  for (const ex of extra) {
    if (seq.length >= 6) break;
    seq.push({ p: ex.p, dir: ex.p > (seq[seq.length - 1]?.p || price) ? "UP" : "DN", hit: false });
  }

  return seq.slice(0, 6);
}

window.drawRoute16 = function (overlay, anchorX, maxW, maxH) {
  if (!window.__showRoute16 || typeof mCandles === "undefined" || !mCandles || !lastClosePrice || !Array.isArray(currentZones) || !currentZones.length) return;

  const key = getRouteCoin() + "_" + window.__route16Mode;
  let rt = window.__lockedRoutes[key];

  if (!rt || !rt.pts.length || rt.pts.every((x) => x.hit)) {
    rt = { sp: lastClosePrice, pts: buildSeq16(lastClosePrice, currentZones) };
    window.__lockedRoutes[key] = rt;
  }

  const nextIdx = rt.pts.findIndex((x) => !x.hit);
  if (nextIdx !== -1) {
    const target = rt.pts[nextIdx];
    const tol = window.__route16Mode === "SUPER" ? 0.008 : (window.__route16Mode === "GLOBAL" ? 0.004 : 0.0018);
    if (Math.abs(lastClosePrice - target.p) / target.p <= tol) {
      target.hit = true;
      if (rt.pts.every((x) => x.hit)) {
        rt = { sp: lastClosePrice, pts: buildSeq16(lastClosePrice, currentZones) };
        window.__lockedRoutes[key] = rt;
      }
    }
  }

  const startY = mCandles.priceToCoordinate(rt.sp);
  if (startY === null) return;

  const availW = Math.max(110, maxW - anchorX - 95);
  const stepX = Math.min(34, availW / (rt.pts.length + 2));
  let prevX = anchorX;
  let prevY = startY;
  const activeStep = rt.pts.findIndex((x) => !x.hit);

  const frag = document.createDocumentFragment();

  rt.pts.forEach((pt, idx) => {
    const y = mCandles.priceToCoordinate(pt.p);
    if (y === null || y < 12 || y > maxH - 12) return;
    const x = anchorX + stepX * (idx + 1);
    const col = pt.hit ? "#00ff88" : pt.dir === "UP" ? "#00f5d4" : "#ff6b6b";

    const dx = x - prevX;
    const dy = y - prevY;
    const len = Math.hypot(dx, dy);
    const ang = Math.atan2(dy, dx) * (180 / Math.PI);

    const ln = document.createElement("div");
    ln.style.cssText =
      "position:absolute;left:" + prevX + "px;top:" + prevY + "px;" +
      "width:" + len + "px;height:0;border-top:1.5px " + (pt.hit ? "solid " : "dashed ") + col + ";" +
      "transform-origin:0 0;transform:rotate(" + ang + "deg);pointer-events:none;z-index:18;opacity:0.85;";
    frag.appendChild(ln);

    const badge = document.createElement("div");
    badge.textContent = pt.hit ? "✓" : String(idx + 1);
    const isAct = idx === activeStep;
    badge.style.cssText =
      "position:absolute;left:" + (x - 9) + "px;top:" + (y - 9) + "px;" +
      "width:18px;height:18px;border-radius:50%;" +
      "background:" + (pt.hit ? "#00c853" : "#091322") + ";" +
      "border:2px solid " + col + ";color:#fff;font-size:10px;font-weight:bold;" +
      "display:flex;align-items:center;justify-content:center;" +
      (isAct ? "box-shadow:0 0 10px " + col + ";transform:scale(1.15);" : "") +
      "pointer-events:none;z-index:20;";
    frag.appendChild(badge);

    prevX = x;
    prevY = y;
  });

  overlay.appendChild(frag);
};
