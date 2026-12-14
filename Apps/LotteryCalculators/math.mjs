function tier(key, label, payout, jackpot = false) {
  return { key, label, payout, jackpot };
}

const topTiers = [
  tier("0", "0 / 12", null, true),
  tier("1", "1 / 11", 50000),
  tier("2", "2 / 10", 2000),
  tier("3", "3 / 9", 500),
  tier("4", "4 / 8", 100),
];

const trilogyTiers = [
  tier("4+2+1", "4 + 2 + 1", null, true),
  tier("4+2+0", "4 + 2 + 0", 100000),
  tier("4+1+1", "4 + 1 + 1", 10000),
  tier("4+0+1", "4 + 0 + 1", 5000),
  tier("4+1+0", "4 + 1 + 0", 2500),
  tier("4+0+0", "4 + 0 + 0", 1000),
  tier("3+2+1", "3 + 2 + 1", 850),
  tier("3+2+0", "3 + 2 + 0", 700),
  tier("3+1+1", "3 + 1 + 1", 600),
  tier("2+2+1", "2 + 2 + 1", 500),
  tier("3+0+1", "3 + 0 + 1", 400),
  tier("3+1+0", "3 + 1 + 0", 400),
  tier("2+2+0", "2 + 2 + 0", 350),
  tier("3+0+0", "3 + 0 + 0", 350),
  tier("2+1+1", "2 + 1 + 1", 300),
  tier("2+0+1", "2 + 0 + 1", 300),
  tier("2+1+0", "2 + 1 + 0", 250),
  tier("2+0+0", "2 + 0 + 0", 250),
];

export const profiles = {
  top: {
    id: "top",
    title: "Топ 12х24",
    price: 100,
    fields: [{ label: "12 из 24", count: 12, max: 24 }],
    tiers: topTiers,
    defaultCategory: "4",
  },
  trilogy: {
    id: "trilogy",
    title: "Трилогия",
    price: 50,
    fields: [
      { label: "Первое поле", count: 4, max: 24 },
      { label: "Второе поле", count: 2, max: 8 },
      { label: "Третье поле", count: 1, max: 3 },
    ],
    tiers: trilogyTiers,
    defaultCategory: "2+0+0",
  },
};

const tierByGame = Object.fromEntries(
  Object.entries(profiles).map(([game, profile]) => [
    game,
    new Map(profile.tiers.map((item) => [item.key, item])),
  ]),
);

function getProfile(game) {
  if (!Object.hasOwn(profiles, game)) throw new Error("Неизвестная лотерея.");
  return profiles[game];
}

export function normalizeTicket(game, fields) {
  const profile = getProfile(game);
  if (!Array.isArray(fields) || fields.length !== profile.fields.length) {
    throw new Error(`Укажите ${profile.fields.length} полей для лотереи «${profile.title}».`);
  }
  return profile.fields.map(({ label, count, max }, index) => {
    const field = fields[index];
    if (!Array.isArray(field) || field.length !== count) {
      throw new Error(`${label}. Нужно выбрать ${count} чисел.`);
    }
    const values = field.map((value) => {
      if (typeof value !== "number" && (typeof value !== "string" || !/^\d+$/.test(value.trim()))) {
        return NaN;
      }
      return Number(value);
    });
    if (values.some((value) => !Number.isInteger(value) || value < 1 || value > max)) {
      throw new Error(`${label}. Допустимы числа от 1 до ${max}.`);
    }
    if (new Set(values).size !== count) {
      throw new Error(`${label}. Числа в поле должны быть разными.`);
    }
    return values.sort((left, right) => left - right);
  });
}

function toMask(values) {
  let mask = 0;
  for (const value of values) mask |= 1 << (value - 1);
  return mask;
}

function bitCount(value) {
  value -= (value >>> 1) & 0x55555555;
  value = (value & 0x33333333) + ((value >>> 2) & 0x33333333);
  return (((value + (value >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

function matchMasks(ticket, draw) {
  return ticket.map((field, index) => bitCount(field & draw[index]));
}

export function matches(game, ticket, draw) {
  return matchMasks(
    normalizeTicket(game, ticket).map(toMask),
    normalizeTicket(game, draw.fields).map(toMask),
  );
}

export function categoryKey(game, hits) {
  getProfile(game);
  return game === "top" ? String(hits[0]) : hits.join("+");
}

function canonicalKey(game, key) {
  const normalized = String(key ?? "").replaceAll(" ", "");
  if (game === "trilogy") return normalized;
  if (!/^\d{1,2}(?:\/\d{1,2})?$/.test(normalized)) return "";
  const [first, mirror] = normalized.split("/").map(Number);
  if (first < 0 || first > 12 || (mirror !== undefined && mirror !== 12 - first)) return "";
  return String(Math.min(first, 12 - first));
}

function prizeFor(game, key) {
  return tierByGame[game].get(canonicalKey(game, key));
}

function amount(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

function drawPrice(profile, draw, options) {
  const price = amount(draw.price);
  if (price > 0) return { price, source: "actual" };
  if (options.model) {
    const modelPrice = amount(options.modelPrice);
    return { price: modelPrice > 0 ? modelPrice : profile.price, source: "model" };
  }
  return { price: null, source: "unknown" };
}

function officialPayout(game, key, draw) {
  if (!draw.payouts) return null;
  const family = canonicalKey(game, key);
  const fallbackKeys = game === "top"
    ? [key, family, String(12 - Number(key)), `${family}/${12 - Number(family)}`]
    : [key];
  for (const candidate of fallbackKeys) {
    const payout = amount(draw.payouts[candidate]);
    if (payout > 0) return payout;
  }
  return null;
}

function estimatedJackpotShare(draw, addedLines) {
  const { winners, pool } = draw.jackpotSettlement ?? {};
  if (draw.verified !== true || !Number.isSafeInteger(winners) || winners < 1
      || amount(pool) === null || pool <= 0) return null;
  return Math.floor((pool / (winners + addedLines)) * 100) / 100;
}

function evaluateHits(game, hits, draw, options, priceInfo) {
  const key = categoryKey(game, hits);
  const prize = prizeFor(game, key);
  const common = {
    hits, key, isPrize: Boolean(prize), isJackpot: prize?.jackpot === true,
    price: priceInfo.price, priceSource: priceInfo.source,
  };
  if (!prize) return { ...common, payout: 0, payoutSource: "none" };
  const actual = officialPayout(game, key, draw);
  if (actual !== null) return { ...common, payout: actual, payoutSource: "actual" };
  if (options.model) {
    const modeled = prize.jackpot ? amount(options.modelJackpot) : prize.payout;
    if (modeled !== null) return { ...common, payout: modeled, payoutSource: "model" };
  }
  return { ...common, payout: null, payoutSource: "unknown" };
}

export function evaluate(game, ticket, draw, options = {}) {
  const profile = getProfile(game);
  const result = evaluateHits(game, matches(game, ticket, draw), draw, options, drawPrice(profile, draw, options));
  if (!options.model || !result.isJackpot) return result;
  const payout = estimatedJackpotShare(draw, 1);
  return payout === null ? result : { ...result, payout, payoutSource: "model", payoutReason: "shared-pool" };
}

const binomial = Array.from({ length: 25 }, (_, n) => {
  const row = [1];
  for (let k = 1; k <= n; k++) row.push(Math.round(row[k - 1] * (n - k + 1) / k));
  return row;
});

function choose(n, k) {
  return binomial[n]?.[k] ?? 0;
}

function fieldCount(max, selected, matchesCount) {
  return choose(selected, matchesCount) * choose(max - selected, selected - matchesCount);
}

function winCountsForTop(goal, category) {
  if (goal === "category") {
    const key = prizeFor("top", category)?.key;
    if (key === undefined) throw new Error("Выберите призовую категорию «Топ 12х24».");
    return [Number(key), 12 - Number(key)];
  }
  return [0, 1, 2, 3, 4, 8, 9, 10, 11, 12];
}

const topOutcomes = choose(24, 12);
const trilogyMainOutcomes = choose(24, 4);
const trilogyAllOutcomes = trilogyMainOutcomes * choose(8, 2) * 3;
const topPairCache = new Map();

function topPairUnion(overlap, winCounts) {
  const cacheKey = `${overlap}|${winCounts.join(",")}`;
  if (topPairCache.has(cacheKey)) return topPairCache.get(cacheKey);
  const matchesGoal = new Set(winCounts);
  const privateSize = 12 - overlap;
  let covered = 0;
  for (let common = 0; common <= overlap; common++) {
    for (let left = 0; left <= privateSize; left++) {
      for (let right = 0; right <= privateSize; right++) {
        if (!matchesGoal.has(common + left) && !matchesGoal.has(common + right)) continue;
        const rest = 12 - common - left - right;
        covered += choose(overlap, common) * choose(privateSize, left)
          * choose(privateSize, right) * choose(overlap, rest);
      }
    }
  }
  topPairCache.set(cacheKey, covered);
  return covered;
}

function forCombinations(max, count, callback) {
  const limit = 1 << max;
  for (let mask = (1 << count) - 1; mask < limit;) {
    callback(mask);
    const smallestBit = mask & -mask;
    const joined = mask + smallestBit;
    mask = joined | (((joined ^ mask) >>> 2) / smallestBit);
  }
}

function expectedFixedPayout(game) {
  if (game === "top") {
    const sum = topTiers.reduce((total, item) => {
      const count = Number(item.key);
      return total + 2 * fieldCount(24, 12, count) * (item.payout ?? 0);
    }, 0);
    return sum / topOutcomes;
  }
  const sum = trilogyTiers.reduce((total, item) => {
    const [main, second, third] = item.key.split("+").map(Number);
    return total + fieldCount(24, 4, main) * fieldCount(8, 2, second)
      * fieldCount(3, 1, third) * (item.payout ?? 0);
  }, 0);
  return sum / trilogyAllOutcomes;
}

function topCoverage(ticketMasks, goal, category) {
  const winCounts = winCountsForTop(goal, category);
  const solo = winCounts.reduce((total, wins) => total + fieldCount(24, 12, wins), 0);
  const all = (1 << 24) - 1;
  // Every category is symmetric under replacing all twelve numbers by their complement.
  const unique = [...new Set(ticketMasks.map(([mask]) => Math.min(mask, all ^ mask)))];
  let covered = 0;
  if (unique.length === 1) {
    covered = solo;
  } else if (unique.length === 2) {
    covered = topPairUnion(bitCount(unique[0] & unique[1]), winCounts);
  } else if (unique.length > 2) {
    const qualifies = new Uint8Array(13);
    for (const count of winCounts) qualifies[count] = 1;
    forCombinations(24, 12, (outcome) => {
      for (const mask of unique) {
        if (!qualifies[bitCount(mask & outcome)]) continue;
        covered++;
        break;
      }
    });
  }
  return { covered, outcomes: topOutcomes, distinctCoverage: unique.length };
}

function trilogyCoverage(ticketMasks, goal, category) {
  const distinct = new Set(ticketMasks.map(([main]) => main));
  if (goal !== "category") {
    let covered = 0;
    forCombinations(24, 4, (outcome) => {
      for (const main of distinct) {
        if (bitCount(main & outcome) < 2) continue;
        covered++;
        break;
      }
    });
    return { covered, outcomes: trilogyMainOutcomes, distinctCoverage: distinct.size };
  }

  const key = prizeFor("trilogy", category)?.key;
  if (!key) throw new Error("Выберите призовую категорию «Трилогии».");
  const [mainHits, secondHits, thirdHits] = key.split("+").map(Number);
  const unique = [...new Map(ticketMasks.map((mask) => [mask.join("/"), mask])).values()];
  if (unique.length <= 1) {
    const covered = unique.length * fieldCount(24, 4, mainHits) * fieldCount(8, 2, secondHits)
      * fieldCount(3, 1, thirdHits);
    return { covered, outcomes: trilogyAllOutcomes, distinctCoverage: unique.length };
  }

  const secondary = [];
  forCombinations(8, 2, (outcome) => secondary.push(outcome));
  let covered = 0;
  forCombinations(24, 4, (mainOutcome) => {
    const matching = unique.filter(([main]) => bitCount(main & mainOutcome) === mainHits);
    if (!matching.length) return;
    for (const secondOutcome of secondary) {
      for (const thirdOutcome of [1, 2, 4]) {
        for (const [, second, third] of matching) {
          if (bitCount(second & secondOutcome) !== secondHits || bitCount(third & thirdOutcome) !== thirdHits) continue;
          covered++;
          break;
        }
      }
    }
  });
  return { covered, outcomes: trilogyAllOutcomes, distinctCoverage: unique.length };
}

export function coverage(game, tickets, options = {}) {
  const profile = getProfile(game);
  const goal = options.goal === "category" ? "category" : options.goal === "payout" ? "payout" : "any";
  const category = options.category ?? profile.defaultCategory;
  const ticketMasks = tickets.map((ticket) => normalizeTicket(game, ticket.fields ?? ticket).map(toMask));
  const result = game === "top"
    ? topCoverage(ticketMasks, goal, category)
    : trilogyCoverage(ticketMasks, goal, category);
  const probability = result.covered / result.outcomes;
  const lineCount = tickets.reduce((sum, ticket) => {
    const quantity = ticket.quantity ?? 1;
    if (!Number.isSafeInteger(quantity) || quantity <= 0) throw new Error("Укажите положительное целое количество линий.");
    return sum + quantity;
  }, 0);
  const fixedPayout = expectedFixedPayout(game) * lineCount;
  return {
    ...result,
    probability,
    exact: true,
    goal,
    category: goal === "category" ? canonicalKey(game, category) : null,
    expectedFixedPayout: fixedPayout,
    expectedFixedPayoutPerPrizeDraw: probability && goal !== "category" ? fixedPayout / probability : null,
  };
}

function readLimit(value, label) {
  if (value === undefined || value === null || value === "") return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) throw new Error(`${label}. Укажите число от нуля.`);
  return parsed;
}

function replayEntries(game, entries) {
  return entries.map((entry, index) => {
    const quantity = Number(entry.quantity ?? 1);
    if (!Number.isSafeInteger(quantity) || quantity < 1) {
      throw new Error("Укажите положительное целое количество линий.");
    }
    return {
      id: entry.id ?? String(index + 1),
      label: entry.label ?? `Набор ${index + 1}`,
      quantity,
      masks: normalizeTicket(game, entry.fields).map(toMask),
    };
  });
}

function determineEvent(game, options, row) {
  if (options.event === "profit") return row.net === null ? null : row.net > 0;
  if (options.event === "category") {
    const key = canonicalKey(game, options.category ?? profiles[game].defaultCategory);
    if (!tierByGame[game].has(key)) throw new Error("Выберите призовую категорию.");
    return row.entries.some((entry) => canonicalKey(game, entry.key) === key);
  }
  return row.hasPrize;
}

export function summarizePauses(rows) {
  let events = 0;
  let unknown = 0;
  let pending = 0;
  let longestObserved = 0;
  let longestClosed = null;
  let leading = 0;
  let lastEventId = null;
  let previousEvent = false;
  let unknownSinceEvent = false;
  for (const row of rows) {
    if (row.event === null) {
      unknown++;
      pending = 0;
      previousEvent = false;
      unknownSinceEvent = true;
      continue;
    }
    if (row.event) {
      if (previousEvent) longestClosed = Math.max(longestClosed ?? 0, pending);
      events++;
      lastEventId = row.id;
      pending = 0;
      previousEvent = true;
      unknownSinceEvent = false;
      continue;
    }
    pending++;
    longestObserved = Math.max(longestObserved, pending);
    if (events === 0 && unknown === 0) leading++;
  }
  return {
    events,
    current: unknownSinceEvent ? null : pending,
    longestClosed,
    longestObserved,
    leading,
    lastEventId,
    unknown,
  };
}

export function replay(game, entries, draws, options = {}) {
  const profile = getProfile(game);
  const prepared = replayEntries(game, entries);
  const linesPerDraw = prepared.reduce((sum, entry) => sum + entry.quantity, 0);
  const totals = {
    draws: 0,
    lines: 0,
    linesPerDraw,
    spent: 0,
    payout: 0,
    net: 0,
    knownSpent: 0,
    knownPayout: 0,
    unknownPriceDraws: 0,
    unknownPayoutDraws: 0,
    prizeDraws: 0,
    profitableDraws: 0,
    knownNetDraws: 0,
    maxDrawdown: 0,
    modelPriceDraws: 0,
    modelPayoutDraws: 0,
  };
  const budget = readLimit(options.budget, "Бюджет");
  const stopLoss = readLimit(options.stopLoss, "Предел убытка");
  const takeProfit = readLimit(options.takeProfit, "Цель прибыли");
  const maxDraws = readLimit(options.maxDraws, "Число тиражей");
  if (maxDraws !== null && !Number.isInteger(maxDraws)) throw new Error("Укажите целое число тиражей.");
  if (!prepared.length) return { rows: [], totals, pauses: summarizePauses([]), stopReason: null };
  const rows = [];
  const chronological = [...draws].sort((first, second) => Number(first.id) - Number(second.id));
  let balance = 0;
  let high = 0;
  let stopReason = null;
  for (const draw of chronological) {
    if (maxDraws !== null && rows.length === maxDraws) {
      stopReason = "max-draws";
      break;
    }
    const priceInfo = drawPrice(profile, draw, options);
    const spent = priceInfo.price === null ? null : priceInfo.price * linesPerDraw;
    if (budget !== null) {
      if (spent === null) {
        stopReason = "missing-price";
        break;
      }
      if (totals.knownSpent + spent > budget) {
        stopReason = "budget";
        break;
      }
    }
    const outcome = draw.fields.map(toMask);
    const result = prepared.map(({ masks, ...entry }) => {
      const evaluated = evaluateHits(game, matchMasks(masks, outcome), draw, options, priceInfo);
      return {
        ...entry,
        ...evaluated,
        totalPayout: evaluated.payout === null ? null : evaluated.payout * entry.quantity,
      };
    });
    if (options.model && draw.jackpotSettlement) {
      const jackpotLines = result.filter((entry) => entry.isJackpot);
      const addedLines = jackpotLines.reduce((sum, entry) => sum + entry.quantity, 0);
      if (addedLines) {
        const payout = estimatedJackpotShare(draw, addedLines);
        if (payout !== null) {
          for (const entry of jackpotLines) {
            entry.payout = payout;
            entry.totalPayout = payout * entry.quantity;
            entry.payoutSource = "model";
            entry.payoutReason = "shared-pool";
          }
        }
      }
    }
    const payoutKnown = result.every((entry) => entry.totalPayout !== null);
    const knownPayout = result.reduce((sum, entry) => sum + (entry.totalPayout ?? 0), 0);
    const payout = payoutKnown ? knownPayout : null;
    const net = spent === null || payout === null ? null : payout - spent;
    const hasPrize = result.some((entry) => entry.isPrize);
    balance = balance === null || net === null ? null : balance + net;
    if (balance !== null) {
      high = Math.max(high, balance);
      totals.maxDrawdown = Math.max(totals.maxDrawdown, high - balance);
    } else {
      totals.maxDrawdown = null;
    }
    const row = {
      id: draw.id,
      date: draw.date,
      time: draw.time,
      price: priceInfo.price,
      priceSource: priceInfo.source,
      spent,
      payout,
      knownPayout,
      net,
      balance,
      hasPrize,
      entries: result,
    };
    row.event = determineEvent(game, options, row);
    rows.push(row);
    totals.draws++;
    totals.lines += linesPerDraw;
    totals.knownSpent += spent ?? 0;
    totals.knownPayout += knownPayout;
    totals.unknownPriceDraws += Number(spent === null);
    totals.unknownPayoutDraws += Number(!payoutKnown);
    totals.prizeDraws += Number(hasPrize);
    totals.knownNetDraws += Number(net !== null);
    totals.profitableDraws += Number(net !== null && net > 0);
    totals.modelPriceDraws += Number(priceInfo.source === "model");
    totals.modelPayoutDraws += Number(result.some((entry) => entry.payoutSource === "model"));

    if (stopLoss !== null || takeProfit !== null) {
      if (balance === null) {
        stopReason = "missing-balance";
        break;
      }
      if (stopLoss !== null && balance <= -stopLoss) {
        stopReason = "stop-loss";
        break;
      }
      if (takeProfit !== null && balance >= takeProfit) {
        stopReason = "take-profit";
        break;
      }
    }
  }
  totals.spent = totals.unknownPriceDraws ? null : totals.knownSpent;
  totals.payout = totals.unknownPayoutDraws ? null : totals.knownPayout;
  totals.net = balance;
  return { rows, totals, pauses: summarizePauses(rows), stopReason };
}

function randomSource(seed) {
  let state = seed;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}

function randomField(count, max, next) {
  const numbers = Array.from({ length: max }, (_, index) => index + 1);
  for (let index = 0; index < count; index++) {
    const swap = index + Math.floor(next() * (max - index));
    [numbers[index], numbers[swap]] = [numbers[swap], numbers[index]];
  }
  return numbers.slice(0, count).sort((left, right) => left - right);
}

function fullRange(max) {
  return Array.from({ length: max }, (_, index) => index + 1);
}

function complement(field) {
  const selected = new Set(field);
  return fullRange(24).filter((value) => !selected.has(value));
}

function fieldPool(count, max, next, length) {
  const pool = new Map();
  for (let i = 0; i < length; i++) {
    const values = randomField(count, max, next);
    pool.set(toMask(values), values);
  }
  return [...pool].map(([mask, values]) => ({ mask, values }));
}

function distinctTopCoverage(field) {
  const mask = toMask(field);
  return Math.min(mask, ((1 << 24) - 1) ^ mask);
}

function diversifyTop(lines, next, goal, category, balanceUsage) {
  const pool = fieldPool(12, 24, next, 200);
  const winCounts = winCountsForTop(goal, category);
  const counts = Array(25).fill(0);
  const selected = [];
  const used = new Set();
  while (selected.length < lines) {
    let best;
    let bestScore = -Infinity;
    for (const candidate of pool) {
      if (used.has(distinctTopCoverage(candidate.values))) continue;
      const union = selected.reduce(
        (sum, ticket) => sum + topPairUnion(bitCount(ticket.mask & candidate.mask), winCounts),
        0,
      );
      const balance = balanceUsage
        ? -candidate.values.reduce((sum, value) => sum + counts[value], 0) * 5000
        : 0;
      const score = union + balance;
      if (score <= bestScore) continue;
      bestScore = score;
      best = candidate;
    }
    if (!best) break;
    selected.push(best);
    used.add(distinctTopCoverage(best.values));
    for (const value of best.values) counts[value]++;
  }
  return selected.map(({ values }) => [values]);
}

function diversifiedTrilogy(lines, next, balanceUsage) {
  const pool = fieldPool(4, 24, next, 220);
  const counts = Array(25).fill(0);
  const selected = [];
  const used = new Set();
  while (selected.length < lines) {
    let best;
    let bestCost = Infinity;
    for (const candidate of pool) {
      if (used.has(candidate.mask)) continue;
      const overlap = selected.reduce(
        (sum, item) => sum + bitCount(item.mask & candidate.mask) ** 2,
        0,
      );
      const balance = balanceUsage
        ? candidate.values.reduce((sum, value) => sum + counts[value], 0)
        : 0;
      if (overlap + balance >= bestCost) continue;
      best = candidate;
      bestCost = overlap + balance;
    }
    if (!best) break;
    selected.push(best);
    used.add(best.mask);
    for (const value of best.values) counts[value]++;
  }
  return selected.map(({ values }) => [values, randomField(2, 8, next), randomField(1, 3, next)]);
}

function clusteredTrilogy(lines, next) {
  const main = randomField(4, 24, next);
  const variants = [];
  for (let first = 1; first <= 8; first++) {
    for (let second = first + 1; second <= 8; second++) {
      for (let third = 1; third <= 3; third++) variants.push([main, [first, second], [third]]);
    }
  }
  for (let index = 0; index < lines; index++) {
    const swap = index + Math.floor(next() * (variants.length - index));
    [variants[index], variants[swap]] = [variants[swap], variants[index]];
  }
  return variants.slice(0, lines);
}

function suggestionDesigns(game, lines, goal, category) {
  if (game === "top") {
    const anchor = randomField(12, 24, randomSource(198613));
    const mirror = complement(anchor);
    return [
      {
        id: "wide",
        title: "Расширенное покрытие",
        rationale: "Линии подобраны по пересечению призовых исходов. Зеркальные пары исключены.",
        tickets: diversifyTop(lines, randomSource(94117), goal, category, false),
      },
      {
        id: "balanced",
        title: "Распределение чисел",
        rationale: "Линии распределяют числа по группе. Для каждой пары отдельно учтено пересечение категорий.",
        tickets: diversifyTop(lines, randomSource(112419), goal, category, true),
      },
      {
        id: "concentrated",
        title: "Зеркальные линии",
        rationale: "Линии попадают в одну категорию в одних и тех же тиражах. При выплате приз получает каждая линия.",
        tickets: Array.from({ length: lines }, (_, index) => [index % 2 ? mirror : anchor]),
      },
    ];
  }
  return [
    {
      id: "wide",
      title: "Разные основные четвёрки",
      rationale: "У линий мало общих чисел первого поля, которое открывает призовые категории.",
      tickets: diversifiedTrilogy(lines, randomSource(26693), false),
    },
    {
      id: "balanced",
      title: "Распределение чисел по полям",
      rationale: "Основные четвёрки распределены по полю 1. Для каждой линии подобраны свои дополнительные поля.",
      tickets: diversifiedTrilogy(lines, randomSource(73963), true),
    },
    {
      id: "concentrated",
      title: "Одна четвёрка, разные дополнительные",
      rationale: "Линии получают приз в одних и тех же тиражах. Второе и третье поля влияют на сумму каждой выплаты.",
      tickets: clusteredTrilogy(lines, randomSource(51731)),
    },
  ];
}

export function suggest(game, draws = [], options = {}) {
  const profile = getProfile(game);
  const goal = options.goal === "category" ? "category" : options.goal === "payout" ? "payout" : "any";
  const category = options.category ?? profile.defaultCategory;
  const requested = Number(options.lines ?? 2);
  const count = Number(options.count ?? 3);
  const holdoutLimit = Number(options.holdoutLimit ?? 1000);
  if (!Number.isInteger(requested) || requested < 1 || requested > 20) {
    throw new Error("Укажите количество линий от 1 до 20.");
  }
  if (!Number.isInteger(count) || count < 1 || count > 3) {
    throw new Error("Укажите количество вариантов от 1 до 3.");
  }
  if (!Number.isInteger(holdoutLimit) || holdoutLimit < 1 || holdoutLimit > 1000) {
    throw new Error("Укажите от 1 до 1000 тиражей для проверки.");
  }
  const budget = readLimit(options.budget, "Бюджет на один тираж");
  const price = drawPrice(profile, {}, { ...options, model: true }).price;
  const lines = budget === null ? requested : Math.min(requested, Math.floor(budget / price));
  if (!lines) return [];

  const chronological = [...draws].sort((first, second) => Number(first.id) - Number(second.id));
  const validationSize = Math.min(holdoutLimit, Math.ceil(chronological.length * 0.3));
  const holdout = validationSize ? chronological.slice(-validationSize) : [];
  const designs = suggestionDesigns(game, lines, goal, category);
  // The designs depend on the rules alone. Historical outcomes are used only for the report.
  const ranked = designs.map((design) => ({
    ...design,
    coverage: coverage(game, design.tickets, { goal, category }),
  }));
  ranked.sort((first, second) => {
    if (goal === "payout") {
      return second.coverage.expectedFixedPayoutPerPrizeDraw - first.coverage.expectedFixedPayoutPerPrizeDraw;
    }
    return second.coverage.probability - first.coverage.probability;
  });
  return ranked.slice(0, count).map((design, index) => {
    const entries = design.tickets.map((fields, index) => ({
      id: `${design.id}-${index + 1}`,
      label: `Линия ${index + 1}`,
      fields,
      quantity: 1,
    }));
    return {
      ...design,
      ...(lines === 1 ? {
        title: `Линия ${index + 1}`,
        rationale: "У одной линии расчётное покрытие одинаково для любого допустимого выбора чисел.",
      } : {}),
      entries,
      cost: price * entries.length,
      lineCount: entries.length,
      trainingDraws: 0,
      holdoutDraws: validationSize,
      holdoutStart: holdout[0]?.id ?? null,
      holdoutEnd: holdout.at(-1)?.id ?? null,
      holdout: replay(game, entries, holdout, {
        model: options.model,
        modelPrice: options.modelPrice,
        event: goal === "category" ? "category" : "prize",
        category,
      }),
    };
  });
}
