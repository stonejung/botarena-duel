// Built-in deterministic bots: Sprint, Marge, Taktik v1, Taktik v2, Zufall-fix and Reserve.
function affordableBid(state, margin) {
  if (state.capacity < state.size) return null;
  const bid = state.cost + margin;
  return bid <= state.ceiling ? bid : null;
}

export function bidSprint(state) {
  // Volume first: lean margin that grows with size, so capacity lasts the whole leg.
  return affordableBid(state, 2 + state.size);
}

export function bidMarge(state) {
  // Margin first: keep over half the headroom, pass when the ceiling leaves under 4 profit.
  const headroom = state.ceiling - state.cost;
  if (headroom < 4) return null;
  return affordableBid(state, Math.max(4, Math.round(headroom * 0.55)));
}

export function bidTaktikV1(state) {
  // Adapts to capacity per remaining order: cheap when rich, picky when scarce.
  const perOrder = state.capacity / Math.max(1, state.ordersLeft);
  const headroom = state.ceiling - state.cost;
  if (headroom < 1) return null;
  if (perOrder < 0.45 && headroom < 6) return null;
  if (state.ordersLeft <= 4) return affordableBid(state, 2);
  const margin = perOrder > 1.1 ? 4 : perOrder > 0.7 ? 5 : 6;
  return affordableBid(state, Math.min(margin, headroom));
}

export function bidTaktikV2(state) {
  // v2 adds value density: profit headroom per capacity unit decides pass vs. attack.
  const headroom = state.ceiling - state.cost;
  if (headroom < 1 || state.capacity < state.size) return null;
  const density = headroom / state.size;
  const late = state.ordersLeft <= 6;
  const capacityRich = state.capacity >= state.ordersLeft * 1.2;
  if (!late && !capacityRich && density < 1.3) return null;
  if (!late && state.size >= 4 && density < 1.9 && state.capacity < 14) return null;
  if (late || capacityRich) return affordableBid(state, Math.min(3, headroom));
  if (density >= 2.6) return affordableBid(state, Math.min(6, headroom));
  return affordableBid(state, Math.min(7, headroom));
}

export function bidZufallFix(state) {
  // Seeded pseudo-random: random01 comes from seed+seat+order, so replays are identical.
  const headroom = state.ceiling - state.cost;
  if (headroom < 1 || state.capacity < state.size) return null;
  if (state.random01 < 0.14) return null;
  const margin = 2 + Math.floor(state.random01 * headroom);
  return affordableBid(state, Math.min(margin, headroom));
}

export function bidReserve(state) {
  // Hoards capacity for fat late orders, then spends everything near the end.
  const headroom = state.ceiling - state.cost;
  if (headroom < 1 || state.capacity < state.size) return null;
  if (state.ordersLeft > 10 && headroom < 8) return null;
  if (state.ordersLeft > 5 && headroom < 5) return null;
  return affordableBid(state, state.ordersLeft <= 5 ? 2 : Math.min(6, headroom));
}

export const BOT_SPRINT = {
  id: "sprint",
  name: "Sprint",
  version: "v1",
  tagline: "Lean size-scaled margins on everything — wins volume, capacity lasts.",
  color: "#22d3ee",
  bid: bidSprint,
};
export const BOT_MARGE = {
  id: "marge",
  name: "Marge",
  version: "v1",
  tagline: "Keeps ~55% of the headroom — fewer wins, fat profit each.",
  color: "#f59e0b",
  bid: bidMarge,
};
export const BOT_TAKTIK_V1 = {
  id: "taktik-v1",
  name: "Taktik v1",
  version: "v1",
  tagline: "Adapts margin to capacity left per remaining order.",
  color: "#a78bfa",
  bid: bidTaktikV1,
};
export const BOT_TAKTIK_V2 = {
  id: "taktik-v2",
  name: "Taktik v2",
  version: "v2",
  tagline: "v1 + value density: passes thin big orders, attacks rich ones.",
  color: "#34d399",
  bid: bidTaktikV2,
};
export const BOT_ZUFALL_FIX = {
  id: "zufall-fix",
  name: "Zufall-fix",
  version: "v1",
  tagline: "Seeded pseudo-random margins — same seed, same bids, always.",
  color: "#f472b6",
  bid: bidZufallFix,
};
export const BOT_RESERVE = {
  id: "reserve",
  name: "Reserve",
  version: "v1",
  tagline: "Hoards capacity for fat late orders, spends at the end.",
  color: "#facc15",
  bid: bidReserve,
};

export const BUILT_IN_BOTS = [BOT_SPRINT, BOT_MARGE, BOT_TAKTIK_V1, BOT_TAKTIK_V2, BOT_ZUFALL_FIX, BOT_RESERVE];

export function findBot(botId) {
  return BUILT_IN_BOTS.find((bot) => bot.id === botId) ?? BUILT_IN_BOTS[0];
}
