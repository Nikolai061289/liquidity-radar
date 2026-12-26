const fs = require("fs");
const path = require("path");

let html = fs.readFileSync(path.join(__dirname, "public", "index.backup.html"), "utf8");

const headCss = `<script src="/charts.js"></script><style>.chart-wrap{position:relative;width:100%;height:540px;border-radius:8px;overflow:hidden;border:1px solid #293747;margin-top:8px;background:#060911}#mainChart{width:100%;height:100%}#candleCountdown{position:absolute;right:4px;width:62px;background:#1e2b3a;color:#ffd60a;border:1px solid #ffd60a;border-radius:3px;font-size:11px;font-weight:bold;text-align:center;padding:1px 0;z-index:10;pointer-events:none;display:none;font-family:monospace}#zoneOverlay{position:absolute;top:0;left:0;right:68px;bottom:26px;pointer-events:none;overflow:hidden;z-index:5}.smart-zone{position:absolute;right:0;border-top:1px solid;border-bottom:1px solid;display:flex;align-items:center;justify-content:center}.smart-zone.supply{background:rgba(255, 42, 109, 0.34);border-color:rgba(235,77,92,0.8)}.smart-zone.demand{background:rgba(0, 255, 136, 0.32);border-color:rgba(56,193,114,0.8)}.zone-tag{font-size:11px;font-weight:bold;padding:1px 8px;border-radius:4px;color:#fff;white-space:nowrap}.smart-zone.supply .zone-tag{background:#ff0055}.smart-zone.demand .zone-tag{background:#00c853}.pivot-label{position:absolute;transform:translate(-105%,-50%);font-size:11px;font-weight:bold;white-space:nowrap;text-shadow:0 1px 3px #000}.pivot-tick{position:absolute;width:10px;height:2px;transform:translateY(-50%)}.route-box{background:#101924;border-left:4px solid #00f5d4;padding:12px 15px;border-radius:6px;margin-top:8px}.route-step{font-size:15px;font-weight:bold;margin:4px 0}.yellow{color:#ffd60a}.tf-btn.active{background:#00f5d4;color:#0b1119;font-weight:bold}.hit-badge{padding:3px 8px;border-radius:5px;font-weight:bold;font-size:12px;display:inline-block}.hit-long{background:rgba(40,167,69,0.25);color:#00ff88;border:1px solid #00ff88}.hit-short{background:rgba(220,53,69,0.25);color:#ff2a6d;border:1px solid #ff2a6d}.alert-banner{background:#1d2d3e;border:1px solid #ffd60a;color:#ffd60a;padding:10px 14px;border-radius:8px;margin-top:10px;display:none;justify-content:space-between;align-items:center;font-weight:bold}
  /* NEON_THEME_ACTIVE */
  body{background:radial-gradient(circle at top,#0d1629 0%,#05080f 100%) !important;color:#f0f6ff !important}
  header{background:linear-gradient(90deg,#091122,#111d36) !important;border-bottom:1px solid #00f5d4 !important;box-shadow:0 0 20px rgba(0,245,212,0.22) !important}
  h1{color:#00f5d4 !important;text-shadow:0 0 12px rgba(0,245,212,0.75) !important}
  h3{color:#7ae0ff !important;text-shadow:0 0 8px rgba(122,224,255,0.35)}
  .card,section{background:rgba(12,20,36,0.92) !important;border:1px solid #1e3557 !important;box-shadow:0 0 18px rgba(0,180,255,0.12) !important}
  .chart-wrap{border:1px solid #00f5d4 !important;box-shadow:0 0 24px rgba(0,245,212,0.2) !important}
  .route-box{background:#0a1324 !important;border-left:4px solid #00f5d4 !important;box-shadow:inset 0 0 15px rgba(0,245,212,0.12)}
  button,select,input{background:#101c33 !important;border:1px solid #2b4c7e !important;color:#fff !important;transition:all .15s}
  button:hover{border-color:#00f5d4 !important;box-shadow:0 0 12px rgba(0,245,212,0.5) !important}
  .tf-btn.active{background:#00f5d4 !important;color:#05080f !important;box-shadow:0 0 14px rgba(0,245,212,0.85) !important}
  .green,.status{color:#00ff88 !important;text-shadow:0 0 8px rgba(0,255,136,0.5)}
  .red,.error{color:#ff2a6d !important;text-shadow:0 0 8px rgba(255,42,109,0.5)}
  .yellow{color:#ffd60a !important;text-shadow:0 0 8px rgba(255,214,10,0.5)}
  .zone-tag{box-shadow:0 0 10px currentColor !important}
  #candleCountdown{background:#1a1400 !important;color:#ffd60a !important;border:1px solid #ffd60a !important;box-shadow:0 0 10px rgba(255,214,10,0.7) !important}
  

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
  

.zone-box.spot-zone{border:2px solid #00f5d4 !important;box-shadow:0 0 14px rgba(0,245,212,0.45), inset 0 0 10px rgba(0,245,212,0.2) !important;}
.zone-box.spot-liq-combo{border:2px solid #ffd166 !important;box-shadow:0 0 18px rgba(255,209,102,0.6), inset 0 0 12px rgba(0,245,212,0.3) !important;}
</style></head>`;
html = html.replace("</head>", headCss);

const sec = '<div id="alertBanner" class="alert-banner"><span id="alertText">Сигнал: Smart Zone +</span><button id="closeAlertBtn" style="padding:4px 10px">OK</button></div><section><h3>Маршрут ликвидности <span id="scenarioBias" class="status" style="float:right">ОЖИДАНИЕ...</span></h3><div class="route-box"><div class="route-step green" id="step1">1. СНАЧАЛА: —</div><div class="route-step yellow" id="step2">2. ПОТОМ: —</div><p class="muted" id="scenarioSummary" style="margin:6px 0 0 0">Загрузка...</p><div id="tradePlanBox" style="margin-top:8px;padding-top:8px;border-top:1px dashed #293747;font-size:14px;font-weight:bold;color:#00f5d4">Расчёт ТВХ / SL / TP1...</div><div id="derivBox" style="margin-top:6px;font-size:12px;color:#7ae0ff">Funding Rate & Open Interest: загрузка...</div><div id="whaleBox" style="margin-top:8px;padding:8px 10px;background:#0d182b;border:1px solid #2b4c7e;border-radius:6px;font-size:13px">🐋 <b>Сетапы китов:</b> анализ стаканов 12 бирж...</div></div></section><section><div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px"><h3 style="margin:0">Smart Zones & Pivot Liquidity Map (<span id="activeCoinTitle">BTC</span>)</h3><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><button id="soundToggle" style="border-color:#00f5d4;color:#00f5d4">Звук: ВКЛ</button><button id="testSound" style="padding:6px 10px;font-size:12px">Тест звука</button><div id="tfGroup" style="display:flex;gap:6px"><button class="tf-btn" data-tf="5m">5m</button><button class="tf-btn active" data-tf="15m">15m</button><button class="tf-btn" data-tf="1h">1h</button><button class="tf-btn" data-tf="4h">4h</button><button class="tf-btn" data-tf="1d">1d</button></div></div></div><div class="chart-layout"><div class="chart-wrap"><div id="mainChart"></div><div id="zoneOverlay"></div><div id="candleCountdown">00:00</div></div><div id="watchlistBox" class="watchlist-box"><div class="wl-head"><span>📋 Мои монеты</span><button id="clearWlBtn" style="padding:2px 6px;font-size:10px">Очистить</button></div><div id="wlList" class="wl-list"></div></div></div></section><section><div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px"><h3 style="margin:0">Умный поиск ТВХ — Монеты в Smart Zone +</h3><button id="scanSmartZones" style="background:#00c853;border-color:#00ff88;font-weight:bold">Найти монеты в Smart Zone +</button></div><p id="zoneScanStatus" class="muted" style="margin:8px 0">Нажмите кнопку, чтобы проверить монеты на касание Smart Zone +</p><table><thead><tr><th>Монета</th><th>Сигнал ТВХ</th><th>Текущая цена</th><th>ТВХ (Вход)</th><th>Стоп-лосс</th><th>Тейк-профит 1</th><th>График</th></tr></thead><tbody id="zoneHitsBody"><tr><td colspan="5">Ожидание проверки зон...</td></tr></tbody></table></section>';
html = html.replace('<div class="cards">', sec + '\n<div class="cards">');
const js = `<script>
(function(){
 let curCoin="BTC",curTf="15m",mChart,mCandles,upperBand,midBand,lowerBand;
 let mLines=new Array(),currentZones=new Array(),currentPivots=new Array(),currentStepPivots=new Array(),lastCandleTime=null;
 let soundEnabled=true,lastAlertKey="",spotOnlyMode=false;
  document.addEventListener("click",function(ev){var b=ev.target&&ev.target.closest?ev.target.closest("#spotModeBtn"):null;if(!b)return;spotOnlyMode=!spotOnlyMode;b.textContent=spotOnlyMode?"Режим: ТОЛЬКО СПОТ + ЛИКВ":"Режим: ГИБРИД (Фьюч+Спот)";b.style.background=spotOnlyMode?"rgba(255,209,102,0.18)":"transparent";if(typeof renderOverlay==="function")renderOverlay();});

 
  let coinHistory = JSON.parse(localStorage.getItem("lr_coin_history") || "[]");
  fetch("/api/coin-history").then(r=>r.json()).then(srvList=>{
    if(Array.isArray(srvList) && srvList.length > 0){
      const map = new Map();
      [...coinHistory, ...srvList].forEach(it => { if(it && it.coin && !map.has(it.coin)) map.set(it.coin, it); });
      coinHistory = Array.from(map.values()).slice(0, 25);
      localStorage.setItem("lr_coin_history", JSON.stringify(coinHistory));
      if(typeof renderWatchlist === "function") renderWatchlist();
    }
  }).catch(()=>{});
  function saveCoinHistory(coin, tf, price, chgPct){
   if(!coin) return;
   const idx = coinHistory.findIndex(x => x.coin === coin);
   const item = { coin, tf, price, chgPct: chgPct || 0, ts: Date.now() };
   if(idx !== -1) coinHistory.splice(idx, 1);
   coinHistory.unshift(item);
   if(coinHistory.length > 25) coinHistory.pop();
   localStorage.setItem("lr_coin_history", JSON.stringify(coinHistory));
   fetch("/api/coin-history",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(coinHistory)}).catch(()=>{});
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
  
 function playAlertSound(isLong){
  if(!soundEnabled)return;
  try{
   const ctx=new(window.AudioContext||window.webkitAudioContext)();
   const osc=ctx.createOscillator(),gain=ctx.createGain();
   osc.type="sine";osc.frequency.setValueAtTime(isLong?660:520,ctx.currentTime);
   osc.frequency.exponentialRampToValueAtTime(isLong?880:390,ctx.currentTime+0.18);
   gain.gain.setValueAtTime(0.18,ctx.currentTime);gain.gain.exponentialRampToValueAtTime(0.001,ctx.currentTime+0.35);
   osc.connect(gain);gain.connect(ctx.destination);osc.start();osc.stop(ctx.currentTime+0.36);
  }catch(e){}
 }

 function triggerVisualAlert(text,isLong){
  const b=document.getElementById("alertBanner"),t=document.getElementById("alertText");
  if(b&&t){t.textContent=text;b.style.borderColor=isLong?"#00ff88":"#ff2a6d";b.style.color=isLong?"#00ff88":"#ff2a6d";b.style.display="flex";}
  playAlertSound(isLong);
 }

 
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
  
 function renderOverlay(){
  const overlay=document.getElementById("zoneOverlay");
  if(!overlay||!mCandles||!mChart)return;
  overlay.innerHTML="";
  const maxH=overlay.clientHeight,maxW=overlay.clientWidth;
  let anchorX=lastCandleTime?mChart.timeScale().timeToCoordinate(lastCandleTime):null;
  if(anchorX===null||!Number.isFinite(anchorX))anchorX=maxW*0.58;
  anchorX=Math.max(80,Math.min(maxW-90,anchorX));

  for(const z of currentZones){
   if(spotOnlyMode && !z.hasStrongSpot && !z.isSpotLiqCombo) continue; const isMtf = /\b(4H|1D)\b/.test(z.label||""); if(window.mtfOnlyMode && !isMtf) continue; const zStr = Number(z.strength || (z.hot ? 90 : (z.plus ? 80 : 50))); if(window.strong80Mode !== false && zStr < 80) continue;
   const yTop=mCandles.priceToCoordinate(z.top),yBot=mCandles.priceToCoordinate(z.bottom);
   if(yTop===null||yBot===null)continue;
   const top=Math.max(0,Math.min(yTop,yBot)),height=Math.max(12,Math.abs(yBot-yTop));
   if(top>maxH||top+height<0)continue;
   const box=document.createElement("div");
   box.className="smart-zone "+(z.side==="SUPPLY"?"supply":"demand");
   if(z.hot)box.style.boxShadow="0 0 14px rgba(255,209,102,0.85)";
   box.style.left=(anchorX+6)+"px";box.style.top=top+"px";box.style.height=height+"px";
   if(z.isSpotLiqCombo) box.classList.add("spot-liq-combo");
   else if(z.hasStrongSpot) box.classList.add("spot-zone");
   const tag=document.createElement("span");tag.className="zone-tag";tag.textContent=z.label||"Smart Zone";
   box.appendChild(tag);overlay.appendChild(box);
  }

  
  if(!window.hideStepPivots && currentStepPivots.length){
    for(const seg of currentStepPivots){
      const x1=mChart.timeScale().timeToCoordinate(Number(seg.tStart));
      const x2raw=mChart.timeScale().timeToCoordinate(Number(seg.tEnd));
      const left=x1===null?0:Math.max(0,x1);
      const right=x2raw===null?maxW:Math.min(maxW,x2raw);
      if(right<=left+8)continue;
      for(const lv of (seg.levels||[])){
        const y=mCandles.priceToCoordinate(Number(lv.price));
        if(y===null||y<5||y>maxH-5)continue;
        const isGold = seg.isCurrent && (currentZones || []).some(z => {
          const zMid = (Number(z.top) + Number(z.bottom)) / 2;
          return zMid > 0 && Math.abs(zMid - Number(lv.price)) / zMid <= 0.0085;
        });
        const line=document.createElement("div");
        line.style.cssText="position:absolute;left:"+left+"px;width:"+(right-left)+"px;top:"+y+"px;height:"+(isGold?"2px":(lv.code==="P"?"1.5px":"1px"))+";background:"+(isGold?"#ffd60a":lv.color)+";opacity:"+(seg.isCurrent?(isGold?"1":"0.82"):"0.42")+";box-shadow:"+(isGold?"0 0 8px rgba(255,214,10,0.85)":"none")+";pointer-events:none;";
        const lbl=document.createElement("span");
        lbl.textContent=(isGold?"★ GOLD ":"")+lv.code+" ("+lv.price+")";
        lbl.style.cssText="position:absolute;left:6px;top:-13px;font-size:10px;font-weight:bold;color:"+lv.color+";text-shadow:0 1px 2px #000;white-space:nowrap;";
        line.appendChild(lbl);
        overlay.appendChild(line);
      }
    }
  }
  
  if(window.hideStepPivots || !currentStepPivots.length) for(const pv of currentPivots){
   const y=mCandles.priceToCoordinate(pv.price);
   if(y===null||y<8||y>maxH-8)continue;
   const lbl=document.createElement("div");lbl.className="pivot-label";
   lbl.style.left=(anchorX-8)+"px";lbl.style.top=y+"px";lbl.style.color=pv.color||"#ffffff";
   lbl.textContent=pv.code+" ("+pv.price+")";overlay.appendChild(lbl);
   const tick=document.createElement("div");tick.className="pivot-tick";
   tick.style.left=(anchorX-4)+"px";tick.style.top=y+"px";tick.style.background=pv.color||"#ffffff";
   overlay.appendChild(tick);
  }
 }

 function setupCharts(){
  if(!window.LightweightCharts)return;
  const opts={layout:{background:{color:"#060911"},textColor:"#cfd8e3"},grid:{vertLines:{color:"#131c2e"},horzLines:{color:"#131c2e"}},timeScale:{timeVisible:true,secondsVisible:false,rightOffset:38},crosshair:{mode:1},rightPriceScale:{scaleMargins:{top:0.18,bottom:0.22}}};






  mChart=LightweightCharts.createChart(document.getElementById("mainChart"),opts);
  // Нативное масштабирование правой шкалы цен колесиком мыши + двойной клик для сброса
  (function(){
    var mcEl = document.getElementById("mainChart");
    if (!mcEl) return;
    mcEl.addEventListener("wheel", function(e) {
      var rect = mcEl.getBoundingClientRect();
      if (e.clientX >= rect.right - 95) {
        e.preventDefault();
        e.stopImmediatePropagation();
        var ps = mChart.priceScale("right");
        ps.applyOptions({ autoScale: false });
        if (typeof ps.getVisibleRange === "function" && typeof ps.setVisibleRange === "function") {
          var vr = ps.getVisibleRange();
          if (vr && typeof vr.from === "number" && typeof vr.to === "number") {
            var mid = (vr.from + vr.to) / 2;
            var half = ((vr.to - vr.from) / 2) * (e.deltaY > 0 ? 1.15 : 0.87);
            ps.setVisibleRange({ from: mid - half, to: mid + half });
            if (typeof renderOverlay === "function") renderOverlay();
            return;
          }
        }
        var o = ps.options ? ps.options() : {};
        var cur = (o.scaleMargins && typeof o.scaleMargins.top === "number") ? o.scaleMargins.top : 0.12;
        var nxt = Math.min(0.47, Math.max(0.005, cur + (e.deltaY > 0 ? 0.035 : -0.035)));
        ps.applyOptions({ scaleMargins: { top: nxt, bottom: nxt } });
        if (typeof renderOverlay === "function") renderOverlay();
      }
    }, { passive: false, capture: true });
    mcEl.addEventListener("dblclick", function(e) {
      var rect = mcEl.getBoundingClientRect();
      if (e.clientX >= rect.right - 95) {
        mChart.priceScale("right").applyOptions({ autoScale: true, scaleMargins: { top: 0.12, bottom: 0.12 } });
        if (typeof renderOverlay === "function") renderOverlay();
      }
    }, { capture: true });
  })();
  upperBand=mChart.addAreaSeries({topColor:"rgba(220,53,69,0.25)",bottomColor:"rgba(220,53,69,0.02)",lineColor:"rgba(235,77,92,0.85)",lineWidth:2,priceLineVisible:false,lastValueVisible:false});
  midBand=mChart.addLineSeries({color:"rgba(255,255,255,0.75)",lineWidth:1,lineStyle:2,priceLineVisible:false,lastValueVisible:false});
  lowerBand=mChart.addAreaSeries({topColor:"rgba(40,167,69,0.02)",bottomColor:"rgba(40,167,69,0.25)",lineColor:"rgba(56,193,114,0.85)",lineWidth:2,priceLineVisible:false,lastValueVisible:false});
  mCandles=mChart.addCandlestickSeries({upColor:"#00ff88",downColor:"#ff2a6d",borderUpColor:"#00ff88",borderDownColor:"#ff2a6d",wickUpColor:"#00ff88",wickDownColor:"#ff2a6d"});
  mChart.timeScale().subscribeVisibleLogicalRangeChange(()=>renderOverlay());
  window.addEventListener("resize",()=>{mChart.applyOptions({width:document.getElementById("mainChart").clientWidth});renderOverlay();});
  setInterval(renderOverlay,500);
 }

 async function updateCharts(){
  try{
   const r=await fetch("/api/candles?coin="+encodeURIComponent(curCoin)+"&timeframe="+encodeURIComponent(curTf));
   const d=await r.json();if(!d.candles||!d.candles.length)return;
   const lastC=d.candles[d.candles.length-1];lastCandleTime=Number(lastC.time);lastClosePrice=Number(lastC.close);updateCountdown(); const firstC=d.candles[0]; const chg=((lastClosePrice-Number(firstC.open))/Number(firstC.open))*100; saveCoinHistory(curCoin, curTf, lastClosePrice, chg);
   const p=lastC.close<1?4:(lastC.close<1?4:2 === 2 ? 3 : 2),mm=Number((1/Math.pow(10,p)).toFixed(p));
   const pf={type:"price",precision:p,minMove:mm};mCandles.applyOptions({priceFormat:pf});upperBand.applyOptions({priceFormat:pf});midBand.applyOptions({priceFormat:pf});lowerBand.applyOptions({priceFormat:pf});
   mLines.forEach(l=>mCandles.removePriceLine(l));mLines=new Array();
   mCandles.setData(d.candles);
   if(false && d.channel){upperBand.setData(d.channel.upper||new Array());midBand.setData(d.channel.mid||new Array());lowerBand.setData(d.channel.lower||new Array());}
   currentZones=d.smartZones||new Array();currentPivots=d.pivots||new Array();currentStepPivots=d.stepPivots||new Array();
   const hotPlus=currentZones.find(z=>z.plus&&z.hot);
   if(hotPlus){const key=curCoin+"*"+curTf+"*"+hotPlus.label;if(key!==lastAlertKey){lastAlertKey=key;const isLong=hotPlus.side==="DEMAND";triggerVisualAlert("ТВХ "+curCoin+" ("+curTf+"): "+hotPlus.label+" ("+(isLong?"LONG":"SHORT")+")",isLong);}}
   currentZones.filter(z=>z.plus).forEach(z=>{const midPrice=Number(((z.top+z.bottom)/2).toFixed(p));mLines.push(mCandles.createPriceLine({price:midPrice,color:"rgba(0,0,0,0)",lineWidth:1,lineStyle:0,axisLabelVisible:true,title:""}));});
   (d.liqPools||new Array()).forEach(lp=>{mLines.push(mCandles.createPriceLine({price:Number(lp.price),color:lp.equal?"#ff9f1c":"rgba(255,159,28,0.8)",lineWidth:lp.equal?2:1,lineStyle:2,axisLabelVisible:true,title:lp.label}));});
   (d.volumeNodes||new Array()).slice(0,2).forEach(n=>{mLines.push(mCandles.createPriceLine({price:Number(n.price),color:"rgba(255,255,255,0.85)",lineWidth:2,lineStyle:0,axisLabelVisible:false,title:""}));});
   if(d.scenario){document.getElementById("scenarioBias").textContent=d.scenario.bias||"МАРШРУТ";document.getElementById("step1").textContent=d.scenario.step1||"—";document.getElementById("step2").textContent=d.scenario.step2||"—";document.getElementById("scenarioSummary").textContent=d.scenario.summary||"—";}
   if(d.tradePlan){const tp=d.tradePlan,c=tp.side==="LONG"?"#00ff88":"#ff2a6d",sc=tp.score||75,badge=sc>=85?"🔥 A+ ("+sc+"%)":"ТВХ "+sc+"%",tBg=tp.triggerState==="FIRE"?"#00ff88":(tp.triggerState==="BLOCK"?"#ff9f1c":"#1d2d3e"),tCol=(tp.triggerState==="FIRE"||tp.triggerState==="BLOCK")?"#05080f":"#ffd60a",tBox=tp.triggerState==="FIRE"?"0 0 14px #00ff88":"none";document.getElementById("tradePlanBox").innerHTML='<span style="background:'+tBg+';color:'+tCol+';box-shadow:'+tBox+';font-weight:bold;padding:3px 9px;border-radius:5px;margin-right:8px">'+(tp.triggerText||badge)+'</span><span style="color:#7ae0ff;margin-right:8px">['+badge+']</span><span style="color:'+c+'">'+tp.side+':</span> ТВХ <b>'+tp.entry+'</b> &nbsp;|&nbsp; <span style="color:#ff2a6d">SL: '+tp.sl+'</span> &nbsp;|&nbsp; <span style="color:#00ff88">TP1: '+tp.tp1+'</span> &nbsp;|&nbsp; <span style="color:#ffd60a">TP2: '+tp.tp2+'</span>';if(tp.triggerState==="FIRE"){const fKey="FIRE*"+curCoin+"*"+curTf+"*"+tp.entry;if(fKey!==lastAlertKey){lastAlertKey=fKey;triggerVisualAlert("🎯 ТОЧНАЯ ТВХ СЕЙЧАС: "+curCoin+" ("+curTf+") "+tp.side+" по "+tp.entry,tp.side==="LONG");}}}
   if(d.whaleSetup){const w=d.whaleSetup;document.getElementById("whaleBox").style.borderColor=w.color;document.getElementById("whaleBox").innerHTML='<span style="background:'+w.color+';color:#05080f;font-weight:bold;padding:2px 7px;border-radius:4px;margin-right:8px;font-size:11px">'+w.badge+'</span><b style="color:'+w.color+'">'+w.title+'</b><div style="margin-top:4px;font-size:12px;color:#cfd8e3">'+w.details+'</div>';} if(d.derivatives){const dv=d.derivatives,fTxt=dv.fundingRate!==null?(dv.fundingRate+"%"):"—",oiTxt=dv.openInterestUsd?(String.fromCharCode(36)+Math.round(dv.openInterestUsd/1000000)+"M"):"—";document.getElementById("derivBox").innerHTML="📊 <b>Фьючерсные метрики:</b> Funding Rate: <b>"+fTxt+"</b> &nbsp;|&nbsp; Open Interest (OI): <b>"+oiTxt+"</b>";}
   mChart.timeScale().scrollToRealTime();setTimeout(renderOverlay,120);
  }catch(err){console.error(err);}
 }

 async function runSmartZoneScanner(){
  const statusEl=document.getElementById("zoneScanStatus"),tbody=document.getElementById("zoneHitsBody");
  statusEl.textContent="Сканирование зон ("+curTf+")... подождите 10-15 сек.";
  try{
   const r=await fetch("/api/scanner/zones?timeframe="+encodeURIComponent(curTf));
   const d=await r.json(),hits=d.hits||new Array();
   statusEl.textContent="Проверено монет: "+(d.checked||0)+" • Найдено ТВХ в Smart Zone +: "+hits.length;
   tbody.replaceChildren();
   if(!hits.length){const tr=document.createElement("tr"),td=document.createElement("td");td.colSpan=6;td.textContent="Сейчас монет в Smart Zone + на "+curTf+" нет.";tr.appendChild(td);tbody.appendChild(tr);return;}
   playAlertSound(true);
   for(const h of hits){
    const tr=document.createElement("tr"),isLong=h.side==="LONG";
    const td1=document.createElement("td");td1.style.fontWeight="bold";td1.textContent=h.coin;
    const td2=document.createElement("td");const sp=document.createElement("span");sp.className="hit-badge "+(isLong?"hit-long":"hit-short");if(h.isGold){tr.style.background="rgba(255,214,10,0.08)";sp.style.borderColor="#ffd60a";sp.style.boxShadow="0 0 10px rgba(255,214,10,0.45)";}sp.textContent=(h.isGold?("★ GOLD "+(h.goldPivot||"")+" • "):"")+h.side+" • "+h.zoneLabel;td2.appendChild(sp);
    const td3=document.createElement("td");td3.textContent=h.price;
    const pObj=h.plan||{entry:h.zoneMid,sl:"—",tp1:"—"};const td4=document.createElement("td");td4.style.fontWeight="bold";td4.innerHTML=pObj.entry+(pObj.triggerText?'<div style="font-size:10px;color:'+(pObj.triggerState==="FIRE"?"#00ff88":(pObj.triggerState==="BLOCK"?"#ff9f1c":"#ffd60a"))+'">'+pObj.triggerText+'</div>':"");const td5=document.createElement("td");td5.style.color="#ff2a6d";td5.textContent=pObj.sl;const td6=document.createElement("td");td6.style.color="#00ff88";td6.style.fontWeight="bold";td6.textContent=pObj.tp1;const td7=document.createElement("td");const b=document.createElement("button");b.textContent="Открыть";b.onclick=()=>{switchCoin(h.coin);window.scrollTo({top:0,behavior:"smooth"});};td7.appendChild(b);tr.append(td1,td2,td3,td4,td5,td6,td7);tbody.appendChild(tr);
   }
  }catch(err){statusEl.textContent="Ошибка: "+err.message;}
 }

 async function switchCoin(coin){
  const c=String(coin||"").trim().toUpperCase();if(!c||c==="ALL")return;
  curCoin=c;document.getElementById("activeCoinTitle").textContent=curCoin;
  const sym=document.getElementById("symbol");if(sym&&sym.querySelector('option[value="'+curCoin+'"]'))sym.value=curCoin;
  await fetch("/api/symbol",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({coin:curCoin})});
  updateCharts();
 }

 window.addEventListener("load",()=>{
  setupCharts();
  const sym=document.getElementById("symbol"),inp=document.getElementById("coinSearch"),btn=document.getElementById("searchCoin"),ref=document.getElementById("refresh");
  const snd=document.getElementById("soundToggle"),tst=document.getElementById("testSound"),scn=document.getElementById("scanSmartZones"),cls=document.getElementById("closeAlertBtn");
  if(sym)sym.addEventListener("change",e=>switchCoin(e.target.value));
  if(btn)btn.addEventListener("click",()=>{if(inp&&inp.value)switchCoin(inp.value);});
  if(inp)inp.addEventListener("keydown",e=>{if(e.key==="Enter"&&inp.value)switchCoin(inp.value);});
  if(ref)ref.addEventListener("click",updateCharts);
  if(cls)cls.addEventListener("click",()=>{document.getElementById("alertBanner").style.display="none";});
  if(snd)snd.addEventListener("click",()=>{soundEnabled=!soundEnabled;snd.textContent=soundEnabled?"Звук: ВКЛ":"Звук: ВЫКЛ";snd.style.color=soundEnabled?"#00f5d4":"#91a2b5";snd.style.borderColor=soundEnabled?"#00f5d4":"#35475a";});
  if(tst)tst.addEventListener("click",()=>playAlertSound(true));
  if(scn)scn.addEventListener("click",runSmartZoneScanner);
  document.querySelectorAll(".tf-btn").forEach(b=>{b.addEventListener("click",()=>{document.querySelectorAll(".tf-btn").forEach(x=>x.classList.remove("active"));b.classList.add("active");curTf=b.dataset.tf;updateCharts();});});
  const clrWl=document.getElementById("clearWlBtn"); if(clrWl)clrWl.onclick=()=>{coinHistory=[];localStorage.removeItem("lr_coin_history");renderWatchlist();}; renderWatchlist(); setInterval(updateCharts,15000);setTimeout(updateCharts,800);
 });
})();




</script>`;

html = html.replace(/<script src="\/tactical-analyst\.js"><\/script>/gi, "").replace("</body>", js + "\n<script src=\"/tactical-analyst.js\"></script></body>");
fs.writeFileSync(path.join(__dirname, "public", "index.html"), html, "utf8");
console.log("SUCCESS: SMART SCANNER & SOUND ALERTS READY!");





