import {checkTicket, SYMBOL_LINES} from './stoloto-instant-math.mjs';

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
const button=(attrs,text)=>`<button type="button" ${attrs}>${text}</button>`;

export function mountCheck(root,game,onRecord){
  const ice=game.key==='ice', lemons=game.key==='lemons';
  const pictures=ice?iceIcons:icons, names=ice?iceNames:labels;
  const amounts=game.prizes.map(p=>p.amount).sort((a,b)=>a-b);
  const empty=()=>lemons?null:Array(9).fill(null);
  let input=empty(), mode='stamp', selected=0, cursor=0, recorded=false;
  const history=[];
  function editor(){
    if(lemons){
      return `<p class="ic-intro">Какое число вы открыли под защитным слоем?</p>
        <div id="check-amounts" role="group" aria-label="Открытое число">
          ${[...amounts,0].map(v=>button(`data-check-amount="${v}"`,v?rub(v):'Числа нет')).join('')}
        </div>`;
    }
    const cells=Array.from({length:9},(_,i)=>button(`data-check-cell="${i}"`,'')).join('');
    const options=pictures.map((icon,i)=>button(`data-check-symbol="${i}" title="${names[i]}"`,
      icon+`<span>${names[i]}</span>`+(ice?`<small>${rub(amounts[i])}</small>`:'')
    )).join('');
    return `<div class="ic-work">
      <div class="ic-tools">
        <div class="ic-modes" role="group" aria-label="Способ заполнения">
          ${button('data-check-mode="stamp"','По символу')}${button('data-check-mode="order"','По порядку')}
        </div>
        <p id="check-hint" class="ic-intro"></p>
        <div id="check-palette" role="group" aria-label="Символы билета">${options}</div>
        <p class="ic-tip">${ice?'Сумма под символом указана за три совпадения в любых клетках.':'Для других рисунков используйте буквы. Одинаковым рисункам назначьте одну и ту же букву.'}</p>
      </div>
      <div class="ic-field">
        <div class="ic-field-head"><strong>Ваше поле</strong><span id="check-count"></span></div>
        <div id="check-board" role="group" aria-label="Девять клеток билета" aria-describedby="check-hint">${cells}</div>
        ${button('id="check-eraser"','Стереть символ')}
      </div>
    </div>
    <details class="ic-guide"><summary>${ice?'Таблица символов на билете':'Призы за совпадение на одной линии'}</summary>
      ${ice?'<div class="ic-scroll" tabindex="0" role="region" aria-label="Таблица с оборота билета"><img src="/stolotoice-rules.png" width="500" height="163" alt="Официальная таблица призов за три одинаковых знака. Все суммы приведены под символами."></div>':
      `<div class="ic-lines">${SYMBOL_LINES.map((line,i)=>`<span data-check-line="${i}">${line.label} <b>${rub(line.amount)}</b></span>`).join('')}</div>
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
    const r=checkTicket(game,input), ready=known(r);
    const count=lemons?Number(input!==null):input.filter(v=>v!==null).length;
    find('#check-undo').disabled=!history.length;
    find('#check-reset').disabled=!count&&!history.length;
    if(lemons){
      all('[data-check-amount]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.checkAmount===input)));
    }else{
      const order=mode==='order';
      const progress=find('#check-count');
      progress.textContent=count+' из 9';
      progress.dataset.count=count;
      find('#check-hint').textContent=order?
        'Нажимайте символы по строкам слева направо. Для исправления выберите клетку.':
        selected===null?'Нажмите на заполненную клетку, чтобы стереть символ.':'Выберите символ и отметьте все клетки, где он встречается.';
      all('[data-check-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.checkMode===mode)));
      choices.forEach((b,i)=>b.setAttribute('aria-pressed',String(!order&&i===selected)));
      const eraser=find('#check-eraser');
      eraser.setAttribute('aria-pressed',String(!order&&selected===null));
      eraser.disabled=order&&input[cursor]===null;
      const matches=new Set(r.lines.flatMap(i=>SYMBOL_LINES[i].cells));
      all('[data-check-line]').forEach((el,i)=>el.classList.toggle('ic-match',r.lines.includes(i)));
      cells.forEach((b,i)=>{
        const v=input[i], match=ice?r.status==='win'&&v===r.symbol:matches.has(i);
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
    if(lemons?input===next:input.every((v,i)=>v===next[i]))return;
    if(history.length===60)history.shift();
    history.push({input,cursor,recorded});
    input=next;cursor=at;recorded=false;
  }
  function setCell(i,value){
    const next=input.slice();next[i]=value;
    let at=i;
    if(mode==='order'&&value!==null){
      for(let j=1;j<=9;j++){
        const k=(i+j)%9;
        if(next[k]===null){at=k;break;}
      }
    }
    change(next,at);
    cursor=at;
  }
  card.addEventListener('click',e=>{
    const b=e.target.closest('button');
    if(!b||b.disabled)return;
    const d=b.dataset;
    if(b===add){
      const r=checkTicket(game,input);
      if(!recorded&&known(r)&&onRecord(r.amount)!==false)recorded=true;
    }else if(b.id==='check-reset'){
      change(empty(),0);cursor=0;selected=0;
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
      if(j>=0&&j<9&&(Math.abs(step)===3||Math.floor(i/3)===Math.floor(j/3))){
        cells[j].focus();
        if(mode==='order'){cursor=j;render();}
      }
    }else if(e.key==='Delete'||e.key==='Backspace'){
      e.preventDefault();setCell(i,null);render();
    }
  });
  render();
}
