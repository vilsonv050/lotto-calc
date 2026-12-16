import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TOTAL, HIT_WAYS, PRIZE_P, JACKPOT_P, PRICE, PAYOUTS, SUM_WAYS,
  normalize, complement, matches, analyze, forecast, backtest, model, historical,
} from './stolotoall-math.mjs';

const all = Array.from({length: 24}, (_, i) => i + 1);
const low = all.slice(0, 12), high = all.slice(12);
const odds = all.filter(n => n % 2), evens = all.filter(n => n % 2 === 0);
const rows = (items, first = 1) => items.map((numbers, i) => ({id: first + i, numbers}));
const resultFor = k => [...low.slice(0, k), ...high.slice(k)];
const total = values => values.reduce((a, b) => a + b, 0);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, [a, b].join(' ≠ '));

// Контрольный срез №193475–193774, https://www.lotonews.ru/draws/archive/vin
// В каждой шестнадцатеричной записи 24 бита. Младший бит соответствует числу 1.
// Эталонные прогнозы независимо посчитаны пересортировкой частот в каждом окне.
const sample = rows(`
047cbb 95ac5a 84f237 2e6d8a 76c994 587e45 f81b89 ab91a5 ef1886 5d456c 6e2a63 1361cf 597583 1a3c9d 875966
e87171 c4c9ea ae5632 58b23d 07397c 3e4e61 415bba 60db78 07ba2b e95a31 a7899c 73ac45 0b551f d13b23 1e2b55
ee242e d89ee0 363a36 34e62d 5af1c1 44be72 752b94 a94e27 c9b18d 477a91 5f5944 a72a93 1614fe cf262c 4317ad
df3091 3e02ed bda514 3e91c5 7803f3 c5aea1 1e42cf 16037f 0cb3e6 f13c64 6551ab 066cde c9cda2 d28b69 24d64f
7856e4 dad911 5c9791 4d6a1d 3bf160 b92c27 a0e2d7 595365 735d48 a37872 da24f4 c0387f dc7644 92fa2c 2dcd45
835d6a dcb648 82e78e 28e67c 413bdc 34e1f1 8ace35 d0ee8a 909e75 0b7457 36789c c43367 244bcf 1636f1 b682bc
907763 72e25a ba9a94 3bc13a f4b216 77234a 4e68b9 dcc0e3 a41fa6 fca684 555c2b 43933b cf4f01 57506d f69914
697c92 7550b9 379a94 1647cd ec856c a152e7 386a5b 6c3b38 73e858 7618ec 8c8c9f da5a8a fc143a 965e94 2cfa83
957923 9a1d1b 39dd0c c61ef0 05bc6e b71c51 65dc29 533137 baa919 619cb5 5a8bd8 27dc38 16d6e4 ecb4c4 314ed5
bdaac0 43d279 985d2b 792a1b 27dd50 3e0b35 0f165d 287675 3a17c9 543766 31da72 b59e28 19c55e 3f414b df3211
b51e92 cd171c 6724e6 c30c6f cdb491 25f712 76a8b1 415ed9 b9454d 6ec16a 4ea497 53d23c 43cf2c 8750be f8de40
b2e714 143e79 fa2855 28cafc 542f69 a1f1a6 1da333 b2347a 693c5a 4bd48d 0ce9da 8cb729 b82e39 e6b503 8f64d1
3a06be a9716c ef8819 472c1f 0eae1d b78d50 1d65ac a924f3 64d1ce 671ce2 d1a4ce 542fe2 ae4caa dbb068 eae464
cfb0a2 86ecb8 1b1e99 33e06d 37acc1 eb8d0a 687b2a 45761b a90d5b 157939 4cb157 5b07aa 171ac7 f0f384 5bb80e
65c8ec 8cdb13 8db41d ce22da 99ab0e 60d477 dcc45a 9ba22e b919e2 3b461b 3ace8a 27330f 4b6563 a527d1 4d8ad9
5a139b e90ce3 e92b25 9158ed 13e38e a45367 64b6a6 ee8b21 81e93d 2d426f d3d701 786da8 7c631a ba8729 4d744e
9d81dc 5dae11 1a3a4f d4bad0 2b0e6e 632a57 ec1b68 9de429 5cd4b4 38778a b52e2c 7c4c2e 7a6ca4 02be6b 2f5227
5072ee 82db4e 848fe3 135b35 8fd2a1 7cc178 b907c9 598b1e a2b9ac 3bb4a4 f47898 1e90bb be1c38 e3416b 1d1fa4
9ac7a8 d09d9a 1973c5 32343f f166e0 5c9b61 7a1956 ad6551 4b1e47 3be093 d9c02f 5c8f8a 8d4ed8 0edb46 3663c9
d5a607 7d9d40 40ed2f de6149 c9f294 16ae56 3706d6 2993ad 5439e5 0a5cf5 3f5056 1f1359 0d0f7a d1071f 36b958
`.trim().split(/\s+/).map(s => all.filter(n => Number.parseInt(s, 16) & (1 << (n - 1)))), 193475);

test('Теория, 12 из 24, точные числа исходов и симметрия категории', () => {
  assert.equal(TOTAL, 2704156);
  assert.deepEqual(HIT_WAYS, [1,144,4356,48400,245025,627264,853776,627264,245025,48400,4356,144,1]);
  assert.equal(total(HIT_WAYS), TOTAL);
  assert.equal(total(HIT_WAYS.map((v, k) => k * v)) / TOTAL, 6);
  assert.equal(JACKPOT_P, 1 / 1352078);
  assert.equal(PRIZE_P, 595852 / TOTAL);
  assert.equal(SUM_WAYS.length, 145);
  assert.equal(total(SUM_WAYS), TOTAL);
  assert.equal(SUM_WAYS[0], 1);
  assert.equal(SUM_WAYS[72], 61108);
  assert.deepEqual(SUM_WAYS, [...SUM_WAYS].reverse());
  const stats = analyze([], {horizon: 1});
  assert.equal(stats.parity.even.ways, 1352540);
  assert.equal(stats.parity.odd.ways, 1351616);
  assert.equal(stats.parity.even.ways, total(SUM_WAYS.filter((_, i) => i % 2 === 0)));
  for (const event of stats.numbers) assert.equal(event.chance, 0.5);
});

test('Каждое из 2 704 156 сочетаний даёт ожидаемые значения суммы и числа совпадений', () => {
  const sums = Array(145).fill(0), histogram = Array(13).fill(0);
  function visit(next, remaining, sum, hits) {
    if (!remaining) { sums[sum - 78]++; histogram[hits]++; return; }
    for (let n = next; n <= 25 - remaining; n++) visit(n + 1, remaining - 1, sum + n, hits + Number(n <= 12));
  }
  visit(1, 12, 0, 0);
  assert.deepEqual(sums, SUM_WAYS);
  assert.deepEqual(histogram, HIT_WAYS);
});

test('Порядок чисел не влияет на результат. Дополнение меняет k на 12−k', () => {
  const original = [...low].reverse();
  assert.deepEqual(normalize(original), low);
  assert.equal(original[0], 12);
  assert.deepEqual(complement(original), high);
  assert.deepEqual(complement(complement(odds)), odds);
  for (let k = 0; k <= 12; k++) {
    assert.equal(matches(original, resultFor(k)), k);
    assert.equal(matches(high, resultFor(k)), 12 - k);
    assert.equal(PAYOUTS[k], PAYOUTS[12 - k]);
  }
});

test('Тиражи №193475–193774, контрольная сумма, паузы и частоты', () => {
  assert.equal(sample.length, 300);
  assert.equal(total(sample.map(row => row.id % 10000 * total(row.numbers.map(x => x ** 3)))), 48775391104);
  const a = analyze(sample, {numbers: low});
  assert.deepEqual([a.firstId,a.lastId,a.gaps,a.missing,a.transitions], [193475,193774,0,0,299]);
  assert.deepEqual([a.numbers[0].hits,a.numbers[0].record,a.numbers[0].current], [153,9,1]);
  assert.deepEqual([a.odd[6].hits,a.odd[6].record,a.odd[6].current], [95,10,0]);
  assert.deepEqual([a.sums[72].value,a.sums[72].hits,a.sums[72].record,a.sums[72].current], [150,6,146,98]);
  assert.deepEqual([a.repeats[6].observations,a.repeats[6].hits,a.repeats[6].record,a.repeats[6].current], [299,98,14,6]);
  assert.deepEqual([a.parity.even.hits,a.parity.odd.hits,a.saved.prize.hits], [159,141,65]);
  assert.equal(total(a.numbers.map(x => x.hits)), 300 * 12);
  assert.equal(total(a.sums.map(x => x.hits)), 300);
  assert.equal(total(a.odd.map(x => x.hits)), 300);
  assert.equal(total(a.repeats.map(x => x.hits)), 299);
  assert.equal(a.repeats[6].frequency, 98 / 299);
  assert.deepEqual(a.saved.score, model(a.saved.distribution.map(s => s.hits)));
  near(a.saved.prize.chance, 1 - (1 - PRIZE_P) ** 10);
  near(a.saved.jackpot.chance, 1 - (1 - JACKPOT_P) ** 10);
});

test('Предыдущие 50 тиражей, проверка 250 прогнозов и распределений по методам', () => {
  const f = forecast(sample);
  assert.equal(f.ready, true);
  assert.equal(f.available, 300);
  assert.deepEqual(f.frequent, [3,4,6,7,9,10,11,12,13,19,20,21]);
  assert.deepEqual(f.rare, [1,2,5,8,11,14,15,16,17,22,23,24]);
  assert.deepEqual(f.overdue, complement(sample.at(-1).numbers));
  assert.deepEqual(f.inverse, complement(f.frequent));
  assert.equal(total(f.counts), 50 * 12);
  assert.equal(f.pauses[7], 5);
  const r = backtest(sample, {numbers: low});
  assert.deepEqual([r.tested,r.eligible,r.firstId,r.lastId], [250,250,193525,193774]);
  assert.deepEqual(r.frequent.distribution, [0,0,2,6,24,46,91,61,15,5,0,0,0]);
  assert.deepEqual(r.rare.distribution, [0,0,0,2,17,67,82,50,24,7,1,0,0]);
  assert.deepEqual(r.overdue.distribution, [0,0,0,6,18,54,85,66,14,7,0,0,0]);
  assert.deepEqual(r.saved.distribution, [0,0,0,4,26,59,74,62,21,4,0,0,0]);
  assert.deepEqual(r.inverse.distribution, [...r.frequent.distribution].reverse());
  assert.deepEqual([r.frequent.hits, r.rare.hits, r.overdue.hits, r.inverse.hits], [52,51,45,52]);
  assert.deepEqual([r.frequent.cost,r.frequent.payout,r.frequent.net,r.frequent.roi], [27500,13530,-13970,-0.508]);
  assert.equal(r.frequent.net,r.inverse.net);
  assert.equal(r.frequent.totalMatches+r.inverse.totalMatches, 250 * 12);
});

test('Пропуски не создают попаданий, закрытых пауз или ложных соседних тиражей', () => {
  const draws = [...rows([low, low, high, low], 100), ...rows([high, high, high], 108), ...rows([high, high], 120)];
  const stats = analyze(draws, {numbers: low, horizon: 3});
  assert.deepEqual([stats.gaps,stats.missing,stats.transitions], [2,13,6]);
  const one = stats.numbers[0];
  assert.deepEqual([one.hits,one.closed,one.record,one.average,one.current,one.currentCensored], [3,2,1,0.5,2,true]);
  assert.equal(one.chance, 0.875);
  assert.equal(stats.sums[0].hits, 3);
  assert.equal(stats.sums[144].hits, 6);
  assert.deepEqual([stats.repeats[12].hits,stats.repeats[0].hits,stats.repeats[12].closed], [4,2,1]);
  assert.equal(stats.repeats[0].current, 1);
  assert.equal(stats.repeats[0].currentCensored, true);
  assert.equal(stats.saved.jackpot.hits, 9);
  assert.equal(stats.saved.jackpot.record, 0);
  const short = forecast(draws, 3);
  assert.deepEqual([short.available,short.ready,short.frequent,short.overdue], [2,false,null,null]);
  const test = backtest(draws, {window: 2, limit: 0});
  assert.deepEqual([test.tested,test.eligible,test.firstId,test.lastId], [3,3,102,110]);
  const latest = backtest(draws, {window: 2, limit: 1});
  assert.deepEqual([latest.tested,latest.eligible,latest.firstId,latest.lastId], [1,3,110,110]);
  assert.equal(latest.frequent.distribution[12], 1);
  const singleTail = analyze([...draws, {id: 130, numbers: low}]);
  assert.equal(singleTail.repeats[12].current, null);
  assert.equal(singleTail.repeats[12].observations, 6);
});

test('Скользящее окно без будущего, контроль независимой сортировкой при разрывах и совпадениях частот', () => {
  const draws = sample.map(({numbers,id}, i) => ({numbers,id:id + 7*Math.floor(i/75)}));
  for (const window of [1,2,17,50,74,75]) {
    const targets = [];
    for (let i = window; i < draws.length; i++) {
      if (draws[i].id - draws[i-window].id !== window) continue;
      const previous = draws.slice(i-window, i);
      const freq = Array(25).fill(0);
      for (const row of previous) for (const n of row.numbers) freq[n]++;
      const rank = dir => [...all].sort((a,b) => dir * (freq[a] - freq[b]) || a-b).slice(0,12);
      const actual = draws[i].numbers;
      const hit = ticket => ticket.filter(n => actual.includes(n)).length;
      targets.push({frequent: hit(rank(-1)),rare: hit(rank(1)),overdue: hit(all.filter(n => !previous.at(-1).numbers.includes(n)))});
    }
    for (const limit of [0,1,40,300]) {
      const results = backtest(draws, {window,limit});
      assert.equal(results.eligible, targets.length);
      for (const method of ['frequent','rare','overdue']) {
        const distribution = Array(13).fill(0);
        for (const target of targets.slice(-limit)) distribution[target[method]]++;
        assert.deepEqual(results[method].distribution, distribution);
      }
    }
  }
  const tied = forecast(rows([low,high]), 2);
  assert.deepEqual(tied.frequent, low);
  assert.deepEqual(tied.rare, low);
  assert.deepEqual(tied.inverse, high);
  assert.deepEqual(tied.overdue, low);
});

test('Тариф ×1, гипотетическую сумму суперприза не прибавляем', () => {
  assert.equal(PRICE, 110);
  assert.deepEqual(PAYOUTS, [null,22000,2200,440,110,0,0,0,110,440,2200,22000,null]);
  const mixed = model(Array(13).fill(1));
  assert.deepEqual([mixed.tested,mixed.hits,mixed.jackpots,mixed.average], [13,10,2,6]);
  assert.deepEqual([mixed.fixedPayout,mixed.cost,mixed.payout,mixed.net,mixed.roi], [49500,1430,null,null,null]);
  const refund = model(Array.from({length:13}, (_,k) => Number(k === 8)));
  assert.deepEqual([refund.hits,refund.rate,refund.net,refund.roi], [1,1,0,0]);
  const loss = analyze(rows([odds,evens]), {numbers: low}).saved.score;
  assert.deepEqual([loss.hits,loss.cost,loss.payout,loss.net,loss.roi], [0,220,0,-220,-1]);
});

test('Опубликованные суммы, нули, пропуски и переменная цена учитываются раздельно', () => {
  const draws = rows([low,high,resultFor(2),resultFor(8),resultFor(9),resultFor(6)]);
  const money = [
    [110, [0,22000,2200,440,110]], [130, [5000000,0,2600,520,130]],
    [null, null], [250, [0,0,0,1450,755.14]], [110, [0,0,2200,440,110]], [120, null],
  ];
  draws.forEach((d,i) => { [d.price,d.payouts] = money[i]; });
  assert.deepEqual(historical(draws, low), {cost:null,knownCost:720,won:null,knownWon:5001195.14,net:null,
    missingPrices:1,missingPayouts:2,hits:5,jackpots:2});
  const onlyMissingPrice = historical([{id:1,numbers:odds,payouts:null}],low);
  assert.deepEqual([onlyMissingPrice.cost,onlyMissingPrice.won,onlyMissingPrice.net,onlyMissingPrice.missingPayouts], [null,0,null,0]);
  const onlyMissingPayout = historical(draws.slice(0,1),low);
  assert.deepEqual([onlyMissingPayout.cost,onlyMissingPayout.won,onlyMissingPayout.net,onlyMissingPayout.missingPayouts], [110,null,null,1]);
  const valid = historical(draws.slice(3),low);
  assert.deepEqual([valid.cost,valid.won,valid.net], [480,1195.14,715.14]);
  assert.deepEqual(valid,historical(draws.slice(3),high));
});

test('Официальный тираж №193754 и подтверждённые выплаты по четырём категориям', () => {
  const row = {id:193754, numbers:[2,8,16,18,20,15,22,17,14,21,1,5], price:110, payouts:[0,22000,2200,440,110]};
  const rest = all.filter(n => !row.numbers.includes(n));
  for (let k = 0; k <= 12; k++) {
    const numbers = [...row.numbers.slice(0,k), ...rest.slice(k)];
    const archive = historical([row],numbers);
    assert.equal(archive.won,PAYOUTS[k]);
    assert.equal(archive.missingPayouts,Number(k === 0 || k === 12));
    assert.equal(archive.hits,Number(k <= 4 || k >= 8));
  }
});

test('Пустой архив и короткое окно не дают вымышленных результатов', () => {
  const stats = analyze([]);
  assert.deepEqual([stats.firstId,stats.lastId,stats.saved,stats.numbers[0].frequency,stats.numbers[0].record], [null,null,null,null,null]);
  assert.equal(stats.repeats[3].current,null);
  assert.equal(forecast([]).ready,false);
  assert.equal(forecast(sample.slice(0,50)).ready,true);
  const r = backtest(sample.slice(0,50));
  assert.deepEqual([r.tested,r.firstId,r.lastId,r.frequent.rate,r.frequent.roi,r.saved],[0,null,null,null,null,null]);
});

test('Недопустимые параметры, повторяющиеся числа и дубли тиражей отклоняются', () => {
  for (const invalid of [null, low.slice(1), [...low,13], ...[0,25,11,'12',1.5,NaN].map(x => [...low.slice(0,11),x])]) {
    assert.throws(() => normalize(invalid));
    assert.throws(() => analyze(rows([invalid])));
    assert.throws(() => forecast(rows([invalid])));
    assert.throws(() => backtest(rows([invalid])));
    assert.throws(() => historical([],invalid));
  }
  for (const id of [-1,0,1,1.1,'2',NaN]) {
    const invalid = [{id:1,numbers:low},{id,numbers:high}];
    assert.throws(() => analyze(invalid));
    assert.throws(() => forecast(invalid));
    assert.throws(() => backtest(invalid));
    assert.throws(() => historical(invalid,low));
  }
  assert.throws(() => analyze(sample,{horizon:0}));
  assert.throws(() => forecast(sample,1.25));
  assert.throws(() => backtest(sample,{window:0}));
  assert.throws(() => backtest(sample,{limit:-1}));
  assert.throws(() => model([1,2]));
  assert.throws(() => model(Array(13).fill(-1)));
  assert.throws(() => model(Array(13).fill(Number.MAX_SAFE_INTEGER)));
});
