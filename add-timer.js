const fs = require("fs");
const path = require("path");

const rebPath = path.join(__dirname, "rebuild-clean.js");
let reb = fs.readFileSync(rebPath, "utf8");

if (!reb.includes("candleCountdown")) {
  // 1. Добавляем CSS для плашки обратного отсчёта на правой шкале
  reb = reb.replace(
    "#zoneOverlay{",
    "#candleCountdown{position:absolute;right:4px;width:62px;background:#1e2b3a;color:#ffd166;border:1px solid #ffd166;border-radius:3px;font-size:11px;font-weight:bold;text-align:center;padding:1px 0;z-index:10;pointer-events:none;display:none;font-family:monospace}#zoneOverlay{"
  );

  // 2. Добавляем HTML-элемент таймера внутрь .chart-wrap
  reb = reb.replace(
    '<div id="zoneOverlay"></div>',
    '<div id="zoneOverlay"></div><div id="candleCountdown">00:00</div>'
  );

  // 3. Добавляем логику ежесекундного расчёта и привязки к текущей цене
  const timerCode = `
  let lastClosePrice = null;
  const tfSecondsMap = { "5m": 300, "15m": 900, "1h": 3600, "4h": 14400, "1d": 86400 };
  function updateCountdown(){
   const el = document.getElementById("candleCountdown");
   if(!el || !mCandles || !lastClosePrice) return;
   const sec = tfSecondsMap[curTf] || 900;
   const nowSec = Math.floor(Date.now() / 1000);
   const rem = sec - (nowSec % sec);
   const h = Math.floor(rem / 3600);
   const m = Math.floor((rem % 3600) / 60);
   const s = rem % 60;
   const pad = n => String(n).padStart(2, "0");
   el.textContent = h > 0 ? (pad(h) + ":" + pad(m) + ":" + pad(s)) : (pad(m) + ":" + pad(s));
   const y = mCandles.priceToCoordinate(lastClosePrice);
   if(y !== null && y > 10 && y < document.getElementById("mainChart").clientHeight - 36){
    el.style.top = (y + 11) + "px";
    el.style.display = "block";
   } else {
    el.style.display = "none";
   }
  }
  setInterval(updateCountdown, 1000);
  `;

  reb = reb.replace("function renderOverlay(){", timerCode + "\n function renderOverlay(){");
  reb = reb.replace(
    "lastCandleTime=Number(lastC.time);",
    "lastCandleTime=Number(lastC.time); lastClosePrice=Number(lastC.close); updateCountdown();"
  );

  fs.writeFileSync(rebPath, reb, "utf8");
  console.log("[OK] Таймер обратного отсчёта добавлен в rebuild-clean.js");
} else {
  console.log("[OK] Таймер уже добавлен");
}
