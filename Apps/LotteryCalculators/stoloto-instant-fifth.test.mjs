import {test} from 'node:test';
import assert from 'node:assert/strict';
import {analyze, series, ticketShape, checkTicket} from './stoloto-instant-math.mjs';
import gto from './stolotogto.mjs';
import goldseekers from './stolotogoldseekers.mjs';
import spacewalk, {checkSpaceBlock} from './stolotospacewalk.mjs';

const table = [[100,350000], [500,25000], [1000,1000], [100000,5], [1000000,1]];
function sample() {
  return {
    numbers:['12','34','56','78','90'],
    play:['21','28','54','56','60','63','65','68','86','87'],
    prizes:['','','','500','','','','','','']
  };
}
for (const game of [gto,goldseekers,spacewalk]) {
  test(game.key+' • таблица выплат и случайная серия отдельных билетов', () => {
    assert.deepEqual(game.prizes.map(p=>[p.amount,p.count]),table);
    const s=analyze(game);
    assert.deepEqual([s.total,s.price,s.ratePct,s.prizeTotal,s.any.count,s.refund.count,s.profit.count,s.none.count],
      [1000000,100,50,50000000,376006,350000,26006,623994]);
    assert.deepEqual([s.expectedPayout,s.expectedNet,s.jackpot],[50,-50,1000000]);
    const three=series(game,3);
    assert.equal(three.cost,300);
    assert.equal(three.expectedNet,-150);
    assert.ok(Math.abs(three.any-(1-623994/1000000*623993/999999*623992/999998))<1e-14);
    assert.equal(series(game,1000).top,0.001);
  });
  test(game.key+' • одна выплата в каждой из десяти ячеек и сумма совпадений', () => {
    assert.deepEqual(ticketShape(game),{match:true,own:5,size:10});
    for (let i=0;i<10;i++) {
      const ticket=sample();
      ticket.play[3]='55';
      ticket.play[i]=ticket.numbers[i%5];
      const amount=table[i%5][0];
      ticket.prizes[i]=String(amount);
      const r=checkTicket(game,ticket);
      assert.deepEqual([r.status,r.amount,r.net,r.lines],['win',amount,amount-100,[i]]);
    }
    const t=sample();
    t.numbers[0]='21';
    assert.equal(checkTicket(game,t).status,'incomplete');
    t.prizes[0]='500';
    const both=checkTicket(game,t);
    assert.deepEqual([both.amount,both.net,both.lines],[1000,900,[0,3]]);
    t.numbers[1]='21';
    assert.equal(checkTicket(game,t).amount,1000);
    t.prizes[0]='100';
    assert.equal(checkTicket(game,t).status,'invalid');
    assert.equal(checkTicket(game,t).amount,null);
  });
  test(game.key+' • ошибки, неполный ввод и неподтверждённые выплаты', () => {
    for (const bad of [null,[],1,{...sample(),play:[]},{...sample(),numbers:Array(6)}]) {
      assert.equal(checkTicket(game,bad).status,'invalid');
    }
    const t=sample();
    for (const v of ['00','01','9','-5','1e1','100','31.0',' 11',true,15]) {
      t.play[0]=v;
      assert.equal(checkTicket(game,t).status,'invalid');
    }
    t.play[0]='';
    assert.equal(checkTicket(game,t).status,'incomplete');
    t.play[0]='99';
    for (const v of ['0','-1','2e2','1.0','500 ','0500','9007199254740992',false,500]) {
      t.prizes[3]=v;
      assert.equal(checkTicket(game,t).status,'invalid');
    }
  });
}
test('Открытые образцы Столото • ГТО и Золотоискатели', () => {
  const result=checkTicket(gto,{numbers:['88','10','42','58','74'],
    play:['38','62','48','15','27','44','16','37','28','80'],prizes:Array(10).fill('')});
  assert.deepEqual([result.status,result.amount,result.net],['lose',0,-100]);
  assert.equal(checkTicket(goldseekers,sample()).amount,500);
});
test('Звездная экспедиция • 216 сочетаний блока, один главный приз и хотя бы один выигрыш', () => {
  const options=[0,...table.map(p=>p[0])];
  let ready=0;
  for (const a of options) for (const b of options) for (const c of options) {
    const values=[a,b,c], r=checkSpaceBlock(spacewalk,values);
    if (a+b+c===0 || values.filter(v=>v===1000000).length>1) {
      assert.equal(r.status,'invalid');
    } else {
      assert.deepEqual(r,{status:'ready',paid:a+b+c,net:a+b+c-300});
      ready++;
    }
  }
  assert.equal(ready,199);
  assert.equal(checkSpaceBlock(spacewalk,[0,null,100]).status,'incomplete');
  assert.equal(checkSpaceBlock(gto,[100,100,100]).status,'invalid');
  for (const v of [null,[0,100],[0,100,0,0],[0,200,0],['100',0,0]]) {
    assert.equal(checkSpaceBlock(spacewalk,v).status,'invalid');
  }
});
