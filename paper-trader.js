const fs = require("fs");
const path = require("path");
const cfg = require("./paper-config");
const CSV_PATH = path.join(__dirname, cfg.CSV_FILE);
const JSON_PATH = path.join(__dirname, cfg.JSON_FILE);
const HEADERS = ["id","open_time_utc","close_time_utc","coin","tf","side","pattern","level","entry","stop","take","pos_size_usdt","leverage","risk_usdt","btc_4h_trend","status","result_r","result_usdt","balance_after"];
let state = { balance: cfg.INITIAL_BALANCE, peakBalance: cfg.INITIAL_BALANCE, trades: [], pendingReset: false, lastDailyReportDate: "" };
function escCsv(v) { const s = v == null ? "" : String(v); return (s.includes(",") || s.includes('"') || s.includes("\n")) ? '"' + s.replace(/"/g, '""') + '"' : s; }
function saveState() {
  try {
    fs.writeFileSync(JSON_PATH, JSON.stringify(state, null, 2), "utf8");
    const lines = [HEADERS.join(",")];
    for (const t of state.trades) {
      lines.push([t.id, t.openTime, t.closeTime || "", t.coin, t.tf, t.side, t.pattern, t.level, t.entry, t.stop, t.take, t.posSizeUsdt, t.leverage, t.riskUsdt, t.btcTrend, t.status, t.resultR ?? "", t.resultUsdt ?? "", t.balanceAfter ?? ""].map(escCsv).join(","));
    }
    fs.writeFileSync(CSV_PATH, "\uFEFF" + lines.join("\n"), "utf8");
    syncToTelegramPin();
  } catch (e) { console.error("[PAPER] save err:", e.message); }
}
function loadState() {
  try {
    if (fs.existsSync(JSON_PATH)) { const r = JSON.parse(fs.readFileSync(JSON_PATH, "utf8")); if (r && Array.isArray(r.trades)) state = Object.assign(state, r); }
    else saveState();
  } catch (e) { console.error("[PAPER] load err:", e.message); }
}
loadState();
async function getBtc4hTrend(engine) {
  try {
    const res = await engine.getCandles("BTC", "4h", 70);
    const c = res && res.candles ? res.candles : [];
    if (c.length < 55) return "боковик";
    const cl = c.map(x => Number(x.close)), k = 2 / 51;
    let ema = cl.slice(0, 50).reduce((a, b) => a + b, 0) / 50;
    for (let i = 50; i < cl.length; i++) ema = cl[i] * k + ema * (1 - k);
    const diff = ((cl[cl.length - 1] - ema) / ema) * 100;
    return diff > 0.35 ? "вверх" : (diff < -0.35 ? "вниз" : "боковик");
  } catch (e) { return "боковик"; }
}
function fmtP(p) { const n = Number(p); return n < 0.1 ? Number(n.toFixed(5)) : (n < 1 ? Number(n.toFixed(4)) : (n < 100 ? Number(n.toFixed(3)) : Number(n.toFixed(2)))); }
async function onSignal(sig, engine, sendTg) {
  try {
    const coin = String(sig.coin || "").toUpperCase(), tf = String(sig.tf || ""), side = String(sig.side || "").toUpperCase();
    const entry = Number(sig.price), lvlPrice = Number(sig.levelPrice) || entry;
    const lvlLabel = `${sig.levelName || ""} (${lvlPrice})`.trim(), pattern = String(sig.confirm || "Разворот");
    if (!coin || !entry || (side !== "LONG" && side !== "SHORT")) return;
    const openTrades = state.trades.filter(t => t.status === "открыта");
    if (openTrades.find(t => t.coin === coin && t.tf === tf)) return;
    const btcTrend = await getBtc4hTrend(engine);
    const id = "PT-" + Date.now() + "-" + Math.floor(Math.random() * 900 + 100), openTime = new Date().toISOString();
    let stop = side === "LONG" ? lvlPrice * (1 - cfg.STOP_BUFFER_PCT) : lvlPrice * (1 + cfg.STOP_BUFFER_PCT);
    if (side === "LONG" && stop >= entry) stop = entry * (1 - cfg.STOP_BUFFER_PCT);
    if (side === "SHORT" && stop <= entry) stop = entry * (1 + cfg.STOP_BUFFER_PCT);
    const stopDist = Math.abs(entry - stop), stopRatio = stopDist / entry;
    const take = side === "LONG" ? entry + stopDist * cfg.TP_R_MULTIPLIER : entry - stopDist * cfg.TP_R_MULTIPLIER;
    const targetRisk = state.balance * cfg.RISK_PER_TRADE;
    let posSize = stopRatio > 0 ? (targetRisk / stopRatio) : state.balance;
    if (posSize > state.balance * cfg.MAX_LEVERAGE) posSize = state.balance * cfg.MAX_LEVERAGE;
    const lev = state.balance > 0 ? Number((posSize / state.balance).toFixed(2)) : 1;
    const riskUsdt = Number((posSize * stopRatio).toFixed(2));
    if (openTrades.length >= cfg.MAX_OPEN_TRADES) {
      state.trades.push({ id, openTime, closeTime: openTime, coin, tf, side, pattern, level: lvlLabel, entry: fmtP(entry), stop: fmtP(stop), take: fmtP(take), posSizeUsdt: Number(posSize.toFixed(2)), leverage: lev, riskUsdt, btcTrend, status: "пропущен: лимит", resultR: 0, resultUsdt: 0, balanceAfter: Number(state.balance.toFixed(2)) });
      saveState(); return;
    }
    const tr = { id, openTime, closeTime: null, coin, tf, side, pattern, level: lvlLabel, entry: fmtP(entry), stop: fmtP(stop), take: fmtP(take), posSizeUsdt: Number(posSize.toFixed(2)), leverage: lev, riskUsdt, btcTrend, status: "открыта", resultR: null, resultUsdt: null, balanceAfter: null };
    state.trades.push(tr); saveState();
    const ic = side === "LONG" ? "\uD83D\uDFE2" : "\uD83D\uDD34";
    await sendTg(`\uD83D\uDCDD <b>БУМАЖНАЯ СДЕЛКА ОТКРЫТА</b>\n${ic} <b>${coin}</b> [${tf}] • <b>${side}</b>\nВход: <code>${tr.entry}</code> | SL: <code>${tr.stop}</code> | TP: <code>${tr.take}</code>\nОбъём: <code>${tr.posSizeUsdt} USDT</code> (${lev}x) | Риск: <code>${riskUsdt} USDT</code>\nBTC 4H: <i>${btcTrend}</i>`);
  } catch (e) { console.error("[PAPER] onSignal err:", e.message); }
}
async function checkOpenTrades(engine, sendTg) {
  const openTrades = state.trades.filter(t => t.status === "открыта");
  for (const t of openTrades) {
    try {
      const res = await engine.getCandles(t.coin, "1m", 5);
      const candles = res && res.candles ? res.candles : [];
      if (!candles.length) continue;
      const openMs = Date.parse(t.openTime), ageH = (Date.now() - openMs) / 3600000;
      let st = null, ex = null;
      for (const b of candles) {
        const bt = Number(b.time || b.timestamp || 0);
        if (bt && bt < openMs - 60000) continue;
        const h = Number(b.high), l = Number(b.low);
        if (t.side === "LONG") {
          if (l <= t.stop) { st = "закрыта по стопу"; ex = t.stop; break; }
          if (h >= t.take) { st = "закрыта по тейку"; ex = t.take; break; }
        } else {
          if (h >= t.stop) { st = "закрыта по стопу"; ex = t.stop; break; }
          if (l <= t.take) { st = "закрыта по тейку"; ex = t.take; break; }
        }
      }
      if (!st && ageH >= cfg.MAX_TRADE_HOURS) { st = "закрыта по времени"; ex = Number(candles[candles.length - 1].close); }
      if (st && ex !== null) {
        const pnlRatio = t.side === "LONG" ? (ex - t.entry) / t.entry : (t.entry - ex) / t.entry;
        const netUsdt = Number(((t.posSizeUsdt * pnlRatio) - (t.posSizeUsdt * cfg.FEE_RATE * 2)).toFixed(2));
        const resR = t.riskUsdt > 0 ? Number((netUsdt / t.riskUsdt).toFixed(2)) : 0;
        state.balance = Number((state.balance + netUsdt).toFixed(2));
        if (state.balance > state.peakBalance) state.peakBalance = state.balance;
        t.closeTime = new Date().toISOString(); t.status = st; t.resultR = resR; t.resultUsdt = netUsdt; t.balanceAfter = state.balance;
        saveState();
        const s = netUsdt >= 0 ? "+" : "", ic = netUsdt >= 0 ? "\u2705" : "\u274C";
        await sendTg(`${ic} <b>СДЕЛКА ЗАКРЫТА (${st})</b>\n<b>${t.coin}</b> [${t.tf}] (${t.side})\nИтог: <b>${s}${resR} R</b> (<b>${s}${netUsdt} USDT</b>)\nБаланс: <code>${state.balance} USDT</code>`);
      }
    } catch (e) { console.error("[PAPER] check err:", e.message); }
  }
}
function calcBlock(list, title) {
  const closed = list.filter(t => String(t.status).startsWith("закрыта"));
  const opened = list.filter(t => t.status === "открыта");
  const wins = closed.filter(t => Number(t.resultUsdt) > 0);
  const wr = closed.length ? ((wins.length / closed.length) * 100).toFixed(1) : "0.0";
  const avgR = closed.length ? (closed.reduce((s, t) => s + Number(t.resultR || 0), 0) / closed.length).toFixed(2) : "0.00";
  const tot = closed.reduce((s, t) => s + Number(t.resultUsdt || 0), 0).toFixed(2);
  const s = Number(tot) >= 0 ? "+" : "";
  return `<b>${title}</b>\nСигналов: ${list.length} | Закрыто: ${closed.length} | Открыто: ${opened.length}\nПрибыльных: ${wr}% (${wins.length}/${closed.length})\nСредний R: ${avgR} R | Итог: <b>${s}${tot} USDT</b>`;
}
function getGeneralStats() {
  const dd = state.peakBalance > 0 ? (((state.peakBalance - state.balance) / state.peakBalance) * 100).toFixed(2) : "0.00";
  return calcBlock(state.trades, "\uD83D\uDCCA ОБЩАЯ СТАТИСТИКА") + `\nБаланс: <code>${state.balance.toFixed(2)} USDT</code> | Просадка: <code>${dd}%</code>`;
}
function getGroupedStats(field, label) {
  const g = {};
  for (const t of state.trades) { const k = t[field] || "Другое"; if (!g[k]) g[k] = []; g[k].push(t); }
  const ks = Object.keys(g);
  return ks.length ? ks.map(k => calcBlock(g[k], `\uD83D\uDCCC ${label}: ${k}`)).join("\n\n") : `Нет данных (${label}).`;
}
async function getOpenTradesText(engine) {
  const op = state.trades.filter(t => t.status === "открыта");
  if (!op.length) return "\uD83D\uDCED Нет открытых виртуальных сделок.";
  const rows = [];
  for (const t of op) {
    let cur = t.entry;
    try { const r = await engine.getCandles(t.coin, "1m", 2); if (r && r.candles && r.candles.length) cur = Number(r.candles[r.candles.length - 1].close); } catch (e) {}
    const pnl = Number((t.posSizeUsdt * (t.side === "LONG" ? (cur - t.entry) / t.entry : (t.entry - cur) / t.entry)).toFixed(2));
    const rVal = t.riskUsdt > 0 ? Number((pnl / t.riskUsdt).toFixed(2)) : 0;
    const s = pnl >= 0 ? "+" : "";
    rows.push(`• <b>${t.coin}</b> [${t.tf}] <b>${t.side}</b>: <code>${t.entry}</code> → <code>${fmtP(cur)}</code> (SL <code>${t.stop}</code> / TP <code>${t.take}</code>) | <b>${s}${rVal} R</b> (<b>${s}${pnl} USDT</b>)`);
  }
  return `\uD83D\uDCC2 <b>ОТКРЫТЫЕ СДЕЛКИ (${op.length}/${cfg.MAX_OPEN_TRADES})</b>\n\n` + rows.join("\n\n");
}
function requestReset() { state.pendingReset = true; return "\u26A0\uFE0F Подтвердите сброс теста: отправьте ДА СБРОС"; }
function confirmReset(txt) {
  if (!state.pendingReset) return null;
  state.pendingReset = false;
  if (String(txt).trim().toUpperCase() === "ДА СБРОС") { state.balance = cfg.INITIAL_BALANCE; state.peakBalance = cfg.INITIAL_BALANCE; state.trades = []; saveState(); return "\u2705 Тест сброшен! Баланс: 100.00 USDT"; }
  return "\u274C Сброс отменён.";
}
async function checkDailySummary(sendTg) {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Chisinau", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false }).formatToParts(new Date());
    const m = {}; parts.forEach(p => { m[p.type] = p.value; });
    const dk = `${m.year}-${m.month}-${m.day}`;
    if (Number(m.hour) === cfg.DAILY_REPORT_HOUR_CHISINAU && state.lastDailyReportDate !== dk) {
      state.lastDailyReportDate = dk; saveState();
      const s24 = Date.now() - 86400000;
      const o24 = state.trades.filter(t => Date.parse(t.openTime) >= s24 && t.status !== "пропущен: лимит").length;
      const c24 = state.trades.filter(t => t.closeTime && Date.parse(t.closeTime) >= s24 && String(t.status).startsWith("закрыта"));
      const pnl = c24.reduce((s, t) => s + Number(t.resultUsdt || 0), 0).toFixed(2);
      await sendTg(`\uD83C\uDF05 <b>ИТОГ СУТОК (09:00 Кишинёв)</b>\nОткрыто: ${o24} | Закрыто: ${c24.length} | Итог: <b>${Number(pnl)>=0?"+":""}${pnl} USDT</b> | Баланс: <code>${state.balance.toFixed(2)} USDT</code>`);
    }
  } catch (e) {}
}

function fmtChisinau(iso) {
  if (!iso) return "--";
  try {
    return new Intl.DateTimeFormat("ru-RU", {
      timeZone: "Europe/Chisinau",
      day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit"
    }).format(new Date(iso));
  } catch (e) { return iso.slice(5, 16).replace("T", " "); }
}

function getJournalText(limit = 15) {
  const closed = state.trades.filter(t => t.status !== "открыта").slice(-limit).reverse();
  if (!closed.length) {
    return "\uD83D\uDCDC <b>ЖУРНАЛ ЗАКРЫТЫХ СДЕЛОК</b>\n\nПока нет закрытых сделок. Как только сделка закроется по тейку, стопу или времени — она появится здесь.";
  }
  const rows = closed.map(t => {
    const isWin = Number(t.resultUsdt) > 0;
    const isSkip = String(t.status).startsWith("пропущен");
    const ic = isSkip ? "\u23ED\uFE0F" : (isWin ? "\u2705" : "\u274C");
    const sign = Number(t.resultUsdt) >= 0 ? "+" : "";
    const openStr = fmtChisinau(t.openTime);
    const closeStr = fmtChisinau(t.closeTime);
    const resLine = isSkip
      ? "Статус: <i>" + t.status + "</i>"
      : "Итог: <b>" + sign + t.resultR + " R</b> (<b>" + sign + t.resultUsdt + " USDT</b>) • Баланс: <code>" + t.balanceAfter + "</code>";
    return ic + " <b>" + t.coin + "</b> [" + t.tf + "] <b>" + t.side + "</b> (" + t.status + ")\n" +
      "  \uD83D\uDD52 " + openStr + " \u2192 " + closeStr + "\n" +
      "  Вход: <code>" + t.entry + "</code> | SL: <code>" + t.stop + "</code> | TP: <code>" + t.take + "</code>\n" +
      "  Уровень: " + t.level + " • BTC 4H: " + t.btcTrend + "\n" +
      "  " + resLine;
  });
  return "\uD83D\uDCDC <b>ЖУРНАЛ СДЕЛОК (последние " + closed.length + ")</b>\n\n" + rows.join("\n\n");
}


let _tgToken = "", _tgChat = "", _pinMsgId = null;

async function syncToTelegramPin() {
  if (!_tgToken || !_tgChat) return;
  try {
    const compact = {
      b: state.balance,
      p: state.peakBalance,
      d: state.lastDailyReportDate,
      t: state.trades.slice(-30)
    };
    const payload = "PT_BACKUP_JSON:" + JSON.stringify(compact);
    const base = ["https:/", "api.telegram.org", "bot" + _tgToken].join("/");
    if (_pinMsgId) {
      const r = await fetch(base + "/editMessageText", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: _tgChat, message_id: _pinMsgId, text: payload })
      });
      if (r.ok) return;
    }
    const s = await fetch(base + "/sendMessage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: _tgChat, text: payload, disable_notification: true })
    });
    if (s.ok) {
      const d = await s.json();
      _pinMsgId = d.result && d.result.message_id;
      if (_pinMsgId) {
        await fetch(base + "/pinChatMessage", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chat_id: _tgChat, message_id: _pinMsgId, disable_notification: true })
        });
      }
    }
  } catch (e) {}
}

async function initTelegramBackup(token, chatId) {
  _tgToken = token;
  _tgChat = chatId;
  try {
    const base = ["https:/", "api.telegram.org", "bot" + _tgToken].join("/");
    const r = await fetch(base + "/getChat?chat_id=" + _tgChat);
    if (!r.ok) return;
    const d = await r.json();
    const pinned = d.result && d.result.pinned_message;
    if (pinned && pinned.text && pinned.text.startsWith("PT_BACKUP_JSON:")) {
      _pinMsgId = pinned.message_id;
      const parsed = JSON.parse(pinned.text.slice("PT_BACKUP_JSON:".length));
      if (parsed && Array.isArray(parsed.t) && parsed.t.length >= state.trades.length) {
        state.balance = Number(parsed.b) || state.balance;
        state.peakBalance = Number(parsed.p) || state.peakBalance;
        state.lastDailyReportDate = parsed.d || "";
        state.trades = parsed.t;
        saveState();
        console.log("[PAPER] Восстановлено сделок из Telegram:", state.trades.length);
      }
    }
  } catch (e) {}
}

module.exports = { initTelegramBackup, getJournalText, CSV_PATH, onSignal, checkOpenTrades, getGeneralStats, getGroupedStats, getOpenTradesText, requestReset, confirmReset, checkDailySummary };
