const fs = require("fs");
let reb = fs.readFileSync("./rebuild-clean.js", "utf8");

reb = reb.replace(
  /if\(d\.tradePlan\)\{[^}]+\}/,
  'if(d.tradePlan){const tp=d.tradePlan,c=tp.side==="LONG"?"#00ff88":"#ff2a6d",sc=tp.score||75,badge=sc>=85?"🔥 A+ ("+sc+"%)":"ТВХ "+sc+"%",tBg=tp.triggerState==="FIRE"?"#00ff88":(tp.triggerState==="BLOCK"?"#ff9f1c":"#1d2d3e"),tCol=(tp.triggerState==="FIRE"||tp.triggerState==="BLOCK")?"#05080f":"#ffd60a",tBox=tp.triggerState==="FIRE"?"0 0 14px #00ff88":"none";document.getElementById("tradePlanBox").innerHTML=\'<span style="background:\'+tBg+\';color:\'+tCol+\';box-shadow:\'+tBox+\';font-weight:bold;padding:3px 9px;border-radius:5px;margin-right:8px">\'+(tp.triggerText||badge)+\'</span><span style="color:#7ae0ff;margin-right:8px">[\'+badge+\']</span><span style="color:\'+c+\'">\'+tp.side+\':</span> ТВХ <b>\'+tp.entry+\'</b> &nbsp;|&nbsp; <span style="color:#ff2a6d">SL: \'+tp.sl+\'</span> &nbsp;|&nbsp; <span style="color:#00ff88">TP1: \'+tp.tp1+\'</span> &nbsp;|&nbsp; <span style="color:#ffd60a">TP2: \'+tp.tp2+\'</span>\';if(tp.triggerState==="FIRE"){const fKey="FIRE*"+curCoin+"*"+curTf+"*"+tp.entry;if(fKey!==lastAlertKey){lastAlertKey=fKey;triggerVisualAlert("🎯 ТОЧНАЯ ТВХ СЕЙЧАС: "+curCoin+" ("+curTf+") "+tp.side+" по "+tp.entry,tp.side==="LONG");}}}'
);

fs.writeFileSync("./rebuild-clean.js", reb, "utf8");
console.log("[OK] Вывод Курка ТВХ добавлен в rebuild-clean.js!");
