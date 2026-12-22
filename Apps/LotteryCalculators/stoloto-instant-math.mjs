// Данные полного выпуска. Модель не использует сведения о проданных билетах.
function requireInt(value, min, max, label) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new RangeError(`Недопустимое значение «${label}».`);
  }
}
const positive = (v, label) => requireInt(v, 1, Number.MAX_SAFE_INTEGER, label);

export function analyze(game) {
  const {price, ratePct, total, prizes} = game;
  positive(price, 'Цена');
  positive(total, 'Выпуск');
  requireInt(ratePct, 1, 100, 'Призовой фонд, %');
  if (!Array.isArray(prizes) || !prizes.length) throw new RangeError('Отсутствует таблица призов.');

  let prizeTotal = 0, wins = 0, partial = 0, refund = 0;
  const seen = new Set(), categories = [];
  for (const row of prizes) {
    const {amount, count} = row ?? {};
    positive(amount, 'Сумма приза');
    requireInt(count, 1, total, 'Число билетов категории');
    if (seen.has(amount)) throw new RangeError('В таблице повторяется сумма приза.');
    seen.add(amount);
    wins += count;
    if (wins > total) throw new RangeError('Призовых билетов больше, чем в выпуске.');
    if (amount < price) partial += count;
    if (amount === price) refund += count;
    prizeTotal += amount * count;
    positive(prizeTotal, 'Сумма призов');
    categories.push({amount, count, p: count / total, net: amount - price});
  }
  // Целочисленная сверка даёт обнаружить даже расхождение в один рубль.
  if (100n * BigInt(prizeTotal) !== BigInt(total) * BigInt(price) * BigInt(ratePct)) {
    throw new RangeError('Таблица призов не соответствует цене, размеру выпуска или доле призового фонда.');
  }
  categories.sort((a, b) => a.amount - b.amount);
  const highest = categories.at(-1), none = total - wins;
  const event = count => ({count, p: count / total});
  const expectedPayout = prizeTotal / total;
  return {
    total, price, ratePct, prizeTotal, expectedPayout, expectedNet: expectedPayout - price,
    jackpot: highest.amount, any: event(wins), profit: event(wins - partial - refund),
    refund: event(refund), loss: event(none + partial), none: event(none),
    partial: event(partial), top: event(highest.count), categories
  };
}

// 1 − C(total − count, n) / C(total, n). Равновероятный выбор без возвращения.
// log1p/expm1 сохраняют малые вероятности. При одном таком билете ответ равен n / total.
export function atLeastOne(total, count, n) {
  positive(total, 'Выпуск');
  requireInt(count, 0, total, 'Число подходящих билетов');
  requireInt(n, 0, Math.min(total, 1000), 'Размер серии');
  if (!n || !count) return 0;
  if (n > total - count) return 1;
  if (n === 1) return count / total;
  if (count === 1) return n / total;
  const steps = Math.min(count, n), excluded = Math.max(count, n);
  let logMiss = 0, correction = 0;
  for (let i = 0; i < steps; i++) {
    const term = Math.log1p(-excluded / (total - i)) - correction;
    const updated = logMiss + term;
    correction = (updated - logMiss) - term;
    logMiss = updated;
  }
  return -Math.expm1(logMiss);
}

// Проверяем исходный текст до преобразования, чтобы 1/2 не превращалось в 12.
export function parseSeriesCount(value) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (/^1[ \u00a0\u202f]000$/.test(text)) return 1000;
  if (!/^\d+$/.test(text)) return null;
  const n = Number(text);
  return n >= 1 && n <= 1000 ? n : null;
}

export function chanceLabel(p, total, count, n = 1) {
  if (n > total - count) return '100%';
  if (p > 0.9999) return '>99,99%';
  const places = p < 0.0001 ? 6 : p < 0.01 ? 4 : 2;
  let percent = p * 100;
  // Для одного билета или одного приза доля точная. Округляем сразу
  // до нужного знака, до перехода к дробям с плавающей точкой.
  if (n === 1 || count === 1) {
    const scale = 10 ** places;
    const numerator = BigInt(n) * BigInt(count) * BigInt(100 * scale);
    const denominator = BigInt(total);
    percent = Number((numerator + denominator / 2n) / denominator) / scale;
  }
  return percent.toLocaleString('ru-RU', {maximumFractionDigits:places}) + '%';
}

export function series(game, n) {
  const stats = analyze(game);
  requireInt(n, 1, Math.min(stats.total, 1000), 'Размер серии');
  const cost = stats.price * n, expectedPayout = stats.expectedPayout * n;
  positive(cost, 'Стоимость серии');
  const chance = event => atLeastOne(stats.total, event.count, n);
  return {
    n, cost, expectedPayout, expectedNet: expectedPayout - cost,
    expectedWins: n * stats.any.p, expectedProfits: n * stats.profit.p,
    any: chance(stats.any), profit: chance(stats.profit), top: chance(stats.top)
  };
}

// Клетки слева направо, сверху вниз. Размер приза указан на стрелке билета.
const line = (cells, amount, label) => Object.freeze({cells: Object.freeze(cells), amount, label});
export const SYMBOL_LINES = Object.freeze([
  line([0, 1, 2], 50, 'Верхняя строка'),
  line([3, 4, 5], 100, 'Средняя строка'),
  line([6, 7, 8], 150, 'Нижняя строка'),
  line([0, 3, 6], 5000, 'Левый столбец'),
  line([1, 4, 7], 1000, 'Средний столбец'),
  line([2, 5, 8], 500, 'Правый столбец'),
  line([0, 4, 8], 50000, 'Диагональ ↘'),
  line([2, 4, 6], 1000000, 'Диагональ ↗')
]);

// В «777» диагонали подписаны в обратном порядке относительно «Символов удачи».
const SEVEN_LINES = Object.freeze([
  ...SYMBOL_LINES.slice(0, 6),
  line([0, 4, 8], 1000000, 'Диагональ ↘'),
  line([2, 4, 6], 50000, 'Диагональ ↗')
]);
export const ticketLines = game => game.key === 'sevens' ? SEVEN_LINES : SYMBOL_LINES;

// Один и тот же размер поля нужен для редактора билета и для проверки.
export function ticketShape(game) {
  switch (game.key) {
    case 'lemons': case 'newyear': case 'bowling': case 'luckday':
    case 'tear': case 'colors': case 'threelemons': case 'pattern':
      return {numberGame:true, size:0};
    case 'maynine': return {match:true, own:4, size:8};
    case 'gto': case 'goldseekers': case 'spacewalk': case 'fivebyten':
      return {match:true, own:5, size:10};
    case 'postcard': return {triples:true, size:3, alphabet:7};
    case 'golf': return {triples:true, size:6, alphabet:9};
    case 'ice': return {triples:true, size:9, alphabet:10};
    case 'symbols': case 'sevens': return {size:9, alphabet:9};
    default: throw new RangeError('Для этой игры нет правил проверки.');
  }
}

export function checkTicket(game, input) {
  const {price, categories} = analyze(game);
  const result = (status, message, amount = null, lines = [], symbol = null) =>
    ({status, amount, net: amount == null ? null : amount - price, message, lines, symbol});
  const missing = v => v == null || v === '';
  const published = amount => categories.some(row => row.amount === amount);
  const verify = 'Сверьте билет с правилами его выпуска у оператора.';

  const {numberGame, size, alphabet, triples, match, own} = ticketShape(game);
  if (match) {
    const {numbers, play, prizes} = input ?? {};
    if (![numbers, play, prizes].every(Array.isArray) ||
        numbers.length !== own || play.length !== size || prizes.length !== size) {
      return result('invalid', game.key === 'maynine' ? 'Нужны четыре выигрышных числа и восемь ваших чисел.' :
        'Нужны пять ваших чисел и десять игровых ячеек.');
    }
    const all = [...numbers, ...play];
    const twoDigits = v => typeof v === 'string' && /^[1-9][0-9]$/.test(v);
    if (all.some(v => !missing(v) && !twoDigits(v))) {
      return result('invalid', 'Перенесите двузначные числа с билета без дополнительных знаков.');
    }
    // Каждая игровая ячейка участвует один раз, даже если число есть в списке дважды.
    const hits = [];
    let payout = 0, waiting = false;
    for (let i = 0; i < size; i++) {
      if (missing(play[i]) || !numbers.includes(play[i])) continue;
      hits.push(i);
      const value = prizes[i];
      if (missing(value)) { waiting = true; continue; }
      if (typeof value !== 'string' || !/^[1-9][0-9]*$/.test(value) || !Number.isSafeInteger(Number(value))) {
        return result('invalid', 'Введите сумму в целых рублях под совпавшим числом.', null, hits);
      }
      payout += Number(value);
      if (!Number.isSafeInteger(payout)) return result('invalid', verify, null, hits);
    }
    if (all.some(missing)) return result('incomplete', 'Заполните оба поля. Укажите суммы под совпавшими числами.', null, hits);
    if (!hits.length) return result('lose', 'Совпавших чисел нет.', 0);
    if (waiting) return result('incomplete', 'Укажите сумму под каждым совпавшим числом.', null, hits);
    if (!published(payout)) return result('invalid', 'Суммы ' + payout.toLocaleString('ru-RU') +
      ' ₽ нет в таблице выплат за билет. ' + verify, null, hits);
    const parts = hits.map(i => play[i] + ' → ' + Number(prizes[i]).toLocaleString('ru-RU') + ' ₽');
    return result('win', parts.join('  ·  '), payout, hits);
  }
  if (numberGame) {
    const tearOff = game.opening === 'tear';
    if (missing(input)) return result('incomplete', tearOff ? 'Отметьте сумму с игрового поля или «Без выигрыша».' :
      'Укажите открытое число или отметьте, что числа нет.');
    if (input === 0) return result('lose', tearOff ? 'На билете указано «0 РУБ» или «НЕТ ВЫИГРЫША».' :
      'Под защитным слоем нет числа.', 0);
    if (!published(input)) return result('invalid', 'В таблице выпуска нет такой суммы. ' + verify);
    return result('win', tearOff ? 'Выплата равна сумме, указанной в игровом поле.' :
      'Число под защитным слоем соответствует сумме приза в рублях.', input);
  }
  const incomplete = () => result('incomplete', size === 3 ? 'Укажите все три символа с поля «Игра».' :
    size === 6 ? 'Отметьте все шесть символов на открытом билете.' : 'Отметьте все девять символов на открытом билете.');
  if (missing(input)) return incomplete();
  if (!Array.isArray(input) || input.length > size) return result('invalid', size === 3 ? 'Проверьте, что на билете одно поле из трёх символов.' :
    size === 6 ? 'Нужно одно поле из шести клеток.' : 'Нужно одно поле из девяти клеток.');
  let empty = input.length < size;
  for (const value of input) {
    if (missing(value)) empty = true;
    else if (!Number.isInteger(value) || value < 0 || value >= alphabet) {
      return result('invalid', 'Неизвестный символ. Проверьте ввод.');
    }
  }
  if (empty) return incomplete();

  if (triples) {
    if (categories.length !== alphabet) return result('invalid', 'Число символов не совпадает с таблицей выпуска. ' + verify);
    const counts = Array(alphabet).fill(0);
    for (const value of input) counts[value]++;
    const symbol = counts.findIndex(c => c >= 3);
    if (symbol === -1) return result('lose', 'Трёх одинаковых символов нет.', 0);
    if (counts.filter(c => c >= 3).length > 1 || counts[symbol] > 3) {
      return result('ambiguous', 'Найдено несколько троек или больше трёх одинаковых символов. ' + verify);
    }
    return result('win', size === 3 ? 'Все три символа совпали.' : 'Три одинаковых символа могут находиться в любых клетках.', categories[symbol].amount, [], symbol);
  }
  const lines = [];
  const layout = ticketLines(game);
  layout.forEach(({cells: [a, b, c]}, i) => {
    if (input[a] === input[b] && input[b] === input[c]) lines.push(i);
  });
  if (!lines.length) return result('lose', 'Нет линии из трёх одинаковых символов.', 0);
  if (lines.length > 1) return result('ambiguous', 'Совпало несколько линий. Правила сложения призов не указаны. ' + verify, null, lines);
  const {cells, amount, label} = layout[lines[0]];
  if (!published(amount)) return result('invalid', 'Сумма на стрелке отсутствует в таблице выпуска. ' + verify, null, lines);
  return result('win', label + ' содержит три одинаковых символа.', amount, lines, input[cells[0]]);
}
