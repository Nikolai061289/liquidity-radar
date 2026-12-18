const fs = require("fs");
let reb = fs.readFileSync("./rebuild-clean.js", "utf8");

if (!reb.includes("watchlistBox")) {
  // 1. Добавляем стили для двухколоночного макета (График слева + Стакан/История монет справа)
  const wlCss = `
  .chart-layout{display:flex;gap:12px;align-items:stretch;margin-top:8px}
  .chart-layout .chart-wrap{flex:1;margin-top:0;min-width:0}
  .watchlist-box{width:235px;flex-shrink:0;background:#09101d;border:1px solid #00f5d4;border-radius:8px;padding:10px;display:flex;flex-direction:column;height:540px;box-sizing:border-box;box-shadow:0 0 18px rgba(0,245,212,0.18)}
  .wl-head{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #1e3557;padding-bottom:6px;margin-bottom:6px;font-size:13px;font-weight:bold;color:#00f5d4}
  .wl-list{flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:5px}
  .wl-item{display:flex;justify-content:space-between;align-items:center;padding:7px 8px;background:#101c33;border:1px solid #1e3557;border-radius:6px;cursor:pointer;font-size:12px;transition:all .15s}
  .wl-item:hover,.wl-item.active{border-color:#00f5d4;background:#162847;box-shadow:0 0 8px rgba(0,245,212,0.35)}
  .wl-coin{font-weight:bold;color:#fff;font-size:13px}
  .wl-tf{font-size:10px;color:#ffd60a;margin-left:4px}
  .wl-price{font-family:monospace;font-weight:bold;color:#00f5d4;text-align:right}
  .wl-chg{font-size:10px;text-align:right}
  @media(max-width:950px){.chart-layout{flex-direction:column}.watchlist-box{width:100%;height:220px}}
  `;
  reb = reb.replace("</style>", wlCss + "\n</style>");

  // 2. Оборачиваем график и добавляем правую колонку #watchlistBox
  reb = reb.replace(
    '<div class="chart-wrap"><div id="mainChart"></div><div id="zoneOverlay"></div><div id="candleCountdown">00:00</div></div>',
    '<div class="chart-layout"><div class="chart-wrap"><div id="mainChart"></div><div id="zoneOverlay"></div><div id="candleCountdown">00:00</div></div><div id="watchlistBox" class="watchlist-box"><div class="wl-head"><span>📋 Мои монеты</span><button id="clearWlBtn" style="padding:2px 6px;font-size:10px">Очистить</button></div><div id="wlList" class="wl-list"></div></div></div>'
  );

  // 3. Добавляем логику сохранения истории, отображения цен и клика по монете
  const wlJs = `
  let coinHistory = JSON.parse(localStorage.getItem("lr_coin_history") || "[]");
  function saveCoinHistory(coin, tf, price, chgPct){
   if(!coin) return;
   const idx = coinHistory.findIndex(x => x.coin === coin);
   const item = { coin, tf, price, chgPct: chgPct || 0, ts: Date.now() };
   if(idx !== -1) coinHistory.splice(idx, 1);
   coinHistory.unshift(item);
   if(coinHistory.length > 25) coinHistory.pop();
   localStorage.setItem("lr_coin_history", JSON.stringify(coinHistory));
   renderWatchlist();
  }
  function renderWatchlist(){
   const box = document.getElementById("wlList");
   if(!box) return;
   box.replaceChildren();
   if(!coinHistory.length){
    const empty = document.createElement("div");
    empty.style.cssText = "color:#7ae0ff;font-size:12px;text-align:center;margin-top:20px";
    empty.textContent = "История пуста — откройте любую монету";
    box.appendChild(empty);
    return;
   }
   for(const it of coinHistory){
    const row = document.createElement("div");
    row.className = "wl-item" + (it.coin === curCoin ? " active" : "");
    const left = document.createElement("div");
    left.innerHTML = '<span class="wl-coin">' + it.coin + '</span><span class="wl-tf">' + (it.tf || "15m") + '</span>';
    const right = document.createElement("div");
    const up = Number(it.chgPct) >= 0;
    const chgTxt = (up ? "+" : "") + Number(it.chgPct || 0).toFixed(2) + "%";
    right.innerHTML = '<div class="wl-price">' + it.price + '</div><div class="wl-chg" style="color:' + (up ? "#00ff88" : "#ff2a6d") + '">' + chgTxt + '</div>';
    row.append(left, right);
    row.onclick = () => switchCoin(it.coin);
    box.appendChild(row);
   }
  }
  `;

  reb = reb.replace("function playAlertSound", wlJs + "\n function playAlertSound");
  reb = reb.replace(
    "lastCandleTime=Number(lastC.time); lastClosePrice=Number(lastC.close); updateCountdown();",
    "lastCandleTime=Number(lastC.time); lastClosePrice=Number(lastC.close); updateCountdown(); const firstC=d.candles[0]; const chg=((lastClosePrice-Number(firstC.open))/Number(firstC.open))*100; saveCoinHistory(curCoin, curTf, lastClosePrice, chg);"
  );
  reb = reb.replace(
    "setInterval(updateCharts,15000);setTimeout(updateCharts,800);",
    'const clrWl=document.getElementById("clearWlBtn"); if(clrWl)clrWl.onclick=()=>{coinHistory=[];localStorage.removeItem("lr_coin_history");renderWatchlist();}; renderWatchlist(); setInterval(updateCharts,15000);setTimeout(updateCharts,800);'
  );

  fs.writeFileSync("./rebuild-clean.js", reb, "utf8");
  console.log("[OK] Правая панель истории монет добавлена!");
}
