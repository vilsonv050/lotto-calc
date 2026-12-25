import { bonusPercent } from './stoloto-bonus-log.mjs';

// Independent left/right steps. These are scenario parameters, not operator odds.
export function distribution(rows,p){
  if(!Number.isInteger(rows)||rows<1||rows>16||!Number.isFinite(p)||p<0||p>1)throw RangeError();
  let a=[1];
  for(let i=0;i<rows;i++){
    const next=Array(i+2).fill(0);
    for(let j=0;j<a.length;j++){next[j]+=a[j]*(1-p);next[j+1]+=a[j]*p;}
    a=next;
  }
  return a;
}
export function parseValue(text){
  return typeof text==='string'&&/^\d{1,6}([.,]\d{1,4})?$/.test(text.trim())?Number(text.trim().replace(',','.')):null;
}
export function evaluate(probs,multipliers,cost){
  if(probs.length!==multipliers.length||!Number.isFinite(cost)||cost<0||
    !multipliers.every(x=>Number.isFinite(x)&&x>=0))return null;
  let mean=0,above=0,below=0,mass=0,delta=0;
  for(const [i,m] of multipliers.entries()){
    mass+=probs[i];
    mean+=m*probs[i];
    delta+=(m-1)*probs[i];
    if(m>1)above+=probs[i];
    if(m<1)below+=probs[i];
  }
  if(!(mass>0))return null;
  return {mean:mean/mass,above:above/mass,below:below/mass,net:cost?cost*(delta/mass):0};
}
// Parsed inputs have at most four decimal places. Their scaled values
// fit in safe integers. Keep the weighted sums exact through final rounding.
const unit=10000n;
const scale=x=>BigInt(Math.round(x*Number(unit)));
function rounded4(total,denominator){
  const magnitude=total<0n?-total:total;
  const scaled=(2n*magnitude+denominator)/(2n*denominator);
  const fraction=String(scaled%unit).padStart(4,'0').replace(/0+$/,'');
  return (total<0n&&scaled?'-':'')+(scaled/unit).toLocaleString('ru-RU')+(fraction?','+fraction:'');
}

export function binOdds(rows,right){
  const p=scale(right),q=100n*unit-p;
  let weights=[1n];
  for(let step=0;step<rows;step++){
    const next=Array(step+2).fill(0n);
    weights.forEach((w,i)=>{next[i]+=w*q;next[i+1]+=w*p;});
    weights=next;
  }
  return {weights,mass:(100n*unit)**BigInt(rows)};
}

export function displayAmounts(rows,right,multipliers,cost,odds=binOdds(rows,right)){
  const {weights,mass}=odds;
  const sum=weights.reduce((t,w,i)=>t+w*scale(multipliers[i]),0n);
  const price=scale(cost);
  return {
    mean:rounded4(sum,mass),
    payout:rounded4(sum*price,mass*unit),
    net:rounded4((sum-mass*unit)*price,mass*unit)
  };
}

export function simulate(n,p,trials,random=Math.random){
  distribution(n,p);
  if(!Number.isInteger(trials)||trials<1||trials>100000)throw RangeError();
  const counts=Array(n+1).fill(0);
  for(let i=0;i<trials;i++){
    let k=0;
    for(let j=0;j<n;j++)if(random()<p)k++;
    counts[k]++;
  }
  return counts;
}
const fmt=(x,k=2)=>x.toLocaleString('ru-RU',{maximumFractionDigits:k,signDisplay:'negative'});
const percent=(n,d)=>bonusPercent(n,d,4,'%');
export function outcomeRates({weights,mass},multipliers){
  let above=0n,below=0n;
  for(const [i,w] of weights.entries()){
    if(multipliers[i]>1)above+=w;
    if(multipliers[i]<1)below+=w;
  }
  return {above:percent(above,mass),below:percent(below,mass)};
}

export function sampleDeviation({weights,mass},sample,trials){
  const size=BigInt(trials);
  let max=0n;
  for(const [i,w] of weights.entries()){
    const delta=BigInt(sample[i])*mass-w*size;
    if(delta>max)max=delta;
    if(-delta>max)max=-delta;
  }
  return bonusPercent(max,mass*size,3,' п. п.');
}
const trialCounts=[100,1000,10000,100000];

export function restoreDraft(draft){
  const saved=typeof draft==='object'&&draft?draft:{};
  const validText=(v,fallback)=>typeof v==='string'?v:fallback;
  const rates={};
  for(let n=1;n<=16;n++)rates[n]=Array.from({length:n+1},(_,i)=>validText(saved.rates?.[n]?.[i],''));
  return {
    rows:Number.isInteger(saved.rows)&&saved.rows>=1&&saved.rows<=16?saved.rows:8,
    right:validText(saved.right,'50'),cost:validText(saved.cost,''),rates,
    trials:trialCounts.includes(saved.trials)?saved.trials:1000
  };
}

export function mount(root,api){
  root.innerHTML=`<style>
  .pl-graph{height:198px;display:flex;gap:4px;margin:18px 0;align-items:stretch;background:repeating-linear-gradient(to top,transparent 0 42px,var(--line) 43px,transparent 44px)}
  .pl-bar{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:end;gap:5px;min-width:0;font-size:12px;color:var(--muted)}
  .pl-bar>div{height:165px;width:100%;display:flex;align-items:end;justify-content:center;gap:2px}
  .pl-bar i{width:70%;background:var(--accent);border-radius:6px 6px 2px 2px}
  .pl-bar .pl-random{background:var(--good)}
  .pl-legend{display:flex;gap:17px;flex-wrap:wrap;font-weight:600;font-size:13px}
  .pl-legend span:before{content:'';display:inline-block;width:10px;height:10px;border-radius:50%;background:var(--accent);margin-right:6px}
  .pl-legend span+span:before{background:var(--good)}
  .pl-results{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums;font-size:14px}
  .pl-results td,.pl-results th{padding:7px 3px;text-align:right;border-bottom:1px solid var(--line)}
  .pl-results th{color:var(--muted);font-weight:600}
  .pl-results td:first-child,.pl-results th:first-child{text-align:left}
  .pl-results input{width:90px;padding:7px;text-align:right}
  .pl-config label{display:grid;gap:5px;flex:1 1 120px;font-size:14px}
  .pl-config{margin:14px 0}
  .pl-space{display:grid;gap:16px;min-width:0}
  .pl-side strong{color:var(--accent);display:block;margin:6px 0}
  @media(max-width:560px){.pl-results{font-size:12px}.pl-results input{width:63px;font-size:12px;padding:7px 3px}.pl-graph{gap:2px}.pl-bar{font-size:10px}.pl-bar>div{gap:1px}}
  </style>
  <div class="grid">
    <article class="panel">
      <h2>Распределение по ячейкам</h2>
      <p class="sub">Задайте параметры модели. Номера ячеек идут слева направо. По высоте столбцов можно сравнить шансы попадания.</p>
      <div class="row pl-config">
        <label>Рядов<select id="pl-rows">${Array.from({length:16},(_,i)=>'<option>'+(i+1)+'</option>').join('')}</select></label>
        <label>Вправо, %<input id="pl-right" type="text" inputmode="decimal"></label>
        <label>Бонусов за попытку<input id="pl-cost" type="text" inputmode="decimal" placeholder="Необязательно"></label>
      </div>
      <div class="pl-legend"><span>Теория</span><span id="pl-legend" hidden>Моделирование</span></div>
      <div class="pl-graph" id="pl-graph" aria-hidden="true"></div>
      <p class="sub">Коэффициенты можно перенести с поля. Для расчёта среднего начисления заполните весь столбец ×.</p>
      <table class="pl-results"><thead><tr><th>№</th><th>Шанс</th><th>Попаданий</th><th>×</th></tr></thead><tbody id="pl-bins"></tbody></table>
    </article>
    <aside class="pl-space">
      <div class="panel pl-side">
        <h2>Расчёт модели</h2>
        <div id="pl-summary" role="status"></div>
      </div>
      <div class="panel">
        <h2>Моделирование серии</h2>
        <p class="sub">Сравните частоты в случайной серии с расчётом. Серия не влияет на журнал и не предсказывает следующий результат.</p>
        <div class="row pl-config">
        <label>Попыток<select id="pl-trials">${trialCounts.map(x=>'<option>'+x+'</option>').join('')}</select></label>
        <button class="primary" id="pl-run" style="align-self:end">Рассчитать серию</button></div>
        <p id="pl-sample" class="muted" role="status"></p>
      </div>
      <div class="notice">Каждый шаг независим. Стартовые 8 рядов и 50% вправо — пример. Фактические шансы «Столото» неизвестны.</div>
    </aside>
  </div>`;
  const $=id=>root.querySelector('#pl-'+id);
  const saved=restoreDraft(api.load());
  const rates=saved.rates;
  for(const field of ['rows','right','cost','trials'])$(field).value=saved[field];
  let sample=null;
  const n=()=>Number($('rows').value);
  function table(){
    $('bins').innerHTML=rates[n()].map((_,i)=>`<tr><td>${i+1}</td><td>—</td><td>—</td><td><input aria-label="Коэффициент ячейки ${i+1}" inputmode="decimal" data-bin="${i}" placeholder="—"></td></tr>`).join('');
    root.querySelectorAll('[data-bin]').forEach((el,i)=>{el.value=rates[n()][i];});
  }
  function render(){
    const pr=parseValue($('right').value),cost=parseValue($('cost').value);
    const valid=pr!==null&&pr<=100;
    $('right').setAttribute('aria-invalid',String(!valid));
    $('cost').setAttribute('aria-invalid',String(cost===null&&!!$('cost').value));
    $('run').disabled=!valid;
    const odds=valid?binOdds(n(),pr):null;
    const probs=valid?distribution(n(),pr/100):[];
    const peak=Math.max(0,...probs);
    const mult=rates[n()].map(parseValue);
    const ev=evaluate(probs,mult,cost??0);
    const trials=Number($('trials').value);
    const max=Math.max(peak,...(sample||[]).map(x=>x/trials));
    Array.from($('bins').rows).forEach((tr,i)=>{
      tr.cells[1].textContent=valid?percent(odds.weights[i],odds.mass):'—';
      tr.cells[2].textContent=sample?fmt(sample[i])+' · '+percent(sample[i],trials):'—';
      tr.querySelector('input').setAttribute('aria-invalid',String(mult[i]===null&&!!rates[n()][i]));
    });
    $('legend').hidden=!sample;
    $('graph').innerHTML=probs.map((v,i)=>`<div class="pl-bar"><div><i style="height:${100*v/max}%"></i>${sample?`<i class="pl-random" style="height:${100*sample[i]/trials/max}%"></i>`:''}</div>${i+1}</div>`).join('');
    $('sample').textContent=sample?`В серии ${fmt(trials)} попыток. Максимальное отклонение от теории — ${sampleDeviation(odds,sample,trials)}`:'';
    if(!valid){$('summary').innerHTML='<p class="warn">Вероятность шага вправо должна быть от 0 до 100%.</p>';return;}
    const largest=odds.weights.reduce((a,b)=>a>b?a:b);
    const winners=odds.weights.flatMap((w,i)=>w===largest?[i+1]:[]);
    let text=`<span class="muted">Наибольшая вероятность</span><strong class="metric">${percent(largest,odds.mass)}</strong>
      <p>${winners.length>1?'У каждой из ячеек':'Ячейка'} № ${winners.join(' и ')}</p>`;
    if(ev){
      const ratesText=outcomeRates(odds,mult);
      const shown=displayAmounts(n(),pr,mult,cost??0,odds);
      text+=`<p>Средний множитель <b>×${shown.mean}</b></p>
      <p>Выше ×1 · ${ratesText.above}<br>Ниже ×1 · ${ratesText.below}</p>`;
      if(cost!==null&&cost>0)text+=`<p>Среднее начисление за попытку <b>${shown.payout}</b> бонусов<br>С учётом списания <b id="pl-net">${shown.net}</b></p>`;
    }else text+='<p class="sub">Пустые коэффициенты не считаются нулевыми.</p>';
    if(root.querySelector('[aria-invalid=true]'))text+='<p class="warn">Проверьте выделенные значения. Допустимы числа от 0 до 999 999,9999.</p>';
    $('summary').innerHTML=text;
  }
  root.addEventListener('input',e=>{
    const el=e.target;
    if(el===$('rows'))table();
    if(el===$('rows')||el===$('right')||el===$('trials'))sample=null;
    if(el.hasAttribute('data-bin'))rates[n()][Number(el.dataset.bin)]=el.value;
    api.save({rows:n(),right:$('right').value,cost:$('cost').value,rates,trials:Number($('trials').value)});
    render();
  });
  $('run').onclick=()=>{
    sample=simulate(n(),parseValue($('right').value)/100,Number($('trials').value));
    render();
  };
  table();render();
}
