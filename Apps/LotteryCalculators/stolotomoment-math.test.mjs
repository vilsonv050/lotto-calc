// Независимые проверки «Лови момент» без сетевых обращений.
// node --test stolotomoment-math.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import {
  PRICE, MULTIPLIERS, LABELS, PAYOUTS, TOTAL, HIT_WAYS, PRIZE_P, JACKPOT_P, SUM_WAYS,
  normalize, matches, historical, model, analyze, forecast, backtest, ticketSeries
} from './stolotomoment-math.mjs';

const range = n => Array.from({length:n}, (_,i)=>i+1);
const zero = n => Array(n).fill(0);
const add = a => a.reduce((x,y)=>x+y,0);
const asc = (a,b) => a-b;
const methods = ['frequent','rare','overdue'];
const tariff = [null,5000,500,100,80,50,30,10,7,...zero(9)];
const close = (x,y) => assert.ok(Math.abs(x-y)<1e-13, x+' differs from '+y);
const ticket = {numbers:range(8),bonus:1};
const common = (a,b) => a.filter(v=>b.includes(v)).length;
const index = (a,b) => 2*(8-common(a.numbers,b.numbers)) + Number(a.bonus!==b.bonus);

// Начальный срез №1–217, https://www.lotonews.ru/draws/archive/lovi_moment
// 8 двузначных чисел по порядку, цифра второго поля, 2 hex-цифры наличия
// выплат по категориям 2–9 (от младшего бита), после двоеточия — сумма за 8+1.
// Все билеты по 7 ₽. Эталон работает и без каталога Scripts/DrawArchives.
const snapshot = `
1620040709141006160 15100411170219134fa 14060112191805102e0 05171812161406203c0 14190118021506123f8
19121801051107142f0 20080418090107061fe 20181916130509173fc 11042019120301061ff:114088 04061701120514021ff:66832
16060819130305154ff 07140311201518062ff 05090714011206083ff:477828 01191102160704202fe:150000 14021813201715124ff
08200705030109061ff 11090516040719033ff:301331 05191314070220014fe 13091819120810202fe 04081813021420033fe
11150314021306193fe 18131712050819142fe:150000 07111019061308051fe 08101411050312024fe 02040115131711074fe
06020114091916202fe 09040115121618191ff 12150108190513033fe 13190708041517011ff 15030504100214182fe
05101716130120062fe 20191709020412153fe 20141706071008043fe 12150603140419082fe 06020817191220104ff
16050813040310074fe 11061320141608153fe 01201914030708063fe 09170320161008132ff 09111415170608044fe
04101701160920111fe 07160818021119101fe 20081214101104184fe 03201911061407171fe 09040516130208202fc
15132017191812074ff 13061915010207104fe 07191804130117141fe 10171412160915133fc 05140709061118151fe
10081115200618042fc 17071606040213124fe 06031611181905073fc 08141012190718014fc 07131816151005111f8
17181419090411063fa 07050603200414151f8 14201115180317012f8 16170409052014074fc 06191203201508053f8
03021509061720182fe 06201511100512021f8 11122018130802171f8 12032016140201103fc 12180320141601042fc
08150716030911103f8 02200917180411063f8 03120704060818112fc 03022004120605154fc 17190709150111042fc
14050219101101081fe 09031908130507012fa 15161707182010044f9 16050314200412021f8 08052011090616022fe
18040214200517084f8 10190612021705182f8 17140410110105192fc 11101816201201024fc 18201701071413111fe
14061605181015044ff 07150219052014031fe 12100418140817204fe 17031101140612132fe 09111703141507054fe
07100217161201033fe 03020809151620103fe 05160620141018192fe 06181014070209114fe 14090803011804132fe
03050117151308122ff 12192014050203103fe 09120805071806041fe 04061713080709124fe 15051912040208102fe
07141805151211163fe:414469 15140704091613111fe 16122017130702193fe 13151109181206042fe 05120104111514101fe
09141904021811103fe 20151011031308072fe 04011506160514021ff 08061901150412102fe 11201201141707044fe
03162017110719134fe 08041103141901173fe 09201513031116192fe 17051011030212083fc 05060913171407012fe
13171101030508073fe 13081517020510191fe 15080506111809192fe 10141613170309054fe 06121416021807094fe
10060417071902082fc 10130311191215183f8 16061802190120112fc 04051615200618034fe 17121316090518152fe
13030805071606182fc 07062003121816052fe 01061409151217191fe 14070602110912041fe 06041505160301174fc
15170308021413054fa 11041607051702092fe 03110719120905142f8 12181902080915044fe 04051409022011032fc
14061109080415122fc 04141618010220061fe 19081501200407104fe 15071016051712114fc 03201002090701043fe
09051804070314164fc 17010519101402122fa 05122007150904084fc 20190414151706123fa 12110110141916034fc
16061507010917121f8 16100708120514172fc 03141317091912153fc 20100511151201142fc 05131608191012062fc
15052012180309172fa 10121911041614184f8 07022012191018081fd 18161509051403024fc 05130408121703023fc
04031705011118203fe 19061315071401174f8 01150219070614102fc 12101320191415082fe 12191713100814153fd
04170105082011022fc 19040205132008061ff 15050919070813032fa 12010615100918044fe 15190501081204091fd
12170108181503044fc 02091219200410143fc 08161314050120043fc 18090610020111201fc 07141216200504171f8
16031719111402082fe 19141005130108043fc 12171119180108061fe 17011418200302054fe 13020903111904183fe
02141219200109083fa 11020819090407143f8 10021514121303062fc 08011107141910133f8 01091403050818161f8
19150916200107184fc 18161319070604101fe 12021706011004054fe 02151720111813041fe 02200304071409134fa
14150306051316103fe 06121014171602204f8 15161708010705201fc 03050218081513164fe 03020711190506014fc
13070402151114203fe 15171409041116083fc 17120710032008064f8 05091004180102203fe:300691 18030510061615014fc
11080319170116072fe 18171603142010052fc 05150709080311042fc 01170411152010053fe 08061603200109104fc
11060314090402081f8 15130619030709022f8 19180302080716093ff 03111519081601092fc 07110906081705193f8
14131005110815201fa 03171318020701141fe 19111308031220104fc 05152018121610024f8 12150901030410141f8
19041210160713051fe 15131207020509192fc 20140907061819123f8 16200219060413171fe 11080519201604101fc
08011419110716034f8 11010908061703124fc 20111005170408024fe 04130601171620072f8 05181701020712103fc
11140918020306083fc 04160701171910051fc
`.trim().split(/\s+/).map((token,i)=>{
  const [stamp, top] = token.split(':');
  const mask = parseInt(stamp.slice(17),16);
  return {id:i+1,numbers:stamp.slice(0,16).match(/../g).map(Number),bonus:+stamp[16],price:7,
    payouts:[Number(top || 0),...tariff.slice(1,9).map((v,j)=>mask & (1<<j) ? v : 0)]};
});

test('Срез №1–217 и сверка всех полей при наличии локального архива',()=>{
  assert.equal(snapshot.length,217);
  assert.equal(snapshot.filter(row=>row.payouts[0]).length,8);
  assert.equal(snapshot[8].payouts[0],114088);
  const external = process.env.STOLOTO_MOMENT_ARCHIVE;
  const file = external || new URL('../../Scripts/DrawArchives/stoloto-lovi_moment/archive.txt',import.meta.url);
  if (!external && !existsSync(file)) return;
  const rows = readFileSync(file,'utf8').trim().split(/\r?\n/).slice(0,217).map(line=>{
    const [id,,numbers,bonus,price,payouts] = line.split('|');
    return {id:+id,numbers:numbers.split(',').map(Number),bonus:+bonus,price:+price,payouts:payouts.split(',').map(Number)};
  });
  assert.deepEqual(rows,snapshot);
});

test('Полный перебор 503 880 исходов, суммы, повторы, нечётные числа и вероятность приза',()=>{
  const counts=zero(18), sums=zero(97), odd=zero(9), repeated=zero(9);
  let prize=0, jack=0, total=0;
  function enumerate(next,remaining,sum,shared,nOdd) {
    if (remaining) {
      for (let n=next;n<=21-remaining;n++) {
        enumerate(n+1,remaining-1,sum+n,shared+Number(n<=8),nOdd+n%2);
      }
      return;
    }
    for (const b of [1,2,3,4]) {
      total++;
      const second=b===ticket.bonus;
      counts[(8-shared)*2+Number(!second)]++;
      sums[sum-36]++;
      odd[nOdd]++;
      repeated[shared]++;
      if (shared>=5 || shared===4 && second) prize++;
      if (shared===8 && second) jack++;
    }
  }
  enumerate(1,8,0,0,0);
  assert.equal(total,503880);
  assert.equal(TOTAL,total);
  assert.equal(jack,1);
  assert.deepEqual(HIT_WAYS,counts);
  assert.deepEqual(SUM_WAYS,sums);
  assert.equal(PRIZE_P,prize/total);
  assert.equal(JACKPOT_P,1/total);
  const stats=analyze([],{ticket});
  assert.deepEqual(stats.odd.map(e=>e.ways),odd);
  assert.deepEqual(stats.repeats.map(e=>e.ways),repeated);
  assert.deepEqual(stats.bonusRepeats.map(e=>e.ways),[377910,125970]);
  assert.equal(stats.saved.prize.ways,prize);
  assert.equal(stats.parity.even.ways,add(sums.filter((_,i)=>!(i%2))));
  assert.equal(stats.parity.equal.ways,odd[4]);
  assert.equal(stats.parity.moreOdd.ways,add(odd.slice(5)));
  assert.equal(stats.parity.moreEven.ways,add(odd.slice(0,4)));
  assert.equal(stats.numbers[0].frequency,null);
  assert.equal(stats.repeats[0].current,null);
});

test('Цена и множители. Одна повторённая комбинация не создаёт независимых исходов',()=>{
  assert.equal(PRICE,7);
  assert.deepEqual(PAYOUTS,tariff);
  assert.deepEqual(MULTIPLIERS,[1,2,3,4,5,10,20,50,100]);
  assert.deepEqual(ticketSeries(1),{count:1,multiplier:1,cost:7});
  for (const multiplier of MULTIPLIERS) for (const count of [1,9,47,999,1000]) {
    assert.deepEqual(ticketSeries(count,multiplier),{count,multiplier,cost:7*count*multiplier});
  }
  for(const n of [undefined,null,'8',0,-1,1001,1.1,NaN,Infinity,true]) assert.throws(()=>ticketSeries(n));
  for(const m of [null,'1',true,1.5,0,-1,6,9,30,40,101,NaN,Infinity]) assert.throws(()=>ticketSeries(1,m));
});

// По одному разнообозначенному результату каждого из 18 типов.
const cases = [];
for(let main=8;main>=0;main--) for(const bonus of [1,2]) {
  const numbers = [...range(main),...range(8-main).map(n=>n+8)];
  cases.push({id:cases.length+1,numbers,bonus,price:8.25,payouts:range(9).map(k=>k+0.27)});
}

test('Восемнадцать исходов, независимость второго поля и девять архивных выплат',()=>{
  const reverse=Object.freeze({numbers:Object.freeze(range(8).reverse()),bonus:1});
  assert.deepEqual(normalize(reverse),ticket);
  for (const [i,row] of cases.entries()) {
    const main=common(ticket.numbers,row.numbers), bonus=Number(row.bonus===1);
    const label=main+'+'+bonus;
    assert.equal(LABELS[i],label);
    assert.deepEqual(matches(reverse,row),{main,bonus,index:i,label,prize:main+bonus>=5,jackpot:main+bonus===9});
    const h=historical([row],ticket);
    assert.equal(h.hits,Number(i<9));
    assert.equal(h.won,i<9?row.payouts[i]:0);
    assert.equal(h.cost,8.25);
  }
  assert.deepEqual(historical(cases,ticket),{cost:148.5,knownCost:148.5,won:47.43,knownWon:47.43,
    net:-101.07,missingPrices:0,missingPayouts:0,hits:9,jackpots:1});
  assert.equal(historical([snapshot[8]],snapshot[8]).won,114088);
  assert.equal(historical([snapshot[0]],snapshot[0]).won,null);
});

test('Нулевая сумма за выигрыш, неизвестные и недопустимые деньги',()=>{
  const rows=[{...cases[0],payouts:zero(9)},{...cases[1],price:0},{...cases[2],payouts:null},
              {...cases[8],price:null,payouts:[50]},{...cases[9],payouts:null}];
  assert.deepEqual(historical(rows,ticket),{cost:null,knownCost:24.75,won:null,knownWon:2.27,
    net:null,missingPrices:2,missingPayouts:3,hits:4,jackpots:1});
  for (const value of [0,null,'10',-1,5.001,NaN,Infinity,Number.MAX_SAFE_INTEGER]) {
    const h=historical([{...cases[0],price:value,payouts:[value]}],ticket);
    assert.deepEqual([h.hits,h.cost,h.won,h.net,h.missingPayouts,h.missingPrices],[1,null,null,null,1,1]);
  }
  assert.equal(historical([{...cases[10],payouts:undefined}],ticket).won,0);
});

function checkModel(score,counts) {
  const tested=add(counts), hits=add(counts.slice(0,9)), cost=tested*7;
  const fixed=add(counts.map((n,i)=>n*(tariff[i]||0)));
  const totalMatches=add(counts.map((n,i)=>n*(8-Math.floor(i/2))));
  assert.deepEqual(score.distribution,counts);
  assert.equal(score.tested,tested);
  assert.equal(score.hits,hits);
  assert.equal(score.jackpots,counts[0]);
  assert.equal(score.totalMatches,totalMatches);
  assert.equal(score.bonusHits,add(counts.filter((_,i)=>!(i%2))));
  assert.equal(score.rate,tested?hits/tested:null);
  assert.equal(score.average,tested?totalMatches/tested:null);
  assert.equal(score.expectedRate,PRIZE_P);
  close(score.expected,tested*PRIZE_P);
  assert.equal(score.cost,cost);
  assert.equal(score.fixedPayout,fixed);
  assert.equal(score.payout,counts[0]?null:fixed);
  assert.equal(score.net,counts[0]?null:fixed-cost);
  assert.equal(score.roi,counts[0]||!tested?null:(fixed-cost)/cost);
}

test('Модель, анализ и проверка сохранённого билета используют единый тариф «Лови момент»',()=>{
  for (const dist of [zero(18),range(18),[0,...range(17)]]) checkModel(model(dist),dist);
  for(const row of cases) {
    const dist=zero(18); dist[row.id-1]=1;
    checkModel(model(dist),dist);
    checkModel(analyze([row],{ticket}).saved.score,dist);
  }
  checkModel(analyze(cases,{ticket}).saved.score,Array(18).fill(1));
  const result=backtest(cases,{window:1,ticket});
  checkModel(result.saved,[0,...Array(17).fill(1)]);
  assert.notEqual(result.saved.cost,historical(cases.slice(1),ticket).cost);
  assert.notEqual(result.saved.payout,historical(cases.slice(1),ticket).won);
});

test('Архив №1–217, фактические частоты и совпадения, горизонт без предположения о «долге»',()=>{
  const horizon=3;
  const stats=analyze(snapshot,{ticket,horizon});
  assert.deepEqual([stats.count,stats.firstId,stats.lastId,stats.transitions,stats.gaps,stats.missing],[217,1,217,216,0,0]);
  const check=(e,rows,fn)=>{
    const seen=rows.filter(fn).map(row=>row.id);
    const gaps=seen.slice(1).map((id,i)=>id-seen[i]-1);
    assert.equal(e.observations,rows.length);
    assert.equal(e.hits,seen.length);
    assert.equal(e.lastId,seen.at(-1)??null);
    assert.equal(e.frequency,seen.length/rows.length);
    assert.equal(e.current,seen.length?217-seen.at(-1):rows.length);
    assert.equal(e.currentCensored,!seen.length);
    assert.equal(e.closed,gaps.length);
    assert.equal(e.record,gaps.length?Math.max(...gaps):null);
    assert.equal(e.average,gaps.length?add(gaps)/gaps.length:null);
    close(e.chance,1-(1-e.ways/503880)**horizon);
  };
  for (const e of stats.numbers) check(e,snapshot,row=>row.numbers.includes(e.value));
  for (const e of stats.bonuses) check(e,snapshot,row=>row.bonus===e.value);
  for (const e of stats.sums) check(e,snapshot,row=>add(row.numbers)===e.value);
  for (const e of stats.odd) check(e,snapshot,row=>row.numbers.filter(n=>n%2).length===e.value);
  check(stats.parity.even,snapshot,row=>add(row.numbers)%2===0);
  check(stats.parity.odd,snapshot,row=>add(row.numbers)%2===1);
  check(stats.parity.equal,snapshot,row=>row.numbers.filter(n=>n%2).length===4);
  for(const e of stats.repeats) check(e,snapshot.slice(1),row=>common(row.numbers,snapshot[row.id-2].numbers)===e.value);
  for(const e of stats.bonusRepeats) check(e,snapshot.slice(1),row=>Number(row.bonus===snapshot[row.id-2].bonus)===e.value);
  for(const e of stats.saved.distribution) check(e,snapshot,row=>index(ticket,row)===e.value);
  check(stats.saved.prize,snapshot,row=>index(ticket,row)<9);
  check(stats.saved.jackpot,snapshot,row=>index(ticket,row)===0);
});

test('Через пропуск не образуются соседние пары и закрытые паузы',()=>{
  const rows=[{...cases[0],id:5},{...cases[17],id:6},{...cases[0],id:7},{...cases[17],id:11}];
  const a=analyze(rows,{horizon:1,ticket});
  assert.deepEqual([a.gaps,a.missing,a.transitions],[1,3,2]);
  assert.equal(a.repeats[0].hits,2);
  assert.equal(a.bonusRepeats[0].hits,2);
  for (const e of [...a.repeats,...a.bonusRepeats]) {
    assert.equal(e.current,null); assert.equal(e.currentCensored,false);
  }
  for(const e of [a.numbers[0],a.bonuses[0],a.saved.jackpot]) {
    assert.deepEqual([e.closed,e.current,e.record,e.currentCensored],[1,1,1,true]);
    assert.equal(e.chance,e.p);
  }
  assert.equal(a.bonuses[1].closed,0);
  const pred=forecast(rows,2);
  assert.deepEqual([pred.available,pred.ready,pred.frequent,pred.rare,pred.overdue],[1,false,null,null,null]);
  assert.equal(pred.pauses[0],1);
  assert.equal(pred.bonusPauses[0],1);
});

// Эталон каждый раз начинает с пустой истории и использует ровно предшествующее окно.
function independent(history,method) {
  function choose(n,take,contains) {
    const score = v => {
      const appearances=history.map((d,i)=>contains(d,v)?i:-1).filter(i=>i>=0);
      if (method==='overdue') return appearances.at(-1)??-1;
      return appearances.length*(method==='frequent'?-1:1);
    };
    return range(n).map(v=>({v,score:score(v)})).sort((a,b)=>a.score-b.score||a.v-b.v)
      .slice(0,take).map(v=>v.v).sort(asc);
  }
  return {numbers:choose(20,8,(row,v)=>row.numbers.includes(v)),bonus:choose(4,1,(row,v)=>row.bonus===v)[0]};
}

function compare(draws,window,limit) {
  const valid=[];
  for(let i=window;i<draws.length;i++) {
    if(draws.slice(i-window,i).every((row,j)=>row.id===draws[i].id-window+j)) valid.push(i);
  }
  const targets=limit?valid.slice(-limit):valid;
  const report=backtest(draws,{window,limit,ticket});
  assert.deepEqual([report.eligible,report.tested,report.firstId,report.lastId],
    [valid.length,targets.length,draws[targets[0]]?.id??null,draws[targets.at(-1)]?.id??null]);
  const hist=Object.fromEntries([...methods,'saved'].map(m=>[m,zero(18)]));
  for(const i of targets) {
    const before=draws.slice(i-window,i);
    const predicted=forecast(draws.slice(0,i),window);
    assert.equal(predicted.ready,true);
    const single=backtest(draws.slice(i-window,i+1),{window,limit:0});
    assert.equal(single.tested,1);
    for(const m of methods) {
      const ref=independent(before,m);
      assert.deepEqual(predicted[m],ref,'Прогноз '+m+' к №'+draws[i].id);
      const k=index(ref,draws[i]);
      assert.equal(single[m].distribution[k],1,'Проверка '+m+' на №'+draws[i].id);
      hist[m][k]++;
    }
    hist.saved[index(ticket,draws[i])]++;
  }
  for(const m of Object.keys(hist)) checkModel(report[m],hist[m]);
  return report;
}

test('Без подглядывания. Три метода на каждом из 167 тиражей от №51 до №217',()=>{
  const r=compare(snapshot,50,0);
  assert.deepEqual([r.tested,r.firstId,r.lastId],[167,51,217]);
  assert.deepEqual(methods.map(m=>[r[m].hits,r[m].cost,r[m].payout,r[m].net]),
    [[29,1169,516,-653],[35,1169,595,-574],[37,1169,582,-587]]);
  const next=forecast(snapshot);
  for (const m of methods) assert.deepEqual(next[m],independent(snapshot.slice(-50),m));
  assert.deepEqual(next.frequent,{numbers:[1,2,3,5,7,8,10,11],bonus:4});
  assert.deepEqual(next.rare,{numbers:[4,6,12,13,14,15,17,18],bonus:2});
  assert.deepEqual(next.overdue,{numbers:[2,3,6,8,12,13,15,20],bonus:4});
});

test('Лимит, пропуски, недостаток истории, одинаковые частоты и паузы',()=>{
  const sparse=snapshot.filter(row=>![7,8,11,90,116,117,118,204].includes(row.id));
  compare(sparse,4,0);
  compare(sparse,10,21);
  compare(sparse,50,4);
  compare(snapshot,217,0);
  compare([],1,0);
  const a=forecast([cases[0],{...cases[17],id:2}],1);
  assert.deepEqual(a.frequent,{numbers:[9,10,11,12,13,14,15,16],bonus:2});
  assert.deepEqual(a.rare,ticket);
  assert.deepEqual(a.overdue,ticket);
  assert.deepEqual(a.bonusCounts,[0,1,0,0]);
  assert.equal(a.pauses[19],2);
  assert.equal(add(a.counts),8);
});

test('Невалидные поля, номера, распределения и параметры расчётов',()=>{
  for (const numbers of [[],[1,2,3,4,5,6,7,7],range(9),Array(8),null,
                        ...[0,21,2.5,'1',NaN,Infinity].map(v=>[...range(7),v])]) {
    assert.throws(()=>normalize({numbers,bonus:4}));
  }
  for (const bonus of [null,undefined,0,5,'1',NaN,1.3]) assert.throws(()=>matches(ticket,{...ticket,bonus}));
  for (const rows of [[cases[0],cases[0]],[cases[1],cases[0]],[{...ticket,id:0}],
                      [{...ticket,id:2.5}],[{...ticket,id:Number.MAX_SAFE_INTEGER+1}],[null]]) {
    assert.throws(()=>analyze(rows));
    assert.throws(()=>historical(rows,ticket));
    assert.throws(()=>backtest(rows));
    assert.throws(()=>forecast(rows,1));
  }
  for(const n of [null,'1',1.5,NaN,Infinity,-1,Number.MAX_SAFE_INTEGER+1]) {
    assert.throws(()=>model([n,...zero(17)]));
    assert.throws(()=>backtest([],{limit:n}));
  }
  for(const n of [0,null,'2',-1,NaN,0.5]) {
    assert.throws(()=>analyze([],{horizon:n}));
    assert.throws(()=>forecast([],n));
    assert.throws(()=>backtest([],{window:n}));
  }
  for(const bad of [null,[],zero(17),zero(19),Array(18),[Number.MAX_SAFE_INTEGER,...zero(17)]])
    assert.throws(()=>model(bad));
});
