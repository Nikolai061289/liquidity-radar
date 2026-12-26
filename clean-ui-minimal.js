const fs = require("fs");

function cleanInterface(filePath) {
  if (!fs.existsSync(filePath)) return;
  let c = fs.readFileSync(filePath, "utf8");

  // 1. Удаляем лишние кнопки переключателей режимов из шапки графика
  c = c.replace(/<button id="(spotModeBtn|mtfModeBtn|strong80Btn|stepPivBtn)"[\s\S]*?<\/button>/g, "");

  // 2. Сбрасываем принудительный spotOnlyMode в false, чтобы спотовые плиты и старшие зоны всегда работали в единой сильной связке
  c = c.replace(/spotOnlyMode\s*=\s*true/g, "spotOnlyMode=false");
  c = c.replace(/window\.mtfOnlyMode\s*=\s*true/g, "window.mtfOnlyMode=false");

  // 3. Скрываем слабый текстовый блок сценария (пункт 9), если он присутствует в разметке
  c = c.replace(/id="scenarioBox"/g, 'id="scenarioBox" style="display:none"');

  fs.writeFileSync(filePath, c, "utf8");
  console.log("[OK] Лишние кнопки и функции убраны из:", filePath);
}

cleanInterface("rebuild-clean.js");
cleanInterface("public/index.html");
