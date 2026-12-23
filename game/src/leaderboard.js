// Leaderboard round-robin and version comparison: same seeds, same opponents, real duels only.
import { runDuel } from "./duel-engine.js";

export const LEADERBOARD_SEEDS_PER_PAIR = 8;
export const VERSION_COMPARE_SEEDS = 6;

export function leaderboardSeeds(baseSeed, count = LEADERBOARD_SEEDS_PER_PAIR) {
  return Array.from({ length: count }, (_, i) => `${baseSeed}-${i + 1}`);
}

export function runLeaderboard(bots, baseSeed = "league") {
  const seeds = leaderboardSeeds(baseSeed);
  const table = new Map(
    bots.map((bot) => [
      bot.id,
      { bot, played: 0, won: 0, drawn: 0, lost: 0, points: 0, scoreFor: 0, scoreAgainst: 0 },
    ]),
  );
  const duels = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (const seed of seeds) {
        // One duel already plays both seat orders: leg 1 as drawn, leg 2 seats swapped.
        const log = runDuel(bots[i], bots[j], seed);
        duels.push(log);
        const rowA = table.get(bots[i].id);
        const rowB = table.get(bots[j].id);
        rowA.played += 1;
        rowB.played += 1;
        rowA.scoreFor += log.totals.botA;
        rowA.scoreAgainst += log.totals.botB;
        rowB.scoreFor += log.totals.botB;
        rowB.scoreAgainst += log.totals.botA;
        if (log.totals.botA > log.totals.botB) {
          rowA.won += 1;
          rowB.lost += 1;
          rowA.points += 3;
        } else if (log.totals.botA < log.totals.botB) {
          rowB.won += 1;
          rowA.lost += 1;
          rowB.points += 3;
        } else {
          rowA.drawn += 1;
          rowB.drawn += 1;
          rowA.points += 1;
          rowB.points += 1;
        }
      }
    }
  }
  const rows = [...table.values()]
    .map((row) => ({ ...row, avgScore: row.played ? row.scoreFor / row.played : 0 }))
    .sort(
      (a, b) =>
        b.points - a.points ||
        b.avgScore - a.avgScore ||
        b.scoreFor - b.scoreAgainst - (a.scoreFor - a.scoreAgainst) ||
        a.bot.name.localeCompare(b.bot.name),
    );
  return { rows, duels, seeds, seedsPerPair: seeds.length };
}

function challengerOutcome(entry, challengerId) {
  if (!entry.winnerSeat) return "nobody";
  return entry.winnerBotId === challengerId ? "challenger" : "opponent";
}

export function compareBotVersions(botX, botY, opponents, baseSeed = "compare") {
  const seeds = leaderboardSeeds(baseSeed, VERSION_COMPARE_SEEDS);
  const perOpponent = [];
  const changedOrders = [];
  let totalX = 0;
  let totalY = 0;
  let winsX = 0;
  let winsY = 0;
  let drawsX = 0;
  let drawsY = 0;

  for (const opponent of opponents) {
    let scoreX = 0;
    let scoreY = 0;
    let oppVsX = 0;
    let oppVsY = 0;
    for (const seed of seeds) {
      const duelX = runDuel(botX, opponent, seed);
      const duelY = runDuel(botY, opponent, seed);
      scoreX += duelX.totals.botA;
      oppVsX += duelX.totals.botB;
      scoreY += duelY.totals.botA;
      oppVsY += duelY.totals.botB;
      if (duelX.totals.botA > duelX.totals.botB) winsX += 1;
      else if (duelX.totals.botA === duelX.totals.botB) drawsX += 1;
      if (duelY.totals.botA > duelY.totals.botB) winsY += 1;
      else if (duelY.totals.botA === duelY.totals.botB) drawsY += 1;

      for (let legIndex = 0; legIndex < 2; legIndex++) {
        for (let i = 0; i < 30; i++) {
          const ex = duelX.legs[legIndex].entries[i];
          const ey = duelY.legs[legIndex].entries[i];
          const outX = challengerOutcome(ex, botX.id);
          const outY = challengerOutcome(ey, botY.id);
          const profitX = outX === "challenger" ? ex.profit : 0;
          const profitY = outY === "challenger" ? ey.profit : 0;
          if (outX !== outY || profitX !== profitY) {
            const bidOf = (entry, id) =>
              entry.seats.A.botId === id ? entry.seats.A.bid : entry.seats.B.bid;
            changedOrders.push({
              seed,
              opponentName: opponent.name,
              leg: legIndex + 1,
              index: i,
              size: ex.size,
              ceiling: ex.ceiling,
              bidX: bidOf(ex, botX.id),
              bidY: bidOf(ey, botY.id),
              outcomeX: outX,
              outcomeY: outY,
              profitX,
              profitY,
            });
          }
        }
      }
    }
    totalX += scoreX;
    totalY += scoreY;
    perOpponent.push({ opponent, scoreX, scoreY, oppVsX, oppVsY, diff: scoreX - scoreY });
  }

  return {
    botX,
    botY,
    opponents,
    seeds,
    perOpponent,
    changedOrders,
    totalX,
    totalY,
    diff: totalX - totalY,
    winsX,
    winsY,
    drawsX,
    drawsY,
    duelsEach: opponents.length * seeds.length,
  };
}
