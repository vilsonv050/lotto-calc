import {checkTicket, ticketLines, ticketShape} from './stoloto-instant-math.mjs';

const rub=n=>n.toLocaleString('ru-RU')+' ₽';
const svg=body=>`<svg aria-hidden="true" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const clover=svg(`<path d="M20 20C13 15 9 10 12 6Q15 2 20 6Q25 2 28 6C31 10 27 15 20 20ZM20 20C25 13 30 9 34 12Q38 15 34 20Q38 25 34 28C30 31 25 27 20 20ZM20 20C27 25 31 30 28 34Q25 38 20 34Q15 38 12 34C9 30 13 25 20 20ZM20 20C15 27 10 31 6 28Q2 25 6 20Q2 15 6 12C10 9 15 13 20 20Z" fill="currentColor" fill-opacity=".12"/><path d="M20 20Q12 26 6 36"/>`);
const shoe=svg(`<path d="M9 29C0 11 10 4 20 4s20 7 11 25l3 2v4H23v-5c7-13 4-19-3-19s-10 6-3 19v5H6v-4z" fill="currentColor" fill-opacity=".12"/><path d="M10 24v.1M9 18v.1M10 13v.1M14 9v.1M20 7.5v.1M26 9v.1M30 13v.1M31 18v.1M30 24v.1" stroke-width="3"/>`);
const iceIcons=[
  clover,
  svg('<path d="M3 21 37 4 24 36l-6-10-8 7 2-9zM12 24 37 4 18 26"/>'),
  svg('<ellipse cx="17" cy="10" rx="13" ry="5"/><path d="M4 10v7c0 3 6 5 13 5s13-2 13-5v-7M10 15v5M23 15v5M30 18c4 1 6 3 6 5 0 3-6 5-13 5s-13-2-13-5v-1M10 23v6c0 3 6 6 13 6s13-3 13-6v-6M16 28v6M30 28v6"/>'),
  svg('<circle cx="20" cy="20" r="16"/><circle cx="20" cy="20" r="12"/><circle cx="20" cy="15" r="1.5" fill="currentColor"/><path d="m13 16 8 4 3-8M21 20l2 4-5 5M21 20l-4 3 1 6"/>'),
  shoe,
  svg('<path d="M10 5h20v12a10 10 0 0 1-20 0zM10 8H4q0 12 7 12M30 8h6q0 12-7 12M18 27v4l-6 2v3h16v-3l-6-2v-4"/>'),
  svg('<circle cx="20" cy="20" r="16"/><circle cx="20" cy="20" r="12"/><path d="M25 14H16v6q9-4 9 3 0 6-10 3" stroke-width="3"/>'),
  svg('<path d="m4 10 9 8 7-13 7 13 9-8-3 22H7zM7 27h26"/><circle cx="20" cy="20" r="2"/>'),
  svg('<path d="M3 15 10 6h20l7 9-17 20zM3 15h34M20 35l-8-20 4-9M20 35l8-20-4-9"/>'),
  svg('<path d="m4 25 15-14h14l3 8-15 14H4zm0 0h15l14-14M19 25l2 8M9 6v8M5 10h8m18 16v8m-4-4h8"/>')
];
const iceNames=['Клевер','Самолётик','Стопка монет','Монета с логотипом','Подкова','Кубок','Цифра 5','Корона','Бриллиант','Слиток'];
const marks=['А','Б','В','Г','Д','Е','Ж'];
const labels=['Клевер','Подкова',...marks.map(v=>'Метка '+v)];
const icons=[clover,shoe,...marks.map(v=>`<span class="ic-letter" aria-hidden="true">${v}</span>`)];
const golfNames=['Две ели','Зонт','Кепка','Перчатка','Лунка с флажком','Мяч','Две клюшки','Гольф-кар','Кубок'];
const golfIcons=[
  svg('<path d="M14 3 6 16h4L3 28h22l-7-12h4zM14 28v8M24 13l4-7 7 12h-4l6 11H26M28 29v7"/>'),
  svg('<path d="M3 21a17 16 0 0 1 34 0q-4-5-8 0-5-5-9 0-5-5-9 0-4-5-8 0ZM11 21Q12 8 20 5q8 3 9 16M20 3v2m0 16v11a4 4 0 0 1-8 0"/>'),
  svg('<path d="M4 23A14 14 0 0 1 18 9q13 0 16 14l-11 3L4 23Zm19 3 13 3q2 3-5 3l-18-7M18 9q-8 5-7 15M17 7h3"/>'),
  svg('<path d="M13 35v-4L4 18q-1-5 4-3l5 5V8a2 2 0 0 1 4 0v9V5a2 2 0 0 1 5 0v12V7a2 2 0 0 1 5 0v12-8a2 2 0 0 1 5 0v12l-4 8v4zM13 30h15"/>'),
  svg('<ellipse cx="19" cy="31" rx="15" ry="5"/><path d="M17 31V4l17 6-17 6"/>'),
  svg('<circle cx="20" cy="19" r="15"/><path d="M10 19q1 2 3 1m3 4q2 2 4 0m-9 1q2 2 3 1m8-6q1 2 3 1m-6 8q2 2 4 0m2-4q2 2 3 0M18 16q2 2 3 0"/>'),
  svg('<path d="M4 5 24 32q2 3 6 3h4q4-1 1-6l-12 1M36 5 16 32q-2 3-6 3H6q-4-1-1-6l12 1M5 5l6 8M35 5l-6 8"/>'),
  svg('<path d="M4 9h30l-3-4H7zM8 9v14h24L27 9M6 30H3v-7h29l5 4v3h-4M14 30h11M12 14v5h7v4M23 18l5-3"/><circle cx="10" cy="31" r="4"/><circle cx="29" cy="31" r="4"/>'),
  iceIcons[5]
];
const sevenNames=['Колокольчик','Подкова','Вишни','Семёрка',...labels.slice(2,7)];
const sevenIcons=[
  svg('<path d="M5 29q4-5 4-13a11 11 0 0 1 22 0q0 8 4 13zM16 32a4 4 0 0 0 8 0M20 3v2M14 16q0-4 3-5"/>'),
  shoe,
  svg('<circle cx="11" cy="27" r="7"/><circle cx="28" cy="27" r="7"/><path d="M11 20Q20 14 21 5q7 6 7 15M21 5Q10 1 7 12q11 1 14-7Z"/>'),
  svg('<path d="M8 6h25v6C24 21 22 27 22 35h-9q0-11 12-22h-9v3H8z"/>'),
  ...icons.slice(2,7)
];
const postcardNames=['Ромашка','Сердце','Букет','Звезда','Воздушный змей','Клевер','Кубок'];
const postcardIcons=[
  svg('<circle cx="20" cy="20" r="6"/><path d="M16 10q4-14 8 0 13-7 6 6 14 4 0 8 7 13-6 6-4 14-8 0-13 7-6-6-14-4 0-8-7-13 6-6Z"/>'),
  svg('<path d="M20 35C14 31 3 21 3 13 3 4 15 1 20 10 25 1 37 4 37 13 37 21 26 31 20 35Z"/><path d="M24 28q7-6 8-11"/>'),
  svg('<path d="M16 37 29 20M24 37 11 20M20 31V15M14 30h12M16 10l-2-6 6 3 6-3-2 6q-4 8-8 0ZM6 18l-3-7 6 2 4-3v7q0 8-7 1ZM34 18l3-7-6 2-4-3v7q0 8 7 1Z"/>'),
  svg('<path d="m20 3 5.3 11 12.2 1.7-8.8 8.6 2.1 12.1L20 30l-10.8 6.4 2.1-12.1-8.8-8.6L14.7 14Z"/>'),
  svg('<path d="M20 3 34 13 20 31 6 13ZM20 3v28M6 13h28M20 31q2 8 13 4M23 35l-4 2m4-2 3-4"/>'),
  clover,iceIcons[5]
];
const button=(attrs,text)=>`<button type="button" ${attrs}>${text}</button>`;

export function showRecordStatus(notice,saved){
  const text='Не удалось сохранить результат. Проверьте сообщение в журнале.';
  if(!saved){
    notice.textContent=text;
    notice.hidden=false;
  }else if(notice.textContent===text){
    notice.hidden=true;
    notice.textContent='';
  }
}

export function mountCheck(root,game,journal,notice){
  const {triples, numberGame, size, match, own}=ticketShape(game);
  const golf=game.key==='golf', postcard=game.key==='postcard', lines=ticketLines(game);
  const [pictures,names]={
    golf:[golfIcons,golfNames], ice:[iceIcons,iceNames], postcard:[postcardIcons,postcardNames],
    sevens:[sevenIcons,sevenNames], symbols:[icons,labels]
  }[game.key] || [[],[]];
  const noPrize=game.opening||game.key==='bowling'||game.key==='luckday'?'Без выигрыша':'Числа нет';
  const amounts=game.prizes.map(p=>p.amount).sort((a,b)=>a-b);
  const empty=()=>match?{numbers:Array(own).fill(''),play:Array(size).fill(''),prizes:Array(size).fill('')}:
    numberGame?null:Array(size).fill(null);
  let input=empty(), mode='stamp', selected=0, cursor=0, recorded=false;
  const history=[];
  function editor(){
    if(match){
      const may=game.key==='maynine';
      const field=(type,i,label)=>`<input type="text" inputmode="numeric" autocomplete="off" data-${type}="${i}"
        aria-label="${label} ${i+1}" placeholder="${type==='prize'?'₽':'—'}">`;
      return `<p class="ic-intro">Перенесите двузначные числа с одного билета. Для каждого совпадения впишите сумму под числом в рублях.</p>
        <div class="ic-field-head"><strong>${may?'Выигрышные числа':'Ваши числа'}</strong><span id="check-count"></span></div>
        <div class="ic-numbers">${input.numbers.map((_,i)=>field('own',i,may?'Выигрышное число':'Ваше число')).join('')}</div>
        <div class="ic-field-head"><strong>${may?'Ваши числа':'Игра'}</strong><span id="match-count"></span></div>
        <div class="ic-plays">${input.play.map((_,i)=>`<div class="ic-slot">
          ${field('play',i,may?'Ваше число':'Игровое число')}${field('prize',i,'Сумма под числом в ячейке')}</div>`).join('')}</div>
        <p class="ic-tip">${may?'Сверяйте с таблицей итог по билету. Суммы под отдельными числами могут отличаться.':'Суммы совпадений складываются.'} Вводите только цифры без пробелов. Служебный код не нужен.</p>`;
    }
    if(numberGame){
      const prompt=game.opening==='tear'?'Какая сумма указана внутри билета?':'Какое число вы открыли под защитным слоем?';
      const hint=game.opening==='tear'?'Оторвите боковые части. Смотрите на строку с суммой в рублях. «0 РУБ» означает «Без выигрыша». Нижняя строка — служебный код.':
        game.key==='threelemons'?'Если суммы нет в списке, уточните её у оператора. Выбирайте «Без выигрыша», только если под слоем нет числа.':'';
      return `<p class="ic-intro">${prompt}</p>
        ${hint?`<p class="ic-tip">${hint}</p>`:''}
        <div id="check-amounts" role="group" aria-label="Открытое число">
          ${[...amounts,0].map(v=>button(`data-check-amount="${v}"`,v?rub(v):noPrize)).join('')}
        </div>`;
    }
    const cells=Array.from({length:size},(_,i)=>button(`data-check-cell="${i}"`,'')).join('');
    const options=pictures.map((icon,i)=>button(`data-check-symbol="${i}" title="${names[i]}"`,
      icon+`<span>${names[i]}</span>`+(triples?`<small>${rub(amounts[i])}</small>`:'')
    )).join('');
    return `<div class="ic-work">
      <div class="ic-tools">
        <div class="ic-modes" role="group" aria-label="Способ заполнения">
          ${button('data-check-mode="stamp"','По символу')}${button('data-check-mode="order"','По порядку')}
        </div>
        <p id="check-hint" class="ic-intro"></p>
        <div id="check-palette" role="group" aria-label="Символы билета">${options}</div>
        <p class="ic-tip">${postcard?'Ромашка и букет — разные знаки. Если символа нет в таблице, сверьте билет у оператора.':triples?'Сумма под символом указана за три совпадения в любых клетках.':'Для других рисунков используйте буквы. Одинаковым рисункам назначьте одну и ту же букву.'}</p>
      </div>
      <div class="ic-field">
        <div class="ic-field-head"><strong>Ваше поле</strong><span id="check-count"></span></div>
        <div id="check-board" role="group" aria-label="${postcard?'Три символа на билете':golf?'Шесть клеток билета':'Девять клеток билета'}" aria-describedby="check-hint">${cells}</div>
        ${button('id="check-eraser"','Стереть символ')}
      </div>
    </div>
    <details class="ic-guide"><summary>${triples?'Таблица символов на билете':'Призы за совпадение на одной линии'}</summary>
      ${postcard?'<div class="ic-scroll" tabindex="0" role="region" aria-label="Призы Открытки"><img src="/stolotopostcard-rules.bmp" width="1230" height="210" alt="Официальная таблица семи призов за три одинаковых знака. Все суммы указаны также в палитре."></div>':
      golf?'<div class="ic-scroll" tabindex="0" role="region" aria-label="Таблица символов Гольфа"><img src="/stolotogolf-rules.bmp" width="1231" height="153" alt="Девять призов за три одинаковых знака. Номиналы продублированы под символами."></div>':
      triples?'<div class="ic-scroll" tabindex="0" role="region" aria-label="Таблица с оборота билета"><img src="/stolotoice-rules.png" width="500" height="163" alt="Официальная таблица призов за три одинаковых знака. Все суммы приведены под символами."></div>':
      `<div class="ic-lines">${lines.map((line,i)=>`<span data-check-line="${i}">${line.label} <b>${rub(line.amount)}</b></span>`).join('')}</div>
      <p class="ic-tip">Сверьте суммы со стрелками на вашем билете. В другом выпуске они могут отличаться.</p>`}
    </details>`;
  }
  root.innerHTML=`<div class="ic-card ic-${game.key}">
    <div class="ic-head"><h2>Проверка билета</h2><div class="ic-actions">
      ${button('id="check-undo"','Отменить ввод')}${button('id="check-reset"','Очистить')}
    </div></div>
    ${editor()}
    <div id="check-result">
      <div role="status" aria-live="polite" aria-atomic="true">
        <strong id="check-output"></strong>
        <p id="check-message"></p>
      </div>
      ${button('id="check-add" disabled','Добавить в журнал')}
    </div>
  </div>`;
  const card=root.firstElementChild;
  const find=s=>card.querySelector(s), all=s=>[...card.querySelectorAll(s)];
  const cells=all('[data-check-cell]'), choices=all('[data-check-symbol]');
  const add=find('#check-add'), result=find('#check-result');
  function known(r){return (r.status==='win'||r.status==='lose')&&Number.isSafeInteger(r.amount)&&r.amount>=0;}
  function render(){
    // Check again on undo as well as deletion. History can contain a receipt.
    if(recorded && journal.missing(recorded))recorded=false;
    const r=checkTicket(game,input), ready=known(r);
    const count=match?[...input.numbers,...input.play].filter(Boolean).length:
      numberGame?Number(input!==null):input.filter(v=>v!==null).length;
    find('#check-undo').disabled=!history.length;
    find('#check-reset').disabled=!count&&!history.length;
    if(match){
      find('#check-count').textContent=`${count} из ${own+size}`;
      const isHit=i=>/^[1-9][0-9]$/.test(input.play[i]) && input.numbers.includes(input.play[i]);
      const hits=input.play.filter((_,i)=>isHit(i)).length;
      find('#match-count').textContent=`Совпадений — ${hits}`;
      for(const [attr,values] of [['own',input.numbers],['play',input.play],['prize',input.prizes]]){
        all(`[data-${attr}]`).forEach((el,i)=>{
          const prize=attr==='prize', value=values[i];
          if(el.value!==value)el.value=value;
          if(prize){
            el.disabled=recorded||!isHit(i);
            el.required=isHit(i);
            el.parentElement.classList.toggle('ic-hit',isHit(i));
          }else el.disabled=recorded;
          const valid=prize?/^[1-9][0-9]*$/.test(value):/^[1-9][0-9]$/.test(value);
          el.setAttribute('aria-invalid',String(!!value&&!valid));
        });
      }
      find('#check-undo').disabled=recorded||!history.length;
      find('#check-reset').textContent=recorded?'Новый билет':'Очистить';
    }else if(numberGame){
      all('[data-check-amount]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.checkAmount===input)));
    }else{
      const order=mode==='order';
      const progress=find('#check-count');
      progress.textContent=count+' из '+size;
      progress.dataset.count=count;
      find('#check-hint').textContent=order?
        'Нажимайте символы по строкам слева направо. Для исправления выберите клетку.':
        selected===null?'Нажмите на заполненную клетку, чтобы стереть символ.':'Выберите символ и отметьте все клетки, где он встречается.';
      all('[data-check-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.checkMode===mode)));
      choices.forEach((b,i)=>b.setAttribute('aria-pressed',String(!order&&i===selected)));
      const eraser=find('#check-eraser');
      eraser.setAttribute('aria-pressed',String(!order&&selected===null));
      eraser.disabled=order&&input[cursor]===null;
      const matches=new Set(r.lines.flatMap(i=>lines[i].cells));
      all('[data-check-line]').forEach((el,i)=>el.classList.toggle('ic-match',r.lines.includes(i)));
      cells.forEach((b,i)=>{
        const v=input[i], match=triples?r.status==='win'&&v===r.symbol:matches.has(i);
        b.innerHTML=`<small>${i+1}</small>`+(v===null?'<span class="ic-plus" aria-hidden="true">+</span>':pictures[v]);
        b.setAttribute('aria-label',`Строка ${Math.floor(i/3)+1}, столбец ${i%3+1}. ${v===null?'Пусто':names[v]}${match?'. Совпадение':''}`);
        b.classList.toggle('ic-match',match);
        b.classList.toggle('ic-review',match&&!ready);
        b.setAttribute('aria-current',String(order&&cursor===i));
      });
    }
    result.dataset.status=r.status;
    result.dataset.amount=ready?String(r.amount):'';
    const net=r.net>0?'+'+rub(r.net):r.net<0?'−'+rub(-r.net):rub(0);
    result.dataset.net=ready?String(r.net):'';
    result.classList.toggle('ic-profit',ready&&r.net>0);
    find('#check-output').textContent=ready?`Выплата ${rub(r.amount)} · Итог с учётом цены ${net}`:
      r.status==='incomplete'?'Билет не заполнен':'Нужна дополнительная проверка';
    find('#check-message').textContent=r.message;
    add.disabled=!ready||recorded;
    add.textContent=recorded?'Добавлено в журнал':'Добавить в журнал';
  }
  function change(next,at=cursor){
    if(!match&&(numberGame?input===next:input.every((v,i)=>v===next[i])))return;
    if(history.length===60)history.shift();
    history.push({input,cursor,recorded});
    input=next;cursor=at;recorded=false;
  }
  function setCell(i,value){
    const next=input.slice();next[i]=value;
    let at=i;
    if(mode==='order'&&value!==null){
      for(let j=1;j<=size;j++){
        const k=(i+j)%size;
        if(next[k]===null){at=k;break;}
      }
    }
    change(next,at);
    cursor=at;
  }
  if(match)card.addEventListener('input',e=>{
    const el=e.target;
    if(recorded||el.disabled)return;
    const key='own' in el.dataset?'numbers':'play' in el.dataset?'play':'prizes';
    const index=Number(el.dataset.own??el.dataset.play??el.dataset.prize);
    if(!Number.isInteger(index)||input[key][index]===el.value)return;
    const next={...input,[key]:input[key].slice()};
    next[key][index]=el.value;
    // Не переносим прежний приз на исправленное число или исчезнувшее совпадение.
    if(key!=='prizes')next.prizes=input.prizes.map((p,i)=>
      input.play[i]===next.play[i]&&next.numbers.includes(next.play[i])?p:'');
    change(next);
    render();
  });
  card.addEventListener('click',e=>{
    const b=e.target.closest('button');
    if(!b||b.disabled)return;
    const d=b.dataset;
    if(b===add){
      const r=checkTicket(game,input);
      if(!recorded&&known(r)){
        recorded=journal.record(r.amount);
        showRecordStatus(notice,Boolean(recorded));
      }
    }else if(b.id==='check-reset'){
      if(match&&recorded){input=empty();recorded=false;history.length=0;}
      else change(empty(),0);
      cursor=0;selected=0;
    }else if(b.id==='check-undo'){
      const prev=history.pop();
      if(prev)({input,cursor,recorded}=prev);
    }else if(d.checkAmount!==undefined)change(+d.checkAmount);
    else if(d.checkMode){
      mode=d.checkMode;
      if(mode==='order')cursor=Math.max(0,input.indexOf(null));
      if(selected===null)selected=0;
    }else if(d.checkSymbol!==undefined){
      if(mode==='order')setCell(cursor,+d.checkSymbol);
      else selected=+d.checkSymbol;
    }else if(b.id==='check-eraser'){
      if(mode==='order')setCell(cursor,null);
      else selected=selected===null?0:null;
    }else if(d.checkCell!==undefined){
      const i=+d.checkCell;
      if(mode==='order')cursor=i;
      else setCell(i,selected);
    }else return;
    render();
  });
  card.addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
    const i=cells.indexOf(e.target);
    if(i<0)return;
    const step={ArrowUp:-3,ArrowDown:3,ArrowLeft:-1,ArrowRight:1}[e.key];
    if(step){
      e.preventDefault();
      const j=i+step;
      if(j>=0&&j<size&&(Math.abs(step)===3||Math.floor(i/3)===Math.floor(j/3))){
        cells[j].focus();
        if(mode==='order'){cursor=j;render();}
      }
    }else if(e.key==='Delete'||e.key==='Backspace'){
      e.preventDefault();setCell(i,null);render();
    }
  });
  journal.onChange(()=>{if(recorded)render();});
  render();
}

// A partially deleted block keeps its fields locked. Only the removed
// positions can be put back, and only by an explicit click.
export function bindBlockActions(panel,journal,check,showTotals){
  const fields=[...panel.querySelectorAll('select')];
  const get=id=>panel.querySelector('#block-'+id);
  const add=get('add'), reset=get('reset'), message=get('message');
  const originalAction=add.textContent;
  const values=()=>fields.map(f=>f.value===''?null:Number(f.value));
  let receipt=null;
  function render(){
    const input=values(), state=check(input), ready=state.status==='ready';
    const missing=receipt?journal.missing(receipt):0;
    if(missing===fields.length)receipt=null;
    const partial=receipt&&missing>0;
    get('result').dataset.status=partial?'partial':receipt?'saved':state.status;
    showTotals(state,ready);
    message.textContent=partial?'В журнале осталось '+(fields.length-missing)+' из '+fields.length+'. Остальные билеты не будут добавлены повторно.':
      receipt?(fields.length===3?'Три':'Четыре')+' билета добавлены в журнал.':
      state.message||'Каждый билет будет записан отдельно.';
    add.textContent=partial?'Вернуть удалённые билеты ('+missing+')':originalAction;
    add.disabled=!ready||Boolean(receipt&&!partial);
    reset.disabled=input.every(v=>v===null);
    reset.textContent=receipt?'Новый блок':'Очистить';
    for(const field of fields)field.disabled=Boolean(receipt);
  }
  for(const field of fields)field.addEventListener('change',render);
  add.addEventListener('click',()=>{
    if(add.disabled)return;
    add.disabled=true;
    const saved=journal.recordBlock(values(),receipt);
    if(saved)receipt=saved;
    render();
    if(!saved)message.textContent='Блок не сохранён. Проверьте сообщение в журнале.';
  });
  reset.addEventListener('click',()=>{
    for(const field of fields)field.value='';
    receipt=null;
    render();
    fields[0].focus();
  });
  journal.onChange(()=>{if(receipt)render();});
  render();
}
