const fs = require("fs");
let srv = fs.readFileSync("server.js", "utf8");

if (!srv.includes("analyzeElliottWaves")) {
  srv = srv.replace(
    "res.json(data);",
    "data.elliott = liqZones.analyzeElliottWaves(data.candles);\n    res.json(data);"
  );
  fs.writeFileSync("server.js", srv, "utf8");
}
console.log("SERVER_ELLIOTT_PATCHED_OK");
