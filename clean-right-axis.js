const fs = require("fs");

// 1. В deep-mtf.js: разносим зоны по всей высоте графика (шаг 8% на 4H/1D, макс 5 зон сверху и 5 снизу -> автоматически зацепят низы 13-18 и верха 33-40!)
let mtf = fs.readFileSync("deep-mtf.js", "utf8");
mtf = mtf.replace(/const minGapPct\s*=\s*isHTF\s*\?\s*[0-9.]+\s*:\s*[0-9.]+;/, "const minGapPct = isHTF ? 0.085 : 0.025;");
mtf = mtf.replace(/const maxPerSide\s*=\s*isHTF\s*\?\s*[0-9]+\s*:\s*[0-9]+;/, "const maxPerSide = isHTF ? 5 : 4;");
fs.writeFileSync("deep-mtf.js", mtf, "utf8");
console.log("[1/2] deep-mtf.js: шаг зон увеличен до 8.5%, лимит 5 сверху / 5 снизу (захватит глубокие низы ~13.7)");

// 2. В rebuild-clean.js и public/index.html: убираем длинный текст из правой шкалы (оставляем только чистую цену на оси, а название — внутри зоны)
function cleanRightAxis(filePath) {
  if (!fs.existsSync(filePath)) return;
  let c = fs.readFileSync(filePath, "utf8");
  c = c.replace('title: z.label || "Smart Zone +"', 'title: ""');
  fs.writeFileSync(filePath, c, "utf8");
  console.log("[2/2] Правая шкала очищена от длинных плашек в:", filePath);
}

cleanRightAxis("rebuild-clean.js");
cleanRightAxis("public/index.html");
