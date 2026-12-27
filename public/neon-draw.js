(function(){
  const cw=document.querySelector(".chart-wrap"),cl=document.querySelector(".chart-layout");
  if(!cw||!cl)return;
  ["neonDrawBar","neonDrawCanvas"].forEach(id=>{const e=document.getElementById(id);if(e)e.remove();});
  const cv=document.createElement("canvas");cv.id="neonDrawCanvas";
  cv.style.cssText="position:absolute;inset:0;width:100%;height:100%;z-index:30;pointer-events:none;cursor:crosshair;";
  cw.appendChild(cv);const ctx=cv.getContext("2d");
  const bar=document.createElement("div");bar.id="neonDrawBar";
  bar.style.cssText="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:8px 0 4px;padding:6px 10px;background:#0b1322;border:1px solid #00f5d4;box-shadow:0 0 10px rgba(0,245,212,.2);border-radius:8px;font-size:12px;";
  bar.innerHTML='<button id="ndT" style="border-color:#00f5d4;color:#00f5d4;font-weight:bold;padding:4px 10px">✏️ Рисовать: ВЫКЛ</button><select id="ndM" style="background:#09111e;color:#fff;border:1px solid #2b4c7e;border-radius:5px;padding:4px"><option value="cursor">🖱️ Курсор мышки</option><option value="brush">🖌️ Кисть</option><option value="hline">➖ Уровень (с ценой)</option><option value="line">📏 Линия</option><option value="rect">▭ Зона</option></select><div id="ndC" style="display:flex;gap:5px"><span data-c="#00f5d4" style="width:16px;height:16px;border-radius:50%;background:#00f5d4;box-shadow:0 0 8px #00f5d4;cursor:pointer;border:2px solid #fff"></span><span data-c="#ff1744" style="width:16px;height:16px;border-radius:50%;background:#ff1744;box-shadow:0 0 8px #ff1744;cursor:pointer;border:2px solid transparent"></span><span data-c="#2979ff" style="width:16px;height:16px;border-radius:50%;background:#2979ff;box-shadow:0 0 8px #2979ff;cursor:pointer;border:2px solid transparent"></span><span data-c="#00ff88" style="width:16px;height:16px;border-radius:50%;background:#00ff88;box-shadow:0 0 8px #00ff88;cursor:pointer;border:2px solid transparent"></span><span data-c="#ffea00" style="width:16px;height:16px;border-radius:50%;background:#ffea00;box-shadow:0 0 8px #ffea00;cursor:pointer;border:2px solid transparent"></span><span data-c="#e040fb" style="width:16px;height:16px;border-radius:50%;background:#e040fb;box-shadow:0 0 8px #e040fb;cursor:pointer;border:2px solid transparent"></span></div><input id="ndS" type="range" min="1" max="10" value="2" style="width:60px;accent-color:#00f5d4"><span id="ndV" style="color:#fff;font-weight:bold">2px</span><button id="ndF" style="padding:4px 8px;border-color:#ffd166;color:#ffd166;font-weight:bold">↩️ Удалить по очереди (0)</button><button id="ndX" style="padding:4px 8px;border-color:#ff4d6d;color:#ff4d6d">🗑️ Все</button>';
  cl.parentNode.insertBefore(bar,cl);

  let act=false,mode="brush",col="#00f5d4",lw=2,cur=null,wv=null,st={},lastPx=null;
  const tfS={"5m":300,"15m":900,"1h":3600,"2h":7200,"4h":14400,"1d":86400};
  try{st=JSON.parse(localStorage.getItem("radar_nd_final_v1")||"{}");}catch(e){}

  const coin=()=>{const el=document.getElementById("activeCoinTitle");return (el&&el.textContent?el.textContent.trim():String(window.curCoin||"BTC")).toUpperCase();};
  const tf=()=>{const b=document.querySelector("#tfGroup .tf-btn.active");return b?b.dataset.tf:(window.curTf||"15m");};
  const step=()=>tfS[tf()]||900;
  const list=()=>{const c=coin();if(!st[c])st[c]=[];return st[c];};
  const save=()=>{try{localStorage.setItem("radar_nd_final_v1",JSON.stringify(st));}catch(e){}const b=document.getElementById("ndF");if(b)b.textContent="↩️ Удалить по очереди ("+list().length+")";};

  // Пропускаем колесико мыши на график и сразу обновляем рисунок
  cv.addEventListener("wheel",e=>{const mc=document.getElementById("mainChart");if(mc)mc.dispatchEvent(new WheelEvent("wheel",e));scheduleDraw();},{passive:true});

  function getRef(){
    if(!window.mChart)return null;
    const ts=window.mChart.timeScale(),lt=Number(window.lastCandleTime||0);
    if(!lt)return null;
    const lx=ts.timeToCoordinate(lt),px=ts.timeToCoordinate(lt-step());
    if(lx===null||!Number.isFinite(lx))return null;
    const bw=(px!==null&&Number.isFinite(px)&&(lx-px)>0.2)?(lx-px):8;
    return {lt,lx,bw};
  }
  function toPt(x,y){
    if(!window.mCandles)return null;
    const p=window.mCandles.coordinateToPrice(y),ref=getRef();
    if(p===null||!Number.isFinite(p)||!ref)return null;
    return {t:Math.round(ref.lt+((x-ref.lx)/ref.bw)*step()),p};
  }
  function toPx(pt){
    if(!pt||!window.mCandles)return null;
    const y=window.mCandles.priceToCoordinate(pt.p),ref=getRef();
    if(y===null||!Number.isFinite(y)||!ref)return null;
    const x=ref.lx+((pt.t-ref.lt)/step())*ref.bw;
    return Number.isFinite(x)?{x,y}:null;
  }

  function neon(fn,c,w){
    ctx.beginPath();if(!fn())return;
    ctx.strokeStyle=c;ctx.lineWidth=w;ctx.shadowColor=c;ctx.shadowBlur=12;ctx.globalAlpha=1;ctx.stroke();
    ctx.beginPath();fn();
    ctx.strokeStyle="#fff";ctx.lineWidth=Math.max(1,w*.35);ctx.shadowBlur=0;ctx.globalAlpha=.8;ctx.stroke();
  }
  function draw(s){
    ctx.save();ctx.lineCap="round";ctx.lineJoin="round";
    if(s.m==="brush"&&Array.isArray(s.pts))neon(()=>{let ok=false;s.pts.forEach(a=>{const p=toPx(a);if(p){ok?ctx.lineTo(p.x,p.y):(ctx.moveTo(p.x,p.y),ok=true);}});return ok;},s.c,s.w);
    if(s.m==="line"){const a=toPx(s.p1),b=toPx(s.p2);if(a&&b)neon(()=>{ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);return true;},s.c,s.w);}
    if(s.m==="hline"&&window.mCandles){const y=window.mCandles.priceToCoordinate(s.p);if(y!==null&&Number.isFinite(y)){const re=cv.width-68;neon(()=>{ctx.moveTo(0,y);ctx.lineTo(re,y);return true;},s.c,s.w);ctx.shadowBlur=0;ctx.globalAlpha=1;ctx.fillStyle=s.c;ctx.fillRect(re,y-9,66,18);ctx.fillStyle="#040812";ctx.font="bold 11px sans-serif";ctx.fillText(Number(s.p).toFixed(s.p<1?4:(s.p<100?3:2)),re+4,y+4);}}
    if(s.m==="rect"){const a=toPx(s.p1),b=toPx(s.p2);if(a&&b){const x=Math.min(a.x,b.x),y=Math.min(a.y,b.y),w=Math.abs(b.x-a.x),h=Math.abs(b.y-a.y);neon(()=>{ctx.rect(x,y,w,h);return true;},s.c,s.w);ctx.fillStyle=s.c;ctx.globalAlpha=.14;ctx.fillRect(x,y,w,h);}}
    if(s.m==="waves"&&Array.isArray(s.pts)){const ps=s.pts.map(toPx).filter(Boolean);if(ps.length>1)neon(()=>{ctx.moveTo(ps[0].x,ps[0].y);ps.slice(1).forEach(p=>ctx.lineTo(p.x,p.y));return true;},s.c,s.w);ctx.globalAlpha=1;ps.forEach((p,i)=>{if(!i)return;ctx.font="bold 12px sans-serif";ctx.shadowColor=s.c;ctx.shadowBlur=8;ctx.fillStyle=s.c;ctx.fillText("("+i+")",p.x-8,ps[i].y<ps[i-1].y?p.y-10:p.y+16);});}
    ctx.restore();
  }

  let lc="",queued=false;
  window.redrawNeonDraw=function(){
    queued=false;
    const r=cw.getBoundingClientRect();
    if(cv.width!==Math.round(r.width)||cv.height!==Math.round(r.height)){cv.width=Math.round(r.width);cv.height=Math.round(r.height);}
    const c=coin();if(c!==lc){lc=c;cur=null;wv=null;save();}
    ctx.clearRect(0,0,cv.width,cv.height);
    const items=list();
    if(!items.length&&!cur&&!wv)return;
    items.forEach(draw);if(cur)draw(cur);if(wv)draw(wv);
  };
  function scheduleDraw(){if(!queued){queued=true;requestAnimationFrame(window.redrawNeonDraw);}}

  // Перерисовываем только при движении мыши по графику, скролле или изменении окна (0% нагрузки в простое!)
  cw.addEventListener("mousemove",()=>{if(list().length||cur||wv)scheduleDraw();},{passive:true});
  cw.addEventListener("wheel",scheduleDraw,{passive:true});
  window.addEventListener("resize",scheduleDraw);
  setTimeout(scheduleDraw,300);

  document.getElementById("ndT").onclick=e=>{act=!act;wv=null;cv.style.pointerEvents=act?"auto":"none";e.target.textContent="✏️ Рисовать: "+(act?"ВКЛ":"ВЫКЛ");e.target.style.background=act?"rgba(0,245,212,.25)":"transparent";scheduleDraw();};
  document.getElementById("ndM").onchange=e=>{mode=e.target.value;wv=null;scheduleDraw();};
  document.querySelectorAll("#ndC span").forEach(s=>s.onclick=()=>{document.querySelectorAll("#ndC span").forEach(x=>x.style.borderColor="transparent");s.style.borderColor="#fff";col=s.dataset.c;});
  document.getElementById("ndS").oninput=e=>{lw=+e.target.value;document.getElementById("ndV").textContent=lw+"px";};
  document.getElementById("ndF").onclick=()=>{if(wv){wv=null;scheduleDraw();return;}if(list().length){list().pop();save();scheduleDraw();}};
  document.getElementById("ndX").onclick=()=>{st[coin()]=[];cur=null;wv=null;save();scheduleDraw();};

  cv.onmousedown=e=>{
    if(!act||e.button!==0)return;
    const r=cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top,p=toPt(x,y);
    if(!p)return;
    lastPx={x,y};
    if(mode==="hline"){list().push({m:"hline",p:p.p,c:col,w:lw});save();scheduleDraw();return;}
    if(mode==="cursor"){
  const items=list();
  for(let i=items.length-1;i>=0;i--){
    const s=items[i];
    if(s.m==="line"||s.m==="rect"){
      const a=toPx(s.p1),b=toPx(s.p2);
      if(!a||!b)continue;
      if(Math.hypot(x-b.x,y-b.y)<=18){cur={drag:s,mode:"end",key:"p2"};return;}
      if(Math.hypot(x-a.x,y-a.y)<=18){cur={drag:s,mode:"end",key:"p1"};return;}
      const minX=Math.min(a.x,b.x)-12,maxX=Math.max(a.x,b.x)+12,minY=Math.min(a.y,b.y)-12,maxY=Math.max(a.y,b.y)+12;
      if(x>=minX&&x<=maxX&&y>=minY&&y<=maxY){cur={drag:s,mode:"move",st:p,p1:{...s.p1},p2:{...s.p2}};return;}
    }else if(s.m==="hline"&&window.mCandles){
      const hy=window.mCandles.priceToCoordinate(s.p);
      if(hy!==null&&Math.abs(y-hy)<=14){cur={drag:s,mode:"hline"};return;}
    }else if(s.m==="brush"&&Array.isArray(s.pts)){
      if(s.pts.some(v=>{const p=toPx(v);return p&&Math.hypot(x-p.x,y-p.y)<=16;})){
        cur={drag:s,mode:"brush",st:p,pts:s.pts.map(v=>({...v}))};return;
      }
    }
  }
  return;
}if(mode==="waves"){
      if(!wv)wv={m:"waves",pts:[p,p],c:col,w:lw};
      else{wv.pts[wv.pts.length-1]=p;if(wv.pts.length>=6){list().push(wv);wv=null;save();}else wv.pts.push(p);}
      scheduleDraw();return;
    }
    cur={m:mode,p1:p,p2:p,pts:[p],c:col,w:lw};scheduleDraw();
  };
  window.addEventListener("mousemove",e=>{
    if(!wv&&!cur)return;
    const r=cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top,p=toPt(x,y);
    if(!p)return;
    if(wv){wv.pts[wv.pts.length-1]=p;scheduleDraw();}
    if(cur&&cur.drag){if(cur.mode==="end")cur.drag[cur.key]=p;else if(cur.mode==="hline")cur.drag.p=p.p;else if(cur.mode==="move"){const dt=p.t-cur.st.t,dp=p.p-cur.st.p;cur.drag.p1={t:cur.p1.t+dt,p:cur.p1.p+dp};cur.drag.p2={t:cur.p2.t+dt,p:cur.p2.p+dp};}else if(cur.mode==="brush"){const dt=p.t-cur.st.t,dp=p.p-cur.st.p;cur.drag.pts=cur.pts.map(v=>({t:v.t+dt,p:v.p+dp}));}scheduleDraw();return;}if(cur){
      if(cur.m==="brush"){if(!lastPx||Math.hypot(x-lastPx.x,y-lastPx.y)>=3){cur.pts.push(p);lastPx={x,y};scheduleDraw();}}
      else{cur.p2=p;scheduleDraw();}
    }
  });
  window.addEventListener("mouseup",()=>{if(cur&&cur.drag){if(cur.mode==="end")cur.drag[cur.key]=p;else if(cur.mode==="hline")cur.drag.p=p.p;else if(cur.mode==="move"){const dt=p.t-cur.st.t,dp=p.p-cur.st.p;cur.drag.p1={t:cur.p1.t+dt,p:cur.p1.p+dp};cur.drag.p2={t:cur.p2.t+dt,p:cur.p2.p+dp};}else if(cur.mode==="brush"){const dt=p.t-cur.st.t,dp=p.p-cur.st.p;cur.drag.pts=cur.pts.map(v=>({t:v.t+dt,p:v.p+dp}));}scheduleDraw();return;}if(cur){if(!cur.drag)list().push(cur);cur=null;lastPx=null;save();scheduleDraw();}});
})();




