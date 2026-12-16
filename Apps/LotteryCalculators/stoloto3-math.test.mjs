import test from 'node:test';
import assert from 'node:assert/strict';
import { SUM_WAYS, analyze, backtest, evaluateSeries, forecast, permutations } from './stoloto3-math.mjs';

const rows = (items, first = 1) => items.map((digits, i) => ({ id: first + i, digits }));
const sum = digits => Number(digits[0]) + Number(digits[1]) + Number(digits[2]);
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-12, [x, y].join(' ≠ '));

// Контрольный срез второго тура №272182–272481 из отчёта от 16.12.2026.
// Сохранён отдельно от меняющегося рабочего архива, в порядке возрастания id.
const sample = rows(`
677 680 736 488 060 361 952 084 411 623 234 270 293 569 135 829 509 592 371 994
607 197 193 307 664 153 360 756 902 238 960 144 326 291 836 198 750 517 181 189
140 691 391 143 944 743 592 849 931 854 013 735 457 194 903 975 993 314 725 163
090 768 642 796 745 058 999 312 051 181 924 882 257 061 536 356 750 584 499 417
981 380 576 378 329 743 538 737 054 649 618 308 793 264 438 439 387 013 215 559
799 924 196 731 615 823 757 253 700 143 295 197 966 891 592 907 227 267 547 263
919 585 262 107 502 041 673 124 218 038 236 365 062 139 130 164 700 710 701 331
173 196 697 509 126 013 839 462 223 512 767 661 997 945 537 153 881 874 220 955
796 986 902 077 898 865 781 409 833 319 987 748 852 703 690 674 683 660 299 088
444 063 095 370 607 627 861 980 134 742 942 986 001 563 818 666 104 605 267 114
163 112 763 225 343 377 018 551 123 267 073 713 589 471 552 561 843 735 304 966
891 754 815 695 484 199 098 421 705 261 294 670 026 336 763 111 119 519 851 166
107 274 029 420 242 115 075 521 027 873 596 487 014 475 636 192 811 927 599 564
092 949 914 526 969 166 528 874 616 778 049 606 999 676 220 902 322 361 664 661
057 738 167 758 109 507 714 532 188 483 727 311 118 110 918 868 208 382 265 670
`.trim().split(/\s+/), 272182);

test('Отчёт, 300 исходных троек, структуры цифр и паузы', () => {
  assert.equal(sample.length, 300);
  const checksum = sample.reduce((result, {id, digits}) => result + id % 1000 *
    [...digits].reduce((r, digit, j) => r + Number(digit) * (j + 4) ** 3, 0), 0);
  assert.equal(checksum, 183188064);
  const stats = analyze(sample);
  assert.deepEqual([stats.count, stats.firstId, stats.lastId, stats.gaps, stats.missing],
    [300, 272182, 272481, 0, 0]);
  for (const [key, hits, current, record] of [
    ['different', 219, 0, 4], ['pair', 76, 4, 13],
    ['triple', 5, 27, 113], ['center', 46, 0, 28],
  ]) {
    const event = stats.groups[key];
    assert.deepEqual([event.hits, event.current, event.record], [hits, current, record]);
    assert.equal(event.frequency, hits / 300);
    assert.equal(event.closed, hits - 1);
  }
  assert.equal(stats.groups.triple.average, 50.5);
  near(stats.groups.center.chance, 1 - 0.85 ** 10);
  near(stats.groups.triple.chance, 1 - 0.99 ** 10);
});

test('Отчёт, проверка 250 прогнозов без подглядывания и пять блоков по 50', () => {
  const result = backtest(sample);
  assert.deepEqual([result.tested, result.firstId, result.lastId], [250, 272232, 272481]);
  assert.deepEqual(result.frequent, {hits: 20, rate: 0.08, expected: 17.782, expectedRate: 0.071128});
  assert.deepEqual(result.fixed13, {hits: 19, rate: 0.076, expected: 18.75, expectedRate: 0.075});
  assert.equal(result.random.expected, 13.813);
  assert.equal(result.random.conditionalHits, 13.814);
  const blocks = Array.from({length: 5}, (_, i) =>
    backtest(sample.slice(i * 50, i * 50 + 100), {window: 50, limit: 0}));
  assert.deepEqual(blocks.map(b => b.frequent.hits), [4, 3, 2, 5, 6]);
  assert.deepEqual(blocks.map(b => b.fixed13.hits), [1, 2, 5, 3, 8]);
  const next = forecast(sample);
  assert.equal(next.frequent, 13);
  assert.equal(next.counts[13], 8);
  assert.equal(next.exact, '118');
  assert.equal(next.rare, 2);
});

test('Все исходы от 000 до 999, 28 сумм, группы, чётность, позиции и перестановки', () => {
  const codes = Array.from({length: 1000}, (_, i) => String(i).padStart(3, '0'));
  const all = rows(codes);
  const stats = analyze(all, {digits: '010', horizon: 1});
  assert.deepEqual(SUM_WAYS, [1,3,6,10,15,21,28,36,45,55,63,69,73,75,75,73,69,63,55,45,36,28,21,15,10,6,3,1]);
  assert.deepEqual(stats.sums.map(s => s.hits), SUM_WAYS);
  assert.deepEqual([stats.groups.different.hits, stats.groups.pair.hits, stats.groups.triple.hits,
    stats.groups.center.hits, stats.parity.even.hits, stats.parity.odd.hits], [720,270,10,150,500,500]);
  assert.equal(stats.positions.length, 3);
  assert.ok(stats.positions.every(p => p.length === 10 && p.every(d => d.hits === 100)));
  for (const event of [...stats.sums, ...Object.values(stats.groups), ...Object.values(stats.parity),
    ...stats.positions.flat(), stats.exact, stats.any]) {
    assert.equal(event.frequency, event.p);
    assert.equal(event.hits, event.ways);
    assert.equal(event.chance, event.p);
  }
  assert.deepEqual(permutations('010'), ['001', '010', '100']);
  assert.deepEqual(permutations('888'), ['888']);
  assert.deepEqual(permutations('210'), ['012', '021', '102', '120', '201', '210']);
  assert.deepEqual([stats.exact.hits, stats.exact.lastId, stats.any.hits, stats.any.lastId], [1, 11, 3, 101]);
  assert.equal(analyze(all, {digits: '123'}).any.hits, 6);
  assert.equal(analyze(all, {digits: '777'}).any.hits, 1);
});

test('Случайный выбор суммы по теории, точный перебор миллиона пар', () => {
  const sums = Array.from({length: 1000}, (_, i) => sum(String(i).padStart(3, '0')));
  let equal = 0;
  for (const a of sums) for (const b of sums) if (a === b) equal++;
  assert.equal(equal, 55252);
  const {random} = backtest(rows(['000','999','013','049','059']), {window: 1});
  assert.equal(random.expectedRate, equal / 1e6);
  assert.equal(random.expected, 4 * equal / 1e6);
  assert.equal(random.conditionalHits, (1 + 15 + 75 + 75) / 1000);
  assert.equal(random.hits, null);
  assert.equal(random.rate, null);
});

test('Номер первого тура не меняет статистику второго. Ведущие нули сохраняются', () => {
  const draws = rows(['000','001','010','100','111','000','000','123']);
  const decorated = draws.map((row, i) => ({...row, date: '2026-12-16', time: '02:03:00',
    ticket: String(999999999 - i)}));
  const stats = analyze(decorated, {digits: '000'});
  assert.deepEqual(stats, analyze(draws, {digits: '000'}));
  assert.deepEqual(backtest(decorated, {window: 2}), backtest(draws, {window: 2}));
  assert.deepEqual([stats.exact.hits, stats.exact.current, stats.exact.closed,
    stats.exact.record, stats.exact.average], [3, 1, 2, 4, 2]);
  assert.equal(stats.positions[0][0].hits, 5);
  assert.equal(forecast(rows(['000','001','010']), 3).exact, '000');
  assert.equal(backtest(rows(['000','001','010','000']), {window: 3}).exact.hits, 1);
});

test('Разрывы не включаются в паузы и блокируют прогноз до заполнения нового окна', () => {
  const draws = [...rows(['000','000','012','000'], 100), ...rows(['123','222','123'], 108),
    ...rows(['123','456'], 120)];
  const stats = analyze(draws, {digits: '000'});
  assert.deepEqual([stats.gaps, stats.missing], [2,13]);
  assert.deepEqual([stats.exact.lastId, stats.exact.current, stats.exact.currentCensored,
    stats.exact.closed, stats.exact.average, stats.exact.record], [103,2,true,2,0.5,1]);
  assert.equal(stats.groups.different.currentCensored, false);
  assert.equal(stats.groups.different.record, 1);
  assert.equal(stats.groups.different.closed, 2);
  assert.equal(stats.sums[27].currentCensored, true);
  assert.equal(stats.sums[27].current, 2);
  const pred = forecast(draws, 3);
  assert.deepEqual([pred.ready, pred.available, pred.frequent, pred.rare, pred.exact], [false,2,null,null,null]);
  assert.equal(pred.counts.reduce((x, y) => x + y), 2);
  const result = backtest(draws, {window: 2, limit: 0});
  assert.deepEqual([result.eligible,result.tested,result.firstId,result.lastId], [3,3,102,110]);
  const last = backtest(draws, {window: 2, limit: 1});
  assert.deepEqual([last.eligible,last.tested,last.firstId,last.lastId], [3,1,110,110]);
  assert.equal(last.frequent.hits, 1);
});

test('Равенство частот разрешается меньшей суммой и меньшими цифрами', () => {
  const pred = forecast(rows(['999','302','111','002','005','003']), 5);
  assert.deepEqual([pred.frequent, pred.rare, pred.exact], [3, 2, '002']);
  assert.equal(pred.counts[27], 0);
  const result = backtest(rows(['123','111','111','000']), {window: 1});
  assert.equal(result.frequent.hits, 1);
  assert.equal(result.exact.hits, 1);
  assert.equal(result.exact.expectedRate, 0.001);
});

test('Скользящее окно совпадает с независимым пересчётом на каждом шаге, включая пропуски', () => {
  const data = sample.map(({digits, id}, i) => ({id: id + Math.floor(i / 77) * 5, digits}));
  const minMode = list => {
    const freq = new Map();
    for (const x of list) freq.set(x, (freq.get(x) ?? 0) + 1);
    return [...freq].sort(([x, fx], [y, fy]) => fy - fx || x - y)[0][0];
  };
  for (const window of [1,3,17,50,76,77]) {
    const targets = [];
    for (let i = window; i < data.length; i++) {
      if (data[i].id - data[i - window].id !== window) continue;
      const digits = data.slice(i - window, i).map(r => r.digits);
      const frequent = minMode(digits.map(sum));
      const exact = [0,1,2].map(j => minMode(digits.map(d => d[j]))).join('');
      targets.push({frequent, exact, actual: data[i]});
    }
    for (const limit of [0,1,20,100,999]) {
      const result = backtest(data, {window,limit});
      const selected = targets.slice(-limit);
      assert.equal(result.eligible, targets.length);
      assert.equal(result.tested, selected.length);
      assert.equal(result.frequent.hits, selected.filter(t => t.frequent === sum(t.actual.digits)).length);
      assert.equal(result.exact.hits, selected.filter(t => t.exact === t.actual.digits).length);
      assert.equal(result.frequent.expected, selected.reduce((r, t) => r + SUM_WAYS[t.frequent], 0) / 1000);
    }
  }
});

test('Пустой архив и короткие окна не выдают вымышленных частот и попаданий', () => {
  const stats = analyze([]);
  assert.deepEqual([stats.count, stats.firstId, stats.lastId, stats.exact.current,
    stats.exact.frequency, stats.exact.record, stats.exact.average], [0,null,null,null,null,null,null]);
  assert.equal(forecast([]).ready, false);
  assert.equal(forecast(sample.slice(0, 50)).ready, true);
  const result = backtest(sample.slice(0, 50));
  assert.deepEqual([result.eligible, result.tested, result.firstId, result.lastId,
    result.frequent.rate, result.fixed13.rate], [0,0,null,null,null,null]);
  assert.equal(analyze(rows(['111','111'])).groups.triple.record, 0);
});

test('Проверка формата цифр, номеров и параметров', () => {
  for (const invalid of ['12','1234','12a','01 ','002\n',12,123,null,undefined]) {
    assert.throws(() => permutations(invalid), TypeError);
    assert.throws(() => analyze(rows([invalid])), TypeError);
    assert.throws(() => forecast(rows([invalid])), TypeError);
    assert.throws(() => backtest(rows([invalid])), TypeError);
  }
  for (const id of [-1,0,1,1.1,'2',NaN]) {
    const invalid = [{id: 1, digits: '012'}, {id, digits: '345'}];
    assert.throws(() => analyze(invalid), RangeError);
    assert.throws(() => forecast(invalid), RangeError);
    assert.throws(() => backtest(invalid), RangeError);
  }
  assert.throws(() => analyze(sample, {horizon: 0}), RangeError);
  assert.throws(() => forecast(sample, 1.5), RangeError);
  assert.throws(() => backtest(sample, {window: 0}), RangeError);
  assert.throws(() => backtest(sample, {limit: -1}), RangeError);
});

test('Журнал исключает уже прошедшие тиражи и проверяет только зафиксированную серию', () => {
  const draw=(id,time,digits)=>[id,{id,date:'2026-12-16',time,digits}];
  const index=new Map([draw(1,'09:55:30','007'),draw(2,'10:25:30','007'),draw(3,'10:55:30','070'),draw(5,'11:55:30','007')]);
  const row={created:Date.parse('2026-12-16T06:55:30Z'),start:1,horizon:5,method:'exact',value:'007'};
  const r=evaluateSeries(index,row,5,true);
  assert.deepEqual(r.items.map(i=>i.status),['excluded','hit','miss','gap','hit']);
  assert.deepEqual([r.known,r.hits,r.late,r.state],[3,2,1,'gap']);
  const before=evaluateSeries(index,{...row,start:6},5,true);
  assert.equal(before.state,'waiting');
  index.set(...draw(4,'11:25:30','000'));
  const finished=evaluateSeries(index,{...row,method:'rare',value:7},5);
  assert.deepEqual([finished.known,finished.hits,finished.late,finished.state],[4,3,1,'done']);
  assert.throws(()=>evaluateSeries(index,{...row,start:Number.MAX_SAFE_INTEGER},5),RangeError);
});
