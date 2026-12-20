import test from 'node:test';
import assert from 'node:assert/strict';
import tear from './stolototear.mjs';
import colors from './stolotocolors.mjs';
import threelemons from './stolotothreelemons.mjs';
import lemons from './stolotolemons.mjs';
import {analyze, series, checkTicket, ticketShape} from './stoloto-instant-math.mjs';

// Контрольные таблицы из каталога https://www.stoloto.ru/ml от 20.12.2026.
const releases = [
  [tear, 30, 60, 370856, 110856,
    [[30,260000],[50,80000],[100,20000],[300,10000],[500,800],[3000,50],[30000,5],[500000,1]]],
  [colors, 20, 50, 310591, 60591,
    [[20,250000],[40,40000],[80,10000],[160,10000],[1000,500],[3000,80],[6000,10],[200000,1]]],
  [threelemons, 30, 60, 320111, 60111,
    [[30,260000],[100,55000],[300,5000],[1000,100],[10000,10],[3000000,1]]]
];

for (const [game, price, rate, wins, profit, rows] of releases) {
  test(game.title + ' · баланс выпуска и таблица призов', () => {
    const s = analyze(game);
    assert.deepEqual([s.total,s.price,s.ratePct,s.any.count,s.profit.count,s.expectedNet,game.derived],
      [1000000,price,rate,wins,profit,rate===60?-12:-10,true]);
    assert.deepEqual(s.categories.map(({amount,count})=>[amount,count]),rows);
    assert.equal(s.refund.count,wins-profit);
    assert.equal(s.none.count,1000000-wins);
    assert.equal(s.partial.count,0);
    assert.equal(s.top.count,1);
    assert.equal(s.prizeTotal,price*rate*10000);
  });

  test(game.title + ' · открытая сумма, проигрыш и неполный ввод', () => {
    assert.equal(ticketShape(game).numberGame,true);
    for(const [amount] of rows){
      const r=checkTicket(game,amount);
      assert.deepEqual([r.status,r.amount,r.net],['win',amount,amount-price]);
    }
    const zero=checkTicket(game,0);
    assert.deepEqual([zero.status,zero.amount,zero.net],['lose',0,-price]);
    for (const x of [undefined,null,'']) assert.equal(checkTicket(game,x).status,'incomplete');
    for (const x of ['0','30','806ВСМ',-1,0.5,NaN,true,[price],1000000]) {
      const bad=checkTicket(game,x);
      assert.deepEqual([bad.status,bad.amount,bad.net],['invalid',null,null]);
    }
  });

  test(game.title + ' · серия без возвращения билетов', () => {
    for (const n of [1,2,1000]) {
      const r=series(game,n);
      assert.equal(r.cost,n*price);
      assert.equal(r.expectedNet,n*(rate===60?-12:-10));
      assert.equal(r.top,n/1000000);
    }
    const two=series(game,2);
    for(const [key,count] of [['any',wins],['profit',profit]]){
      const expected=1-(1000000-count)/1000000*(999999-count)/999999;
      assert.ok(Math.abs(two[key]-expected)<1e-14);
    }
    assert.throws(()=>series(game,1001),RangeError);
  });
}

test('Вскрытие по краям · служебный код не участвует в расчёте', () => {
  for (const game of [tear,colors]) {
    assert.equal(game.opening,'tear');
    assert.match(checkTicket(game,0).message,/0 РУБ/);
    for(const amount of [null,0,game.price]) assert.doesNotMatch(checkTicket(game,amount).message,/слоем/);
  }
  assert.equal(checkTicket(tear,200000).amount,null);
  assert.equal(checkTicket(colors,500000).amount,null);
});

test('Три лимона · отдельный выпуск, спорная сумма с образца требует проверки', () => {
  assert.equal(threelemons.opening,'scratch');
  assert.equal(lemons.price,60);
  assert.notEqual(threelemons.key,lemons.key);
  assert.equal(checkTicket(threelemons,60).amount,null);
  assert.equal(checkTicket(threelemons,3000000).amount,3000000);
  assert.match(checkTicket(threelemons,1000000).message,/оператора/);
  assert.equal(checkTicket(lemons,60).amount,60);
});
