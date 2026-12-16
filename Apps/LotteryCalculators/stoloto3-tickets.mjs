// «Топ-3», только второй тур. Применяем единый тариф ×1 ко всей выборке,
// даже если в прошлом цена менялась. Суммы до налогов, без акций и первого тура.
// https://www.stoloto.ru/new/top-3/rules
// https://www.lotonews.ru/draws/archive/top-3/272454 — «999», приз за пару «99».
const BASE = 90;

function checkDigits(value) {
  if (typeof value !== 'string' || value.length !== 3 || !/^[0-9]{3}$/.test(value)) {
    throw new TypeError('Нужны три цифры второго тура от «000» до «999».');
  }
}

function modes(digits) {
  checkDigits(digits);
  const [a, b, c] = digits;
  const permutations = new Set([a+b+c, a+c+b, b+a+c, b+c+a, c+a+b, c+b+a]);
  const result = [];
  // ways — число подходящих исходов из 1 000 равновероятных троек.
  function add(key, label, ways, amount, matches, cost = BASE) {
    result.push({
      key, label, cost, p: ways / 1000, expected: ways * amount / 1000,
      prizes: amount.toLocaleString('ru-RU') + ' ₽',
      payout: value => matches(value) ? amount : 0,
    });
  }
  add('exact', 'Точно 3 · ' + digits, 1, 45000, value => value === digits);
  if (permutations.size > 1) {
    const pair = permutations.size === 3;
    const other = pair ? 9000 : 4500;
    const anyOrder = value => permutations.has(value);
    add('any', 'Любые 3 · ' + digits, permutations.size, pair ? 18000 : 9000, anyOrder);
    result.push({
      key: 'mixed', label: 'Точно 3 + Любые 3 · ' + digits, cost: BASE,
      p: permutations.size / 1000,
      expected: (27000 + (permutations.size - 1) * other) / 1000,
      prizes: '27 000 ₽ за точный порядок, ' + other.toLocaleString('ru-RU') + ' ₽ за иной',
      payout: value => value === digits ? 27000 : anyOrder(value) ? other : 0,
    });
    add('combo', 'Комбо ' + permutations.size + ' · ' + digits,
      permutations.size, 45000, anyOrder, BASE * permutations.size);
  }
  add('first2', 'Первые 2 · ' + a + b, 10, 5400, value => value.startsWith(a + b));
  add('last2', 'Последние 2 · ' + b + c, 10, 5400, value => value.endsWith(b + c));
  for (const [i, j] of [[0, 1], [0, 2], [1, 2]]) {
    const x = digits[i], y = digits[j];
    // Учитываются только выбранные столбцы. При равных цифрах перестановка одна.
    add('any' + (i + 1) + (j + 1),
      'Любые 2 · столбцы ' + (i + 1) + ' и ' + (j + 1) + ' · ' + x + y,
      x === y ? 10 : 20, 2700,
      value => (value[i] === x && value[j] === y) || (value[i] === y && value[j] === x));
  }
  for (let i = 0; i < 3; i++) {
    add('pos' + (i + 1), 'Точно 1 · столбец ' + (i + 1) + ' · ' + digits[i],
      100, 450, value => value[i] === digits[i]);
  }
  return result;
}

export function ticketModes(digits) {
  return modes(digits).map(({ key, label, cost }) => ({ key, label, cost }));
}

/** Одна выбранная ставка на каждый переданный тираж. Пропущенные тиражи не оплачиваются.
 * p — доля, expected — средняя выплата в рублях за тираж при независимых цифрах. */
export function simulate(draws, digits, key = 'exact') {
  const mode = modes(digits).find(item => item.key === key);
  if (!mode) throw new RangeError('Для этой тройки выбранный режим недоступен.');
  if (!Array.isArray(draws)) throw new TypeError('Нужен массив тиражей.');
  let hits = 0, won = 0, lastId = 0;
  for (const row of draws) {
    if (!row || !Number.isSafeInteger(row.id) || row.id <= lastId) {
      throw new RangeError('Тиражи должны идти по возрастанию номеров без повторов.');
    }
    lastId = row.id;
    checkDigits(row.digits);
    const amount = mode.payout(row.digits);
    if (amount > 0) hits++;
    won += amount;
  }
  const { cost, p, expected, prizes } = mode;
  const stake = draws.length * cost;
  return { cost, stake, hits, won, net: won - stake, p, expected, prizes };
}
