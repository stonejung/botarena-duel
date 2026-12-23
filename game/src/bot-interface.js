// Bot interface + duel-log export/import: bid(state) -> integer bid or null (pass), JSON logs validate and replay.
import { COST_PER_UNIT, ORDERS_PER_DUEL, START_CAPACITY } from "./duel-engine-constants.js";

export function validateBid(rawBid, state) {
  if (rawBid === null || rawBid === undefined) {
    return { bid: null, valid: false, reason: "passed" };
  }
  if (!Number.isInteger(rawBid)) {
    return { bid: rawBid, valid: false, reason: `invalid: bid ${rawBid} is not an integer` };
  }
  if (state.capacity < state.size) {
    return {
      bid: rawBid,
      valid: false,
      reason: `invalid: needs ${state.size} capacity, only ${state.capacity} left`,
    };
  }
  if (rawBid <= state.cost) {
    return {
      bid: rawBid,
      valid: false,
      reason: `invalid: bid ${rawBid} is not above cost ${state.cost} (3 × ${state.size})`,
    };
  }
  if (rawBid > state.ceiling) {
    return {
      bid: rawBid,
      valid: false,
      reason: `invalid: bid ${rawBid} is above ceiling ${state.ceiling}`,
    };
  }
  return { bid: rawBid, valid: true, reason: "valid bid" };
}

export const BOT_INTERFACE_DOC = [
  "// A BotArena bot is a plain object with a deterministic bid function.",
  "// state = { seed, leg, seat, orderIndex, ordersLeft, size, ceiling,",
  "//           cost, capacity, score, random01 }   // only what this bot may see",
  "// return an integer bid, or null to pass.",
  "// Valid: bid > cost (3/unit), bid <= ceiling, capacity >= size.",
  "export const myBot = {",
  '  id: "my-bot", name: "MyBot", version: "v1",',
  '  tagline: "What this strategy does, in one line.",',
  "  bid(state) {",
  "    if (state.capacity < state.size) return null;",
  "    const bid = state.cost + 2;",
  "    return bid <= state.ceiling ? bid : null;",
  "  },",
  "};",
].join("\n");

export function exportDuelLogJson(log) {
  return JSON.stringify(
    {
      format: "botarena-duel-log",
      version: 1,
      seed: log.seed,
      botAId: log.botAId,
      botBId: log.botBId,
      hash: log.hash,
      totals: log.totals,
      orders: log.orders,
      legs: log.legs.map((leg) => ({
        leg: leg.leg,
        seatABotId: leg.seatABotId,
        seatBBotId: leg.seatBBotId,
        finalScore: leg.finalScore,
        finalCapacity: leg.finalCapacity,
        entries: leg.entries.map((e) => ({
          index: e.index,
          size: e.size,
          ceiling: e.ceiling,
          cost: e.cost,
          bidA: e.seats.A.bid,
          bidB: e.seats.B.bid,
          validA: e.seats.A.valid,
          validB: e.seats.B.valid,
          winnerSeat: e.winnerSeat,
          winnerBotId: e.winnerBotId,
          profit: e.profit,
          why: e.why,
        })),
      })),
    },
    null,
    2,
  );
}

export function importDuelLogJson(text, knownBotIds) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    return { ok: false, errors: [`Not valid JSON: ${err.message}`] };
  }
  const errors = [];
  if (!data || typeof data !== "object") errors.push("Log must be a JSON object.");
  if (data.format !== "botarena-duel-log") errors.push('format must be "botarena-duel-log".');
  if (typeof data.seed !== "string" || !data.seed) errors.push("seed must be a non-empty string.");
  if (data.hash !== undefined && typeof data.hash !== "string") errors.push("hash must be a string when present.");
  for (const key of ["botAId", "botBId"]) {
    if (typeof data[key] !== "string") errors.push(`${key} must be a string.`);
    else if (knownBotIds && !knownBotIds.includes(data[key])) {
      errors.push(`${key} "${data[key]}" is not a built-in bot in this app.`);
    }
  }
  if (!Array.isArray(data.orders) || data.orders.length !== ORDERS_PER_DUEL) {
    errors.push(`orders must list exactly ${ORDERS_PER_DUEL} orders.`);
  } else {
    data.orders.forEach((o, i) => {
      if (!Number.isInteger(o.size) || o.size < 1 || o.size > 5) errors.push(`order ${i + 1}: size must be 1–5.`);
      if (!Number.isInteger(o.ceiling) || o.ceiling < 8 || o.ceiling > 28) {
        errors.push(`order ${i + 1}: ceiling must be 8–28.`);
      }
      if (o.cost !== o.size * COST_PER_UNIT) errors.push(`order ${i + 1}: cost must be 3 × size.`);
    });
  }
  if (!Array.isArray(data.legs) || data.legs.length !== 2) {
    errors.push("legs must contain the two playings (seats swapped).");
  } else {
    data.legs.forEach((leg, li) => {
      if (!Array.isArray(leg.entries) || leg.entries.length !== ORDERS_PER_DUEL) {
        errors.push(`leg ${li + 1}: entries must list ${ORDERS_PER_DUEL} orders.`);
      }
    });
    if (data.legs[0] && data.legs[1]) {
      if (data.legs[0].seatABotId !== data.botAId || data.legs[0].seatBBotId !== data.botBId) {
        errors.push("leg 1 seats must be botA in Seat A, botB in Seat B.");
      }
      if (data.legs[1].seatABotId !== data.botBId || data.legs[1].seatBBotId !== data.botAId) {
        errors.push("leg 2 seats must be swapped: botB in Seat A, botA in Seat B.");
      }
    }
  }
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    errors: [],
    log: data,
    summary: `Seed ${data.seed} · ${data.botAId} vs ${data.botBId} · start capacity ${START_CAPACITY} each leg · hash ${data.hash ?? "(none in file)"}`,
  };
}

export function downloadDuelLogJson(log, documentRef) {
  const blob = new Blob([exportDuelLogJson(log)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = documentRef.createElement("a");
  link.href = url;
  link.download = `botarena-${log.seed}-${log.hash}.json`;
  link.click();
  URL.revokeObjectURL(url);
}
