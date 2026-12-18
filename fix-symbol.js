const fs = require("fs");
let html = fs.readFileSync("public/index.html", "utf8");

const symbolHandler = `
$("symbol").onchange = () => {
  const sym = $("symbol").value;
  $("status").textContent = "Переключение на " + sym + "...";
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: "setSymbol", symbol: sym }));
  }
  loadChart();
};
`;

if (!html.includes('type: "setSymbol"')) {
  html = html.replace("connect();", symbolHandler.trim() + "\nconnect();");
  fs.writeFileSync("public/index.html", html, "utf8");
  console.log("SYMBOL_HANDLER_RESTORED_OK");
} else {
  console.log("ALREADY_EXISTS");
}
