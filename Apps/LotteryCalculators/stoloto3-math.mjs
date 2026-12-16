// «Топ-3», второй тур. Номер билета первого тура намеренно не входит в расчёты.
// Вероятности ниже предполагают три независимые равномерные цифры 0–9.
const sumsByCode = new Uint8Array(1000);
const typeByCode = new Uint8Array(1000);
const ways = Array(28).fill(0);
const groupWays = [0, 0, 0]; // все разные, ровно одна пара, три одинаковые
for (let code = 0; code < 1000; code++) {
  const a = Math.floor(code / 100), b = Math.floor(code / 10) % 10, c = code % 10;
  const type = a === b && b === c ? 2 : (a === b || a === c || b === c ? 1 : 0);
  typeByCode[code] = type;
  groupWays[type]++;
  sumsByCode[code] = a + b + c;
  ways[a + b + c]++;
}
export const SUM_WAYS = Object.freeze(ways);
// Две независимо разыгранные суммы совпадают в Σ ways[s]² парах из миллиона.
const RANDOM_PAIRS = SUM_WAYS.reduce((total, n) => total + n * n, 0);

function positiveInt(value, name) {
  if (!Number.isSafeInteger(value) || value <= 0) throw new RangeError(name + ' должно быть положительным целым числом.');
}

function validateDigits(value) {
  if (typeof value !== 'string' || value.length !== 3 || !/^[0-9]{3}$/.test(value)) {
    throw new TypeError('Нужны три цифры второго тура в виде строки от «000» до «999».');
  }
}

export function permutations(digits) {
  validateDigits(digits);
  const [a, b, c] = digits;
  return [...new Set([a+b+c, a+c+b, b+a+c, b+c+a, c+a+b, c+b+a])].sort();
}

function checkedCode(row, previousId) {
  if (!row || !Number.isSafeInteger(row.id) || row.id <= previousId) {
    throw new RangeError('Номера тиражей должны быть положительными и строго возрастать без повторов.');
  }
  validateDigits(row.digits);
  return Number(row.digits);
}

function event(key, label, ways) {
  return { key, label, ways, hits: 0, lastId: null, closed: 0, gapTotal: 0, record: null };
}

function hit(item, id, segmentStart) {
  // Незакрытые края и неизвестные результаты в пропусках не образуют пауз.
  if (item.lastId !== null && item.lastId >= segmentStart) {
    const gap = id - item.lastId - 1;
    item.closed++;
    item.gapTotal += gap;
    if (item.record === null || item.record < gap) item.record = gap;
  }
  item.hits++;
  item.lastId = id;
}

/** Частоты и вероятности — доли, длительности — в тиражах. При currentCensored
 * текущая пауза известна лишь снизу, до начала непрерывного участка. */
export function analyze(draws, { digits = '012', horizon = 10 } = {}) {
  positiveInt(horizon, 'Число тиражей');
  const variants = permutations(digits);
  const selected = Number(digits);
  const anyCodes = new Uint8Array(1000);
  for (const variant of variants) anyCodes[Number(variant)] = 1;
  const sums = SUM_WAYS.map((n, sum) => event('sum_' + sum, 'Сумма ' + sum, n));
  const groups = {
    different: event('different', 'Все цифры разные', groupWays[0]),
    pair: event('pair', 'Ровно одна пара', groupWays[1]),
    triple: event('triple', 'Три одинаковые цифры', groupWays[2]),
    center: event('center', 'Сумма 13 или 14', SUM_WAYS[13] + SUM_WAYS[14]),
  };
  const types = [groups.different, groups.pair, groups.triple];
  const parity = { even: event('even', 'Чётная сумма', 500), odd: event('odd', 'Нечётная сумма', 500) };
  const positions = Array.from({ length: 3 }, (_, i) =>
    Array.from({ length: 10 }, (_, d) => event('pos_' + (i + 1) + '_' + d, 'Позиция ' + (i + 1) + ' · ' + d, 100)));
  const exact = event('exact', 'Точно ' + digits, 1);
  const any = event('any', digits + ' в любом порядке', variants.length);
  const count = draws.length;
  let segmentStart = null, lastId = 0, gaps = 0, missing = 0;
  for (let i = 0; i < count; i++) {
    const row = draws[i];
    const code = checkedCode(row, lastId);
    const id = row.id;
    if (!i || id !== lastId + 1) {
      segmentStart = id;
      if (i) {
        gaps++;
        missing += id - lastId - 1;
      }
    }
    lastId = id;
    const sum = sumsByCode[code];
    hit(sums[sum], id, segmentStart);
    hit(types[typeByCode[code]], id, segmentStart);
    if (sum === 13 || sum === 14) hit(groups.center, id, segmentStart);
    hit(sum % 2 ? parity.odd : parity.even, id, segmentStart);
    hit(positions[0][Math.floor(code / 100)], id, segmentStart);
    hit(positions[1][Math.floor(code / 10) % 10], id, segmentStart);
    hit(positions[2][code % 10], id, segmentStart);
    if (code === selected) hit(exact, id, segmentStart);
    if (anyCodes[code]) hit(any, id, segmentStart);
  }
  for (const item of [...sums, ...Object.values(groups), ...Object.values(parity), ...positions.flat(), exact, any]) {
    item.p = item.ways / 1000;
    item.chance = horizon === 1 ? item.p : -Math.expm1(horizon * Math.log1p(-item.p));
    item.frequency = count ? item.hits / count : null;
    item.average = item.closed ? item.gapTotal / item.closed : null;
    delete item.gapTotal;
    item.currentCensored = count > 0 && (item.lastId === null || item.lastId < segmentStart);
    item.current = !count ? null : item.currentCensored ? lastId - segmentStart + 1 : lastId - item.lastId;
  }
  return { count, firstId: count ? draws[0].id : null, lastId: lastId || null, gaps, missing,
    sums, groups, parity, positions, exact, any };
}

// 28 сумм и 3 × 10 цифр в одном скользящем окне. При равенстве частот
// всегда сохраняем меньшее число. Редкую сумму ищем среди встречавшихся.
function adjust(counts, code, delta) {
  counts[sumsByCode[code]] += delta;
  counts[28 + Math.floor(code / 100)] += delta;
  counts[38 + Math.floor(code / 10) % 10] += delta;
  counts[48 + code % 10] += delta;
}

function modeDigit(counts, index) {
  let best = index;
  for (let i = index + 1; i < index + 10; i++) if (counts[i] > counts[best]) best = i;
  return best - index;
}

function predict(counts, result) {
  let frequent = 0, rare = -1;
  for (let i = 0; i < 28; i++) {
    if (counts[i] > counts[frequent]) frequent = i;
    if (counts[i] && (rare === -1 || counts[i] < counts[rare])) rare = i;
  }
  result.frequent = frequent;
  result.rare = rare;
  result.exact = modeDigit(counts, 28) * 100 + modeDigit(counts, 38) * 10 + modeDigit(counts, 48);
}

/** Прогноз только для следующего тиража. available — длина непрерывного хвоста. */
export function forecast(draws, window = 50) {
  positiveInt(window, 'Окно');
  const counts = new Int32Array(58);
  let available = 0, previousId = Infinity;
  // Читаем хвост с конца. После заполнения окна достаточно проверить номера.
  for (let i = draws.length - 1; i >= 0; i--) {
    const row = draws[i];
    if (!row || !Number.isSafeInteger(row.id) || row.id < 1 || row.id >= previousId) {
      throw new RangeError('Номера тиражей должны быть положительными и строго возрастать без повторов.');
    }
    if (available && previousId !== row.id + 1) break;
    if (available < window) adjust(counts, checkedCode(row, 0), 1);
    available++;
    previousId = row.id;
  }
  const ready = available >= window;
  const result = { ready, window, available, frequent: null, rare: null, exact: null,
    counts: Array.from(counts.subarray(0, 28)) };
  if (ready) {
    predict(counts, result);
    result.exact = String(result.exact).padStart(3, '0');
  }
  return result;
}

/** Прогон по последним limit допустимым целям (0 — все). Перед оценкой каждой
 * цели в окне ровно window предыдущих тиражей без разрыва и без самой цели. */
export function backtest(draws, { window = 50, limit = 5000 } = {}) {
  positiveInt(window, 'Окно');
  if (!Number.isSafeInteger(limit) || limit < 0) throw new RangeError('Лимит должен быть целым числом от 0.');
  let eligible = 0, consecutive = 0, previousId = 0;
  const codes = new Uint16Array(draws.length);
  for (let i = 0; i < draws.length; i++) {
    const row = draws[i];
    codes[i] = checkedCode(row, previousId);
    consecutive = row.id === previousId + 1 ? consecutive + 1 : 1;
    if (consecutive > window) eligible++;
    previousId = row.id;
  }
  const tested = limit ? Math.min(eligible, limit) : eligible;
  const counts = new Int32Array(58);
  const prediction = {};
  let firstId = null, lastId = null, skipped = eligible - tested;
  let frequentHits = 0, rareHits = 0, fixedHits = 0, exactHits = 0;
  let frequentWays = 0, rareWays = 0, randomWays = 0;
  let lastIndex = -1;
  for (let i = window; i < draws.length; i++) {
    // При строго возрастающих целых id равенство доказывает непрерывность окна.
    if (draws[i].id - draws[i - window].id !== window) continue;
    if (skipped) { skipped--; continue; }
    if (lastIndex !== i - 1) {
      counts.fill(0);
      for (let j = i - window; j < i; j++) adjust(counts, codes[j], 1);
    } else {
      adjust(counts, codes[i - window - 1], -1);
      adjust(counts, codes[i - 1], 1);
    }
    lastIndex = i;
    predict(counts, prediction);
    const actual = sumsByCode[codes[i]];
    if (firstId === null) firstId = draws[i].id;
    lastId = draws[i].id;
    if (prediction.frequent === actual) frequentHits++;
    if (prediction.rare === actual) rareHits++;
    if (actual === 13) fixedHits++;
    if (prediction.exact === codes[i]) exactHits++;
    frequentWays += SUM_WAYS[prediction.frequent];
    rareWays += SUM_WAYS[prediction.rare];
    randomWays += SUM_WAYS[actual];
  }
  const score = (hits, totalWays) => ({
    hits, rate: tested ? hits / tested : null, expected: totalWays / 1000,
    expectedRate: tested ? totalWays / (1000 * tested) : null,
  });
  return {
    window, limit, eligible, tested, firstId, lastId,
    frequent: score(frequentHits, frequentWays), rare: score(rareHits, rareWays),
    fixed13: score(fixedHits, tested * SUM_WAYS[13]), exact: score(exactHits, tested),
    // Ожидание по теории и среднее при фиксированных фактических суммах —
    // разные величины. Обе считаются точно, без имитации случайных ставок.
    random: { hits: null, rate: null, expected: tested * RANDOM_PAIRS / 1e6,
      expectedRate: RANDOM_PAIRS / 1e6, conditionalHits: randomWays / 1000,
      conditionalRate: tested ? randomWays / (1000 * tested) : null },
  };
}

// Время тиража задано по Москве. Уже состоявшиеся розыгрыши исключаем.
export function evaluateSeries(index,row,lastId,details=false) {
  positiveInt(row.start,'Первый тираж');
  positiveInt(row.horizon,'Число тиражей');
  if(row.horizon>1000||!Number.isSafeInteger(row.start+row.horizon)||!Number.isFinite(row.created))throw new RangeError('Некорректная серия');
  let known=0,hits=0,late=0;
  const items=[];
  for(let offset=0;offset<row.horizon;offset++){
    const id=row.start+offset;
    const d=index.get(id);
    let status;
    if(!d)status=lastId>=id?'gap':'waiting';
    else {
      const ms=Date.parse(`${d.date}T${d.time}+03:00`);
      if(!Number.isFinite(ms)||ms<=row.created){late++;status='excluded';}
      else {
        const match=row.method==='exact'?d.digits===row.value:sumsByCode[Number(d.digits)]===row.value;
        known++;if(match)hits++;
        status=match?'hit':'miss';
      }
    }
    if(details)items.push({id,draw:d,status});
  }
  const done=known+late===row.horizon;
  const state=done?(late===row.horizon?'excluded':'done'):lastId>=row.start+row.horizon-1?'gap':known||late?'partial':'waiting';
  return {known,hits,late,state,items};
}
