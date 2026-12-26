const fs = require("fs");
const reb = fs.readFileSync("rebuild-clean.js", "utf8");
const idx = reb.indexOf("soundToggle");
console.log("=== REB BUTTONS ===");
console.log(reb.slice(Math.max(0, idx - 250), idx + 150));

const srv = fs.readFileSync("server.js", "utf8");
const sIdx = srv.indexOf("calcPivotLevels");
console.log("\n=== SRV PIVOTS ===");
console.log(srv.slice(Math.max(0, sIdx - 120), sIdx + 350));
