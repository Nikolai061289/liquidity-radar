const fs = require("fs");

function patchTargetFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  let content = fs.readFileSync(filePath, "utf8");

  // 1. Удаляем старые обрывки кнопок, если были
  content = content.replace(/<button id="(mtfModeBtn|strong80Btn|stepPivBtn)"[\s\S]*?<\/button>/g, "");

  // 2. Вставляем 3 чистых переключателя прямо перед кнопкой Звук: ВКЛ (id="soundToggle")
  const btns = `<button id="mtfModeBtn" onclick="window.mtfOnlyMode=!window.mtfOnlyMode;this.textContent=window.mtfOnlyMode?'Зоны: ТОЛЬКО 4H/1D':'Зоны: ВСЕ (Лок+4H/1D)';this.style.background=window.mtfOnlyMode?'rgba(122,224,255,0.18)':'transparent';if(typeof renderOverlay==='function')renderOverlay();" style="border-color:#7ae0ff;color:#7ae0ff;font-weight:bold">Зоны: ВСЕ (Лок+4H/1D)</button><button id="strong80Btn" onclick="window.strong80Mode=(window.strong80Mode===false);this.textContent=window.strong80Mode!==false?'Сила: 80%+':'Сила: ВСЕ';this.style.background=window.strong80Mode!==false?'rgba(0,255,136,0.18)':'transparent';if(typeof renderOverlay==='function')renderOverlay();" style="border-color:#00ff88;color:#00ff88;background:rgba(0,255,136,0.18);font-weight:bold">Сила: 80%+</button><button id="stepPivBtn" onclick="window.hideStepPivots=!window.hideStepPivots;this.textContent=window.hideStepPivots?'Пивоты: ВЫКЛ':'Пивоты: ЛИНИИ';this.style.background=!window.hideStepPivots?'rgba(255,209,102,0.18)':'transparent';if(typeof renderOverlay==='function')renderOverlay();" style="border-color:#ffd166;color:#ffd166;background:rgba(255,209,102,0.18);font-weight:bold">Пивоты: ЛИНИИ</button>`;

  content = content.replace('<button id="soundToggle"', btns + '<button id="soundToggle"');

  // 3. Добавляем переменную currentStepPivots и сохранение stepPivots из ответа сервера
  if (!content.includes("currentStepPivots")) {
    content = content.replace(
      "currentPivots=new Array()",
      "currentPivots=new Array(),currentStepPivots=new Array()"
    );
    content = content.replace(
      "currentPivots=d.pivots||new Array();",
      "currentPivots=d.pivots||new Array();currentStepPivots=d.stepPivots||new Array();"
    );
  }

  // 4. Добавляем фильтр зон >= 80% и отрисовку длинных ступенчатых пивотов
  if (!content.includes("zStr < 80")) {
    content = content.replace(
      "if(spotOnlyMode && !z.hasStrongSpot && !z.isSpotLiqCombo) continue;",
      'if(spotOnlyMode && !z.hasStrongSpot && !z.isSpotLiqCombo) continue; const isMtf = /\\b(4H|1D)\\b/.test(z.label||""); if(window.mtfOnlyMode && !isMtf) continue; const zStr = Number(z.strength || (z.hot ? 90 : (z.plus ? 80 : 50))); if(window.strong80Mode !== false && zStr < 80) continue;'
    );
  }

  if (!content.includes("currentStepPivots.length")) {
    const stepRender = `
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
        const line=document.createElement("div");
        line.style.cssText="position:absolute;left:"+left+"px;width:"+(right-left)+"px;top:"+y+"px;height:"+(lv.code==="P"?"1.5px":"1px")+";background:"+lv.color+";opacity:"+(seg.isCurrent?"0.82":"0.42")+";pointer-events:none;";
        const lbl=document.createElement("span");
        lbl.textContent=lv.code+" ("+lv.price+")";
        lbl.style.cssText="position:absolute;left:6px;top:-13px;font-size:10px;font-weight:bold;color:"+lv.color+";text-shadow:0 1px 2px #000;white-space:nowrap;";
        line.appendChild(lbl);
        overlay.appendChild(line);
      }
    }
  }
  `;
    content = content.replace("for(const pv of currentPivots){", stepRender + "\n  for(const pv of currentPivots){");
  }

  fs.writeFileSync(filePath, content, "utf8");
  console.log("[OK] Патч применён к:", filePath);
}

patchTargetFile("rebuild-clean.js");
patchTargetFile("public/index.html");
