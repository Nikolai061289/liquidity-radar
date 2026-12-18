(function(){
  const LOCK_MS=40*60*1000, KEY="lr_ta_v5";
  const load=()=>{try{return JSON.parse(localStorage.getItem(KEY)||"{}")}catch(e){return{}}};
  const save=(o)=>{try{localStorage.setItem(KEY,JSON.stringify(o))}catch(e){}};
  const fmt=(p)=>(!Number.isFinite(p)||p<=0?"-":(p < 1 ? p.toFixed(4) : (p < 20 ? p.toFixed(3) : p.toFixed(2))));
  const pct=(a,b)=>(!a||!b?"0.00%":(Math.abs((a-b)/b)*100).toFixed(2)+"%");
  const st={coin:"",d:null};
  function getBox(){
    let b=document.getElementById("tacticalAnalystBox"); if(b)return b;
    b=document.createElement("div"); b.id="tacticalAnalystBox";
    Object.assign(b.style,{position:"fixed",left: 16px'16px',bottom:"18px",width:"320px",zIndex:"9999",background:"#0b1220",border:"1px solid #1e3a5f",borderRadius:"10px",padding:"12px",fontSize:"12.5px",lineHeight:"1.45",color:"#e2e8f0",boxSizing:"border-box",boxShadow:"0 8px 24px rgba(0,0,0,0.6)"});
    document.body.appendChild(b); return b;
  }
  function extract(){
    const d=st.d||{}; const candles=Array.isArray(d.candles)?d.candles:[];
    const lastC=candles[candles.length-1]||{};
    const price=Number(d.lastPrice||d.price||lastC.close||lastC[4]||0); if(!price)return null;
    const res=[],sup=[],lUp=[],lDn=[];
    const zones=Array.isArray(d.zones)?d.zones:(Array.isArray(window.currentZones)?window.currentZones:[]);
    zones.forEach(z=>{
      if(!z)return; const top=Number(z.top??z.high??z.price??0), bot=Number(z.bottom??z.low??z.price??0);
      const mid=(top&&bot)?(top+bot)/2:(top||bot); if(!mid)return;
      const lbl=String(z.label||z.title||"Smart Zone"), tp=String(z.type||z.side||"").toUpperCase();
      const spotRemoved=/СПОТ\s*СНЯТ/i.test(lbl);
      const hasSpotBuy=/SPOT\s*ПОКУПКА/i.test(lbl)&&!spotRemoved;
      const hasSpotSell=/SPOT\s*ПРОДАЖА/i.test(lbl)&&!spotRemoved;
      const isPlus=Boolean(z.plus||/Smart\s*Zone\s*\+/i.test(lbl));
      const it={price:mid,top:top||mid,bot:bot||mid,label:lbl,spotRemoved,hasSpotBuy,hasSpotSell,isPlus,kind:"ZONE"};
      if(tp.includes("SUPPLY")||tp.includes("SELL")||mid>price)res.push(it); else sup.push(it);
    });
    Object.entries(d.pivots||{}).forEach(([k,v])=>{
      const val=Number(typeof v==="object"?v.price:v);
      if(val>price*1.0005)res.push({price:val,top:val,bot:val,label:k,kind:"PIVOT"});
      else if(val>0&&val<price*0.9995)sup.push({price:val,top:val,bot:val,label:k,kind:"PIVOT"});
    });
    (Array.isArray(d.liqPools)?d.liqPools:[]).forEach(lp=>{
      const p=Number(lp.price??lp); if(!Number.isFinite(p)||p<=0)return;
      const item={price:p,label:String(lp.label||"LIQ SWEEP")};
      if(p>price)lUp.push(item); else if(p<price)lDn.push(item);
    });
    res.sort((a,b)=>a.price-b.price); sup.sort((a,b)=>b.price-a.price);
    lUp.sort((a,b)=>a.price-b.price); lDn.sort((a,b)=>b.price-a.price);
    return {price,candles,res,sup,lUp,lDn};
  }
  function buildPlan(ctx){
    const {price,candles,res,sup,lUp,lDn}=ctx;
    const nR=res.find(x=>x.kind==="ZONE")||res[0], nS=sup.find(x=>x.kind==="ZONE")||sup[0];
    let sSc=0,lSc=0; const reasons=[];
    if(nR){
      if(nR.hasSpotSell){sSc+=3.5;reasons.push("Сверху спот-плита продажи: "+nR.label+" ("+fmt(nR.price)+")");}
      else if(nR.spotRemoved){lSc+=2.5;reasons.push("Сверху сняли спот-плиту ("+fmt(nR.price)+") — путь к стопам открыт");}
      else if(nR.isPlus){sSc+=2.5;reasons.push("Сверху зона предложения "+nR.label+" ("+fmt(nR.price)+")");}
    }
    if(nS){
      if(nS.hasSpotBuy){lSc+=3.5;reasons.push("Снизу спот-плита покупки: "+nS.label+" ("+fmt(nS.price)+")");}
      else if(nS.spotRemoved){sSc+=2.5;reasons.push("Снизу сняли спот-покупку ("+fmt(nS.price)+") — спуфинг");}
      else if(nS.isPlus){lSc+=2.5;reasons.push("Снизу зона спроса "+nS.label+" ("+fmt(nS.price)+")");}
    }
    if(lDn.length>lUp.length){sSc+=1.5;reasons.push("Снизу каскад ликвидаций ("+lDn.length+" шт., ближ. "+lDn[0].label+" "+fmt(lDn[0].price)+")");}
    else if(lUp.length>lDn.length){lSc+=1.5;reasons.push("Сверху каскад ликвидаций ("+lUp.length+" шт., ближ. "+lUp[0].label+" "+fmt(lUp[0].price)+")");}
    if(candles.length>=2){
      const lc=candles[candles.length-2], h=Number(lc.high??lc[2]??0), l=Number(lc.low??lc[3]??0), c=Number(lc.close??lc[4]??0);
      if(nR&&h>=nR.bot*0.999&&c<nR.price){sSc+=2;reasons.push("Закрытая свеча дала отбой от "+fmt(nR.price));}
      if(nS&&l>0&&l<=nS.top*1.001&&c>nS.price){lSc+=2;reasons.push("Закрытая свеча откупила пролив от "+fmt(nS.price));}
    }
    if(sSc>=lSc+1.5&&nR){
      const e=nR.bot?(nR.bot+nR.price)/2:nR.price, liqA=lUp.find(x=>x.price>e&&x.price<e*1.012);
      const stop=Math.max(nR.top||nR.price,liqA?liqA.price:e)*1.0022;
      const rawT=[].concat(lDn.map(x=>x.price*1.0005), nS?[nS.price*1.001]:[]).filter(p=>p<e*0.997).sort((a,b)=>b-a);
      const uniqT=[]; rawT.forEach(p=>{if(!uniqT.length||p<uniqT[uniqT.length-1]*0.9975)uniqT.push(p);});
      const tp1=uniqT[0]||e*0.992, tp2=uniqT[1]||tp1*0.994, tp3=uniqT[2]||tp2*0.994;
      return {dir:"SHORT",title:"ШОРТ ЛИМИТКОЙ ОТ СОПРОТИВЛЕНИЯ",entry:e,stop,tp1,tp2,tp3,reasons};
    }
    if(lSc>=sSc+1.5&&nS){
      const e=nS.top?(nS.top+nS.price)/2:nS.price, liqB=lDn.find(x=>x.price<e&&x.price>e*0.988);
      const stop=Math.min(nS.bot||nS.price,liqB?liqB.price:e)*0.9978;
      const rawT=[].concat(lUp.map(x=>x.price*0.9995), nR?[nR.price*0.999]:[]).filter(p=>p>e*1.003).sort((a,b)=>a-b);
      const uniqT=[]; rawT.forEach(p=>{if(!uniqT.length||p>uniqT[uniqT.length-1]*1.0025)uniqT.push(p);});
      const tp1=uniqT[0]||e*1.008, tp2=uniqT[1]||tp1*1.006, tp3=uniqT[2]||tp2*1.006;
      return {dir:"LONG",title:"ЛОНГ ЛИМИТКОЙ ОТ ПОДДЕРЖКИ",entry:e,stop,tp1,tp2,tp3,reasons};
    }
    return {dir:"WAIT",title:"ОЖИДАНИЕ ВНЕ ПОЗИЦИИ (РАСПИЛ)",reasons:reasons.length?reasons:["Цена ("+fmt(price)+") между зонами, ждём подход к "+(nR?fmt(nR.price):"уровню")]};
  }
  function render(sym,plan,lock,onReset){
    const box=getBox(), col=plan.dir==="SHORT"?"#ef4444":(plan.dir==="LONG"?"#10b981":"#f59e0b");
    box.style.borderColor=col; const mins=lock?Math.max(1,Math.ceil((lock.expiresAt-Date.now())/60000)):0;
    const rows=plan.reasons.map(r=>"<div style=\"margin-bottom:3px\">• "+r+"</div>").join("");
    let trade="";
    if(plan.dir==="SHORT"||plan.dir==="LONG"){
      const rsk=pct(plan.stop,plan.entry), rew=pct(plan.tp2,plan.entry), rr=(parseFloat(rew)/Math.max(0.05,parseFloat(rsk))).toFixed(1);
      trade="<div style=\"margin-top:8px;padding:8px;background:rgba(255,255,255,0.04);border-radius:6px;font-family:monospace\">"
        +"<div>Лимитка (Maker): "+fmt(plan.entry)+"</div>"
        +"<div>Стоп ("+rsk+"): <span style=\"color:#f87171\">"+fmt(plan.stop)+"</span></div>"
        +"<div>Тейк 1 (50%): <span style=\"color:#34d399\">"+fmt(plan.tp1)+"</span></div>"
        +"<div>Тейк 2 (30%): <span style=\"color:#34d399\">"+fmt(plan.tp2)+"</span></div>"
        +"<div>Тейк 3 (20%): <span style=\"color:#34d399\">"+fmt(plan.tp3)+"</span> (R/R 1:"+rr+")</div></div>";
    }
    box.innerHTML="<div style=\"display:flex;justify-content:space-between;align-items:center;margin-bottom:6px\"><span style=\"color:#38bdf8;font-weight:600\">ТАКТИЧЕСКИЙ ПЛАН ("+sym+")</span><button id=\"taResetBtn\" style=\"background:#162236;border:1px solid #38bdf8;color:#7dd3fc;border-radius:5px;padding:2px 8px;font-size:11px;cursor:pointer\">Пересчитать</button></div>"
      +"<div style=\"color:"+col+";font-weight:600;margin-bottom:4px\">"+plan.title+"</div>"
      +"<div style=\"color:#94a3b8;font-size:11px;margin-bottom:6px\">Заморозка сценария: ещё "+mins+" мин</div>"+rows+trade;
    const btn=document.getElementById("taResetBtn"); if(btn)btn.onclick=onReset;
  }
  function refresh(){
    const tEl=document.getElementById("activeCoinTitle");
    const coin=st.coin||(tEl?tEl.textContent.trim():"")||(window.curCoin?String(window.curCoin):"BTC");
    const sym=coin.replace("/USDT:USDT","").replace("/USDT","").replace("USDT","")||"COIN";
    const ctx=extract(); if(!ctx)return;
    const locks=load(), now=Date.now(); let lock=locks[sym];
    if(lock&&lock.plan&&lock.expiresAt>now){
      const p=lock.plan;
      if((p.dir==="SHORT"&&(ctx.price>=p.stop||ctx.price<=p.tp3))||(p.dir==="LONG"&&(ctx.price<=p.stop||ctx.price>=p.tp3)))lock=null;
    }else lock=null;
    if(!lock){const plan=buildPlan(ctx);lock={sym,expiresAt:plan.dir==="WAIT"?now+180000:now+LOCK_MS,plan};locks[sym]=lock;save(locks);}
    render(sym,lock.plan,lock,()=>{const f=load();delete f[sym];save(f);refresh();});
  }
  const origFetch=window.fetch;
  window.fetch=async function(...args){
    const url=String(args[0]||""), resp=await origFetch.apply(this,args);
    try{resp.clone().json().then(d=>{if(url.includes("/api/candles")){const m=url.match(/coin=([^&]+)/);if(m)st.coin=decodeURIComponent(m[1]);st.d=d;refresh();}else if(url.includes("/api/symbol")&&d&&d.selectedCoin){st.coin=d.selectedCoin;refresh();}}).catch(()=>{});}catch(e){}
    return resp;
  };
})();