import {localStore,openProtected} from './stoloto-common.mjs';

// Keep the ratio exact until the displayed digit. The same comparison guards
// the near-zero and near-100% labels even when the odds round to 0 or 1 in JS.
const integerFormat=new Intl.NumberFormat('ru-RU');
export function bonusPercent(numerator,denominator,digits=2,suffix=' %'){
  const n=BigInt(numerator),d=BigInt(denominator);
  if(n<0n||d<=0n||!Number.isInteger(digits)||digits<0||digits>4)throw RangeError();
  const scale=10n**BigInt(digits), full=100n*scale, value=n*full;
  function label(units){
    const tail=String(units%scale).padStart(digits,'0').replace(/0+$/,'');
    return integerFormat.format(units/scale)+(tail?','+tail:'')+suffix;
  }
  if(n>0n&&value<d)return '<'+label(1n);
  if(n<d&&value>(full-1n)*d)return '>'+label(full-1n);
  if(n>d&&value<(full+1n)*d)return '>'+label(full);
  return label((2n*value+d)/(2n*d));
}

// Store integer hundredths of a bonus so journal totals never drift.
export function units(value){
  if(typeof value!=='string'||!/^\d{1,7}(?:[.,]\d{1,2})?$/.test(value.trim()))return null;
  const [whole,fraction='']=value.trim().split(/[.,]/);
  return Number(whole)*100+Number(fraction.padEnd(2,'0'));
}
export function validEntry(x){
  return !!x&&['round','puzzle'].includes(x.kind)&&Number.isSafeInteger(x.time)&&x.time>0&&x.time<8640000000000000&&
    [x.cost,x.reward].every(v=>Number.isInteger(v)&&v>=0&&v<=999999999)&&
    (x.kind!=='puzzle'||(x.cost===0&&x.reward>0))&&typeof x.note==='string'&&x.note.length<=120;
}
export function totals(list){
  const a={rounds:0,puzzles:0,cost:0,reward:0,balance:0};
  for(const item of list){
    if(item.kind==='round')a.rounds++;else a.puzzles++;
    a.cost+=item.cost;a.reward+=item.reward;
  }
  a.balance=a.reward-a.cost;
  return a;
}
const fmt=n=>(n/100).toLocaleString('ru-RU',{maximumFractionDigits:2});
const journalLimit=5000;
export function validBonusLog(list){
  if(!Array.isArray(list)||list.length>journalLimit)return false;
  for(const row of list)if(!validEntry(row))return false;
  return true;
}
export function openBonusJournal(store,key){
  return openProtected(store,key,validBonusLog);
}

// Use an inline confirmation because the calculator host disables browser dialogs.
export function showJournalWarning(journal,subject='журнал'){
  if(!journal.error||document.getElementById('journal-warning'))return;
  const notice=document.createElement('div');
  notice.id='journal-warning';
  notice.className='notice warn';
  notice.setAttribute('role','alert');
  notice.textContent=journal.error;
  document.getElementById('storage-warning').after(notice);
  if(journal.backupCount===undefined)return;
  const controls=document.createElement('div');
  controls.className='row';
  const button=(label,id)=>{
    const b=document.createElement('button');
    b.type='button';b.id=id;b.textContent=label;
    controls.append(b);
    return b;
  };
  const start=button('Восстановить из копии ('+journal.backupCount+')','journal-restore');
  const question=document.createElement('span');
  question.textContent='Восстановить '+subject+' из копии? Повреждённые данные останутся отдельно.';
  controls.append(question);
  const cancel=button('Отмена','journal-cancel');
  const confirm=button('Подтвердить восстановление','journal-confirm');
  const ask=active=>{
    start.hidden=active;
    question.hidden=cancel.hidden=confirm.hidden=!active;
  };
  ask(false);
  start.onclick=()=>ask(true);
  cancel.onclick=()=>ask(false);
  confirm.onclick=()=>{
    const error=journal.restore();
    if(!error){window.location.reload();return;}
    question.textContent=error;
  };
  notice.append(controls);
}

// A second click after reset must leave the success message intact. An edit
// starts a new round immediately, even if its amounts match the previous one.
export function bindEntry(form,submit,afterReset){
  let saved=false;
  form.addEventListener('input',()=>{saved=false;});
  form.addEventListener('change',()=>{saved=false;});
  form.onsubmit=e=>{
    e.preventDefault();
    if(saved&&[...form.querySelectorAll('input')].every(el=>el.value===el.defaultValue))return;
    if(submit()){
      form.reset();
      saved=true;
      afterReset?.();
    }
  };
}

export function mountJournal(root,{key,count}){
  const journal=openBonusJournal(localStore,key);
  let list=journal.rows;
  const $=id=>root.querySelector('#'+id);
  root.innerHTML=`<div class="grid">
   <article class="panel">
    <div class="row log-heading"><h2>Личный журнал</h2><span id="log-size" class="muted"></span></div>
    <p class="sub">Суммы в бонусах, только по записям этой игры.</p>
    <div class="log-summary">
      <div><span class="muted">Списано</span><b id="spent"></b></div>
      <div><span class="muted">Получено</span><b id="received"></b></div>
      <div><span class="muted">Итог</span><b id="balance"></b></div>
    </div>
    <div id="log-items"></div>
    <div class="row" id="log-pages"><button id="log-prev">Назад</button><small id="log-page"></small><button id="log-next">Далее</button></div>
   </article>
   <form class="panel entry" id="entry" novalidate>
     <h2>Новая запись</h2>
     <label>Событие<select id="entry-kind"><option value="round">Партия</option><option value="puzzle">Награда за пазл</option></select></label>
     <label id="entry-price">Списано бонусов<input id="entry-cost" inputmode="decimal" autocomplete="off" placeholder="0"></label>
     <label>Получено бонусов<input id="entry-reward" inputmode="decimal" autocomplete="off" placeholder="0"></label>
     <label>Заметка<input id="entry-note" maxlength="120" autocomplete="off" placeholder="Необязательно"></label>
     <button class="primary" id="entry-add">Добавить в журнал</button>
     <p class="entry-message" id="entry-message" role="status"></p>
     <small class="muted" id="entry-info"></small>
   </form>
  </div>`;
  const form=$('entry'),kind=$('entry-kind'),cost=$('entry-cost'),reward=$('entry-reward'),note=$('entry-note');
  let page=0;
  const say=(s,err=false)=>{const el=$('entry-message');el.textContent=s;el.classList.toggle('warn',err);};
  function commit(next,msg){
    const failure=journal.write(next);
    if(failure){
      if(journal.error){
        showJournalWarning(journal);
        $('entry-add').disabled=true;
        for(const button of root.querySelectorAll('#log-items button'))button.disabled=true;
      }
      say(failure,true);return false;
    }
    list=next;say(msg);return true;
  }
  function render(){
    const t=totals(list),max=Math.max(1,Math.ceil(list.length/8));
    page=Math.min(max-1,Math.max(0,page));
    count.textContent=list.length;
    $('log-size').textContent=`Партий ${t.rounds} · Наград за пазлы ${t.puzzles}`;
    $('spent').textContent=fmt(t.cost);
    $('received').textContent=fmt(t.reward);
    $('balance').textContent=(t.balance>0?'+':'')+fmt(t.balance);
    $('balance').style.color=t.balance===0?'inherit':t.balance>0?'var(--good)':'var(--bad)';
    $('log-pages').hidden=max===1;
    $('log-page').textContent=(page+1)+' из '+max;
    $('log-prev').disabled=page===0;$('log-next').disabled=page===max-1;
    const items=$('log-items');items.replaceChildren();
    if(!list.length)items.textContent=journal.error?'Журнал недоступен. Изменения отключены.':'Пока нет записей. Добавьте результат первой партии.';
    list.slice(page*8,page*8+8).forEach((x,i)=>{
      const line=document.createElement('div');line.className='log-item';
      line.innerHTML='<div class="row"><strong></strong><small></small></div><p></p><div class="row"><span></span><div><button hidden>Отмена</button> <button>Удалить</button></div></div>';
      line.querySelector('strong').textContent=x.kind==='round'?'Партия':'Награда за пазл';
      line.querySelector('small').textContent=new Date(x.time).toLocaleString('ru-RU');
      line.querySelector('p').textContent=x.note;
      line.querySelector('span').textContent='−'+fmt(x.cost)+' / +'+fmt(x.reward)+' · Итог '+fmt(x.reward-x.cost);
      const [cancel,remove]=line.querySelectorAll('button');
      remove.disabled=Boolean(journal.error);
      cancel.onclick=()=>{cancel.hidden=true;remove.textContent='Удалить';};
      remove.onclick=()=>{
        if(cancel.hidden){cancel.hidden=false;remove.textContent='Подтвердить';return;}
        if(commit(list.filter((_,idx)=>idx!==page*8+i),'Запись удалена.'))render();
      };
      items.append(line);
    });
  }
  $('log-prev').onclick=()=>{page--;render();};$('log-next').onclick=()=>{page++;render();};
  const describe=()=>{
    const puzzle=kind.value==='puzzle';
    $('entry-price').hidden=puzzle;
    $('entry-info').textContent=puzzle?'Внесите уже зачисленные бонусы за собранный пазл. Баллы и фрагменты отдельно не прибавляются.':'Введите фактические суммы, в том числе нулевые. Моделирование в журнал не попадает.';
  };
  kind.onchange=describe;
  $('entry-add').disabled=Boolean(journal.error);
  showJournalWarning(journal);
  bindEntry(form,()=>{
    const x={kind:kind.value,cost:kind.value==='puzzle'?0:units(cost.value),reward:units(reward.value),note:note.value.trim(),time:Date.now()};
    if(!validEntry(x)){say('Введите суммы от 0 до 9 999 999,99 с точностью до сотых. Награда за пазл должна быть больше нуля.',true);return;}
    if(list.length>=journalLimit){say('Журнал заполнен. Удалите ненужные записи.',true);return;}
    return commit([x,...list],'Запись сохранена.');
  },()=>{describe();page=0;render();});
  describe();render();
  // Analysis must respect the current window's lock and recheck external edits.
  return {key,read(){
    if(journal.error)return null;
    const current=openBonusJournal(localStore,key);
    return current.error?null:current.rows;
  }};
}
