import test from 'node:test';
import assert from 'node:assert/strict';
import { ticketModes, simulate } from './stoloto3-tickets.mjs';

const draws = (...values) => values.map((digits, i) => ({ id: i + 1, digits }));
const all = draws(...Array.from({ length: 1000 }, (_, i) => String(i).padStart(3, '0')));

test('Режимы и цены зависят от числа уникальных перестановок', () => {
  for (const [digits, n] of [['012', 6], ['100', 3], ['010', 3], ['001', 3], ['000', 1]]) {
    const list = ticketModes(digits);
    assert.equal(list[0].key, 'exact');
    assert.equal(list.length, n === 1 ? 9 : 12);
    assert.equal(new Set(list.map(m => m.key)).size, list.length);
    assert.equal(new Set(list.map(m => m.label)).size, list.length);
    for (const m of list) {
      assert.deepEqual(Object.keys(m), ['key', 'label', 'cost']);
      assert.equal(m.cost, m.key === 'combo' ? 90 * n : 90);
    }
    for (const key of ['combo', 'any', 'mixed']) {
      assert.equal(list.some(m => m.key === key), n > 1);
    }
  }
});

test('Все 1000 исходов подтверждают вероятности и теоретические выплаты каждого режима', () => {
  for (const digits of ['012', '001', '010', '100', '999']) {
    for (const m of ticketModes(digits)) {
      const r = simulate(all, digits, m.key);
      assert.equal(r.hits / 1000, r.p, digits + m.key);
      assert.equal(r.won / 1000, r.expected, digits + m.key);
      assert.equal(r.cost, m.cost);
      assert.equal(r.stake, r.cost * 1000);
      assert.equal(r.net, r.won - r.stake);
      assert.ok(r.prizes.includes('₽'));
    }
  }
});

test('Точная тройка сохраняет начальные нули, не учитывает первый тур и разрывы', () => {
  const rows = [{ id: 1, digits: '012' }, { id: 8, digits: '201', ticket: '012012012' }];
  const r = simulate(rows, '012');
  assert.deepEqual([r.hits, r.won, r.stake, r.net, r.p, r.expected],
    [1, 45000, 180, 44820, 0.001, 45]);
  assert.equal(simulate([], '012').stake, 0);
  assert.equal(simulate(draws('100'), '001').net, -90);
});

test('Точно 3 + Любые 3 платит ровно один приз, учитывает кратность цифр', () => {
  const x = simulate(draws('339', '933', '393', '399', '999'), '339', 'mixed');
  assert.deepEqual([x.hits, x.won, x.expected, x.p], [3, 45000, 45, 0.003]);
  const y = simulate(draws('379', '973', '977'), '379', 'mixed');
  assert.deepEqual([y.hits, y.won, y.expected, y.p], [2, 31500, 49.5, 0.006]);
});

test('Любые 3 и Комбо различаются ценой и выплатами за одну перестановку', () => {
  for (const [d, swapped, amount, cost] of [['339', '393', 18000, 270], ['379', '739', 9000, 540]]) {
    const a = simulate(draws(swapped), d, 'any');
    const c = simulate(draws(swapped), d, 'combo');
    assert.deepEqual([a.cost, a.won, c.cost, c.won], [90, amount, cost, 45000]);
  }
});

test('Любые 2 сравнивает только выбранные столбцы и не удваивает равную пару', () => {
  const x = simulate(draws('357', '713', '037', '073', '377'), '317', 'any13');
  assert.deepEqual([x.hits, x.won, x.p], [3, 8100, 0.02]);
  for (const digits of ['999', '000', '555']) {
    const equal = simulate(draws(digits), digits, 'any12');
    assert.deepEqual([equal.hits, equal.won, equal.p, equal.expected], [1, 2700, 0.01, 27]);
  }
  assert.equal(simulate(draws('911'), '111', 'any23').hits, 1);
  assert.equal(simulate(draws('911'), '111', 'any13').hits, 0);
});

test('Порядок крайних пар и позиция одиночной цифры обязательны', () => {
  const rows = draws('037', '030', '307', '073', '537');
  for (const [key, count, pay] of [['first2', 2, 5400], ['last2', 2, 5400],
    ['pos1', 3, 450], ['pos2', 3, 450], ['pos3', 3, 450]]) {
    const r = simulate(rows, '037', key);
    assert.equal(r.hits, count, key);
    assert.equal(r.won, count * pay);
  }
});

test('Некорректные данные и недоступные режимы отклоняются', () => {
  for (const d of ['00', 123, null, '1234', '001\n', '00x']) {
    assert.throws(() => ticketModes(d));
    assert.throws(() => simulate(draws(d), '123'));
  }
  for (const key of ['mixed', 'combo', 'any', 'missing']) {
    assert.throws(() => simulate([], '111', key), RangeError);
  }
  assert.throws(() => simulate([{ id: 1, digits: '012' }, { id: 1, digits: '012' }], '012'));
  assert.throws(() => simulate(draws('001', '007').reverse(), '001'));
});
