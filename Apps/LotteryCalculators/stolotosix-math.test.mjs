import test from 'node:test';
import assert from 'node:assert/strict';
import { TOTAL, HIT_WAYS, SUM_WAYS, PRICE, PAYOUTS, PRIZE_P, JACKPOT_P, TWO_PLUS_P,
  normalize, matches, analyze, historical, drawPayout, isPrize, prizeThreshold,
  model, forecast, backtest, systemTicket } from './stolotosix-math.mjs';

const sum=a=>a.reduce((x,y)=>x+y,0);
const ticket=[1,2,3,4,5,6];
const sequence=(n,start=1)=>Array.from({length:n},(_,i)=>i+start);

// 300 тиражей № 19469…19768, https://www.lotonews.ru/draws/archive/6x45.
// Словарь архивных строк в формате [цена, 6, 5, 4, 3, иногда 2 совпадения].
const rates=[
  [70,0,0,4071,808,204],
  [70,0,140000,3677,608,99],
  [70,0,0,4300,706,143],
  [70,0,140000,3833,655,127],
  [70,0,0,5318,837,220],
  [70,0,0,4553,820,215],
  [70,0,140000,3870,637,113],
  [70,0,0,3885,668,125],
  [70,0,140000,5722,956,243],
  [70,0,140000,4750,887,247],
  [70,0,140000,3770,641,118],
  [70,0,140000,5038,793,199],
  [70,0,0,3839,634,107],
  [70,0,140000,4269,726,159],
  [70,0,140000,4013,682,133],
  [70,0,0,5500,893,241],
  [70,0,0,5318,881,242],
  [70,0,0,4000,658,122],
  [70,0,140000,3767,665,134],
  [70,0,0,4500,832,233],
  [70,0,0,4750,851,229],
  [70,0,0,3917,642,118],
  [70,0,0,4750,814,202],
  [70,0,0,3955,648,113],
  [70,0,0,4750,707,148],
  [70,0,0,4214,711,140],
  [70,0,0,4333,900,233],
  [70,0,0,5722,881,246],
  [70,0,140000,4145,668,133],
  [70,0,0,3857,662,135],
  [70,0,0,4750,877,266],
  [70,0,0,4333,912,258],
  [70,0,140000,4088,666,124],
  [70,0,0,4333,757,192],
  [70,0,0,3828,650,115],
  [70,0,140000,4071,689,143],
  [70,0,140000,3900,648,125],
  [70,0,0,4500,846,236],
  [70,0,0,4106,747,197],
  [70,0,140000,3828,664,126],
  [70,0,140000,3892,672,127],
  [70,0,0,4333,859,234],
  [70,0,140000,4145,836,245],
  [70,0,0,3926,645,119],
  [70,0,0,3500,560,70],
  [70,0,140000,3500,560,70],
  [70,64152025,140000,3500,560,70],
  [70,0,0,0,560,70],
  [70,0,0,2800,1400],
  [70,0,100000,2800,1400],
];
// Шесть двузначных номеров в порядке выпадения и индекс строки выплат.
const sample=`
24033629301400 07012225212601 18423343320102 42153622082603 45262105370704 12130507033005 24030825210706 31254418102807
22140641131508 45093137132409 02231422124310 31172404423211 15273602260112 44273735240113 25372317403314 16311923342615
11400826364416 39242341052217 11250529183318 13034228244519 35294512081020 09153713012221 34162636124322 31450932373623
11100834263924 03374201104425 20163806331126 38170224204527 17380535291028 42031505082529 09350103152530 06334438201031
19204044174232 23111619301033 36103338164034 28370439251335 17100730062736 41283021351937 03302637281838 29241742193639
19200943351040 06224513033841 38080922241842 09352526082043 45111221150544 40211938100345 43060944201145 23021028350444
10204013302145 45103308414244 17441504091644 18011235094444 05431839250345 15232713122444 11041336284244 42380229082444
14082219184245 34431445242544 05163843121344 36050630381244 40213411081944 38084312451944 44032405112845 10312609413644
43350508271744 38194243050245 15342328194044 23070535210144 15060102172145 06224523051545 25310817390644 08022630011145
24171533280745 40250527212845 08191214061644 07040941440144 29373407191744 15143042341044 32082127340445 01322536290245
14264144342844 41021301434244 31381710333944 07362013271945 07381132011844 41372123022744 31051908402545 35150713290345
43171224133644 02101419304345 11291030284044 02281144401844 15320144421844 14260124352545 43342139320946 07161502103844
33323545052344 11173021393344 29420344373844 14023304361045 17144308291244 42123040283845 45321133363844 36254407241144
23273925142944 03373910260444 30172304184244 10050102122544 27192024313044 44092512432144 22251635411344 36023132374044
21052744180644 40350305082144 42312636240744 24123518221144 27332120410144 04072408131944 27241934170144 20040535330244
10063028082344 41231305224444 33181505201444 06361720191844 37324317132144 32083718262544 20224206412544 04182326190245
33230944273844 26401625013144 33354530260544 28263240183345 02091923244344 45381816243544 23361722020544 30320619021244
23172526101344 44242810312344 35084219454445 09451211153144 42040908252447 42381422264444 10042401194144 15203040330344
05103911272245 26113905281444 35280821220244 40133142254344 36160126281944 02381131323044 16190517434544 40012426251844
26383332434044 04282737322544 11303503123944 29111935074244 06153530144244 19082502263844 04051226243144 45372234102744
16011018082944 33211434353644 09241312203744 07151201250245 25103342384544 04271118263044 38341908180144 41442212140744
14262409313544 09372823330344 28182332412944 44240612452045 40233941311344 41113727301844 15284511230844 40451533230144
06383017011345 10173106180444 38221809072144 16412709252044 38112403330444 14431739134544 18433821291244 32233536081444
41393338010344 14381721090844 20030926373544 40173436181344 05390938122344 07162332272945 28024106163045 28263610394145
01114042310444 26163610443944 09040541453244 16440908453244 06014137253544 28252335062144 15361903143244 33161836074544
40064513141244 08091737114045 23102645220144 01323804421147 23444124010544 41133335442044 19100312043944 25060201453644
45263002150744 29363205210644 22312902052844 02442715062644 29210536033744 25351021134344 11341218354344 16183143071744
09161720244044 02011722062844 33151807322944 36162627283444 09322908451244 09152931244144 31361608101144 05451441431044
06361422210544 42141136344347 02163118054444 11102425200744 07051902411145 14043617434045 44212337113845 41431921021844
09134105212444 25440934270844 34182911030944 29261813203644 44261802230744 39142003383444 33233132284044 29310917230445
07421743330144 08253118364044 17020638233444 17192232081544 31112744062145 35222737041745 40024134452544 17042901082344
16142206084244 25301727043244 32161119084444 25262920364344 42271504062244 11424130360944 35151137282744 09312719404344
02200712424044 25202944453247 01101833303744 24111633283945 43032015331944 08140122251744 35054303453144 04010309151744
40240826071344 15273601312644 37091323424444 06270826430344 40201227284144 33033407292844 13033628193344 04392037220344
11084528203545 03114402053044 43032225071545 28294231301944 13170235410944 30224235330948 11142613071648 06233531442748
20264432452948 34273820290848 29101244302048 15080330101348 03312224214048 37352129151248 04014518272648 04073312352748
02212533343548 17022441181648 43221736180948 30123415430448 20423040374549 08171006072749 05263211334049 13074003200148
19133906430249 31092941263948 26320118414448 21183729011348
`.trim().split(/\s+/).map((text,i)=>{
  const nums=text.match(/../g).map(Number);
  const [price,...payouts]=rates[nums.pop()];
  return {id:19469+i,numbers:nums,price,payouts};
});

test('Комбинаторика 6 из 45, нечётные числа, цепочки и суммы',()=>{
  assert.equal(TOTAL,8145060);
  assert.deepEqual(HIT_WAYS,[3262623,3454542,1233765,182780,11115,234,1]);
  assert.equal(sum(HIT_WAYS),TOTAL);
  assert.equal(JACKPOT_P,1/TOTAL);
  assert.equal(PRIZE_P,194130/TOTAL);
  assert.equal(TWO_PLUS_P,1427895/TOTAL);
  assert.equal(SUM_WAYS.length,235);
  assert.equal(sum(SUM_WAYS),TOTAL);
  assert.deepEqual(SUM_WAYS,[...SUM_WAYS].reverse());
  assert.deepEqual(SUM_WAYS.slice(0,6),[1,1,2,3,5,7]);
  const a=analyze([]);
  assert.equal(a.numbers[44].p,6/45);
  assert.equal(sum(a.odd.map(o=>o.ways)),TOTAL);
  assert.equal(sum(a.adjacent.map(o=>o.ways)),TOTAL);
  assert.equal(a.adjacent.at(-1).ways,40);
  assert.equal(a.odd[0].ways,74613);
  assert.equal(a.odd[6].ways,100947);
  assert.equal(a.parity.even.ways+a.parity.odd.ways,TOTAL);
  assert.equal(a.parity.even.ways,sum(a.sums.filter(e=>e.value%2===0).map(e=>e.ways)));
  assert.equal(a.numbers[0].current,null);
});

test('Развёрнутая ставка учитывает пересечение линий и предел 21 число',()=>{
  assert.deepEqual(systemTicket(6),{lines:1,cost:70,prize:PRIZE_P,jackpot:JACKPOT_P});
  assert.equal(systemTicket(6,2).prize,TWO_PLUS_P);
  const a=systemTicket(7);
  assert.equal(a.lines,7);assert.equal(a.cost,490);
  assert.equal(a.jackpot,7/TOTAL);
  const full=systemTicket(21,2);
  assert.equal(full.lines,54264);assert.equal(full.cost,3798480);
  assert.equal(full.jackpot,54264/TOTAL);
  // Независимая рекурсия по 45 номерам с запоминанием состояний.
  function count(m,min) {
    const cache=new Map();
    function visit(n,k,common){
      if(!k)return Number(common>=min);
      if(46-n<k)return 0;
      const key=[n,k,common].join('.');
      if(!cache.has(key))cache.set(key,visit(n+1,k-1,common+Number(n<=m))+visit(n+1,k,common));
      return cache.get(key);
    }
    return visit(1,6,0);
  }
  for(const m of [6,7,10,16,21])for(const min of [2,3]){
    assert.equal(systemTicket(m,min).prize,count(m,min)/TOTAL);
  }
  for(const m of [5,6.1,22,45,NaN])assert.throws(()=>systemTicket(m),RangeError);
  assert.throws(()=>systemTicket(7,4),RangeError);
  assert.throws(()=>systemTicket(8,3,0),RangeError);
});

test('Все семь исходов, включая различие 1 и 33 и границу разрядов',()=>{
  const mixed=Object.freeze([45,32,1,33,44,2]);
  assert.deepEqual(normalize(mixed),[1,2,32,33,44,45]);
  assert.equal(matches(mixed,ticket),2);
  assert.equal(matches(mixed,[3,4,5,6,7,8]),0);
  assert.equal(PRICE,70);
  assert.deepEqual(PAYOUTS,[0,0,0,1400,2800,100000,null]);
  for(let k=0;k<=6;k++){
    const row={id:1,numbers:ticket.slice(0,k).concat(sequence(6-k,7)),price:70,payouts:[0,100000,2800,1400]};
    const a=analyze([row],{numbers:ticket}).saved;
    assert.equal(matches(row.numbers,ticket),k);
    assert.equal(a.distribution[k].hits,1);
    assert.equal(a.score.payout,PAYOUTS[k]);
    assert.equal(a.score.net,k===6?null:PAYOUTS[k]-70);
    assert.equal(a.score.average,k);
    assert.equal(a.score.hits,Number(k>=3));
    assert.equal(drawPayout(k,row),PAYOUTS[k]);
  }
  const m=model([1,1,1,1,1,1,1]);
  assert.deepEqual([m.tested,m.cost,m.hits,m.fixedPayout,m.jackpots,m.payout,m.net,m.roi],[7,490,4,104200,1,null,null,null]);
});

test('Выплата за двойку зависит от тиража. Неизвестную категорию не считаем проигрышем',()=>{
  const old=sample[19745-19469],recent=sample[19746-19469];
  assert.deepEqual([prizeThreshold(old),prizeThreshold(recent)],[2,3]);
  assert.deepEqual([drawPayout(2,old),drawPayout(2,recent)],[70,0]);
  assert.deepEqual([drawPayout(3,old),drawPayout(3,recent)],[560,1400]);
  const both=[35,9,1,3,4,5];
  assert.deepEqual(historical([old,recent],both),{cost:140,knownCost:140,won:70,knownWon:70,
    net:-70,hits:1,jackpots:0,missingPrices:0,missingPayouts:0,unknownCategories:0});
  const unknown={...recent,price:null,payouts:null};
  assert.equal(isPrize(2,unknown),null);
  assert.equal(isPrize(3,unknown),true);
  assert.equal(drawPayout(1,unknown),0);
  assert.deepEqual(historical([old,unknown],both),{cost:null,knownCost:70,won:null,knownWon:70,
    net:null,hits:1,jackpots:0,missingPrices:1,missingPayouts:1,unknownCategories:1});
  assert.equal(historical([old],old.numbers).won,null);
  assert.equal(historical([{...old,payouts:[10000000,0,3500,560,70]}],old.numbers).won,10000000);
  assert.equal(drawPayout(5,sample[19765-19469]),100000);
  assert.equal(drawPayout(5,sample[19743-19469]),140000);
});

test('Независимые результаты по 300 тиражам №19469…19768 и трём методам',()=>{
  assert.equal(sample.length,300);
  assert.equal(sum(sample.map(r=>r.id%1000*sum(r.numbers.map(x=>x**3)))),25848035035);
  const stats=analyze(sample,{numbers:ticket,horizon:5});
  assert.deepEqual([stats.firstId,stats.lastId,stats.transitions,stats.missing],[19469,19768,299,0]);
  assert.deepEqual(stats.numbers.map(e=>e.hits),[47,44,39,35,44,37,37,50,44,44,47,37,40,33,39,31,47,46,42,37,38,35,41,43,47,50,39,39,38,38,38,36,41,28,44,44,34,39,25,40,38,40,41,43,41]);
  assert.deepEqual(stats.odd.map(e=>e.hits),[3,23,71,94,65,40,4]);
  assert.deepEqual(stats.repeats.map(e=>e.hits),[117,119,55,8,0,0,0]);
  assert.deepEqual(stats.adjacent.map(e=>e.hits),[143,120,32,5,0,0]);
  assert.equal(stats.sums[138-21].hits,4);
  assert.deepEqual(stats.saved.score.distribution,[122,117,54,7,0,0,0]);
  assert.ok(Math.abs(stats.saved.prize.chance-(1-(1-PRIZE_P)**5))<1e-12);
  assert.deepEqual(historical(sample,ticket),{cost:21000,knownCost:21000,won:8167,knownWon:8167,
    net:-12833,hits:58,jackpots:0,missingPrices:0,missingPayouts:0,unknownCategories:0});
  const f=forecast(sample);
  assert.deepEqual(f.frequent,[3,13,20,26,27,29]);
  assert.deepEqual(f.rare,[5,10,14,16,23,38]);
  assert.deepEqual(f.overdue,[14,23,25,28,35,38]);
  const b=backtest(sample,{numbers:ticket});
  assert.deepEqual([b.firstId,b.lastId,b.tested,b.eligible],[19519,19768,250,250]);
  for(const [name,distribution,payout,hits,won] of [
    ['frequent',[98,115,31,6,0,0,0],8400,34,6160],
    ['rare',[99,116,32,3,0,0,0],4200,32,3710],
    ['overdue',[103,108,34,5,0,0,0],7000,35,6580],
    ['saved',[102,94,47,7,0,0,0],9800,51,7000],
  ]){
    const sc=b[name];
    assert.deepEqual(sc.distribution,distribution);
    assert.deepEqual([sc.cost,sc.payout,sc.net],[17500,payout,payout-17500]);
    assert.deepEqual([sc.historical.hits,sc.historical.won,sc.historical.net],[hits,won,won-17500]);
  }
});

test('Нет утечки целевого тиража, перехода через пропуски и подмены коротких окон',()=>{
  const d=sample.map((row,i)=>({...row,id:row.id+9*Math.floor(i/75)}));
  const stats=analyze(d);
  assert.deepEqual([stats.gaps,stats.missing,stats.transitions],[3,27,296]);
  for(const window of [1,2,8,50,74,75]){
    const goals=[];
    for(let i=window;i<d.length;i++){
      if(d[i].id!==d[i-window].id+window)continue;
      goals.push({f:forecast(d.slice(i-window,i),window),draw:d[i]});
    }
    for(const limit of [0,1,50,300]){
      const r=backtest(d,{window,limit});
      assert.equal(r.eligible,goals.length);
      assert.equal(r.saved,null);
      for(const method of ['frequent','rare','overdue']){
        const distribution=Array(7).fill(0);
        for(const {f,draw} of goals.slice(-limit))distribution[matches(f[method],draw.numbers)]++;
        assert.deepEqual(r[method].distribution,distribution);
      }
    }
  }
  assert.equal(forecast(d,76).ready,false);
});

test('Паузы на краях периода, после пропусков и при соседних повторах',()=>{
  const seq=[1,2,3,5,6,7,8].map(id=>({id,numbers:[1,3,5,6].includes(id)?ticket:sequence(6,7)}));
  const a=analyze(seq), one=a.numbers[0],none=a.numbers[44];
  assert.deepEqual([one.closed,one.record,one.average,one.current,one.currentCensored],[2,1,0.5,2,false]);
  assert.deepEqual([none.closed,none.record,none.average,none.current,none.currentCensored],[0,null,null,4,true]);
  assert.equal(a.repeats[6].hits,2);
  assert.equal(a.repeats[0].hits,3);
  assert.equal(a.adjacent[5].hits,7);
});

test('Проверка входных данных и точности денежных расчётов',()=>{
  for(const invalid of [[1,2,3,4,5],[1,1,2,3,4,5],[0,2,3,4,5,6],[1,2,3,4,5,46],[1,2,3,4,5,6.5]])assert.throws(()=>normalize(invalid));
  assert.throws(()=>analyze([sample[0],sample[0]]),RangeError);
  assert.throws(()=>analyze(sample,{horizon:0}),RangeError);
  assert.throws(()=>backtest(sample,{window:0}),RangeError);
  assert.throws(()=>model(Array(7).fill(-1)),RangeError);
  assert.throws(()=>model([0,0,0,0,0,Number.MAX_SAFE_INTEGER,0]),RangeError);
  assert.equal(backtest([]).frequent.rate,null);
});
