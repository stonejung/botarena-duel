// BotArena duel engine: deterministic sealed-bid delivery orders, played twice with seats swapped.
import { validateBid } from "./bot-interface.js";
import { COST_PER_UNIT, ORDERS_PER_DUEL, START_CAPACITY } from "./duel-engine-constants.js";

export { COST_PER_UNIT, ORDERS_PER_DUEL, START_CAPACITY, TIE_PRIORITY_SEAT } from "./duel-engine-constants.js";

export function hashSeedToUint32(seed) {
  const text = String(seed ?? "arena-1");
  let h1 = 0xdeadbeef ^ text.length;
  let h2 = 0x41c6ce57 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h1 ^ h2) >>> 0;
}

export function seededRandom01(seed, seat, orderIndex) {
  let a = (hashSeedToUint32(`${seed}|seat-${seat}|order-${orderIndex}`) % 4294967296) >>> 0;
  a = (a + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function mulberry32(seedNumber) {
  let a = seedNumber >>> 0;
  return function nextRandom() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateOrders(seed) {
  const rng = mulberry32(hashSeedToUint32(`orders|${seed}`) % 4294967296);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    const size = 1 + Math.floor(rng() * 5);
    const ceiling = 8 + Math.floor(rng() * 21);
    orders.push({ index: i, size, ceiling, cost: size * COST_PER_UNIT });
  }
  return orders;
}

export function explainOrder(entry, seatABot, seatBBot) {
  const a = entry.seats.A;
  const b = entry.seats.B;
  if (!a.valid && !b.valid) {
    return `No valid bid — order goes to nobody. Seat A: ${a.reason}. Seat B: ${b.reason}.`;
  }
  if (a.valid && !b.valid) {
    return `${seatABot.name} (Seat A) wins: only valid bid (${a.bid}). Seat B: ${b.reason}.`;
  }
  if (!a.valid && b.valid) {
    return `${seatBBot.name} (Seat B) wins: only valid bid (${b.bid}). Seat A: ${a.reason}.`;
  }
  if (a.bid === b.bid) {
    return `Equal bids ${a.bid} = ${b.bid} — fixed tie priority: Seat A (left) wins, so ${seatABot.name} takes it.`;
  }
  const winner = a.bid < b.bid ? seatABot : seatBBot;
  const seat = a.bid < b.bid ? "A" : "B";
  return `${winner.name} (Seat ${seat}) wins with the lower valid bid: ${Math.min(a.bid, b.bid)} beats ${Math.max(a.bid, b.bid)}.`;
}

function playLeg({ seed, orders, leg, seatABot, seatBBot }) {
  const capacity = { A: START_CAPACITY, B: START_CAPACITY };
  const score = { A: 0, B: 0 };
  const won = { A: 0, B: 0 };
  const entries = [];

  for (const order of orders) {
    const seats = {};
    for (const seat of ["A", "B"]) {
      const bot = seat === "A" ? seatABot : seatBBot;
      const visibleState = Object.freeze({
        seed: String(seed),
        leg,
        seat,
        orderIndex: order.index,
        ordersLeft: ORDERS_PER_DUEL - order.index,
        size: order.size,
        ceiling: order.ceiling,
        cost: order.cost,
        capacity: capacity[seat],
        score: score[seat],
        random01: seededRandom01(seed, seat, order.index),
      });
      let rawBid = null;
      try {
        rawBid = bot.bid(visibleState);
      } catch {
        rawBid = null;
      }
      const verdict = validateBid(rawBid, visibleState);
      seats[seat] = {
        botId: bot.id,
        botName: bot.name,
        bid: verdict.bid,
        valid: verdict.valid,
        reason: verdict.reason,
        capacityBefore: capacity[seat],
        scoreBefore: score[seat],
      };
    }

    let winnerSeat = null;
    if (seats.A.valid && seats.B.valid) {
      winnerSeat = seats.A.bid <= seats.B.bid ? "A" : "B";
    } else if (seats.A.valid) winnerSeat = "A";
    else if (seats.B.valid) winnerSeat = "B";

    let profit = 0;
    if (winnerSeat) {
      profit = seats[winnerSeat].bid - order.cost;
      capacity[winnerSeat] -= order.size;
      score[winnerSeat] += profit;
      won[winnerSeat] += 1;
    }
    for (const seat of ["A", "B"]) {
      seats[seat].capacityAfter = capacity[seat];
      seats[seat].scoreAfter = score[seat];
      seats[seat].profit = seat === winnerSeat ? profit : 0;
    }

    const entry = {
      leg,
      index: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost: order.cost,
      seats,
      winnerSeat,
      winnerBotId: winnerSeat ? seats[winnerSeat].botId : null,
      profit,
    };
    entry.why = explainOrder(entry, seatABot, seatBBot);
    entries.push(entry);
  }

  return {
    leg,
    seatABotId: seatABot.id,
    seatBBotId: seatBBot.id,
    entries,
    finalScore: { ...score },
    finalCapacity: { ...capacity },
    ordersWon: { ...won },
  };
}

export function hashDuelLog(log) {
  const canonical = [
    log.seed,
    log.botAId,
    log.botBId,
    ...log.orders.map((o) => `${o.size}/${o.ceiling}`),
    ...log.legs.flatMap((leg) =>
      leg.entries.map(
        (e) => `${e.leg}:${e.index}:${e.seats.A.bid ?? "pass"}:${e.seats.B.bid ?? "pass"}:${e.winnerSeat ?? "-"}:${e.profit}`,
      ),
    ),
    log.totals.botA,
    log.totals.botB,
  ].join("|");
  let h = hashSeedToUint32(canonical);
  let hex = "";
  for (let i = 0; i < 10; i++) {
    h = hashSeedToUint32(`${h}|${i}|${canonical.length}`);
    hex += Math.floor(h % 16).toString(16);
  }
  return hex.toUpperCase();
}

export function runDuel(botA, botB, seed) {
  const cleanSeed = String(seed ?? "arena-1").trim() || "arena-1";
  const orders = generateOrders(cleanSeed);
  const leg1 = playLeg({ seed: cleanSeed, orders, leg: 1, seatABot: botA, seatBBot: botB });
  const leg2 = playLeg({ seed: cleanSeed, orders, leg: 2, seatABot: botB, seatBBot: botA });
  const totals = {
    botA: leg1.finalScore.A + leg2.finalScore.B,
    botB: leg1.finalScore.B + leg2.finalScore.A,
  };
  const log = {
    version: 1,
    seed: cleanSeed,
    botAId: botA.id,
    botBId: botB.id,
    botAName: botA.name,
    botBName: botB.name,
    orders,
    legs: [leg1, leg2],
    totals,
    winnerBotId: totals.botA === totals.botB ? null : totals.botA > totals.botB ? botA.id : botB.id,
    result:
      totals.botA === totals.botB
        ? "Draw"
        : `${totals.botA > totals.botB ? botA.name : botB.name} wins ${Math.max(totals.botA, totals.botB)}–${Math.min(totals.botA, totals.botB)}`,
  };
  log.hash = hashDuelLog(log);
  return log;
}

export function flattenDuelEntries(log) {
  return log.legs.flatMap((leg) => leg.entries);
}

export function runningTotalsAt(log, cursor) {
  const entries = flattenDuelEntries(log);
  let botA = 0;
  let botB = 0;
  let leg1A = 0;
  let leg1B = 0;
  let leg2A = 0;
  let leg2B = 0;
  for (let i = 0; i < Math.min(cursor, entries.length); i++) {
    const e = entries[i];
    if (!e.winnerSeat) continue;
    const winnerIsBotA = e.winnerBotId === log.botAId;
    if (winnerIsBotA) botA += e.profit;
    else botB += e.profit;
    if (e.leg === 1) {
      if (winnerIsBotA) leg1A += e.profit;
      else leg1B += e.profit;
    } else {
      if (winnerIsBotA) leg2A += e.profit;
      else leg2B += e.profit;
    }
  }
  return { botA, botB, leg1A, leg1B, leg2A, leg2B };
}
