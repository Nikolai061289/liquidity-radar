const fs = require("fs");
let html = fs.readFileSync("public/index.html", "utf8");

const panelHtml = `
 <section id="scenarioBox" style="border-left:4px solid #54d6ad">
  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
    <h3 style="margin:0">Анализатор кластеров ликвидности и точек реакции</h3>
    <span id="scenarioBias" class="status" style="font-weight:bold">Анализ данных...</span>
  </div>
  <p id="scenarioText" style="margin:10px 0 6px 0;font-size:15px;line-height:1.45">Ожидание расчёта уровней...</p>
  <small class="muted">Справочный расчёт на основе совпадения полок стопов, крупных лимиток в стакане и RSI. Не является финансовой гарантией — всегда проверяйте отмену сценария.</small>
 </section>
`;

if (!html.includes("scenarioBox")) {
  html = html.replace('<div id="priceChart"', panelHtml.trim() + '\n  <div id="priceChart"');
  html = html.replace(
    'drawWallLines();',
    'drawWallLines(); if (data.scenario) { $("scenarioBias").textContent = data.scenario.bias; $("scenarioBias").className = data.scenario.bias.includes("SHORT") ? "red" : data.scenario.bias.includes("LONG") ? "green" : "status"; $("scenarioText").textContent = data.scenario.summary; }'
  );
  fs.writeFileSync("public/index.html", html, "utf8");
}
console.log("SCENARIO_UI_OK");
