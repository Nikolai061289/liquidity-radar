const fs = require("fs");
let reb = fs.readFileSync("./rebuild-clean.js", "utf8");

const cleanUpdateFn = `async function updateCharts(){
  try{
   const r=await fetch("/api/candles?coin="+encodeURIComponent(curCoin)+"&timeframe="+encodeURIComponent(curTf));
   const d=await r.json();if(!d.candles||!d.candles.length)return;
   const lastC=d.candles[d.candles.length-1];lastCandleTime=Number(lastC.time);lastClosePrice=Number(lastC.close);updateCountdown();
   const p=lastC.close<1?4:2,mm=Number((1/Math.pow(10,p)).toFixed(p));
   mCandles.applyOptions({priceFormat:{type:"price",precision:p,minMove:mm}});
   mLines.forEach(l=>mCandles.removePriceLine(l));mLines=new Array();
   mCandles.setData(d.candles);
   if(d.channel){upperBand.setData(d.channel.upper||new Array());midBand.setData(d.channel.mid||new Array());lowerBand.setData(d.channel.lower||new Array());}
   currentZones=d.smartZones||new Array();currentPivots=d.pivots||new Array();
   const hotPlus=currentZones.find(z=>z.plus&&z.hot);
   if(hotPlus){const key=curCoin+"*"+curTf+"*"+hotPlus.label;if(key!==lastAlertKey){lastAlertKey=key;const isLong=hotPlus.side==="DEMAND";triggerVisualAlert("ТВХ "+curCoin+" ("+curTf+"): "+hotPlus.label+" ("+(isLong?"LONG":"SHORT")+")",isLong);}}
   currentZones.filter(z=>z.plus).forEach(z=>{const midPrice=Number(((z.top+z.bottom)/2).toFixed(p));mLines.push(mCandles.createPriceLine({price:midPrice,color:"rgba(0,0,0,0)",lineWidth:1,lineStyle:0,axisLabelVisible:true,title:""}));});
   (d.liqPools||new Array()).forEach(lp=>{mLines.push(mCandles.createPriceLine({price:Number(lp.price),color:lp.equal?"#ff9f1c":"rgba(255,159,28,0.8)",lineWidth:lp.equal?2:1,lineStyle:2,axisLabelVisible:true,title:lp.label}));});
   (d.volumeNodes||new Array()).slice(0,2).forEach(n=>{mLines.push(mCandles.createPriceLine({price:Number(n.price),color:"rgba(255,255,255,0.85)",lineWidth:2,lineStyle:0,axisLabelVisible:false,title:""}));});
   if(d.scenario){document.getElementById("scenarioBias").textContent=d.scenario.bias||"МАРШРУТ";document.getElementById("step1").textContent=d.scenario.step1||"—";document.getElementById("step2").textContent=d.scenario.step2||"—";document.getElementById("scenarioSummary").textContent=d.scenario.summary||"—";}
   if(d.tradePlan){const tp=d.tradePlan,c=tp.side==="LONG"?"#00ff88":"#ff2a6d",sc=tp.score||75,badge=sc>=85?"🔥 A+ СЕТАП ("+sc+"%)":"СИЛА ТВХ: "+sc+"%";document.getElementById("tradePlanBox").innerHTML=\'<span style="background:#1d2d3e;border:1px solid #ffd60a;color:#ffd60a;padding:2px 7px;border-radius:4px;margin-right:8px">\'+badge+\'</span><span style="color:\'+c+\'">План \'+tp.side+\':</span> ТВХ <b>\'+tp.entry+\'</b> &nbsp;|&nbsp; <span style="color:#ff2a6d">SL: \'+tp.sl+\'</span> &nbsp;|&nbsp; <span style="color:#00ff88">TP1: \'+tp.tp1+\'</span> &nbsp;|&nbsp; <span style="color:#ffd60a">TP2: \'+tp.tp2+\'</span>\';}
   if(d.derivatives){const dv=d.derivatives,fTxt=dv.fundingRate!==null?(dv.fundingRate+"%"):"—",oiTxt=dv.openInterestUsd?(String.fromCharCode(36)+Math.round(dv.openInterestUsd/1000000)+"M"):"—";document.getElementById("derivBox").innerHTML="📊 <b>Фьючерсные метрики:</b> Funding Rate: <b>"+fTxt+"</b> &nbsp;|&nbsp; Open Interest (OI): <b>"+oiTxt+"</b>";}
   mChart.timeScale().scrollToRealTime();setTimeout(renderOverlay,120);
  }catch(err){console.error(err);}
 }`;

reb = reb.replace(/async function updateCharts\(\)\{[\s\S]*?async function runSmartZoneScanner/, cleanUpdateFn + "\n\n async function runSmartZoneScanner");
fs.writeFileSync("./rebuild-clean.js", reb, "utf8");
console.log("RESTORED CLEAN JS!");
