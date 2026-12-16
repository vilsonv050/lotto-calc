// «Всё или ничего», 12 разных чисел из 24. Порядок чисел внутри тиража не важен.
// Тариф ×1 на 16.12.2026 подтверждён для тиражей №193754 и №193751.
// https://www.stoloto.ru/vin
// https://www.lotonews.ru/draws/archive/vin/193754
// Модель не включает налоги, специальные распределения и переменный суперприз.
export const PRICE = 110;
export const PAYOUTS = Object.freeze([null, 22000, 2200, 440, 110, 0, 0, 0, 110, 440, 2200, 22000, null]);
const ALL = (1 << 24) - 1;
const ODD = 0x555555;

function choose(n, k) {
  let value = 1;
  for (let i = 1; i <= k; i++) value = value * (n - i + 1) / i;
  return value;
}

export const TOTAL = choose(24, 12);
// Из выбранных 12 берутся k, из оставшихся 12 — ещё 12−k.
export const HIT_WAYS = Object.freeze(Array.from({ length: 13 }, (_, k) => choose(12, k) ** 2));
const prizeWays = HIT_WAYS.reduce((total, ways, k) => total + (k <= 4 || k >= 8 ? ways : 0), 0);
export const JACKPOT_P = 2 / TOTAL;
export const PRIZE_P = prizeWays / TOTAL;
const evenWays = HIT_WAYS.reduce((total, ways, k) => total + (k % 2 === 0 ? ways : 0), 0);

function sumDistribution() {
  // dp[k][s] — количество подмножеств размера k с суммой s. Обратный обход
  // исключает повторное использование числа. Минимум 1+…+12=78, максимум 222.
  const dp = Array.from({ length: 13 }, () => new Uint32Array(223));
  dp[0][0] = 1;
  for (let n = 1; n <= 24; n++) {
    for (let k = Math.min(n, 12); k > 0; k--) {
      for (let s = 222; s >= n; s--) dp[k][s] += dp[k - 1][s - n];
    }
  }
  return Object.freeze(Array.from(dp[12].subarray(78)));
}
export const SUM_WAYS = sumDistribution(); // индекс = сумма − 78

function positiveInt(value, name) {
  if (!Number.isSafeInteger(value) || value <= 0) throw new RangeError(name + ' должно быть положительным целым числом.');
}

function mask(numbers) {
  if (!Array.isArray(numbers) || numbers.length !== 12) throw new TypeError('Нужно ровно 12 чисел.');
  let bits = 0;
  for (let i = 0; i < 12; i++) {
    const n = numbers[i];
    if (!Number.isInteger(n) || n < 1 || n > 24) throw new RangeError('Допустимы целые числа от 1 до 24.');
    const bit = 1 << (n - 1);
    if (bits & bit) throw new RangeError('Все 12 чисел должны быть разными.');
    bits |= bit;
  }
  return bits;
}

function drawMask(row, previousId) {
  if (!row || !Number.isSafeInteger(row.id) || row.id <= previousId) {
    throw new RangeError('Номера тиражей должны быть положительными и строго возрастать без повторов.');
  }
  return mask(row.numbers);
}

function expand(bits) {
  const numbers = [];
  for (let i = 0; i < 24; i++) if (bits & (1 << i)) numbers.push(i + 1);
  return numbers;
}

function popcount(bits) {
  bits -= (bits >>> 1) & 0x55555555;
  bits = (bits & 0x33333333) + ((bits >>> 2) & 0x33333333);
  return (((bits + (bits >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

export function normalize(numbers) { return expand(mask(numbers)); }
export function complement(numbers) { return expand(ALL ^ mask(numbers)); }
export function matches(numbers, drawNumbers) { return popcount(mask(numbers) & mask(drawNumbers)); }

/** Условный расчёт по единому тарифу. distribution[k] — число тиражей с k совпадениями.
 * hits учитывает все призовые категории, включая возврат цены билета и суперприз. */
export function model(distribution) {
  if (!Array.isArray(distribution) || distribution.length !== 13) throw new TypeError('Нужны 13 счётчиков от 0 до 12 совпадений.');
  let tested = 0, totalMatches = 0, hits = 0, fixedPayout = 0;
  for (let k = 0; k <= 12; k++) {
    const count = distribution[k];
    if (!Number.isSafeInteger(count) || count < 0) throw new RangeError('Число тиражей должно быть целым и неотрицательным.');
    tested += count;
    totalMatches += k * count;
    if (k <= 4 || k >= 8) hits += count;
    if (PAYOUTS[k] !== null) fixedPayout += count * PAYOUTS[k];
  }
  const jackpots = distribution[0] + distribution[12];
  const cost = tested * PRICE;
  if (!Number.isSafeInteger(cost) || !Number.isSafeInteger(fixedPayout)) throw new RangeError('Превышена точность денежного расчёта.');
  const payout = jackpots ? null : fixedPayout;
  const net = payout === null ? null : payout - cost;
  return {
    tested, distribution: distribution.slice(), hits, rate: tested ? hits / tested : null,
    expected: tested * PRIZE_P, expectedRate: PRIZE_P, jackpots,
    totalMatches, average: tested ? totalMatches / tested : null,
    cost, fixedPayout, payout, net, roi: cost && net !== null ? net / cost : null,
  };
}

function cents(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
  const n = Math.round(value * 100);
  return n > 0 && Number.isSafeInteger(n) && Math.abs(value * 100 - n) < 1e-6 ? n : null;
}

/** Одна линия ×1 в каждом архивном тираже. Ноль в призовой категории может
 * означать отсутствие победителей. Опубликованная сумма относится к реально
 * участвовавшим билетам, при ином числе победителей выплата могла отличаться. */
export function historical(draws, numbers) {
  const ticket = mask(numbers);
  let cost = 0, won = 0, missingPrices = 0, missingPayouts = 0, hits = 0, jackpots = 0, lastId = 0;
  for (const row of draws) {
    const k = popcount(ticket & drawMask(row, lastId));
    lastId = row.id;
    const price = cents(row.price);
    if (price === null) missingPrices++;
    else cost += price;
    const category = Math.min(k, 12 - k);
    if (category > 4) continue;
    hits++;
    if (category === 0) jackpots++;
    const amount = cents(Array.isArray(row.payouts) ? row.payouts[category] : null);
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

/** Пауза между соседними попаданиями равна нулю. Через пропуски паузы
 * не склеиваются. currentCensored указывает на нижнюю границу текущей паузы. */
export function analyze(draws, { horizon = 10, numbers = null } = {}) {
  positiveInt(horizon, 'Число тиражей');
  const ticket = numbers === null ? null : mask(numbers);
  const individual = Array.from({ length: 24 }, (_, i) => event('number_' + (i + 1), 'Число ' + (i + 1), i + 1, TOTAL / 2));
  const odd = HIT_WAYS.map((ways, k) => event('odd_' + k, 'Нечётных ' + k + ' из 12', k, ways));
  const sums = SUM_WAYS.map((ways, i) => event('sum_' + (i + 78), 'Сумма ' + (i + 78), i + 78, ways));
  const repeats = HIT_WAYS.map((ways, k) => event('repeats_' + k, 'Общих с предыдущим ' + k, k, ways));
  const parity = { even: event('even', 'Чётная сумма', 'even', evenWays),
    odd: event('odd', 'Нечётная сумма', 'odd', TOTAL - evenWays) };
  const saved = ticket === null ? null : {
    numbers: expand(ticket),
    distribution: HIT_WAYS.map((ways, k) => event('matches_' + k, 'Совпадений ' + k, k, ways)),
    prize: event('prize', 'Любая призовая категория', 'prize', prizeWays),
    jackpot: event('jackpot', '0 или 12 совпадений', 'jackpot', 2),
  };
  const count = draws.length;
  let start = 0, lastId = 0, previous = 0, gaps = 0, missing = 0, transitions = 0;
  for (let i = 0; i < count; i++) {
    const row = draws[i];
    const bits = drawMask(row, lastId);
    const id = row.id;
    if (!i || id !== lastId + 1) {
      start = id;
      if (i) {
        gaps++;
        missing += id - lastId - 1;
      }
    } else {
      transitions++;
      hit(repeats[popcount(previous & bits)], id, start + 1);
    }
    lastId = id;
    previous = bits;
    let sum = 0;
    for (let j = 0; j < 12; j++) {
      const n = row.numbers[j];
      sum += n;
      hit(individual[n - 1], id, start);
    }
    hit(odd[popcount(bits & ODD)], id, start);
    hit(sums[sum - 78], id, start);
    hit(sum % 2 ? parity.odd : parity.even, id, start);
    if (saved) {
      const k = popcount(ticket & bits);
      hit(saved.distribution[k], id, start);
      if (k <= 4 || k >= 8) hit(saved.prize, id, start);
      if (k === 0 || k === 12) hit(saved.jackpot, id, start);
    }
  }
  finish([...individual, ...odd, ...sums, parity.even, parity.odd], count, start, lastId, horizon);
  finish(repeats, transitions, start + 1, lastId, horizon);
  if (saved) {
    finish([...saved.distribution, saved.prize, saved.jackpot], count, start, lastId, horizon);
    saved.score = model(saved.distribution.map(item => item.hits));
  }
  return { count, firstId: count ? draws[0].id : null, lastId: lastId || null,
    gaps, missing, transitions, numbers: individual, odd, sums, repeats, parity, saved };
}

function adjust(counts, numbers, delta) {
  for (let j = 0; j < 12; j++) counts[numbers[j] - 1] += delta;
}

// Внутри одной частоты старшинство получает меньшее число. Одинаковое
// правило для обоих направлений означает, что при равных частотах редкая
// комбинация может отличаться от дополнения к частой.
function fillTies(bits, ties) {
  for (let n = popcount(bits); n < 12; n++) {
    bits |= ties & -ties; // наименьший оставшийся номер
    ties &= ties - 1;
  }
  return bits;
}

function rankBoth(counts, order, result) {
  order.set(counts);
  order.sort();
  const cutoff = order[11];
  let frequent = 0, rare = 0, ties = 0;
  for (let i = 0; i < 24; i++) {
    if (counts[i] > cutoff) frequent |= 1 << i;
    else if (counts[i] < cutoff) rare |= 1 << i;
    else ties |= 1 << i;
  }
  result.frequent = fillTies(frequent, ties);
  result.rare = fillTies(rare, ties);
}

/** counts — в окне, pauses — на непрерывном хвосте, индекс равен числу минус 1.
 * Пауза, равная available, означает, что число на этом участке не встречалось. */
export function forecast(draws, window = 50) {
  positiveInt(window, 'Окно');
  let available = 0, previousId = Infinity, latest = 0;
  const counts = Array(24).fill(0);
  const pauses = Array(24).fill(null);
  for (let i = draws.length - 1; i >= 0; i--) {
    const row = draws[i];
    const bits = drawMask(row, 0);
    if (row.id >= previousId) throw new RangeError('Номера тиражей должны строго возрастать без повторов.');
    if (available && previousId !== row.id + 1) break;
    if (!available) latest = bits;
    if (available < window) adjust(counts, row.numbers, 1);
    for (let j = 0; j < 12; j++) {
      const index = row.numbers[j] - 1;
      if (pauses[index] === null) pauses[index] = available;
    }
    available++;
    previousId = row.id;
  }
  for (let j = 0; j < 24; j++) if (pauses[j] === null) pauses[j] = available;
  const ready = available >= window;
  const result = { ready, window, available, counts, pauses, frequent: null, rare: null, overdue: null, inverse: null };
  if (ready) {
    const ranked = {};
    rankBoth(counts, new Int32Array(24), ranked);
    result.frequent = expand(ranked.frequent);
    result.rare = expand(ranked.rare);
    // В тираже ровно 12 чисел без паузы. Остальные 12 и есть весь набор с паузой.
    result.overdue = expand(ALL ^ latest);
    result.inverse = expand(ALL ^ ranked.frequent);
  }
  return result;
}

/** Одно предсказание на каждый допустимый целевой тираж. Сравнение с
 * постоянным набором — ретроспективное. limit=0 означает весь архив. */
export function backtest(draws, { window = 50, limit = 5000, numbers = null } = {}) {
  positiveInt(window, 'Окно');
  if (!Number.isSafeInteger(limit) || limit < 0) throw new RangeError('Лимит должен быть целым числом от 0.');
  const ticket = numbers === null ? null : mask(numbers);
  const masks = new Uint32Array(draws.length);
  let eligible = 0, last = 0;
  for (let i = 0; i < draws.length; i++) {
    const row = draws[i];
    masks[i] = drawMask(row, last);
    last = row.id;
    // При строго возрастающих целых id равенство доказывает непрерывность окна.
    if (i >= window && last - draws[i - window].id === window) eligible++;
  }
  const tested = limit ? Math.min(eligible, limit) : eligible;
  const frequent = Array(13).fill(0), rare = Array(13).fill(0), overdue = Array(13).fill(0);
  const saved = ticket === null ? null : Array(13).fill(0);
  const counts = new Int32Array(24), order = new Int32Array(24), ranked = {};
  let skip = eligible - tested, previous = -1, firstId = null, lastId = null;
  for (let i = window; i < draws.length; i++) {
    if (draws[i].id - draws[i - window].id !== window) continue;
    if (skip) { skip--; continue; }
    if (previous !== i - 1) {
      counts.fill(0);
      for (let j = i - window; j < i; j++) adjust(counts, draws[j].numbers, 1);
    } else {
      adjust(counts, draws[i - window - 1].numbers, -1);
      adjust(counts, draws[i - 1].numbers, 1);
    }
    previous = i;
    if (firstId === null) firstId = draws[i].id;
    lastId = draws[i].id;
    const actual = masks[i];
    rankBoth(counts, order, ranked);
    frequent[popcount(ranked.frequent & actual)]++;
    rare[popcount(ranked.rare & actual)]++;
    overdue[12 - popcount(masks[i - 1] & actual)]++;
    if (saved) saved[popcount(ticket & actual)]++;
  }
  return { window, limit, eligible, tested, firstId, lastId, frequent: model(frequent),
    rare: model(rare), overdue: model(overdue), inverse: model(frequent.slice().reverse()),
    saved: saved ? model(saved) : null };
}
