const fs = require("fs");

function polish(filePath) {
  if (!fs.existsSync(filePath)) return;
  let c = fs.readFileSync(filePath, "utf8");

  // 1. Убираем дублирование старых коротких пивотов, когда включены длинные ступенчатые пивоты
  c = c.replace(
    "for(const pv of currentPivots){",
    "if(window.hideStepPivots || !currentStepPivots.length) for(const pv of currentPivots){"
  );

  // 2. Делаем сильные зоны 80%+ визуально более чёткими и заметными на графике (яркая рамка + насыщенная заливка)
  c = c.replace(
    'box.style.borderStyle="dashed";',
    'box.style.borderStyle="solid";box.style.borderWidth="1.5px";box.style.background=z.side==="SUPPLY"?"rgba(255,42,109,0.22)":"rgba(0,255,136,0.20)";'
  );

  fs.writeFileSync(filePath, c, "utf8");
  console.log("[OK] Отполирован:", filePath);
}

polish("rebuild-clean.js");
polish("public/index.html");
