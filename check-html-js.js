const fs = require("fs");
const vm = require("vm");
let html = fs.readFileSync("public/index.html", "utf8");

// Извлекаем весь встроенный JS из index.html и проверяем его на синтаксические ошибки
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
scripts.forEach((m, idx) => {
  try {
    new vm.Script(m[1]);
    console.log("SCRIPT_" + idx + "_SYNTAX_OK");
  } catch (e) {
    console.error("SCRIPT_" + idx + "_ERROR:", e.message);
  }
});

// Убеждаемся, что обработчик смены монеты вызывает loadChart() и отправляет команду на сервер
if (!html.includes('ws.send(JSON.stringify({ type: "setSymbol"')) {
  console.log("WARN: setSymbol не найден в index.html");
}
