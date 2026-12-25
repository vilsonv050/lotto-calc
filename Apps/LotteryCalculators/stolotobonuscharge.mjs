// Денежные суммы не используются. Все величины журнала выражены в сотых долях бонуса.
import { bonusPercent, units, validBonusLog } from './stoloto-bonus-log.mjs';

const windows=[5,10,20,50,100,0];
export const parseCount=v=>typeof v==='string'&&/^\d+$/.test(v.trim())&&Number(v)<=1000?Number(v):null;
const normal=v=>Number.isSafeInteger(v)&&v>=0&&v<=999999999;

// Журнал хранит сначала последние записи. Награды за коллекции не относятся к партиям.
export function series(log,limit=0){
  if(!validBonusLog(log)||!Number.isSafeInteger(limit)||limit<0)return null;
  const rows=[];
  for(const row of log){
    if(row.kind==='round')rows.push(row);
    if(limit&&rows.length===limit)break;
  }
  let cost=0,reward=0,paid=0,gain=0,loss=0,flat=0,emptyRun=0,longest=0;
  const path=[0];
  for(const item of rows.reverse()){
    cost+=item.cost;
    reward+=item.reward;
    if(item.reward>0){paid++;emptyRun=0;}
    else longest=Math.max(longest,++emptyRun);
    if(item.reward>item.cost)gain++;
    else if(item.reward<item.cost)loss++;
    else flat++;
    path.push(reward-cost);
  }
  const count=rows.length;
  return {count,cost,reward,net:reward-cost,paid,gain,loss,flat,path,emptyRun,longest,
    returnRate:cost>0?reward/cost:null,paidRate:count>0?paid/count:null};
}
export function scenario({count,fee,paid,prize}){
  if(!Number.isInteger(count)||count<1||count>1000||!normal(fee)||
    !Number.isInteger(paid)||paid<0||paid>count||!normal(prize)||(paid>0&&prize===0))return null;
  const cost=count*fee,reward=paid*prize;
  return {cost,reward,net:reward-cost,minimum:cost===0?0:prize?Math.ceil(cost/prize):null};
}
const format=(n,d=2)=>n.toLocaleString('ru-RU',{maximumFractionDigits:d});
const bonus=amount=>format(amount/100);
const sign=amount=>(amount>0?'+':'')+bonus(amount);
export function rate(value,total){
  if(value===null||total===0)return '—';
  if(total!==undefined)return bonusPercent(value,total,4,'%');
  // Older callers pass a ratio. Preserve its decimal digits before scaling.
  if(value>0&&value<.000001)return '<0,0001%';
  const [whole,fraction='']=String(value).split('.');
  return bonusPercent(BigInt(whole+fraction),10n**BigInt(fraction.length),4,'%');
}

function graph(path){
  const high=Math.max(...path),low=Math.min(...path),delta=high-low||1;
  const y=v=>high===low?70:12+116*(high-v)/delta;
  const pts=path.map((v,i)=>[6+i*468/(path.length-1),y(v)].map(x=>x.toFixed(2)).join(',')).join(' ');
  return `<div class="charge-graph">
    <div class="row"><small>Итог с начала серии</small><b>${sign(path.at(-1))}</b></div>
    <svg viewBox="0 0 480 140" role="img" aria-label="Накопленный итог по порядку партий, от ${bonus(low)} до ${bonus(high)} бонусов">
      <path d="M6 ${y(0)}H474" stroke="var(--muted)" stroke-dasharray="4 4"/>
      <polyline points="${pts}" stroke="var(--accent)" stroke-linecap="round" stroke-linejoin="round" stroke-width="3" fill="none"/>
      <circle cx="474" cy="${y(path.at(-1))}" r="4" fill="var(--accent)"/>
    </svg>
    <div class="row"><small>Начало · 0</small><small>Партий · ${path.length-1}</small></div>
    <small>Минимум ${sign(low)} · Максимум ${sign(high)}</small>
  </div>`;
}
export function mount(root,api){
  const draft=api.load()??{};
  const $=key=>root.querySelector('#charge-'+key);
  root.innerHTML=`<style>
    body[data-game=stolotobonuscharge]{--deep:#211834;--ribbon:#672244;--accent:#ffdd53}
    [data-theme=light] body[data-game=stolotobonuscharge]{--accent:#952453}
    .charge-head,.charge-graph .row,.charge-stat{justify-content:space-between}
    .charge-head h2{margin:0}
    .charge-head{margin-bottom:16px}
    .charge-head select{font:600 14px 'Segoe UI',sans-serif;padding-block:8px}
    .charge-head label{font-size:14px}
    .charge-stat{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;padding:9px 0;border-bottom:1px solid var(--line)}
    .charge-stat b{overflow-wrap:anywhere}
    .charge-stat:last-child{border-bottom:none}
    .charge-stack{display:grid;gap:16px;min-width:0}
    .charge-graph{padding:12px 16px;margin:15px 0;background:var(--bg);border-radius:13px}
    .charge-graph svg{width:100%;display:block}
    .charge-graph small{color:var(--muted);font-size:13px}
    .charge-summary{background:var(--soft);border-radius:12px;padding:14px;margin-bottom:10px}
    .charge-summary .metric{color:var(--accent);display:block;overflow-wrap:anywhere}
    .charge-fields{display:grid;gap:13px;grid-template-columns:repeat(2,minmax(0,1fr));margin-bottom:15px}
    .charge-fields label{display:flex;flex-direction:column;justify-content:end;gap:5px;font-size:14px;font-weight:600}
    .charge-fields input{width:100%;font-weight:400}
    .charge-empty{padding:16px 0}
    .charge-actions{margin-bottom:15px}
    @media(max-width:400px){.charge-fields{gap:8px}.charge-fields label{font-size:13px}}
  </style>
  <div class="grid">
    <article class="panel">
      <div class="row charge-head"><h2>История партий</h2>
        <label>Период <select id="charge-window">
          ${windows.map(v=>`<option value="${v}">${v?'Последние '+v:'Все партии'}</option>`).join('')}
        </select></label>
      </div>
      <div id="charge-facts"></div>
      <button id="charge-open" class="primary">Перейти в журнал</button>
    </article>
    <div class="charge-stack">
      <article class="panel">
        <h2>Сценарий серии</h2>
        <p class="sub">Сравните списания и начисления в бонусах. Задайте числа сами или посмотрите условный пример.</p>
        <div class="row charge-actions">
          <button id="charge-example">Пример</button>
          <button id="charge-clear">Очистить</button>
          <button id="charge-undo" disabled>Отменить</button>
        </div>
        <div class="charge-fields">
          <label>Всего партий<input id="charge-count" inputmode="numeric" placeholder="1–1 000"></label>
          <label>За одну партию<input id="charge-fee" inputmode="decimal" placeholder="Списание"></label>
          <label>Из них с начислением<input id="charge-paid" inputmode="numeric" placeholder="Количество"></label>
          <label>За каждую из них<input id="charge-prize" inputmode="decimal" placeholder="Начисление"></label>
        </div>
        <div id="charge-summary" role="status"></div>
      </article>
      <div class="notice">Условия «Заряда удачи» доступны в личном кабинете. Здесь нет данных о скрытых шансах. Сценарий не добавляется в историю партий.</div>
    </div>
  </div>`;
  const fieldNames=['count','fee','paid','prize'];
  const current=()=>fieldNames.map(key=>$(key).value);
  let previous=null;
  const put=data=>fieldNames.forEach((key,i)=>{$(key).value=Array.isArray(data)&&typeof data[i]==='string'?data[i]:'';});
  $('window').value=windows.includes(draft.limit)?draft.limit:20;
  put(draft.inputs);
  const line=(label,value)=>`<div class="charge-stat"><span>${label}</span><b>${value}</b></div>`;
  function renderFacts(){
    const stats=series(api.journal.read(),Number($('window').value));
    if(!stats){$('facts').innerHTML='<p class="warn">Журнал недоступен. Расчёт по истории партий приостановлен.</p>';return;}
    if(!stats.count){
      $('facts').innerHTML=`<div class="charge-summary"><span class="muted">Пока нет партий</span><strong class="metric">Начните с записи</strong></div>
        <p class="charge-empty">Внесите в журнал фактическое списание и начисление. Здесь появятся график баланса, доля партий с начислением и длина серий без награды.</p>
        <p class="sub">Награды за пазлы учитываются только в журнале.</p>`;
      return;
    }
    $('facts').innerHTML=`<div class="charge-summary">
      <span class="muted">Итог в бонусах · партий ${stats.count}</span>
      <b class="metric" id="charge-net">${sign(stats.net)}</b>
      <span>Списано ${bonus(stats.cost)} · Начислено ${bonus(stats.reward)}</span>
    </div>
    ${graph(stats.path)}
    ${line('С начислением',stats.paid+' из '+stats.count+' · '+rate(stats.paid,stats.count))}
    ${line('Начислено относительно списаний',rate(stats.reward,stats.cost))}
    ${line('В плюс / без изменения / в минус',[stats.gain,stats.flat,stats.loss].join(' / '))}
    ${line('Без начисления подряд в конце',stats.emptyRun)}
    ${line('Самая длинная серия без начислений',stats.longest)}
    <p class="sub" style="margin-top:14px">Только внесённые партии по порядку записи, без наград за пазлы. Доля начислений в истории не определяет шансы следующей партии.</p>`;
  }
  function renderScenario(){
    const [n,f,h,a]=current();
    const count=parseCount(n),fee=units(f),paid=parseCount(h),prize=paid===0&&a===''?0:units(a);
    const target=$('summary');
    const issues=[count===null||count<1,fee===null,paid===null||paid>count,prize===null||(paid>0&&prize===0)];
    fieldNames.forEach((key,i)=>$(key).setAttribute('aria-invalid',String(issues[i]&&!!$(key).value)));
    const input=scenario({count,fee,paid,prize});
    if(!input){
      target.innerHTML=current().every(v=>!v)?'<p class="sub">После ввода появятся затраты, начисления и итог серии.</p>':
        '<p class="warn">Укажите от 1 до 1 000 партий, число начислений от нуля до числа партий и суммы до сотых бонуса. За партию с начислением сумма должна быть больше нуля.</p>';
      return;
    }
    const {cost,reward,net,minimum}=input;
    const threshold=minimum===0?'Списаний нет.':prize===0?'Размер начисления не задан.':
      minimum>count?'При таком начислении даже за каждую партию расходы не покрываются.':
      'Число начислений для покрытия расходов — '+minimum+'.';
    target.innerHTML=`<div class="charge-summary"><span class="muted">Условный итог в бонусах</span>
      <b class="metric" id="charge-result">${sign(net)}</b></div>
      ${line('Списания',bonus(cost))}${line('Начисления',bonus(reward))}
      <p class="sub" style="margin:12px 0 0">${threshold}</p>`;
  }
  function sync(){
    api.save({limit:Number($('window').value),inputs:current()});
    $('undo').disabled=previous===null;
    renderScenario();
  }
  function replace(values){previous=current();put(values);sync();}
  $('example').onclick=()=>replace(['10','5','3','12']);
  $('clear').onclick=()=>replace([]);
  $('undo').onclick=()=>{if(previous){put(previous);previous=null;sync();}};
  $('window').onchange=()=>{sync();renderFacts();};
  for(const key of fieldNames)$(key).oninput=()=>{previous=null;sync();};
  $('open').onclick=()=>document.getElementById('tab-journal').click();
  document.getElementById('tab-analysis').addEventListener('click',renderFacts);
  window.addEventListener('storage',event=>{
    if(event.key===api.journal.key||event.key===api.journal.key+'.backup'||event.key===null)renderFacts();
  });
  renderFacts();
  renderScenario();
}
