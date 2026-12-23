// Arena UI: live duel, replay with why-panel, leaderboard, version comparison and developer tools.
import { flattenDuelEntries, runDuel, runningTotalsAt } from "./duel-engine.js";
import { BUILT_IN_BOTS, findBot } from "./bots.js";
import { compareBotVersions, runLeaderboard } from "./leaderboard.js";
import {
  BOT_INTERFACE_DOC,
  downloadDuelLogJson,
  exportDuelLogJson,
  importDuelLogJson,
} from "./bot-interface.js";

const params = new URLSearchParams(location.search);
const state = {
  screen: params.get("screen") || "arena",
  botAId: params.get("a") || "taktik-v2",
  botBId: params.get("b") || "marge",
  seed: params.get("seed") || "arena-8",
  cursor: clampCursor(Number(params.get("step") ?? 38)),
  playing: false,
  timer: null,
  leagueSeed: params.get("league") || "league",
  compareX: params.get("x") || "taktik-v2",
  compareY: params.get("y") || "taktik-v1",
  compareSeed: params.get("compare") || "compare",
  importStatus: "",
  importOk: null,
};
let duel = runDuel(findBot(state.botAId), findBot(state.botBId), state.seed);
let leagueCache = null;
let compareCache = null;

function clampCursor(value) {
  if (!Number.isFinite(value)) return 38;
  return Math.max(0, Math.min(60, Math.round(value)));
}
function esc(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
function botOptions(selectedId) {
  return BUILT_IN_BOTS.map(
    (bot) => `<option value="${bot.id}"${bot.id === selectedId ? " selected" : ""}>${esc(bot.name)}</option>`,
  ).join("");
}
function bidChip(seatData, isWinner) {
  if (seatData.bid === null) return `<span class="bid-chip pass">PASS</span>`;
  const cls = isWinner ? "bid-chip win" : "bid-chip";
  const mark = isWinner ? " ★ WIN" : seatData.valid ? "" : " ✗";
  return `<span class="${cls}">BID ${seatData.bid}${mark}</span>`;
}
function capacityBar(capacity) {
  const pct = Math.max(0, Math.min(100, (capacity / 24) * 100));
  return `<div class="capacity-row"><div class="capacity-head"><span>CAPACITY LEFT</span><span>${capacity} / 24</span></div><div class="capacity-bar"><div style="width:${pct}%"></div></div></div>`;
}
function currentEntry() {
  const entries = flattenDuelEntries(duel);
  return state.cursor > 0 ? entries[state.cursor - 1] : null;
}
function seatBot(entry, seat) {
  return findBot(entry.seats[seat].botId);
}

function seedBanner(big) {
  const size = big ? ' style="font-size:48px"' : "";
  return `<div class="seed-banner"><span class="label">SEED</span><span class="big"${size}>${esc(duel.seed)}</span>
    <span class="label">LOG HASH</span><span class="big hash"${size}>${duel.hash}</span>
    <span class="note">Same seed + same bots = identical log, every time.</span></div>`;
}
function rulesStrip() {
  return `<div class="rules-strip">RULES — <b>30 orders</b> · size <b>1–5</b> · ceiling <b>8–28</b> · cost <b>3 / unit</b> ·
    each bot starts each leg with <b>24 capacity</b> · hidden integer bid or pass · valid only if <b>bid &gt; cost</b>, <b>bid ≤ ceiling</b>, enough capacity ·
    <b>lowest valid bid wins</b> · equal bids: <b>Seat A (left) wins ties</b> · no valid bid: nobody · winner earns <b>bid − cost</b> ·
    same 30 orders played <b>twice, seats swapped</b> · higher total wins, equal = draw</div>`;
}
function devStrip() {
  return `<div class="dev-strip">DEVELOPER — bot interface: <code>bid(state) → integer | null</code> · state = size, ceiling, cost, own capacity, orders left, random01 ·
    export / import duel-log JSON + add-a-bot guide in the Developer tab</div>`;
}
function tabsHtml() {
  const tabs = [
    ["arena", "⚔ Arena"],
    ["replay", "↺ Replay"],
    ["leaderboard", "🏆 Leaderboard"],
    ["compare", "⇄ Version compare"],
    ["developer", "</> Developer"],
  ];
  return tabs
    .map(([id, label]) => `<button data-screen="${id}" class="${state.screen === id ? "active" : ""}">${label}</button>`)
    .join("");
}
function controlsHtml(mode) {
  return `<div class="controls">
    <label>${mode === "replay" ? "BOT A (LEG 1 SEAT A)" : "BOT A"}<select id="bot-a">${botOptions(state.botAId)}</select></label>
    <label>${mode === "replay" ? "BOT B (LEG 1 SEAT B)" : "BOT B"}<select id="bot-b">${botOptions(state.botBId)}</select></label>
    <label>SEED<input id="seed-input" value="${esc(state.seed)}" size="12"></label>
    <button class="btn" id="run-duel">${mode === "replay" ? "Open replay" : "New duel"}</button>
    <button class="btn secondary" id="step-back">◀ Step back</button>
    <button class="btn warn" id="play-pause">${state.playing ? "⏸ Pause" : "▶ Play"}</button>
    <button class="btn secondary" id="step-fwd">Step forward ▶</button>
    <button class="btn secondary" id="step-end">⏭ Final</button>
  </div>`;
}
function duelStageHtml(compact = false) {
  const entry = currentEntry();
  const totals = runningTotalsAt(duel, state.cursor);
  const leg = entry ? entry.leg : 1;
  const orderNo = entry ? entry.index + 1 : 0;
  const seatABot = entry ? seatBot(entry, "A") : findBot(state.botAId);
  const seatBBot = entry ? seatBot(entry, "B") : findBot(state.botBId);
  const scoreOf = (bot) => (bot.id === duel.botAId ? totals.botA : totals.botB);
  const card = (seat, bot) => {
    const seatData = entry ? entry.seats[seat] : null;
    const capacity = seatData ? seatData.capacityAfter : 24;
    const isWinner = entry && entry.winnerSeat === seat;
    return `<section class="bot-card seat-${seat.toLowerCase()}${isWinner ? " winner" : ""}">
      <div class="seat-label">SEAT ${seat}${seat === "A" ? " · WINS TIES" : ""} · LEG ${leg}</div>
      <div class="bot-name" style="color:${bot.color}">${esc(bot.name)}</div>
      <div class="bot-tag">${esc(bot.tagline)}</div>
      <div class="score-label">TOTAL SCORE</div>
      <div class="big-score">${scoreOf(bot)}</div>
      <div>${seatData ? bidChip(seatData, isWinner) : '<span class="bid-chip pass">READY</span>'}</div>
      ${capacityBar(capacity)}
    </section>`;
  };
  const orderCard = entry
    ? `<section class="order-card">
        <div class="order-title">LEG ${leg} · ORDER ${orderNo} / 30</div>
        <div class="order-size">📦 × ${entry.size}</div>
        <div class="order-meta">size <b>${entry.size}</b> units · ceiling <b>${entry.ceiling}</b> pts<br>
        cost <b>${entry.cost}</b> (3 × ${entry.size}) · profit if won: bid − ${entry.cost}</div>
      </section>`
    : `<section class="order-card"><div class="order-title">READY</div><div class="order-size">⚔</div>
        <div class="order-meta">Press Play or Step forward.<br>30 orders, then seats swap.</div></section>`;
  const why = entry
    ? `<div class="why${entry.winnerSeat ? "" : " neutral"}">${esc(entry.why)}${entry.winnerSeat ? ` Profit +${entry.profit}.` : ""}</div>`
    : `<div class="why neutral">Hidden bids are revealed order by order. Lowest valid bid wins; Seat A wins ties.</div>`;
  const finalNote =
    state.cursor >= 60
      ? `<div class="why">🏁 FINAL — ${esc(duel.result)} · totals ${duel.totals.botA}–${duel.totals.botB} · seed ${esc(duel.seed)} · hash ${duel.hash}</div>`
      : "";
  return `<div class="${compact ? "compact-stage" : ""}"><div class="progress"><div style="width:${(state.cursor / 60) * 100}%"></div></div>
    <div class="duel-grid">${card("A", seatABot)}${orderCard}${card("B", seatBBot)}</div>
    ${why}${finalNote}
    ${compact ? "" : `<div class="leg-strip">
      <div class="leg-box${leg === 1 ? " active" : ""}"><div class="t">LEG 1 · ${esc(duel.botAName)} (A) vs ${esc(duel.botBName)} (B)</div><div class="v">${totals.leg1A} – ${totals.leg1B}</div></div>
      <div class="leg-box${leg === 2 ? " active" : ""}"><div class="t">LEG 2 · SEATS SWAPPED · ${esc(duel.botBName)} (A) vs ${esc(duel.botAName)} (B)</div><div class="v">${totals.leg2A} – ${totals.leg2B}</div></div>
      <div class="leg-box"><div class="t">RUNNING TOTAL · ORDER ${state.cursor} / 60</div><div class="v">${totals.botA} – ${totals.botB}</div></div>
    </div>`}</div>`;
}
function arenaScreen() {
  return `${seedBanner(false)}${controlsHtml("arena")}${duelStageHtml()}${rulesStrip()}${devStrip()}`;
}
function replayScreen() {
  const entries = flattenDuelEntries(duel);
  const mapForLeg = (leg) =>
    entries
      .filter((e) => e.leg === leg)
      .map((e) => {
        const pos = (leg - 1) * 30 + e.index + 1;
        const cls = e.winnerSeat === "A" ? "win-a" : e.winnerSeat === "B" ? "win-b" : "none";
        return `<button class="${cls}${pos === state.cursor ? " current" : ""}" data-cursor="${pos}">#${e.index + 1} ${e.seats.A.bid ?? "—"}:${e.seats.B.bid ?? "—"}</button>`;
      })
      .join("");
  return `${seedBanner(true)}${controlsHtml("replay")}${duelStageHtml(true)}
    <div class="replay-maps">
      <div><div class="leg-heading">LEG 1 — ${esc(duel.botAName)} in Seat A · cyan = Seat A won · click any order</div>
      <div class="order-map">${mapForLeg(1)}</div></div>
      <div><div class="leg-heading">LEG 2 — SEATS SWAPPED, ${esc(duel.botBName)} in Seat A · amber = Seat B won</div>
      <div class="order-map">${mapForLeg(2)}</div></div>
    </div>
    <div class="rules-strip"><b>Why:</b> ${entryWhyText()}<br>
    <b>Replay guarantee:</b> orders come only from the seed; bots are deterministic (Zufall-fix: seed + seat + order).
    Re-open <b>${esc(duel.seed)}</b> anywhere — all 60 bids + hash <b>${duel.hash}</b> repeat. Final: <b>${esc(duel.result)}</b>.</div>`;
}
function entryWhyText() {
  const entry = currentEntry();
  if (!entry) return "Step forward to the first order.";
  const a = entry.seats.A;
  const b = entry.seats.B;
  return `Leg ${entry.leg}, order ${entry.index + 1}: size ${entry.size}, ceiling ${entry.ceiling}, cost ${entry.cost}. ` +
    `${esc(a.botName)} (Seat A) bid ${a.bid ?? "pass"} — ${esc(a.reason)}. ` +
    `${esc(b.botName)} (Seat B) bid ${b.bid ?? "pass"} — ${esc(b.reason)}. ${esc(entry.why)}`;
}

function leaderboardScreen() {
  if (!leagueCache || leagueCache.seed !== state.leagueSeed) {
    leagueCache = { seed: state.leagueSeed, ...runLeaderboard(BUILT_IN_BOTS, state.leagueSeed) };
  }
  const medals = ["🥇", "🥈", "🥉", "4.", "5.", "6."];
  const rows = leagueCache.rows
    .map(
      (row, i) => `<tr><td class="rank-medal">${medals[i]}</td>
        <td class="name" style="color:${row.bot.color}">${esc(row.bot.name)}</td>
        <td>${row.played}</td><td>${row.won}</td><td>${row.drawn}</td><td>${row.lost}</td>
        <td><b>${row.points}</b></td><td>${row.avgScore.toFixed(1)}</td><td>${row.scoreFor}–${row.scoreAgainst}</td></tr>`,
    )
    .join("");
  return `<div class="controls"><label>LEAGUE SEED BASE<input id="league-seed" value="${esc(state.leagueSeed)}" size="14"></label>
      <button class="btn" id="run-league">Recompute round-robin</button>
      <span class="tagline">6 bots · every pair · 8 seeds per pair · 120 duels, all real engine runs</span></div>
    <table class="league"><thead><tr><th>#</th><th style="text-align:left">BOT</th><th>PLAYED</th><th>W</th><th>D</th><th>L</th><th>POINTS 3/1</th><th>AVG SCORE</th><th>FOR–AGAINST</th></tr></thead>
    <tbody>${rows}</tbody></table>
    <div class="method-note">Method: round-robin of all 6 built-in bots. Each pair plays <b>8 seeds</b> (${leagueCache.seeds.map(esc).join(", ")});
    every duel already plays <b>both seat orders</b> — leg 1 as drawn, leg 2 with seats swapped, 24 capacity reset.
    League points: <b>win 3 · draw 1 · loss 0</b>. Same league seed base always reproduces this table.</div>
    ${rulesStrip()}${devStrip()}`;
}

function compareScreen() {
  const botX = findBot(state.compareX);
  const botY = findBot(state.compareY);
  const opponents = BUILT_IN_BOTS.filter((b) => b.id !== botX.id && b.id !== botY.id).slice(0, 3);
  const key = `${botX.id}|${botY.id}|${state.compareSeed}`;
  if (!compareCache || compareCache.key !== key) {
    compareCache = { key, ...compareBotVersions(botX, botY, opponents, state.compareSeed) };
  }
  const c = compareCache;
  const diffText = c.diff === 0 ? "±0 — dead level" : `${c.diff > 0 ? "+" : ""}${c.diff} for ${c.diff > 0 ? botX.name : botY.name}`;
  const oppRows = c.perOpponent
    .map(
      (row) => `<tr><td class="name" style="color:${row.opponent.color}">${esc(row.opponent.name)}</td>
        <td>${row.scoreX}</td><td>${row.scoreY}</td><td><b>${row.diff > 0 ? "+" : ""}${row.diff}</b></td>
        <td>${row.oppVsX}</td><td>${row.oppVsY}</td></tr>`,
    )
    .join("");
  const changed = c.changedOrders.slice(0, 6);
  const changedRows = changed
    .map(
      (row) => `<div class="row">vs <b>${esc(row.opponentName)}</b> · seed ${esc(row.seed)} · leg ${row.leg} order ${row.index + 1}
        (size ${row.size}, ceiling ${row.ceiling}): ${esc(botX.name)} bid <b>${row.bidX ?? "pass"}</b> → ${row.outcomeX} (+${row.profitX}) ·
        ${esc(botY.name)} bid <b>${row.bidY ?? "pass"}</b> → ${row.outcomeY} (+${row.profitY})</div>`,
    )
    .join("");
  return `<div class="controls">
      <label>VERSION X<select id="compare-x">${botOptions(state.compareX)}</select></label>
      <label>VERSION Y<select id="compare-y">${botOptions(state.compareY)}</select></label>
      <label>SEED BASE<input id="compare-seed" value="${esc(state.compareSeed)}" size="12"></label>
      <button class="btn" id="run-compare">Compare on identical tasks</button>
      <span class="tagline">Same 3 opponents · same 6 seeds · ${c.duelsEach} duels each</span></div>
    <div class="compare-grid">
      <section class="bot-card seat-a"><div class="seat-label">VERSION X</div>
        <div class="bot-name" style="color:${botX.color}">${esc(botX.name)}</div><div class="bot-tag">${esc(botX.tagline)}</div>
        <div class="big-score">${c.totalX}</div><div class="score-label">TOTAL · ${c.winsX} WINS · ${c.drawsX} DRAWS</div></section>
      <div class="vs-box"><div class="vs">VS</div><div class="diff-big">${esc(diffText)}</div>
        <div class="tagline">${c.changedOrders.length} orders changed<br>winner or profit</div></div>
      <section class="bot-card seat-b"><div class="seat-label">VERSION Y</div>
        <div class="bot-name" style="color:${botY.color}">${esc(botY.name)}</div><div class="bot-tag">${esc(botY.tagline)}</div>
        <div class="big-score">${c.totalY}</div><div class="score-label">TOTAL · ${c.winsY} WINS · ${c.drawsY} DRAWS</div></section>
    </div>
    <table class="league"><thead><tr><th style="text-align:left">SAME OPPONENT</th><th>${esc(botX.name).toUpperCase()}</th><th>${esc(botY.name).toUpperCase()}</th><th>DIFF X−Y</th><th>OPP vs X</th><th>OPP vs Y</th></tr></thead>
    <tbody>${oppRows}</tbody></table>
    <div class="changed-list"><h3>Orders where the result changed (first ${changed.length} of ${c.changedOrders.length})</h3>${changedRows || '<div class="row">No order changed — the versions played identically on these seeds.</div>'}</div>
    ${devStrip()}`;
}

function developerScreen() {
  return `<div class="dev-grid">
    <section class="panel"><h3>Bot interface — bid(state) → integer | null</h3>
      <pre class="code">${esc(BOT_INTERFACE_DOC)}</pre>
      <h3>How to add a bot</h3>
      <ol>
        <li>Write <b>bidMyBot(state)</b> in <b>game/src/bots.js</b> — pure and deterministic, no clock, no Math.random.</li>
        <li>Export a bot object <b>{ id, name, version, tagline, color, bid }</b> and add it to <b>BUILT_IN_BOTS</b>.</li>
        <li>It appears in Arena, Replay, Leaderboard and Version compare automatically. Bump <b>version</b> (v1 → v2) and compare old vs new on identical seeds.</li>
      </ol>
      <p>Visible state only: order size, ceiling, cost, your own capacity and score, orders left, seat, leg, and a seeded <b>random01</b>. The opponent's bid and capacity stay hidden — that is the sealed bid.</p>
    </section>
    <section class="panel"><h3>Duel log JSON — export / import / replay</h3>
      <p>Current duel: <b>${esc(duel.botAName)} vs ${esc(duel.botBName)}</b> · seed <b>${esc(duel.seed)}</b> · hash <b>${duel.hash}</b> · ${esc(duel.result)}</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px">
        <button class="btn" id="export-log">⬇ Download log JSON</button>
        <button class="btn secondary" id="copy-log">Copy to box below</button>
        <label class="btn secondary" style="cursor:pointer">Import file<input id="import-file" type="file" accept=".json,application/json" class="hidden"></label>
      </div>
      <textarea class="logbox" id="log-box" placeholder="Paste a BotArena duel log JSON here, then validate + replay it.">${esc(exportDuelLogJson(duel))}</textarea>
      <div style="margin-top:8px"><button class="btn warn" id="import-log">Validate + replay imported log</button></div>
      <div class="status-line ${state.importOk === true ? "ok" : state.importOk === false ? "err" : ""}">${esc(state.importStatus)}</div>
      <p>Import checks the format, 30 orders (size 1–5, ceiling 8–28, cost = 3×size), both legs with seats swapped, and known bot ids — then re-runs the duel from its seed and compares the hash.</p>
    </section>
  </div>${rulesStrip()}`;
}

function render() {
  const screens = {
    arena: arenaScreen,
    replay: replayScreen,
    leaderboard: leaderboardScreen,
    compare: compareScreen,
    developer: developerScreen,
  };
  document.getElementById("tabs").innerHTML = tabsHtml();
  document.getElementById("screen").innerHTML = (screens[state.screen] || arenaScreen)();
  bindEvents();
}
function stopPlaying() {
  state.playing = false;
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
}
function setCursor(value) {
  state.cursor = clampCursor(value);
  render();
}
function restartDuel() {
  stopPlaying();
  duel = runDuel(findBot(state.botAId), findBot(state.botBId), state.seed);
  state.cursor = 0;
  render();
}
function bindEvents() {
  document.querySelectorAll("[data-screen]").forEach((el) =>
    el.addEventListener("click", () => {
      stopPlaying();
      state.screen = el.dataset.screen;
      render();
    }),
  );
  document.querySelectorAll("[data-cursor]").forEach((el) =>
    el.addEventListener("click", () => {
      stopPlaying();
      setCursor(Number(el.dataset.cursor));
    }),
  );
  const on = (id, event, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener(event, fn);
  };
  on("bot-a", "change", (e) => { state.botAId = e.target.value; restartDuel(); });
  on("bot-b", "change", (e) => { state.botBId = e.target.value; restartDuel(); });
  on("run-duel", "click", () => {
    state.seed = document.getElementById("seed-input").value.trim() || "arena-1";
    restartDuel();
    setCursor(state.screen === "replay" ? 60 : 1);
  });
  on("step-back", "click", () => { stopPlaying(); setCursor(state.cursor - 1); });
  on("step-fwd", "click", () => { stopPlaying(); setCursor(state.cursor + 1); });
  on("step-end", "click", () => { stopPlaying(); setCursor(60); });
  on("play-pause", "click", () => {
    if (state.playing) {
      stopPlaying();
      render();
      return;
    }
    if (state.cursor >= 60) state.cursor = 0;
    state.playing = true;
    state.timer = setInterval(() => {
      state.cursor += 1;
      if (state.cursor >= 60) stopPlaying();
      render();
    }, 750);
    render();
  });
  on("run-league", "click", () => {
    state.leagueSeed = document.getElementById("league-seed").value.trim() || "league";
    leagueCache = null;
    render();
  });
  on("compare-x", "change", (e) => { state.compareX = e.target.value; compareCache = null; render(); });
  on("compare-y", "change", (e) => { state.compareY = e.target.value; compareCache = null; render(); });
  on("run-compare", "click", () => {
    state.compareSeed = document.getElementById("compare-seed").value.trim() || "compare";
    compareCache = null;
    render();
  });
  on("export-log", "click", () => downloadDuelLogJson(duel, document));
  on("copy-log", "click", () => {
    document.getElementById("log-box").value = exportDuelLogJson(duel);
  });
  on("import-file", "change", async (e) => {
    const file = e.target.files[0];
    if (file) document.getElementById("log-box").value = await file.text();
  });
  on("import-log", "click", () => {
    const text = document.getElementById("log-box").value;
    const result = importDuelLogJson(text, BUILT_IN_BOTS.map((b) => b.id));
    if (!result.ok) {
      state.importOk = false;
      state.importStatus = `✗ Import rejected: ${result.errors.join(" ")}`;
      render();
      return;
    }
    const replayed = runDuel(findBot(result.log.botAId), findBot(result.log.botBId), result.log.seed);
    const hashMatches = !result.log.hash || result.log.hash === replayed.hash;
    state.botAId = result.log.botAId;
    state.botBId = result.log.botBId;
    state.seed = result.log.seed;
    duel = replayed;
    state.cursor = 60;
    state.importOk = hashMatches;
    state.importStatus = hashMatches
      ? `✓ Imported and replayed: ${result.summary} — re-run hash ${replayed.hash} matches. Open the Replay tab to step through it.`
      : `⚠ Imported, but re-run hash ${replayed.hash} differs from file hash ${result.log.hash} — the log was edited or bots changed.`;
    render();
  });
}

document.addEventListener("keydown", (event) => {
  if (event.target && ["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName)) return;
  if (event.key === "ArrowRight") { stopPlaying(); setCursor(state.cursor + 1); }
  if (event.key === "ArrowLeft") { stopPlaying(); setCursor(state.cursor - 1); }
});

render();
