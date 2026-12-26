const fs = require("fs");
const path = require("path");

// Резервная копия
const bDir = path.join(__dirname, "_backup_strong_80");
if (!fs.existsSync(bDir)) fs.mkdirSync(bDir, { recursive: true });
["deep-mtf.js", "liq-zones.js", "rebuild-clean.js"].forEach(f => {
  if (fs.existsSync(f)) fs.copyFileSync(f, path.join(bDir, f));
});

// 1. Обновляем deep-mtf.js: строгий порог отбора >= 80% + отображение точного % силы в подписи
let mtf = fs.readFileSync("deep-mtf.js", "utf8");
mtf = mtf.replace(
  "const spaced = [];\n  for (const cand of byStrength) {",
  "const spaced = [];\n  for (const cand of byStrength) {\n    if (cand.strength < 80) continue;"
);
mtf = mtf.replace(
  'const label = (s >= 78 ? "Smart Zone +" : "Smart Zone") + (topTag ? " (" + topTag + ")" : "");',
  'const label = "Smart Zone + (" + (topTag || "STRONG") + ") [" + s + "%]";'
);
fs.writeFileSync("deep-mtf.js", mtf, "utf8");
console.log("[OK] deep-mtf.js: оставлены только сильные зоны >= 80%");

// 2. Обновляем liq-zones.js: отсеиваем слабые локальные зоны без подтверждения (plus/hot)
let lz = fs.readFileSync("liq-zones.js", "utf8");
lz = lz.replace(
  "const supply = finalZones.filter(z => z.side === \"SUPPLY\")",
  "const supply = finalZones.filter(z => z.side === \"SUPPLY\" && (z.plus || z.hot))"
);
lz = lz.replace(
  "const demand = finalZones.filter(z => z.side === \"DEMAND\")",
  "const demand = finalZones.filter(z => z.side === \"DEMAND\" && (z.plus || z.hot))"
);
fs.writeFileSync("liq-zones.js", lz, "utf8");
console.log("[OK] liq-zones.js: локальные слабые зоны отфильтрованы");

// 3. Обновляем rebuild-clean.js: клиентский фильтр >= 80% по умолчанию + кнопка на панели
let reb = fs.readFileSync("rebuild-clean.js", "utf8");
if (!reb.includes("strong80Mode")) {
  reb = reb.replace("mtfOnlyMode=false;", "mtfOnlyMode=false,strong80Mode=true;");
  reb = reb.replace(
    '<button id="mtfModeBtn" style="border-color:#7ae0ff;color:#7ae0ff;font-weight:bold">Зоны: ВСЕ (Лок+4H/1D)</button>',
    '<button id="mtfModeBtn" style="border-color:#7ae0ff;color:#7ae0ff;font-weight:bold">Зоны: ВСЕ (Лок+4H/1D)</button><button id="strong80Btn" style="border-color:#00ff88;color:#00ff88;background:rgba(0,255,136,0.16);font-weight:bold">Сила: ТОЛЬКО 80%+</button>'
  );
  reb = reb.replace(
    'if(typeof renderOverlay==="function")renderOverlay();}); document.addEventListener("click",function(ev){var b=ev.target&&ev.target.closest?ev.target.closest("#mtfModeBtn"):null;',
    'if(typeof renderOverlay==="function")renderOverlay();}); document.addEventListener("click",function(ev){var sb=ev.target&&ev.target.closest?ev.target.closest("#strong80Btn"):null;if(sb){strong80Mode=!strong80Mode;sb.textContent=strong80Mode?"Сила: ТОЛЬКО 80%+":"Сила: ВСЕ";sb.style.background=strong80Mode?"rgba(0,255,136,0.16)":"transparent";if(typeof renderOverlay==="function")renderOverlay();return;}var b=ev.target&&ev.target.closest?ev.target.closest("#mtfModeBtn"):null;'
  );
  reb = reb.replace(
    'const isMtf = /\\b(4H|1D)\\b/.test(z.label||""); if(mtfOnlyMode && !isMtf) continue;',
    'const isMtf = /\\b(4H|1D)\\b/.test(z.label||""); if(mtfOnlyMode && !isMtf) continue; const zStr = Number(z.strength || (z.hot ? 90 : (z.plus ? 80 : 50))); if(strong80Mode && zStr < 80) continue;'
  );
  fs.writeFileSync("rebuild-clean.js", reb, "utf8");
  console.log("[OK] rebuild-clean.js: фильтр ТОЛЬКО 80%+ включен по умолчанию");
}
