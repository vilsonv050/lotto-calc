import {test} from 'node:test';
import assert from 'node:assert/strict';
import {analyze, series, ticketShape, checkTicket} from './stoloto-instant-math.mjs';
import pattern from './stolotopattern.mjs';
import fivebyten from './stolotofivebyten.mjs';
import maynine from './stolotomaynine.mjs';

const examples = [
  [pattern,20,50,302556,102556,[[20,200000],[40,80000],[80,20000],[200,2000],[400,500],[2000,50],[20000,5],[400000,1]]],
  [fivebyten,100,50,376006,26006,[[100,350000],[500,25000],[1000,1000],[100000,5],[1000000,1]]],
  [maynine,50,60,338122,38122,[[50,300000],[200,25000],[500,12500],[1000,500],[5000,85],[40000,30],[125000,5],[500000,2]]]
];
for (const [game,price,rate,wins,profit,table] of examples) {
  test(game.key+' • официальный выпуск и рассчитанный фонд',()=>{
    const stats=analyze(game);
    assert.deepEqual(game.prizes.map(p=>[p.amount,p.count]),table);
    assert.deepEqual([stats.price,stats.ratePct,stats.total,stats.any.count,stats.profit.count],
      [price,rate,1000000,wins,profit]);
    assert.equal(stats.prizeTotal,10000*price*rate);
    assert.equal(stats.expectedNet,price*(rate-100)/100);
    assert.equal(stats.top.count,game===maynine?2:1);
    assert.equal(stats.jackpot,table.at(-1)[0]);
    const sample=series(game,1000);
    const exact=game===maynine?1-999000*998999/(1000000*999999):0.001;
    assert.ok(Math.abs(sample.top-exact)<1e-14);
    assert.equal(sample.cost,price*1000);
    assert.equal(sample.expectedNet,1000*stats.expectedNet);
  });
}
test('Узор удачи • открытая сумма и отсутствие выигрыша',()=>{
  assert.equal(pattern.opening,'tear');
  assert.equal(checkTicket(pattern,null).status,'incomplete');
  assert.equal(checkTicket(pattern,0).net,-20);
  assert.equal(checkTicket(pattern,100).status,'invalid');
  for(const {amount} of pattern.prizes)assert.equal(checkTicket(pattern,amount).net,amount-20);
});
for(const [game,numbers,play] of [
  [fivebyten,['10','16','32','52','72'],['11','12','15','17','19','22','33','54','57','82']],
  [maynine,['11','14','17','19'],['23','24','32','41','46','51','53','64']]
]){
  test(game.key+' • размеры полей, образец без выигрыша и каждая сумма',()=>{
    assert.deepEqual(ticketShape(game),{match:true,own:numbers.length,size:play.length});
    const ticket={numbers,play:[...play],prizes:Array(play.length).fill('')};
    assert.equal(checkTicket(game,ticket).status,'lose');
    assert.equal(checkTicket(game,{...ticket,numbers:numbers.slice(1)}).status,'invalid');
    assert.equal(checkTicket(game,{...ticket,play:[...play,'77']}).status,'invalid');
    ticket.play[play.length-1]=numbers[0];
    assert.equal(checkTicket(game,ticket).status,'incomplete');
    for(const {amount} of game.prizes){
      ticket.prizes[play.length-1]=String(amount);
      const r=checkTicket(game,ticket);
      assert.deepEqual([r.status,r.amount,r.net,r.lines],['win',amount,amount-game.price,[play.length-1]]);
    }
  });
}
test('9 Мая • таблица применяется к итогу, включая две разные части выплаты',()=>{
  const ticket={numbers:['11','14','17','19'],play:['11','24','32','41','46','51','53','19'],
    prizes:['15000','','','','','','','25000']};
  const r=checkTicket(maynine,ticket);
  assert.deepEqual([r.status,r.amount,r.net,r.lines],['win',40000,39950,[0,7]]);
  ticket.play[7]='64';
  assert.equal(checkTicket(maynine,ticket).status,'invalid');
  ticket.play[0]='23';
  assert.equal(checkTicket(maynine,ticket).amount,0);
});
