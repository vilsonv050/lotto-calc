import { profiles } from "./math.mjs";

const candidateSearchLimit = 20000;

function integer(value, minimum, maximum, label, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+$/.test(value.trim()))) {
    throw new Error(`${label}: укажите целое число от ${minimum} до ${maximum}.`);
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new Error(`${label}: укажите целое число от ${minimum} до ${maximum}.`);
  }
  return parsed;
}

function numberList(values, maximum, label) {
  if (values === undefined) return [];
  if (!Array.isArray(values)) throw new Error(`${label}: укажите список чисел.`);
  const result = values.map(value => integer(value, 1, maximum, label, null));
  if (result.includes(null)) throw new Error(`${label}: в списке есть пустое значение.`);
  if (new Set(result).size !== result.length) throw new Error(`${label}: в списке есть повторы.`);
  return result;
}

function fieldRules(field, constraints = {}) {
  if (constraints === null || typeof constraints !== "object" || Array.isArray(constraints)) {
    throw new Error(`${field.label}: укажите условия поля.`);
  }
  const include = numberList(constraints.include, field.max, `${field.label}, включить`);
  const exclude = new Set(numberList(constraints.exclude, field.max, `${field.label}, исключить`));
  if (include.some(value => exclude.has(value))) {
    throw new Error(`${field.label}: число одновременно включено и исключено.`);
  }
  if (include.length > field.count) {
    throw new Error(`${field.label}: можно обязательно включить до ${field.count} чисел.`);
  }
  const minSum = integer(constraints.minSum, 0, Number.MAX_SAFE_INTEGER, `${field.label}, минимальная сумма`, 0);
  const maxSum = integer(constraints.maxSum, 0, Number.MAX_SAFE_INTEGER, `${field.label}, максимальная сумма`, Infinity);
  const minOdd = integer(constraints.minOdd, 0, field.count, `${field.label}, минимум нечётных`, 0);
  const maxOdd = integer(constraints.maxOdd, 0, field.count, `${field.label}, максимум нечётных`, field.count);
  if (minSum > maxSum) throw new Error(`${field.label}: минимальная сумма больше максимальной.`);
  if (minOdd > maxOdd) throw new Error(`${field.label}: минимум нечётных больше максимума.`);
  return { include, exclude, minSum, maxSum, minOdd, maxOdd };
}

function choose(n, k) {
  if (k < 0 || k > n) return 0;
  const count = Math.min(k, n - k);
  let result = 1;
  for (let i = 1; i <= count; i++) result = result * (n - count + i) / i;
  return Math.round(result);
}

function fieldSpace(field, constraints) {
  const { include, exclude, minSum, maxSum, minOdd, maxOdd } = fieldRules(field, constraints);
  const available = Array.from({ length: field.max }, (_, index) => index + 1)
    .filter(value => !exclude.has(value) && !include.includes(value));
  const size = available.length;
  const remaining = field.count - include.length;
  const trackSum = minSum > 0 || maxSum < Infinity;
  const trackOdd = minOdd > 0 || maxOdd < field.count;
  const initialSum = trackSum ? include.reduce((total, value) => total + value, 0) : 0;
  const initialOdd = trackOdd ? include.reduce((total, value) => total + value % 2, 0) : 0;
  const sums = [0];
  const odds = [0];
  for (const value of available) {
    sums.push(sums.at(-1) + value);
    odds.push(odds.at(-1) + value % 2);
  }
  const memo = new Map();

  function count(start, left, sum, odd) {
    if (left > size - start) return 0;
    if (!trackSum && !trackOdd) return choose(size - start, left);
    if (trackSum && (sum + sums[start + left] - sums[start] > maxSum ||
        sum + sums[size] - sums[size - left] < minSum)) return 0;
    if (trackOdd) {
      const availableOdd = odds[size] - odds[start];
      const availableEven = size - start - availableOdd;
      if (odd + Math.max(0, left - availableEven) > maxOdd ||
          odd + Math.min(left, availableOdd) < minOdd) return 0;
    }
    if (left === 0) return 1;
    const key = `${start}/${left}/${sum}/${odd}`;
    if (memo.has(key)) return memo.get(key);
    const value = available[start];
    const result = count(start + 1, left, sum, odd) + count(
      start + 1, left - 1, trackSum ? sum + value : 0, trackOdd ? odd + value % 2 : 0,
    );
    memo.set(key, result);
    return result;
  }

  function at(rank) {
    const selected = [...include];
    let left = remaining;
    let sum = initialSum;
    let odd = initialOdd;
    for (let index = 0; left > 0; index++) {
      const value = available[index];
      const candidateSum = trackSum ? sum + value : 0;
      const candidateOdd = trackOdd ? odd + value % 2 : 0;
      const withValue = count(index + 1, left - 1, candidateSum, candidateOdd);
      if (rank >= withValue) {
        rank -= withValue;
      } else {
        selected.push(value);
        left--;
        sum = candidateSum;
        odd = candidateOdd;
      }
    }
    return selected.sort((first, second) => first - second);
  }

  return { count: count(0, remaining, initialSum, initialOdd), at };
}

function randomSource(seed) {
  let state = seed;
  return limit => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor(state * limit / 0x100000000);
  };
}

function gcd(left, right) {
  while (right) [left, right] = [right, left % right];
  return left;
}

function mask(values) {
  return values.reduce((bits, value) => bits | (1 << (value - 1)), 0);
}

function sharedCount(left, right) {
  let shared = left & right;
  let count = 0;
  while (shared) {
    shared &= shared - 1;
    count++;
  }
  return count;
}

function parseBudget(value) {
  if (value === undefined || value === null || value === "") return Infinity;
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+(?:[.,]\d+)?$/.test(value.trim()))) {
    throw new Error("Бюджет: укажите неотрицательную сумму.");
  }
  const amount = typeof value === "string" ? Number(value.replace(",", ".")) : value;
  if (!Number.isFinite(amount) || amount < 0 || amount > Number.MAX_SAFE_INTEGER) {
    throw new Error("Бюджет: укажите неотрицательную сумму.");
  }
  return amount;
}

export function generate(game, options = {}) {
  if (!Object.hasOwn(profiles, game)) throw new Error("Неизвестная лотерея.");
  const profile = profiles[game];
  const requested = integer(options.limit, 1, 20, "Количество линий", 1);
  const allowed = Math.min(requested, Math.floor(parseBudget(options.budget) / profile.price));
  const maxOverlap = integer(options.maxMainOverlap, 0, profile.fields[0].count,
    "Максимум общих чисел", profile.fields[0].count);
  const seed = integer(options.seed, 0, 0xffffffff, "Номер варианта", null) ?? Math.floor(Math.random() * 0x100000000);
  if (options.fields !== undefined && (!Array.isArray(options.fields) || options.fields.length !== profile.fields.length)) {
    throw new Error(`Укажите условия для ${profile.fields.length} полей лотереи «${profile.title}».`);
  }
  const spaces = profile.fields.map((field, index) => fieldSpace(field, options.fields?.[index]));
  const candidateCount = spaces.reduce((total, space) => total * space.count, 1);
  const next = randomSource(seed);
  const mirrorMask = game === "top" && options.avoidMirrors === true ? (1 << profile.fields[0].max) - 1 : 0;
  const tickets = [];
  const primaryMasks = [];
  let examined = 0;
  let maximumOverlap = null;

  if (allowed && candidateCount) {
    let rank = next(candidateCount);
    let step = candidateCount > 1 ? 1 + next(candidateCount - 1) : 0;
    while (step && gcd(step, candidateCount) !== 1) step = step % (candidateCount - 1) + 1;

    // A coprime step visits each admissible combination once without storing the whole space.
    while (tickets.length < allowed && examined < Math.min(candidateCount, candidateSearchLimit)) {
      let position = rank;
      const fieldRanks = new Array(spaces.length);
      for (let index = spaces.length - 1; index >= 0; index--) {
        fieldRanks[index] = position % spaces[index].count;
        position = Math.floor(position / spaces[index].count);
      }
      const main = spaces[0].at(fieldRanks[0]);
      const mainMask = mask(main);
      examined++;
      rank = (rank + step) % candidateCount;
      const overlaps = primaryMasks.map(previous => sharedCount(previous, mainMask));
      if (overlaps.some(overlap => overlap > maxOverlap) ||
          (mirrorMask && primaryMasks.includes(mainMask ^ mirrorMask))) continue;
      const other = spaces.slice(1).map((space, index) => space.at(fieldRanks[index + 1]));
      primaryMasks.push(mainMask);
      tickets.push([main, ...other]);
      if (overlaps.length) maximumOverlap = Math.max(maximumOverlap ?? 0, ...overlaps);
    }
  }

  let status = "complete";
  if (tickets.length === allowed && allowed < requested) status = "budget";
  else if (!candidateCount) status = "no-lines";
  else if (tickets.length < allowed) status = examined === candidateCount ? "group-exhausted" : "search-limit";
  return {
    tickets, requested, allowed, unitPrice: profile.price, cost: tickets.length * profile.price,
    candidateCount, examined, searchLimit: candidateSearchLimit, maximumOverlap, seed, status,
  };
}
