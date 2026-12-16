// «Рапидо Старт». Одна классическая комбинация 8/20 + 1/4, без страховки,
// отдельной ставки на чётность, множителей и налогов. Тариф ×1 на 16.12.2026.
// https://www.stoloto.ru/rapido2
// https://www.lotonews.ru/draws/archive/rapido2/189420 — 8+0
// https://www.lotonews.ru/draws/archive/rapido2/190247 — от 7+1 до 4+1
// https://www.lotonews.ru/draws/archive/rapido2/190378 — цена 60 ₽
export const PRICE = 60;
// Общий порядок для всех распределений и первых девяти архивных выплат.
export const LABELS = Object.freeze(Array.from({ length: 18 }, (_, i) =>
  Math.floor((17 - i) / 2) + '+' + (1 - i % 2)));
export const PAYOUTS = Object.freeze([null, 60000, 1200, 600, 420, 360, 240, 120, 60, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

function choose(n, k) {
  let value = 1;
  for (let i = 1; i <= k; i++) value = value * (n - i + 1) / i;
  return value;
}

export const TOTAL = choose(20, 8) * 4;
const mainWays = Array.from({ length: 9 }, (_, k) => choose(8, k) * choose(12, 8 - k));
const oddWays = Array.from({ length: 9 }, (_, k) => choose(10, k) * choose(10, 8 - k) * 4);
export const HIT_WAYS = Object.freeze(LABELS.map((_, i) => mainWays[(17 - i) >> 1] * (i % 2 ? 3 : 1)));
const prizeWays = HIT_WAYS.slice(0, 9).reduce((a, b) => a + b, 0);
export const PRIZE_P = prizeWays / TOTAL;
export const JACKPOT_P = 1 / TOTAL;

function sumDistribution() {
  // dp[k][s] — количество наборов k разных чисел с суммой s.
  const dp = Array.from({ length: 9 }, () => new Uint32Array(133));
  dp[0][0] = 1;
  for (let n = 1; n <= 20; n++) {
    for (let k = Math.min(n, 8); k >= 1; k--) {
      for (let s = 132; s >= n; s--) dp[k][s] += dp[k - 1][s - n];
    }
  }
  return Object.freeze(Array.from(dp[8].subarray(36), n => 4 * n));
}
export const SUM_WAYS = sumDistribution(); // индекс = сумма первого поля − 36

function positiveInt(value, name) {
  if (!Number.isSafeInteger(value) || value <= 0) throw new RangeError(name + ' должно быть положительным целым числом.');
}

function mask(ticket) {
  const numbers = ticket?.numbers;
  if (!Array.isArray(numbers) || numbers.length !== 8) throw new TypeError('В первом поле нужно 8 чисел.');
  if (!Number.isInteger(ticket.bonus) || ticket.bonus < 1 || ticket.bonus > 4) {
    throw new RangeError('Во втором поле нужно число от 1 до 4.');
  }
  let bits = 0;
  for (let i = 0; i < 8; i++) {
    const n = numbers[i];
    if (!Number.isInteger(n) || n < 1 || n > 20) throw new RangeError('В первом поле допустимы целые числа от 1 до 20.');
    const bit = 1 << (n - 1);
    if (bits & bit) throw new RangeError('Числа первого поля должны быть разными.');
    bits |= bit;
  }
  return bits;
}

function drawMask(row, previousId) {
  if (!row || !Number.isSafeInteger(row.id) || row.id <= previousId) {
    throw new RangeError('Номера тиражей должны быть положительными и строго возрастать без повторов.');
  }
  return mask(row);
}

function expand(bits) {
  const numbers = [];
  for (let i = 0; i < 20; i++) if (bits & (1 << i)) numbers.push(i + 1);
  return numbers;
}

function popcount(bits) {
  bits -= (bits >>> 1) & 0x55555555;
  bits = (bits & 0x33333333) + ((bits >>> 2) & 0x33333333);
  return (((bits + (bits >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

function category(shared, second) {
  return 17 - 2 * popcount(shared) - Number(second);
}

export function normalize(ticket) {
  return { numbers: expand(mask(ticket)), bonus: ticket.bonus };
}

export function matches(ticket, draw) {
  const main = popcount(mask(ticket) & mask(draw));
  const bonus = Number(ticket.bonus === draw.bonus);
  const index = 17 - 2 * main - bonus;
  return { main, bonus, index, label: LABELS[index], prize: index < 9, jackpot: index === 0 };
}

/** Условная оценка по единому тарифу. Размер суперприза не подставляется. */
export function model(distribution) {
  if (!Array.isArray(distribution) || distribution.length !== 18) throw new TypeError('Нужны счётчики для 18 сочетаний совпадений.');
  let tested = 0, totalMatches = 0, bonusHits = 0, hits = 0, fixedPayout = 0;
  for (let i = 0; i < 18; i++) {
    const n = distribution[i];
    if (!Number.isSafeInteger(n) || n < 0) throw new RangeError('Число тиражей должно быть целым и неотрицательным.');
    tested += n;
    totalMatches += ((17 - i) >> 1) * n;
    if (i % 2 === 0) bonusHits += n;
    if (i < 9) hits += n;
    if (PAYOUTS[i] !== null) fixedPayout += n * PAYOUTS[i];
  }
  const jackpots = distribution[0];
  const cost = tested * PRICE;
  if (!Number.isSafeInteger(cost) || !Number.isSafeInteger(fixedPayout)) throw new RangeError('Превышена точность денежного расчёта.');
  const payout = jackpots ? null : fixedPayout;
  const net = payout === null ? null : payout - cost;
  return { tested, distribution: distribution.slice(), hits, rate: tested ? hits / tested : null,
    expected: tested * PRIZE_P, expectedRate: PRIZE_P, jackpots,
    totalMatches, average: tested ? totalMatches / tested : null, bonusHits,
    cost, fixedPayout, payout, net, roi: cost && net !== null ? net / cost : null };
}

function cents(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
  const n = Math.round(value * 100);
  return n > 0 && Number.isSafeInteger(n) && Math.abs(value * 100 - n) < 1e-6 ? n : null;
}

/** В конкретном тираже цена и выплаты могут отличаться от модели. Для
 * призовой категории нулевая сумма при отсутствии победителей неизвестна.
 * Фактическая доля суперприза зависит от количества выигравших билетов. */
export function historical(draws, ticket) {
  const selected = mask(ticket);
  let cost = 0, won = 0, missingPrices = 0, missingPayouts = 0, hits = 0, jackpots = 0, lastId = 0;
  for (const row of draws) {
    const index = category(selected & drawMask(row, lastId), ticket.bonus === row.bonus);
    lastId = row.id;
    const price = cents(row.price);
    if (price === null) missingPrices++;
    else cost += price;
    if (index >= 9) continue;
    hits++;
    if (index === 0) jackpots++;
    const amount = cents(Array.isArray(row.payouts) ? row.payouts[index] : null);
    if (amount === null) missingPayouts++;
    else won += amount;
  }
  if (!Number.isSafeInteger(cost) || !Number.isSafeInteger(won)) throw new RangeError('Превышена точность денежного расчёта.');
  return { cost: missingPrices ? null : cost / 100, knownCost: cost / 100,
    won: missingPayouts ? null : won / 100, knownWon: won / 100,
    net: missingPrices || missingPayouts ? null : (won - cost) / 100,
    missingPrices, missingPayouts, hits, jackpots };
}

function event(key, label, value, ways) {
  return { key, label, value, ways, hits: 0, lastId: null, closed: 0, gapTotal: 0, record: null };
}

function hit(item, id, start) {
  if (item.lastId !== null && item.lastId >= start) {
    const gap = id - item.lastId - 1;
    item.closed++;
    item.gapTotal += gap;
    if (item.record === null || item.record < gap) item.record = gap;
  }
  item.lastId = id;
  item.hits++;
}

function finish(items, observations, start, end, horizon) {
  for (const item of items) {
    item.observations = observations;
    item.p = item.ways / TOTAL;
    item.chance = horizon === 1 ? item.p : -Math.expm1(horizon * Math.log1p(-item.p));
    item.frequency = observations ? item.hits / observations : null;
    item.average = item.closed ? item.gapTotal / item.closed : null;
    delete item.gapTotal;
    const tail = observations > 0 && start <= end;
    item.currentCensored = tail && (item.lastId === null || item.lastId < start);
    item.current = !tail ? null : item.currentCensored ? end - start + 1 : end - item.lastId;
  }
}

/** Все суммы и события чётности относятся к первому полю. Повторы считаем
 * только для соседних номеров. Паузы через разрывы не соединяются. */
export function analyze(draws, { horizon = 10, ticket = null } = {}) {
  positiveInt(horizon, 'Число тиражей');
  const bitsTicket = ticket === null ? null : mask(ticket);
  const numbers = Array.from({length: 20}, (_, i) => event('number_' + (i + 1), 'Число ' + (i + 1), i + 1, TOTAL * 8 / 20));
  const bonuses = Array.from({length: 4}, (_, i) => event('bonus_' + (i + 1), 'Второе поле · ' + (i + 1), i + 1, TOTAL / 4));
  const odd = oddWays.map((ways, k) => event('odd_' + k, 'Нечётных ' + k + ' из 8', k, ways));
  const sums = SUM_WAYS.map((ways, i) => event('sum_' + (i + 36), 'Сумма ' + (i + 36), i + 36, ways));
  const repeats = mainWays.map((ways, k) => event('repeats_' + k, 'Повторилось ' + k + ' из 8', k, 4 * ways));
  const bonusRepeats = [event('bonus_new', 'Второе поле изменилось', 0, TOTAL * 3 / 4),
    event('bonus_repeat', 'Второе поле повторилось', 1, TOTAL / 4)];
  const evenWays = oddWays.reduce((r, n, k) => r + (k % 2 ? 0 : n), 0);
  const parity = {
    even: event('even', 'Чётная сумма', 'even', evenWays),
    odd: event('odd', 'Нечётная сумма', 'odd', TOTAL - evenWays),
    equal: event('equal', 'Поровну', 'equal', oddWays[4]),
    moreEven: event('moreEven', 'Больше чётных', 'moreEven', (TOTAL - oddWays[4]) / 2),
    moreOdd: event('moreOdd', 'Больше нечётных', 'moreOdd', (TOTAL - oddWays[4]) / 2),
  };
  const saved = ticket === null ? null : {
    numbers: expand(bitsTicket), bonus: ticket.bonus,
    distribution: HIT_WAYS.map((ways, i) => event('matches_' + i, LABELS[i], i, ways)),
    prize: event('prize', 'Приз в классической игре', 'prize', prizeWays),
    jackpot: event('jackpot', 'Суперприз 8+1', 'jackpot', 1),
  };
  const count = draws.length;
  let start = 0, lastId = 0, previous = 0, gaps = 0, missing = 0, transitions = 0;
  for (let i = 0; i < count; i++) {
    const row = draws[i];
    const bits = drawMask(row, lastId);
    const id = row.id;
    if (!i || id !== lastId + 1) {
      start = id;
      if (i) { gaps++; missing += id - lastId - 1; }
    } else {
      transitions++;
      hit(repeats[popcount(previous & bits)], id, start + 1);
      hit(bonusRepeats[Number(draws[i - 1].bonus === row.bonus)], id, start + 1);
    }
    lastId = id;
    previous = bits;
    let sum = 0;
    for (let j = 0; j < 8; j++) {
      const n = row.numbers[j];
      sum += n;
      hit(numbers[n - 1], id, start);
    }
    const nOdd = popcount(bits & 0x55555);
    hit(bonuses[row.bonus - 1], id, start);
    hit(odd[nOdd], id, start);
    hit(sums[sum - 36], id, start);
    hit(sum % 2 ? parity.odd : parity.even, id, start);
    hit(nOdd === 4 ? parity.equal : nOdd > 4 ? parity.moreOdd : parity.moreEven, id, start);
    if (saved) {
      const index = category(bitsTicket & bits, ticket.bonus === row.bonus);
      hit(saved.distribution[index], id, start);
      if (index < 9) hit(saved.prize, id, start);
      if (index === 0) hit(saved.jackpot, id, start);
    }
  }
  finish([...numbers, ...bonuses, ...odd, ...sums, ...Object.values(parity)], count, start, lastId, horizon);
  finish([...repeats, ...bonusRepeats], transitions, start + 1, lastId, horizon);
  if (saved) {
    finish([...saved.distribution, saved.prize, saved.jackpot], count, start, lastId, horizon);
    saved.score = model(saved.distribution.map(s => s.hits));
  }
  return { count, firstId: count ? draws[0].id : null, lastId: lastId || null, gaps, missing, transitions,
    numbers, bonuses, odd, sums, repeats, bonusRepeats, parity, saved };
}

function state() {
  return { counts: new Int32Array(24), seen: new Int32Array(24), order: new Float64Array(20) };
}

function add(s, row, pos) {
  for (let j = 0; j < 8; j++) {
    const n = row.numbers[j] - 1;
    s.counts[n]++;
    s.seen[n] = pos;
  }
  s.counts[19 + row.bonus]++;
  s.seen[19 + row.bonus] = pos;
}

function remove(s, row) {
  for (let j = 0; j < 8; j++) s.counts[row.numbers[j] - 1]--;
  s.counts[19 + row.bonus]--;
}

// Сравнение по частоте или по индексу последнего появления. При равенстве
// выбирается меньшее число. Не встречавшиеся в окне числа равноправны.
function rank(s, method, start, target) {
  const values = method === 'overdue' ? s.seen : s.counts;
  const sign = method === 'frequent' ? -1 : 1;
  const floor = method === 'overdue' ? start - 1 : 0;
  for (let i = 0; i < 20; i++) s.order[i] = sign * Math.max(floor, values[i]) * 32 + i;
  s.order.sort();
  let bits = 0;
  for (let j = 0; j < 8; j++) bits |= 1 << (s.order[j] & 31);
  let best = 20;
  for (let i = 21; i < 24; i++) {
    if (sign * Math.max(floor, values[i]) < sign * Math.max(floor, values[best])) best = i;
  }
  target.mask = bits;
  target.bonus = best - 19;
}

const methods = ['frequent', 'rare', 'overdue'];

/** Прогноз следующего тиража. Частоты — в окне, паузы — на непрерывном хвосте.
 * Для сравнимости с прогоном при ранжировании пауз учитывается только окно. */
export function forecast(draws, window = 50) {
  positiveInt(window, 'Окно');
  const s = state();
  const end = draws.length;
  let start = end, previousId = Infinity;
  for (let i = end - 1; i >= 0; i--) {
    const id = draws[i]?.id;
    if (!Number.isSafeInteger(id) || id < 1 || id >= previousId) throw new RangeError('Неверный порядок тиражей.');
    if (i < end - 1 && previousId !== id + 1) break;
    start = i;
    previousId = id;
  }
  const available = end - start;
  const from = Math.max(start, end - window);
  s.seen.fill(start - 1);
  for (let i = start; i < end; i++) {
    mask(draws[i]);
    if (i === from) s.counts.fill(0);
    add(s, draws[i], i);
  }
  const counts = Array.from(s.counts);
  const pauses = Array.from(s.seen, pos => end - 1 - pos);
  const ready = available >= window;
  const result = { ready, window, available, counts: counts.slice(0,20), bonusCounts: counts.slice(20),
    pauses: pauses.slice(0,20), bonusPauses: pauses.slice(20), frequent: null, rare: null, overdue: null };
  if (ready) {
    const next = {};
    for (const method of methods) {
      rank(s, method, from, next);
      result[method] = { numbers: expand(next.mask), bonus: next.bonus };
    }
  }
  return result;
}

/** Прогнозы на последних limit допустимых целях. Перед каждой целью в окне
 * строго window предыдущих номеров, без пропусков. limit=0 — весь архив. */
export function backtest(draws, { window = 50, limit = 5000, ticket = null } = {}) {
  positiveInt(window, 'Окно');
  if (!Number.isSafeInteger(limit) || limit < 0) throw new RangeError('Лимит должен быть целым числом от 0.');
  const selected = ticket === null ? null : mask(ticket);
  const masks = new Uint32Array(draws.length);
  let eligible = 0, last = 0;
  for (let i = 0; i < draws.length; i++) {
    masks[i] = drawMask(draws[i], last);
    last = draws[i].id;
    if (i >= window && last - draws[i - window].id === window) eligible++;
  }
  const tested = limit ? Math.min(eligible, limit) : eligible;
  const scores = Object.fromEntries(methods.map(m => [m, Array(18).fill(0)]));
  const saved = ticket === null ? null : Array(18).fill(0);
  const s = state(), next = {};
  let skip = eligible - tested, previous = -1, firstId = null, lastId = null;
  for (let i = window; i < draws.length; i++) {
    const row = draws[i], start = i - window;
    if (row.id - draws[start].id !== window) continue;
    if (skip) { skip--; continue; }
    if (previous !== i - 1) {
      s.counts.fill(0);
      s.seen.fill(start - 1);
      for (let j = start; j < i; j++) add(s, draws[j], j);
    } else {
      remove(s, draws[start - 1]);
      add(s, draws[i - 1], i - 1);
    }
    previous = i;
    if (firstId === null) firstId = row.id;
    lastId = row.id;
    for (const method of methods) {
      rank(s, method, start, next);
      scores[method][category(next.mask & masks[i], next.bonus === row.bonus)]++;
    }
    if (saved) saved[category(selected & masks[i], ticket.bonus === row.bonus)]++;
  }
  return { window, limit, eligible, tested, firstId, lastId, frequent: model(scores.frequent),
    rare: model(scores.rare), overdue: model(scores.overdue), saved: saved ? model(saved) : null };
}
