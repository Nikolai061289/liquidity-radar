const fs = require("fs");
const path = require("path");

const rebPath = path.join(__dirname, "rebuild-clean.js");
let reb = fs.readFileSync(rebPath, "utf8");

if (!reb.includes("NEON_THEME_ACTIVE")) {
  // 1. Делаем свечи и линии на графике максимально яркими и неоновыми
  reb = reb
    .replace(/#0c1118/g, "#060911")
    .replace(/#182230/g, "#131c2e")
    .replace(/#26a69a/g, "#00ff88")
    .replace(/#ef5350/g, "#ff2a6d")
    .replace(/#54d6ad/g, "#00f5d4")
    .replace(/#48d6a0/g, "#00ff88")
    .replace(/#ff7777/g, "#ff2a6d")
    .replace(/#ffd166/g, "#ffd60a")
    .replace(/rgba\(220,\s*53,\s*69,\s*0\.24\)/g, "rgba(255, 42, 109, 0.34)")
    .replace(/rgba\(40,\s*167,\s*69,\s*0\.24\)/g, "rgba(0, 255, 136, 0.32)")
    .replace(/#c9303e/g, "#ff0055")
    .replace(/#238b4e/g, "#00c853");

  // 2. Добавляем неоновый CSS для карточек, заголовков, кнопок и рамок
  const neonCss = `
  /* NEON_THEME_ACTIVE */
  body{background:radial-gradient(circle at top,#0d1629 0%,#05080f 100%) !important;color:#f0f6ff !important}
  header{background:linear-gradient(90deg,#091122,#111d36) !important;border-bottom:1px solid #00f5d4 !important;box-shadow:0 0 20px rgba(0,245,212,0.22) !important}
  h1{color:#00f5d4 !important;text-shadow:0 0 12px rgba(0,245,212,0.75) !important}
  h3{color:#7ae0ff !important;text-shadow:0 0 8px rgba(122,224,255,0.35)}
  .card,section{background:rgba(12,20,36,0.92) !important;border:1px solid #1e3557 !important;box-shadow:0 0 18px rgba(0,180,255,0.12) !important}
  .chart-wrap{border:1px solid #00f5d4 !important;box-shadow:0 0 24px rgba(0,245,212,0.2) !important}
  .route-box{background:#0a1324 !important;border-left:4px solid #00f5d4 !important;box-shadow:inset 0 0 15px rgba(0,245,212,0.12)}
  button,select,input{background:#101c33 !important;border:1px solid #2b4c7e !important;color:#fff !important;transition:all .15s}
  button:hover{border-color:#00f5d4 !important;box-shadow:0 0 12px rgba(0,245,212,0.5) !important}
  .tf-btn.active{background:#00f5d4 !important;color:#05080f !important;box-shadow:0 0 14px rgba(0,245,212,0.85) !important}
  .green,.status{color:#00ff88 !important;text-shadow:0 0 8px rgba(0,255,136,0.5)}
  .red,.error{color:#ff2a6d !important;text-shadow:0 0 8px rgba(255,42,109,0.5)}
  .yellow{color:#ffd60a !important;text-shadow:0 0 8px rgba(255,214,10,0.5)}
  .zone-tag{box-shadow:0 0 10px currentColor !important}
  #candleCountdown{background:#1a1400 !important;color:#ffd60a !important;border:1px solid #ffd60a !important;box-shadow:0 0 10px rgba(255,214,10,0.7) !important}
  `;

  reb = reb.replace("</style>", neonCss + "\n</style>");
  fs.writeFileSync(rebPath, reb, "utf8");
  console.log("[OK] Неоновая палитра применена!");
} else {
  console.log("[OK] Неоновая палитра уже активна");
}
