import {mountTicket} from './stoloto-ticket-ui.mjs';
import {game,SAMPLE_ID,compareTickets} from './stolotozabava-math.mjs';
import {money,n,percent,choice,metrics,countText} from './stoloto-common.mjs';

let selected='inverse';
let context;
function compare(active,sets,draws,factor){
  context=[active,sets,draws,factor];
  const options=[['inverse','Обратный набор'],['copy','Копия моего набора'],
    ...sets.map(s=>[s.join('-'),s.join(' ')])];
  if(!options.some(([k])=>k===selected))selected='inverse';
  const other=selected==='inverse'?game.complement(active):selected==='copy'?active:selected.split('-').map(Number);
  const r=compareTickets(active,other,draws,factor);
  const note=r.overlap===0||r.overlap===12?
    'У этих двух наборов всегда одна призовая категория. Стоимость удваивается, шанс на приз остаётся прежним.':
    'Оба билета участвуют в одном тираже. Вероятности учитывают общие числа, а также приз за ноль совпадений.';
  return `<section class="panel pair" id="pair-summary" data-common="${r.overlap}">
    <div class="head"><h2>Два билета в одном тираже</h2><span class="tag">Общих чисел · ${r.overlap}</span></div>
    <div class="row"><label class="inline">Второй билет <select id="pair-ticket">${choice(options,selected)}</select></label>
    <span class="muted">${countText(draws)} · ×${factor} · два билета на тираж</span></div>
    <div class="pair-rows">${[active,other].map((s,i)=>`<div><small>${i?'Второй':'Мой набор'}</small><div class="picks">${s.map(x=>`<b class="${active.includes(x)&&other.includes(x)?'match':''}">${x}</b>`).join('')}</div></div>`).join('')}</div>
    ${metrics([['Бюджет пары',money(r.cost)],['Приз у любого',percent(r.either)],['Приз у обоих в одном тираже',percent(r.both)],['Суперприз у любого','1 из '+n(Math.round(1/r.jackpot))]])}
    <p class="note">${note} Показан шанс хотя бы одного такого события за выбранную серию. Длина серии и множитель заданы выше. Базовая цена модели — ${money(game.PRICE)}. Отдельно можно выбрать второй билет из сохранённых наборов.</p>
  </section>`;
}
document.addEventListener('change',e=>{
  if(e.target.id!=='pair-ticket'||!context)return;
  selected=e.target.value;
  document.getElementById('pair-summary').outerHTML=compare(...context);
  document.getElementById('pair-ticket').focus({preventScroll:true});
});
mountTicket({variant:'zabava',gameTitle:'Забава от Русского лото',code:'zabavaloto',
  sampleId:SAMPLE_ID,compare},game);
