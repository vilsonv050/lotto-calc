export const games = Object.freeze({
  super8: { title: 'Супер 8', slug: 'digital-8x20-super8' },
  great8: { title: 'Великолепная 8', slug: 'digital-8x20' },
  big8: { title: 'Большая 8', slug: 'digital-8x20-big8' },
  bank8: { title: 'Накопительная 8', slug: 'digital-8x20-bank8' },
});

export const categories = ['8+1', '8+0', '7+1', '7+0', '6+1', '6+0', '5+1', '5+0', '4+1'];
const categoryFields = categories.map(key => key.split('+').map(Number));
const combinations = Array.from({ length: 21 }, (_, n) => {
  const row = [1];
  for (let k = 1; k <= n; k++) row.push(Math.round(row[k - 1] * (n - k + 1) / k));
  return row;
});

export function choose(n, k) { return combinations[n]?.[k] ?? 0; }
export const possibleLines = choose(20, 8) * 4;

export function parseNumbers(input, max) {
  const text = input.trim();
  if (!text) return [];
  const tokens = text.split(/[\s,;]+/);
  if (tokens.some(token => !/^\d+$/.test(token) || Number(token) < 1 || Number(token) > max)) {
    throw new Error(`Введите целые числа от 1 до ${max} через пробел или запятую.`);
  }
  const numbers = tokens.map(Number).sort((a, b) => a - b);
  if (new Set(numbers).size !== numbers.length) throw new Error('В одном поле числа не должны повторяться.');
  return numbers;
}

export function makeTicket(main, extra) {
  if (!validField(main, 8, 20, 20) || !validField(extra, 1, 4, 4)) {
    throw new Error('Укажите 8–20 разных чисел в первом поле и 1–4 во втором.');
  }
  return { main: [...main].sort((a, b) => a - b), extra: [...extra].sort((a, b) => a - b) };
}

function validField(values, minimum, maximum, maxValue) {
  return Array.isArray(values) && values.length >= minimum && values.length <= maximum &&
    values.every(value => Number.isInteger(value) && value >= 1 && value <= maxValue) &&
    new Set(values).size === values.length;
}

export function lineCount(ticket) { return choose(ticket.main.length, 8) * ticket.extra.length; }
export function ticketKey({ main, extra }) { return `${main.join(',')}|${extra.join(',')}`; }

function mask(numbers) {
  return numbers.reduce((value, number) => value | (1 << (number - 1)), 0);
}

function bitCount(bits) {
  bits -= (bits >>> 1) & 0x55555555;
  bits = (bits & 0x33333333) + ((bits >>> 2) & 0x33333333);
  return (((bits + (bits >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

export function prepareArchive(rows) {
  const byId = new Map();
  for (const row of rows) {
    const [main, extra] = Array.isArray(row?.fields) ? row.fields : [];
    if (!Number.isSafeInteger(row?.id) || row.id < 1 || !validField(main, 8, 8, 20) ||
        !validField(extra, 1, 1, 4)) continue;
    byId.set(row.id, { ...row, mainMask: mask(main), extraMask: mask(extra) });
  }
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

function prepareTicket(ticket) {
  const outcomes = [];
  for (let hits = 0; hits <= 8; hits++) {
    for (let extraHit = 0; extraHit <= 1; extraHit++) {
      outcomes.push(categoryFields.map(([main, extra]) =>
        choose(hits, main) * choose(ticket.main.length - hits, 8 - main) *
          (extra ? extraHit : ticket.extra.length - extraHit)));
    }
  }
  return { mainMask: mask(ticket.main), extraMask: mask(ticket.extra), outcomes };
}

function moneyInCents(value, allowZero = true) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || (!allowZero && value === 0)) return null;
  const cents = Math.round(value * 100);
  return Number.isSafeInteger(cents) ? cents : null;
}

export function evaluate(tickets, draws) {
  const prepared = tickets.map(prepareTicket);
  const linesPerDraw = tickets.reduce((total, ticket) => total + lineCount(ticket), 0);
  const counts = Array(categories.length).fill(0);
  const perDraw = [];
  let cost = 0n;
  let payout = 0n;
  let knownCosts = 0;
  let knownPayouts = 0;
  let prizeDraws = 0;
  for (const draw of draws) {
    const rowCounts = Array(categories.length).fill(0);
    for (const ticket of prepared) {
      const hits = bitCount(ticket.mainMask & draw.mainMask);
      const extraHit = Number(Boolean(ticket.extraMask & draw.extraMask));
      const outcome = ticket.outcomes[hits * 2 + extraHit];
      for (let i = 0; i < outcome.length; i++) rowCounts[i] += outcome[i];
    }
    let best = -1;
    let rowPayout = 0n;
    let complete = true;
    for (let i = 0; i < rowCounts.length; i++) {
      const count = rowCounts[i];
      if (!count) continue;
      counts[i] += count;
      if (best === -1) best = i;
      const prize = draw.verified === true ? moneyInCents(draw.payouts?.[categories[i]]) : null;
      if (prize === null) complete = false;
      else if (prize) rowPayout += BigInt(count) * BigInt(prize);
    }
    const price = moneyInCents(draw.price, false);
    const rowCost = price === null ? null : BigInt(linesPerDraw) * BigInt(price);
    if (rowCost !== null) {
      knownCosts++;
      cost += rowCost;
    }
    if (complete) knownPayouts++;
    if (best !== -1) prizeDraws++;
    payout += rowPayout;
    perDraw.push({ id: draw.id, best: categories[best] ?? '', payout: rowPayout, complete, cost: rowCost });
  }
  return { counts, linesPerDraw, perDraw, prizeDraws, cost, payout, knownCosts, knownPayouts,
    profit: knownCosts === draws.length && knownPayouts === draws.length ? payout - cost : null };
}

export function archiveStats(draws) {
  const main = Array.from({ length: 20 }, (_, index) => ({ number: index + 1, count: 0, gap: null }));
  const extra = Array.from({ length: 4 }, (_, index) => ({ number: index + 1, count: 0, gap: null }));
  const pairs = new Uint32Array(21 * 21);
  for (let index = 0; index < draws.length; index++) {
    const [numbers, additional] = draws[index].fields;
    for (let a = 0; a < numbers.length; a++) {
      const first = numbers[a];
      main[first - 1].count++;
      main[first - 1].gap = draws.length - index - 1;
      for (let b = a + 1; b < numbers.length; b++) {
        const second = numbers[b];
        pairs[Math.min(first, second) * 21 + Math.max(first, second)]++;
      }
    }
    for (const number of additional) {
      extra[number - 1].count++;
      extra[number - 1].gap = draws.length - index - 1;
    }
  }
  const mostFrequentPairs = [];
  for (let a = 1; a < 20; a++) {
    for (let b = a + 1; b <= 20; b++) {
      const count = pairs[a * 21 + b];
      if (count) mostFrequentPairs.push({ a, b, count });
    }
  }
  mostFrequentPairs.sort((a, b) => b.count - a.count);
  return { main, extra, pairs: mostFrequentPairs.slice(0, 10) };
}

function seededRandom(seed) {
  if (!seed) return Math.random;
  let state = 2166136261;
  for (const letter of seed) state = Math.imul(state ^ letter.codePointAt(0), 16777619);
  return () => {
    state = Math.imul(state, 1664525) + 1013904223 | 0;
    return (state >>> 0) / 4294967296;
  };
}

function shuffle(values, random) {
  for (let i = values.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}

function fieldChoices(max, size, include, exclude) {
  if (!Number.isInteger(size) || size < include.length || include.some(number => exclude.includes(number))) {
    throw new Error('Числа для включения и исключения конфликтуют с размером поля или друг с другом.');
  }
  const optional = Array.from({ length: max }, (_, i) => i + 1)
    .filter(number => !include.includes(number) && !exclude.includes(number));
  const count = size - include.length;
  if (count > optional.length) throw new Error('После исключений осталось слишком мало чисел для поля.');
  return { optional, count, include };
}

function* selection({ optional, count, include }, offset = 0, selected = []) {
  if (selected.length === count) {
    yield [...include, ...selected].sort((a, b) => a - b);
    return;
  }
  const needed = count - selected.length;
  for (let i = offset; i <= optional.length - needed; i++) {
    selected.push(optional[i]);
    yield* selection({ optional, count, include }, i + 1, selected);
    selected.pop();
  }
}

export function generate(settings) {
  const { count, mainSize, extraSize, includeMain, excludeMain, includeExtra, excludeExtra,
    minSum, maxSum, oddCount, seed } = settings;
  if (!Number.isInteger(count) || count < 1 || count > 100 || mainSize < 8 || mainSize > 20 ||
      extraSize < 1 || extraSize > 4 || (minSum !== null && maxSum !== null && minSum > maxSum) ||
      (oddCount !== null && (oddCount > mainSize || oddCount < 0))) throw new Error('Проверьте размеры полей и условия отбора.');
  const random = seededRandom(seed);
  const main = fieldChoices(20, mainSize, includeMain, excludeMain);
  const extra = fieldChoices(4, extraSize, includeExtra, excludeExtra);
  shuffle(main.optional, random);
  const extraChoices = shuffle([...selection(extra)], random);
  const tickets = [];
  const seen = new Set();
  function satisfies(values) {
    const sum = values.reduce((total, number) => total + number, 0);
    const odds = values.reduce((total, number) => total + number % 2, 0);
    return (minSum === null || sum >= minSum) && (maxSum === null || sum <= maxSum) &&
      (oddCount === null || odds === oddCount);
  }
  function add(values, additional) {
    const ticket = { main: values, extra: additional };
    const key = ticketKey(ticket);
    if (seen.has(key)) return;
    seen.add(key);
    tickets.push(ticket);
  }
  for (let attempt = 0; attempt < count * 16 && tickets.length < count; attempt++) {
    const picked = shuffle([...main.optional], random).slice(0, main.count);
    const values = [...main.include, ...picked].sort((a, b) => a - b);
    if (satisfies(values)) add(values, extraChoices[Math.floor(random() * extraChoices.length)]);
  }
  if (tickets.length === count) return tickets;
  for (const values of selection(main)) {
    if (!satisfies(values)) continue;
    for (const additional of extraChoices) {
      add(values, additional);
      if (tickets.length === count) return tickets;
    }
  }
  return tickets;
}
