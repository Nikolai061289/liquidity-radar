const fs = require("fs");

function addGoldenPivots(filePath) {
  if (!fs.existsSync(filePath)) return;
  let c = fs.readFileSync(filePath, "utf8");

  if (c.includes("GOLD ")) {
    console.log("[SKIP] Золотые пивоты уже добавлены в:", filePath);
    return;
  }

  const oldLine = 'const line=document.createElement("div");\n        line.style.cssText="position:absolute;left:"+left+"px;width:"+(right-left)+"px;top:"+y+"px;height:"+(lv.code==="P"?"1.5px":"1px")+";background:"+lv.color+";opacity:"+(seg.isCurrent?"0.82":"0.42")+";pointer-events:none;";\n        const lbl=document.createElement("span");\n        lbl.textContent=lv.code+" ("+lv.price+")";';

  const newLine = `const isGold = seg.isCurrent && (currentZones || []).some(z => {
          const zMid = (Number(z.top) + Number(z.bottom)) / 2;
          return zMid > 0 && Math.abs(zMid - Number(lv.price)) / zMid <= 0.0085;
        });
        const line=document.createElement("div");
        line.style.cssText="position:absolute;left:"+left+"px;width:"+(right-left)+"px;top:"+y+"px;height:"+(isGold?"2px":(lv.code==="P"?"1.5px":"1px"))+";background:"+(isGold?"#ffd60a":lv.color)+";opacity:"+(seg.isCurrent?(isGold?"1":"0.82"):"0.42")+";box-shadow:"+(isGold?"0 0 8px rgba(255,214,10,0.85)":"none")+";pointer-events:none;";
        const lbl=document.createElement("span");
        lbl.textContent=(isGold?"★ GOLD ":"")+lv.code+" ("+lv.price+")";`;

  if (c.includes('lbl.textContent=lv.code+" ("+lv.price+")";')) {
    c = c.replace(oldLine, newLine);
    // Резервная замена на случай отличающихся отступов
    if (!c.includes("isGold")) {
      c = c.replace(
        'const line=document.createElement("div");',
        'const isGold = seg.isCurrent && (currentZones || []).some(z => { const zMid = (Number(z.top) + Number(z.bottom)) / 2; return zMid > 0 && Math.abs(zMid - Number(lv.price)) / zMid <= 0.0085; }); const line=document.createElement("div");'
      );
      c = c.replace(
        'lbl.textContent=lv.code+" ("+lv.price+")";',
        'if(isGold){line.style.height="2px";line.style.background="#ffd60a";line.style.boxShadow="0 0 8px rgba(255,214,10,0.85)";lbl.style.color="#ffd60a";} lbl.textContent=(isGold?"★ GOLD ":"")+lv.code+" ("+lv.price+")";'
      );
    }
    fs.writeFileSync(filePath, c, "utf8");
    console.log("[OK] Подсветка Золотых пивотов внедрена в:", filePath);
  } else {
    console.log("[WARN] Якорь отрисовки пивотов не найден в:", filePath);
  }
}

addGoldenPivots("rebuild-clean.js");
addGoldenPivots("public/index.html");
