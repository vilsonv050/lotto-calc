import test from 'node:test';
import actualIce from './stolotoice.mjs';
import actualLemons from './stolotolemons.mjs';
import actualSymbols from './stolotosymbols.mjs';
import assert from 'node:assert/strict';
import {showRecordStatus} from './stoloto-instant-check.mjs';
import {instantGames, seriesView, mountTheme} from './stoloto-instant-ui.mjs';
import {analyze, series, atLeastOne, checkTicket, SYMBOL_LINES, parseSeriesCount, chanceLabel} from './stoloto-instant-math.mjs';

// Контрольный снимок таблиц Столото — https://www.stoloto.ru/ml
const fixture = (key, price, total, prizes) => Object.freeze({
  key, price, total, ratePct: 60,
  prizes: Object.freeze(prizes.map(([amount, count]) => Object.freeze({amount, count})))
});
const ice = fixture('ice', 200, 5000000, [
  [100, 2250000], [200, 750000], [800, 100000], [1000, 50000], [10000, 500],
  [20000, 50], [200000, 45], [1000000, 25], [2000000, 10], [35000000, 1]
]);
const lemons = fixture('lemons', 60, 1000000, [
  [60, 250000], [200, 86000], [300, 2000], [600, 540], [1200, 145],
  [2000, 101], [6000, 50], [20000, 10], [2000000, 1]
]);
const symbols = fixture('symbols', 50, 1000000, [
  [50, 400000], [100, 50000], [150, 10000], [500, 2000],
  [1000, 500], [5000, 100], [50000, 10], [1000000, 1]
]);

test('Профили трёх игр совпадают с проверенными таблицами выплат',()=>{
  for (const [config,reference] of [[actualIce,ice],[actualLemons,lemons],[actualSymbols,symbols]]) {
    const {key,price,total,ratePct,prizes}=config;
    assert.deepEqual({key,price,total,ratePct,prizes},reference);
  }
});

for (const [game, fund, mean, any, profit, refund, partial, top] of [
  [ice, 600000000, 120, 3150631, 150631, 750000, 2250000, 35000000],
  [lemons, 36000000, 36, 338847, 88847, 250000, 0, 2000000],
  [symbols, 30000000, 30, 462611, 62611, 400000, 0, 1000000]
]) {
  test(game.key + ' · фонд и все исходы полного выпуска', () => {
    const s = analyze(game), {total, price} = game;
    assert.equal(s.prizeTotal, fund);
    assert.equal(s.jackpot, top);
    assert.equal(s.expectedPayout, mean);
    assert.equal(s.expectedNet, mean - price);
    const counts = {any, profit, refund, partial, none: total - any, loss: total - profit - refund, top: 1};
    for (const [key, count] of Object.entries(counts)) assert.deepEqual(s[key], {count, p: count / total});
    assert.deepEqual(s.categories, game.prizes.map(({amount, count}) =>
      ({amount, count, p: count / total, net: amount - price})));
    const shuffled = {...game, prizes: [...game.prizes].reverse()};
    assert.deepEqual(analyze(shuffled), s);
    assert.equal(shuffled.prizes[0].amount, top);
    for (const n of [1, 10, 1000]) {
      const row = series(game, n);
      assert.equal(row.n, n);
      assert.equal(row.expectedPayout, mean * n);
      assert.equal(row.cost, price * n);
      assert.equal(row.expectedNet, (mean - price) * n);
      assert.equal(row.expectedWins, n * s.any.p);
      assert.equal(row.expectedProfits, n * s.profit.p);
      assert.equal(row.top, n / total);
      for (const key of ['any', 'profit', 'top']) near(row[key], exact(total, counts[key], n));
    }
  });
}

// Независимая сверка с целыми биномиальными коэффициентами, в том числе для 1000 билетов.
function choose(total, n) {
  if (total < n) return 0n;
  let v = 1n;
  for (let i = 1; i <= n; i++) v = v * BigInt(total - i + 1) / BigInt(i);
  return v;
}
function exact(total, count, n) {
  const all = choose(total, n), good = all - choose(total - count, n);
  return Number(good * (10n ** 40n) / all) / 1e40;
}
function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) <= 5e-15 * expected, `${actual} ≠ ${expected}`);
}
test('Серия без возвращения · полный перебор малых выпусков, редкие категории и границы', () => {
  for (let total = 1; total <= 20; total++) {
    for (let k = 0; k <= total; k++) for (let n = 0; n <= total; n++) {
      near(atLeastOne(total, k, n), exact(total, k, n));
    }
  }
  for (const total of [5000000, Number.MAX_SAFE_INTEGER]) {
    for (const k of [1, 2, 10, 200, 1000, 150631]) near(atLeastOne(total, k, 1000), exact(total, k, 1000));
  }
  assert.equal(atLeastOne(100, 0, 10), 0);
  assert.equal(atLeastOne(100, 100, 0), 0);
  assert.equal(atLeastOne(100, 100, 1), 1);
  assert.equal(atLeastOne(10, 3, 8), 1);
  assert.equal(atLeastOne(10, 1, 10), 1);
  assert.equal(atLeastOne(100, 1, 10), 0.1);
  assert.ok(atLeastOne(10, 3, 2) > 1 - 0.7 ** 2);
});
test('Невозможные таблицы и некорректные размеры серии отклоняются', () => {
  for (const patch of [
    {ratePct: 59}, {ratePct: 101}, {ratePct: 0}, {total: ice.total - 1}, {price: '200'},
    {price: 0}, {price: Infinity}, {total: 0}, {prizes: []}, {prizes: [null]},
    {prizes: [...ice.prizes, ice.prizes[0]]},
    {prizes: [{amount: 100, count: ice.total + 1}]},
    {prizes: [{amount: 1, count: ice.total}, {amount: 2, count: 1}]},
    {prizes: [{amount: 0, count: 1}]}, {prizes: [{amount: 1, count: -1}]},
    {prizes: [{amount: Number.MAX_SAFE_INTEGER, count: 2}]},
    {prizes: [...ice.prizes.slice(0, -1), {amount: 35000001, count: 1}]}
  ]) assert.throws(() => analyze({...ice, ...patch}), RangeError);
  for (const v of [0, -1, NaN, 1.5, '2', 1001, Infinity]) assert.throws(() => series(lemons, v), RangeError);
  for (const args of [[0, 0, 0], [10, 11, 3], [10, -1, 0], [3, 2, 4], [10000, 1, 1001], [4, 1.5, 2]]) {
    assert.throws(() => atLeastOne(...args), RangeError);
  }
  const small = fixture('lemons', 10, 10, [[30, 2]]);
  assert.equal(series(small, 10).profit, 1);
  assert.throws(() => series(small, 11), RangeError);
});

function check(game, input, status, amount = null) {
  const result = checkTicket(game, input);
  assert.equal(result.status, status);
  assert.equal(result.amount, amount);
  assert.equal(result.net, amount === null ? null : amount - game.price);
  assert.ok(result.message.length > 0);
  return result;
}
const unique = [0, 1, 2, 3, 4, 5, 6, 7, 8];
test('Узоры на льду · все десять символов, тройка вне линии, неоднозначные поля', () => {
  for (let i = 0; i < 10; i++) {
    const [a, b, c, d, e, f] = unique.filter(v => v !== i);
    const result = check(ice, Object.freeze([i, a, i, b, c, d, i, e, f]), 'win', ice.prizes[i].amount);
    assert.equal(result.symbol, i);
  }
  check(ice, unique, 'lose', 0);
  check(ice, [0, 0, 1, 1, 2, 2, 3, 3, 4], 'lose', 0);
  check(ice, [0, 0, 0, 2, 1, 0, 3, 4, 6], 'ambiguous');
  check(ice, [9, 9, 9, 2, 2, 2, 3, 4, 6], 'ambiguous');
});
test('Лимоны · любое опубликованное число, отсутствие числа и пустой ввод различаются', () => {
  for (const {amount} of lemons.prizes) check(lemons, amount, 'win', amount);
  check(lemons, 0, 'lose', 0);
  for (const blank of [null, undefined, '']) check(lemons, blank, 'incomplete');
  for (const wrong of [false, '60', 50, -1, 1.5, NaN, Infinity, []]) check(lemons, wrong, 'invalid');
});
test('Символы удачи · все восемь направлений, пересечение и отсутствие линии', () => {
  const targets = [[0,1,2,50], [3,4,5,100], [6,7,8,150], [0,3,6,5000], [1,4,7,1000],
    [2,5,8,500], [0,4,8,50000], [2,4,6,1000000]];
  assert.equal(SYMBOL_LINES.length, targets.length);
  for (const [i, [a,b,c,amount]] of targets.entries()) {
    const cells = [...unique];
    cells[b] = cells[c] = cells[a];
    const result = check(symbols, cells, 'win', amount);
    assert.deepEqual(result.lines, [i]);
    assert.deepEqual(SYMBOL_LINES[i].cells, [a,b,c]);
  }
  check(symbols, [0,1,0,0,0,1,1,0,1], 'lose', 0);
  check(symbols, [0,1,0,2,3,4,0,5,6], 'lose', 0);
  assert.deepEqual(check(symbols, [0,0,0,1,0,2,3,0,4], 'ambiguous').lines, [0,4]);
  assert.equal(check(symbols, Array(9).fill(0), 'ambiguous').lines.length, 8);
});
test('Пустые клетки и неверные коды не образуют выигрыш или проигрыш', () => {
  for (const game of [symbols, ice]) {
    for (const cells of [null, [], Array(9), Array(9).fill(null), [1,1,1,0,2,3,4,5,null]]) {
      check(game, cells, 'incomplete');
    }
    for (const wrong of [Array(10).fill(1), '000000000', Array(9).fill(10), [...unique.slice(1), -1],
      [...unique.slice(1), true], [...unique.slice(1), '0']]) check(game, wrong, 'invalid');
  }
  check(symbols, Array(9).fill(9), 'invalid');
});

test('Количество билетов проверяется целиком, без склейки цифр или округления',()=>{
  for (const input of ['1/2','1 2','1\n2','2×5','1e2','1,000','1.0000000000000001','1.5','10 ₽','-1','0','1001','',null]) {
    assert.equal(parseSeriesCount(input),null,String(input));
  }
  for (const input of ['1000','1 000','1\u00a0000','1\u202f000']) assert.equal(parseSeriesCount(input),1000);
  assert.equal(parseSeriesCount(' 00005 '),5);
  for (let n=1;n<=1000;n++) assert.equal(parseSeriesCount(String(n)),n);
});

test('Один главный приз на два миллиона · округление на всех размерах серии',()=>{
  // n/2 000 000 в процентах равно n/20 000. Для 227 билетов это ровно 0,01135 %.
  for (let n=1;n<=1000;n++) {
    const p=atLeastOne(2000000,1,n);
    const expected=n<200?n/20000:Math.ceil(n/2)/10000;
    assert.equal(chanceLabel(p,2000000,1,n),String(expected).replace('.',',')+'%',String(n));
  }
  assert.equal(chanceLabel(227/2000000,2000000,227),'0,0114%');
  assert.equal(chanceLabel(1,1000,500,500),'>99,99%');
  assert.equal(chanceLabel(1,1000,500,501),'100%');
});

test('После успешного повтора исчезает только сообщение о сбое записи',()=>{
  const notice={textContent:'',hidden:true};
  showRecordStatus(notice,false);
  assert.equal(notice.hidden,false);
  assert.match(notice.textContent,/Не удалось сохранить/);
  showRecordStatus(notice,true);
  assert.deepEqual(notice,{textContent:'',hidden:true});
  const other={textContent:'Не удалось запомнить тему на этом компьютере.',hidden:false};
  showRecordStatus(other,true);
  assert.equal(other.hidden,false);
  assert.match(other.textContent,/тему/);
});

// Берём те же игры, что и окно приложения, включая новые записи каталога.
for(const game of instantGames){
  test(game.title+' · перенос строк и повтор сохранения темы',t=>{
    const field=()=>Object.assign(new EventTarget(),{
      dataset:{},hidden:true,textContent:'',
      setAttribute(k,v){this[k]=v;},
      removeAttribute(k){delete this[k];}
    });
    const input=field(), summary=field(), theme=field(), warning=field(), ticket=field();
    input.value='10';
    input.setRangeText=function(text,start,end){this.value=this.value.slice(0,start)+text+this.value.slice(end);};
    const controls={
      'series-count':input,'series-summary':summary,series:Object.assign(field(),{querySelectorAll:()=>[]}),
      theme,'theme-notice':warning,notice:ticket
    };
    let fail=true;
    const stored=new Map();
    const storage={
      getItem:k=>stored.get(k),
      setItem(k,v){if(fail)throw new Error('Нет места');stored.set(k,v);}
    };
    const replace=(key,value)=>{
      const old=Object.getOwnPropertyDescriptor(globalThis,key);
      t.after(()=>{if(old)Object.defineProperty(globalThis,key,old);else delete globalThis[key];});
      Object.defineProperty(globalThis,key,{value,configurable:true});
    };
    replace('document',{documentElement:field(),getElementById:id=>controls[id]});
    replace('localStorage',storage);
    seriesView(game,analyze(game));
    assert.equal(summary.dataset.cost,10*game.price);
    for(const type of ['paste','drop','beforeinput']){
      for(const text of ['1\n000','1\r\n000','1\r000','1\u2028000','1\u2029000','1\n2','12\n','\n12','1 000','1\u00a0000','12']){
        const event=new Event(type,{cancelable:true});
        if(type==='beforeinput')Object.assign(event,{inputType:'insertFromDrop',data:text});
        else event[type==='paste'?'clipboardData':'dataTransfer']={getData:format=>format==='text/plain'?text:''};
        input.selectionStart=0;
        input.selectionEnd=input.value.length;
        const valid=['1 000','1\u00a0000','12'].includes(text);
        assert.equal(input.dispatchEvent(event),valid,type);
        if(valid){
          input.value=text;
          input.dispatchEvent(new Event('input'));
          assert.equal(summary.dataset.cost,game.price*(text==='12'?12:1000));
          assert.equal(input['aria-invalid'],undefined);
        }else{
          assert.equal(input['aria-invalid'],'true');
          assert.equal(summary.dataset.cost,undefined);
          assert.equal(summary.dataset.expected,undefined);
        }
      }
    }

    mountTheme(game);
    showRecordStatus(ticket,false);
    theme.dispatchEvent(new Event('click'));
    assert.equal(warning.hidden,false);
    assert.match(warning.textContent,/запомнить тему/);
    assert.equal(ticket.hidden,false);
    fail=false;
    theme.dispatchEvent(new Event('click'));
    assert.equal(stored.get('fc.stoloto.'+game.key+'.v1.theme'),'dark');
    assert.equal(warning.hidden,true);
    assert.equal(warning.textContent,'');
    assert.equal(ticket.hidden,false);
    fail=true;
    theme.dispatchEvent(new Event('click'));
    showRecordStatus(ticket,true);
    assert.equal(ticket.hidden,true);
    assert.equal(warning.hidden,false);
  });
}
