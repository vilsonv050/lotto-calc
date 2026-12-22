import {localStore,openProtected} from './stoloto-common.mjs';
import {bindEntry,showJournalWarning} from './stoloto-bonus-log.mjs';

// «Новогодняя деревня», сезон 2026–2027. Игровые монеты учитываются отдельно от бонусов.
const target=25;
const maxCoins=999999999;
const pageSize=8;
export function journalPage(page,before,after){
  if(after>before)return 0;
  return Math.max(0,Math.min(page,Math.ceil(after/pageSize)-1));
}
function integer(value,max=maxCoins){
  if(typeof value==='string'&&/^\d+$/.test(value))value=Number(value);
  if(!Number.isSafeInteger(value)||value<0||value>max)throw Error('Ожидается целое число от 0 до '+fmt(max)+'.');
  return value;
}
const fmt=n=>n.toLocaleString('ru-RU');
const validDate=n=>Number.isSafeInteger(n)&&n>=0&&n<=8640000000000000;

export function calculate({rank,opening,daily,plans,entries}){
  const remaining=Math.max(0,target-integer(rank,999));
  const initial=integer(opening),rate=daily===''?0:integer(daily);
  if(!Array.isArray(entries)||entries.length>5000)throw Error('В журнале может быть до 5 000 записей.');
  if(!Array.isArray(plans)||plans.length>50)throw Error('В плане может быть до 50 улучшений.');
  let earned=0,spent=0;
  for(const row of entries){
    const cost=integer(row.cost),reward=integer(row.reward);
    if(!cost&&!reward)throw Error('Укажите расход или поступление монет.');
    if(typeof row.note!=='string'||row.note.length>120||!validDate(row.time))throw Error('Проверьте запись журнала.');
    earned+=reward;
    spent+=cost;
  }
  const balance=initial+earned-spent;
  let planned=0,affordable=0;
  for(const item of plans){
    if(typeof item.name!=='string'||!item.name.trim()||item.name.length>60)throw Error('Введите название дома или улучшения.');
    const cost=integer(item.cost);
    if(!cost)throw Error('Стоимость улучшения должна быть больше нуля.');
    planned+=cost;
    if(planned<=balance)affordable++;
  }
  const deficit=Math.max(0,planned-balance);
  const days=!deficit?0:rate?Math.ceil(deficit/rate):null;
  return {remaining,balance,spent,earned,planned,deficit,days,affordable};
}

const style=`
body[data-game=stolotobonusvillage]{
  --ribbon:#a43721;--deep:#49152a;--accent:#ffc879;--on-accent:#351b10;
  --bg:#101e21;--panel:#182c2d;--soft:#213b3b;--line:#3b5352;--muted:#b6c9c6;
  font-variant-numeric:tabular-nums;
}
[data-theme=light] body[data-game=stolotobonusvillage]{
  --accent:#a03920;--on-accent:#fff;--bg:#f6f4ef;--panel:#fff;--soft:#f4ede3;--line:#ddd5cc;--muted:#536363;
}
header{background:radial-gradient(ellipse at 5% 110%,#f695434b,transparent 54%),linear-gradient(115deg,var(--ribbon),var(--deep))}
.village-head{display:flex;align-items:baseline;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:14px}
.village-head h2,.village-head p{margin:0}
.village-figures{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:18px}
.village-figures>div{padding:15px 18px;background:var(--panel);border-radius:15px;border:1px solid var(--line)}
.village-figures>div:first-child{background:linear-gradient(130deg,#235c50,#14413b);color:#fff;border-color:#326258}
.village-figures>div:first-child .muted{color:#d7efe7}
.village-figures b{display:block;font-size:clamp(20px,2.1vw,29px);line-height:1.3;overflow-wrap:anywhere}
#v-deficit{color:var(--accent)}
.village-fields{display:grid;gap:12px;grid-template-columns:repeat(2,minmax(0,1fr))}
.village-fields label{min-width:0}
.village-fields input{max-width:100%}
.village-fields .wide{grid-column:1/-1}
.village-progress{margin:18px 0 14px;padding:14px;background:var(--soft);border-radius:12px}
.village-progress .row{justify-content:space-between;gap:5px;font-size:14px}
.village-progress strong{color:var(--accent)}
progress{height:9px;display:block;width:100%;appearance:none;border:none;border-radius:10px;overflow:hidden;margin:12px 0}
progress::-webkit-progress-bar{background:var(--line)}
progress::-webkit-progress-value{background:var(--accent);border-radius:10px}
.village-item{padding-block:12px;border-top:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;overflow-wrap:anywhere}
.village-item>div:first-child{flex:1 1 170px;min-width:0}
.village-item b{display:block}
.village-item .row{gap:5px}
.village-item button{font-size:13px;padding:8px 10px}
.village-item .ready{color:var(--good)}
#v-plans{margin-top:12px}
#v-plan{grid-template-columns:minmax(125px,1fr) minmax(95px,.46fr) auto;align-items:end}
#v-plan button{min-height:43px}
#v-plan-status,#v-entry-status{margin-top:9px}
#v-plan-status:empty,#v-entry-status:empty{display:none}
#v-duration{margin:12px 0 0;overflow-wrap:anywhere}
#v-details{margin-top:15px}
#v-details .muted{margin:6px 0 0}
.village-progress p{margin:0}
#v-status{margin-block:12px}
#v-columns{grid-template-columns:minmax(310px,.83fr) minmax(0,1.45fr)}
#v-journal-grid{grid-template-columns:minmax(285px,.78fr) minmax(0,1.4fr)}
@media(max-width:940px){#v-plan{grid-template-columns:minmax(0,1fr) minmax(0,.7fr)}#v-plan button{grid-column:1/-1}}
@media(max-width:849px){#v-columns,#v-journal-grid{grid-template-columns:minmax(0,1fr)}.village-figures{gap:8px}.village-figures>div{padding:12px}}
@media(max-width:670px){.village-figures{grid-template-columns:1fr 1fr;gap:7px;margin-bottom:12px}.village-figures>div{padding:10px}.village-fields{gap:8px}.village-figures .muted{font-size:13px}}
@media(max-width:355px){.operator{display:grid}.operator img{width:60px}.identity h1{font-size:18px}.identity small{letter-spacing:.05em}}
@media(max-width:400px){#v-plan{grid-template-columns:minmax(0,1fr)}.village-item button{padding:7px}.village-item .row{gap:4px}}
`;
const analysis=`
<div class="village-head"><h2>План развития деревни</h2><p class="muted">Сезон 2026–2027 · Монеты</p></div>
<div class="village-figures">
  <div><span class="muted">На балансе</span><b id="v-balance"></b></div>
  <div><span class="muted">Весь план</span><b id="v-planned"></b></div>
  <div><span class="muted">Не хватает</span><b id="v-deficit"></b></div>
  <div><span class="muted">Доступно по порядку</span><b id="v-affordable"></b></div>
</div>
<p id="v-status" class="notice warn" role="alert" hidden></p>
<button type="button" id="v-retry" hidden>Повторить сохранение настроек</button>
<div class="grid" id="v-columns">
  <article class="panel">
    <h2>Моя деревня</h2>
    <div class="entry village-fields">
      <label>Текущий ранг<input id="v-rank" inputmode="numeric" autocomplete="off"></label>
      <label>Монет в начале<input id="v-opening" inputmode="numeric" autocomplete="off"></label>
    </div>
    <div class="village-progress">
      <div class="row"><strong id="v-target"></strong><span id="v-remaining"></span></div>
      <progress id="v-progress" aria-label="Продвижение к 25-му рангу" max="25"></progress>
      <p class="muted">25-й ранг нужен для участия в розыгрыше 1 млн ₽. Выигрыш не гарантирован.</p>
    </div>
    <div class="entry"><label>Монет в день<input id="v-daily" inputmode="numeric" placeholder="Необязательно" autocomplete="off"></label></div>
    <p class="notice" id="v-duration" aria-live="polite"></p>
    <div id="v-details">
      <button id="v-to-log">Перейти в журнал →</button>
      <p class="muted">Начальный остаток укажите один раз. Дальше записывайте поступления и расходы в журнал. Ранг обновляйте вручную.</p>
    </div>
  </article>
  <article class="panel">
    <h2>Очередь улучшений</h2>
    <p class="muted">Введите цены из игры. Стрелки меняют порядок расчёта. Сам план не списывает монеты.</p>
    <form id="v-plan" class="entry village-fields">
      <label>Дом или улучшение<input id="v-name" placeholder="Название из игры" maxlength="60" autocomplete="off"></label>
      <label>Цена в монетах<input id="v-cost" inputmode="numeric" placeholder="0" autocomplete="off"></label>
      <button type="submit" class="primary" id="v-add">Добавить</button>
    </form>
    <p id="v-plan-status" class="entry-message" role="status"></p>
    <div id="v-plans"></div>
    <p class="muted" id="v-note">После улучшения в игре нажмите «Записать расход». Стоимость попадёт в журнал, а строка исчезнет из плана.</p>
  </article>
</div>`;
const journalTemplate=`
<div class="grid" id="v-journal-grid">
  <article class="panel">
    <h2>Движение монет</h2>
    <p class="muted">Внесите фактические суммы. Если расхода или начисления не было, оставьте ноль.</p>
    <form id="entry" class="entry">
      <label>Списано монет<input id="entry-cost" value="0" inputmode="numeric" autocomplete="off"></label>
      <label>Получено монет<input id="entry-reward" value="0" inputmode="numeric" autocomplete="off"></label>
      <label>Примечание<input id="entry-note" maxlength="120" autocomplete="off" placeholder="Необязательно"></label>
      <button id="entry-add" type="submit" class="primary">Сохранить запись</button>
    </form>
    <p id="v-entry-status" class="entry-message" role="status"></p>
  </article>
  <article class="panel">
    <h2>Журнал деревни</h2>
    <div class="log-summary">
      <div><span class="muted">Получено</span><b id="received"></b></div>
      <div><span class="muted">Списано</span><b id="spent"></b></div>
      <div><span class="muted">Остаток</span><b id="balance"></b></div>
    </div>
    <p id="v-start" class="muted"></p>
    <div id="log-items"></div>
    <div id="log-pages" class="row log-heading"><button id="log-prev">Назад</button><span id="log-page"></span><button id="log-next">Далее</button></div>
  </article>
</div>`;

const $=id=>document.getElementById(id);
function message(id,text,bad=false){
  $(id).textContent=text;
  $(id).classList.toggle('warn',bad);
}
function button(parent,label,handler,hint){
  const b=document.createElement('button');
  b.textContent=label;
  if(hint)b.setAttribute('aria-label',hint);
  b.onclick=handler;
  parent.append(b);
  return b;
}
function confirmAction(parent,label,action){
  const cancel=button(parent,'Отмена',()=>{cancel.hidden=true;ok.textContent=label;});
  cancel.hidden=true;
  const ok=button(parent,label,()=>{
    if(cancel.hidden){
      cancel.hidden=false;
      ok.textContent='Подтвердить';
    }else action();
  });
}
// The journal and the plan form one snapshot. Moving a purchase between
// them must never write only one of the two changes.
export function openVillage(store,key){
  const empty={rank:0,opening:0,daily:'',plans:[],entries:[]};
  return openProtected(store,key,data=>{
    try{calculate(data);return true;}catch{return false;}
  },{empty,size:data=>data.entries.length,label:'Журнал деревни'});
}

// A valid prefix may already be in storage. Roll back only the field
// being edited so new expenses and unrelated changes are never replaced.
export function undoPrefix(state,field,original){
  return state[field]===original?state:{...state,[field]:original};
}

export function mount(root,{key}){
  const css=document.createElement('style');
  css.textContent=style;
  document.head.append(css);
  root.innerHTML=analysis;
  $('journal').innerHTML=journalTemplate;
  document.querySelector('#help h3+p').textContent='Впишите в «Монет в начале» остаток до первой операции. В журнале учитывайте только фактические изменения. Если расход уже перенесён из плана, повторно вносить его не нужно. Удаление записи пересчитывает баланс. Чтобы вернуть улучшение в план, добавьте его вручную.';

  const journal=openVillage(localStore,key);
  let state=journal.rows,page=0;
  function protect(){
    if(!journal.error)return;
    showJournalWarning(journal,'журнал и план деревни');
    for(const input of document.querySelectorAll('#workspace input,#v-plan button,#v-plans button,#entry input,#entry button,#log-items button'))
      input.disabled=true;
  }

  const fields=['rank','opening','daily'];
  function saveSettings(field,original){
    const change=settings();
    $('v-retry').hidden=true;
    if(change){
      if(commit({...state,...change},'v-status'))return;
      // Leave the complete text for a retry without using it in the ledger.
      $('v-retry').hidden=!!journal.error;
    }else{
      const prior=undoPrefix(state,field,original);
      if(prior!==state&&commit(prior,'v-status'))settings();
    }
    for(const b of root.querySelectorAll('.village-figures b'))b.textContent='—';
    $('v-target').textContent=change?'Не сохранено':'Проверьте ввод';
    $('v-remaining').textContent='';
    $('v-progress').value=0;
    $('v-duration').textContent='Расчёт приостановлен. В журнале действуют последние сохранённые значения.';
    $('v-plans').replaceChildren();
  }
  for(const field of fields){
    const input=$('v-'+field);
    input.value=state[field];
    let original=state[field];
    input.onfocus=()=>{original=state[field];};
    input.oninput=()=>saveSettings(field,original);
  }
  $('v-retry').onclick=()=>saveSettings('rank',state.rank);
  function settings(){
    const patch={};
    let invalid=false;
    for(const name of fields){
      const input=$('v-'+name);
      try{
        patch[name]=name==='daily'&&input.value===''?'':integer(input.value,name==='rank'?999:maxCoins);
        input.removeAttribute('aria-invalid');
      }catch{invalid=true;input.setAttribute('aria-invalid','true');}
    }
    if(invalid){
      $('v-status').hidden=false;
      message('v-status','Укажите целые числа от 0 до 999 для ранга и до 999 999 999 для монет. В журнале действуют последние сохранённые значения.',true);
      return null;
    }
    return patch;
  }
  // План, остаток и операции сохраняются одной записью. При отказе хранилища состояние не меняется.
  function commit(next,status,success=''){
    const error=text=>{message(status,text,true);$(status).hidden=false;return false;};
    if(journal.error)return error(journal.error);
    if(status!=='v-status'){
      if(!$('v-retry').hidden)return error('Повторите сохранение настроек на вкладке «Анализ».');
      if(!settings())return error('Исправьте поля на вкладке «Анализ».');
    }
    try{calculate(next);}catch(e){return error(e.message);}
    const failure=journal.write(next);
    if(failure){protect();return error(failure);}
    page=journalPage(page,state.entries.length,next.entries.length);
    state=next;
    message(status,success);
    render();
    return true;
  }
  function renderPlans(t){
    const list=$('v-plans');
    list.replaceChildren();
    $('v-note').hidden=!state.plans.length;
    if(!state.plans.length){
      list.innerHTML='<p class="notice">Добавьте первое улучшение, чтобы узнать, хватит ли монет на весь план.</p>';
      return;
    }
    let total=0;
    state.plans.forEach((item,i)=>{
      total+=integer(item.cost);
      const line=document.createElement('div');
      line.className='village-item';
      line.innerHTML='<div><b></b><span class="muted"></span></div><div class="row"></div>';
      line.querySelector('b').textContent=(i+1)+'. '+item.name;
      const desc=line.querySelector('span'),ok=i<t.affordable;
      desc.classList.toggle('ready',ok);
      desc.textContent=fmt(integer(item.cost))+' мон. · '+(ok?'Хватает':'До этого шага не хватает '+fmt(total-t.balance)+' мон.');
      const actions=line.querySelector('.row');
      function move(step){
        const plans=state.plans.slice();
        [plans[i],plans[i+step]]=[plans[i+step],plans[i]];
        commit({...state,plans},'v-plan-status');
      }
      button(actions,'↑',()=>move(-1),'Выше · '+item.name).disabled=!i;
      button(actions,'↓',()=>move(1),'Ниже · '+item.name).disabled=i===state.plans.length-1;
      const without=()=>state.plans.filter((_,index)=>index!==i);
      button(actions,'Убрать',()=>commit({...state,plans:without()},'v-plan-status','Убрано из плана. Монеты не списаны.'));
      if(ok)confirmAction(actions,'Записать расход',()=>{
        const entry={time:Date.now(),note:'Улучшение · '+item.name,cost:integer(item.cost),reward:0};
        commit({...state,plans:without(),entries:[entry,...state.entries]},'v-plan-status','Расход записан в журнал. Проверьте ранг в игре.');
      });
      list.append(line);
    });
  }
  function renderJournal(){
    const log=state.entries;
    const pages=Math.max(1,Math.ceil(log.length/pageSize));
    $('log-pages').hidden=pages===1;
    $('log-page').textContent=(page+1)+' из '+pages;
    $('log-prev').disabled=page===0;
    $('log-next').disabled=page===pages-1;
    const list=$('log-items');
    list.replaceChildren();
    if(!log.length)list.textContent='Пока нет операций.';
    const offset=page*pageSize;
    log.slice(offset,offset+pageSize).forEach((entry,i)=>{
      const line=document.createElement('div');
      line.className='log-item';
      line.innerHTML='<div class="row"><strong></strong><small></small></div><p></p><div class="row"></div>';
      line.querySelector('strong').textContent='−'+fmt(integer(entry.cost))+' / +'+fmt(integer(entry.reward))+' мон.';
      line.querySelector('small').textContent=new Date(entry.time).toLocaleString('ru-RU');
      line.querySelector('p').textContent=entry.note;
      confirmAction(line.lastElementChild,'Удалить',()=>{
        const entries=log.filter((_,index)=>index!==offset+i);
        commit({...state,entries},'v-entry-status','Запись удалена. Баланс пересчитан.');
      });
      list.append(line);
    });
  }
  function render(){
    const t=calculate(state);
    for(const field of ['balance','planned','deficit'])$('v-'+field).textContent=fmt(t[field]);
    $('v-affordable').textContent=t.affordable+' из '+state.plans.length;
    $('v-target').textContent='Ранг '+integer(state.rank)+' · цель '+target;
    $('v-progress').value=Math.min(target,integer(state.rank));
    $('v-remaining').textContent=t.remaining?'Осталось рангов · '+t.remaining:'Цель достигнута';
    $('v-duration').textContent=!state.plans.length?'Срок накопления появится после добавления улучшений.':
      !t.deficit?'Хватит на весь план. Останется монет · '+fmt(t.balance-t.planned):
      t.days===null?'Укажите средний доход в день, чтобы оценить срок накопления.':
      'На накопление потребуется около '+fmt(t.days)+' дн. без других трат.';
    $('v-status').hidden=t.balance>=0;
    if(t.balance<0)message('v-status','Расходы превышают начальный остаток и поступления. Сверьте журнал.',true);
    $('entries').textContent=state.entries.length;
    $('spent').textContent=fmt(t.spent);
    $('received').textContent=fmt(t.earned);
    $('balance').textContent=fmt(t.balance);
    $('balance').classList.toggle('warn',t.balance<0);
    $('v-start').textContent='Начальный остаток · '+fmt(integer(state.opening))+' мон.'+(t.balance<0?' Проверьте суммы операций.':'');
    renderPlans(t);
    renderJournal();
    protect();
  }
  $('v-to-log').onclick=()=>$('tab-journal').click();
  $('log-prev').onclick=()=>{page--;renderJournal();protect();};
  $('log-next').onclick=()=>{page++;renderJournal();protect();};
  bindEntry($('v-plan'),()=>{
    const plan={name:$('v-name').value.trim(),cost:$('v-cost').value};
    try{plan.cost=integer(plan.cost);}catch(err){message('v-plan-status',err.message,true);return;}
    return commit({...state,plans:[...state.plans,plan]},'v-plan-status','Улучшение добавлено в план.');
  },()=>$('v-name').focus());
  bindEntry($('entry'),()=>{
    const entry={time:Date.now(),note:$('entry-note').value.trim()};
    try{
      entry.cost=integer($('entry-cost').value);
      entry.reward=integer($('entry-reward').value);
    }catch(err){message('v-entry-status',err.message,true);return;}
    return commit({...state,entries:[entry,...state.entries]},'v-entry-status','Запись сохранена.');
  });
  render();
}
