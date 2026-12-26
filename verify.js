const fs = require("fs");
const http = require("http");

const html = fs.readFileSync("public/index.html", "utf8");
console.log("1. В файле public/index.html есть stepPivBtn?:", html.includes("stepPivBtn"));
console.log("2. В файле public/index.html есть currentStepPivots?:", html.includes("currentStepPivots"));

const auth = "Basic " + Buffer.from("admin:radar2026").toString("base64");
http.get("http://localhost:3000/", { headers: { Authorization: auth } }, res => {
  let body = "";
  res.on("data", c => body += c);
  res.on("end", () => {
    console.log("3. Сервер localhost:3000 ОТВЕЧАЕТ! В ответе есть stepPivBtn?:", body.includes("stepPivBtn"));
    console.log("4. Размер ответа сервера (байт):", body.length);
  });
}).on("error", err => {
  console.log("3. Ошибка подключения к localhost:3000:", err.message);
});
