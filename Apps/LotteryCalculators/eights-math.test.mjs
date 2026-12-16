import assert from 'node:assert/strict';
import test from 'node:test';
import { archiveStats, categories, evaluate, generate, lineCount, makeTicket, parseNumbers,
  possibleLines, prepareArchive, ticketKey } from './eights-math.mjs';

const first = [1, 2, 3, 4, 5, 6, 7, 8];
const draw = (id, fields = [first, [1]], details = {}) => ({ id, fields, ...details });

test('system line counts match manual enumeration with both kinds of extra number', () => {
  const ticket = makeTicket([...first, 9], [1, 2]);
  assert.equal(possibleLines, 503880);
  assert.equal(lineCount(ticket), 18);
  const result = evaluate([ticket], prepareArchive([draw(1, undefined, {
    verified: true, price: 20, payouts: { '8+1': 100, '8+0': 10, '7+1': 2.50, '7+0': 1.25 },
  })]));
  assert.deepEqual(result.counts, [1, 1, 8, 8, 0, 0, 0, 0, 0]);
  assert.equal(result.cost, 36000n);
  assert.equal(result.payout, 14000n);
  assert.equal(result.profit, -22000n);
});

test('omitted prices and category payouts remain unknown; a miss returns zero', () => {
  const ticket = makeTicket(first, [1]);
  const rows = prepareArchive([
    draw(1, undefined, { verified: true, price: 20, payouts: { '8+1': 0 } }),
    draw(2, undefined, { verified: true, payouts: {} }),
    draw(3, [[1, 2, 10, 11, 12, 13, 14, 15], [2]]),
    draw(4, undefined, { payouts: { '8+1': 9000 } }),
  ]);
  const result = evaluate([ticket], rows);
  assert.equal(result.knownCosts, 1);
  assert.equal(result.knownPayouts, 2);
  assert.equal(result.profit, null);
  assert.deepEqual(result.perDraw.map(row => [row.best, row.complete, row.payout]), [
    ['8+1', true, 0n], ['8+1', false, 0n], ['', true, 0n], ['8+1', false, 0n],
  ]);
});

test('a full 20-by-4 system counts each category exactly across one draw', () => {
  const full = makeTicket(Array.from({ length: 20 }, (_, i) => i + 1), [1, 2, 3, 4]);
  const result = evaluate([full], prepareArchive([draw(1)]));
  assert.equal(lineCount(full), possibleLines);
  assert.deepEqual(Object.fromEntries(categories.map((key, index) => [key, result.counts[index]])), {
    '8+1': 1, '8+0': 3, '7+1': 96, '7+0': 288, '6+1': 1848, '6+0': 5544,
    '5+1': 12320, '5+0': 36960, '4+1': 34650,
  });
});

test('archives validate both fields, preserve draw order of balls and sort by id', () => {
  const rows = prepareArchive([draw(3, [[8, 7, 6, 5, 4, 3, 2, 1], [1]]),
    draw(1), draw(2, [[1, 2, 3, 4, 5, 6, 7, 7], [2]]), draw(4, [first, [5]])]);
  assert.deepEqual(rows.map(row => row.id), [1, 3]);
  assert.equal(rows[1].fields[0][0], 8);
  const { main, extra, pairs } = archiveStats(rows);
  assert.deepEqual(main[0], { number: 1, count: 2, gap: 0 });
  assert.deepEqual(extra[1], { number: 2, count: 0, gap: null });
  assert.deepEqual(pairs[0], { a: 1, b: 2, count: 2 });
});

test('generator is repeatable and returns every distinct solution under restrictive rules', () => {
  const settings = { count: 5, mainSize: 8, extraSize: 1, includeMain: first,
    excludeMain: [9], includeExtra: [], excludeExtra: [3, 4], minSum: 36, maxSum: 36,
    oddCount: 4, seed: 'repeat' };
  const output = generate(settings);
  assert.equal(new Set(output.map(ticketKey)).size, 2);
  assert.deepEqual(output, generate(settings));
  assert.deepEqual(output.map(ticket => ticket.extra[0]).sort(), [1, 2]);
  assert.deepEqual(generate({ ...settings, minSum: 37, maxSum: 37 }), []);
  assert.throws(() => generate({ ...settings, excludeMain: [1] }), /конфликтуют/);
  assert.throws(() => parseNumbers('01 1', 20), /повторяться/);
  assert.throws(() => parseNumbers('1 -2', 20), /целые числа/);
});
