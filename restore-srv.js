const fs = require("fs");
let srv = fs.readFileSync("server.before-auth.js", "utf8");

const authCode = `
const SITE_USER = "admin";
const SITE_PASS = "radar2026";

function checkAuth(req) {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Basic ")) return false;
  const decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
  const idx = decoded.indexOf(":");
  if (idx === -1) return false;
  return decoded.slice(0, idx) === SITE_USER && decoded.slice(idx + 1) === SITE_PASS;
}

app.use((req, res, next) => {
  if (checkAuth(req)) return next();
  res.set("WWW-Authenticate", 'Basic realm="LIQUIDITY RADAR PRO 3.0"');
  res.status(401).send("Доступ закрыт. Введите логин и пароль.");
});
`;

srv = srv.replace(
  'app.use(express.static(path.join(__dirname, "public")));',
  authCode.trim() + '\n\napp.use(express.static(path.join(__dirname, "public")));'
);

srv = srv.replace("const PORT = 3000;", "const PORT = process.env.PORT || 3000;");

srv = srv.replace(
  "data.scenario = liqZones.buildMarketScenario(data.candles, engine.results, z.volumeNodes, z.stopPools);",
  "data.scenario = liqZones.buildMarketScenario(data.candles, engine.results, z.volumeNodes, z.stopPools); data.elliott = liqZones.analyzeElliottWaves(data.candles);"
);

fs.writeFileSync("server.js", srv, "utf8");
console.log("SERVER_RESTORED_OK");
