import { bonusPercent } from './stoloto-bonus-log.mjs';

// Ручная карта. Закрытые места не содержат заранее заданных значений.
const kinds=['empty','found','closed'];
const labels={empty:'Пусто',found:'Находка',closed:'Закрыто'};
const check=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b;
const shape=b=>b && check(b.rows,1,20) && check(b.cols,1,20) &&
  Array.isArray(b.cells) && b.cells.length===b.rows*b.cols && [...b.cells].every(v=>kinds.includes(v));
const blank=(rows,cols)=>({rows,cols,cells:Array(rows*cols).fill('closed'),total:null,steps:1});
const fail=(field,message)=>({status:'invalid',field,message});

export function exampleMap(){
  const b=blank(4,4);
  for(const i of [0,2,5,8,13])b.cells[i]='empty';
  b.cells[6]='found';
  return {...b,total:3,steps:2};
}

function choose(n,k){
  if(k<0||k>n)return 0n;
  let c=1n;
  for(let i=1;i<=Math.min(k,n-k);i++)c=c*BigInt(n+1-i)/BigInt(i);
  return c;
}

// Гипергеометрическое распределение при фиксированном числе целей на карте.
// Размер поля ограничен 400 местами. Промежуточные количества сочетаний целые.
export function drawChances(closed,remaining,steps){
  if(!check(closed,1,400)||!check(remaining,0,closed))
    return fail('total','Число оставшихся целей должно быть от нуля до числа закрытых мест.');
  if(!check(steps,1,closed))
    return fail('steps','Число открытий должно быть от 1 до '+closed+'.');
  const min=Math.max(0,steps-(closed-remaining)), max=Math.min(steps,remaining);
  const ways=choose(closed,steps), miss=choose(closed-remaining,steps);
  const distribution=[];
  const labels={next:bonusPercent(remaining,closed),atLeastOne:bonusPercent(ways-miss,ways),
    none:bonusPercent(miss,ways),distribution:[]};
  let count=choose(remaining,min)*choose(closed-remaining,steps-min);
  for(let n=min;n<=max;n++){
    distribution.push({n,p:Number(count)/Number(ways)});
    labels.distribution.push(bonusPercent(count,ways));
    if(n<max)count=count*BigInt((remaining-n)*(steps-n))/BigInt((n+1)*(closed-remaining-steps+n+1));
  }
  return {status:'ok',closed,remaining,steps,min,max,next:remaining/closed,expected:steps*remaining/closed,
    atLeastOne:Number(ways-miss)/Number(ways),none:Number(miss)/Number(ways),distribution,labels};
}

export function analyzeMap(board){
  if(!shape(board))return fail('shape','Проверьте размеры поля и отметки на карте.');
  const {cells,total,steps}=board;
  const found=cells.filter(v=>v==='found').length;
  const empty=cells.filter(v=>v==='empty').length;
  const facts={found,empty,opened:found+empty,closed:cells.length-found-empty};
  if(total===null)return {...facts,status:facts.closed?'facts':'complete'};
  if(!check(total,0,cells.length))
    return {...facts,...fail('total','Укажите целое число целей от 0 до '+cells.length+' или оставьте поле пустым.')};
  if(total<found)
    return {...facts,...fail('total','На карте уже больше находок, чем указано целей. Проверьте отметки и общее число.')};
  if(total>found+facts.closed)
    return {...facts,...fail('total','Для оставшихся целей не хватает закрытых мест. Проверьте отметки и общее число.')};
  if(!facts.closed)return {...facts,status:'complete'};
  return {...facts,...drawChances(facts.closed,total-found,steps)};
}

const number=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});
export const parseCount=text=>typeof text==='string'&&/^\d+$/.test(text.trim())?Number(text):NaN;
const validDraft=b=>shape(b)&&(b.total===null||check(b.total,0,400))&&check(b.steps,1,400);

// Invalid input belongs to the draft, never to the numeric board.
export function pendingCounts(raw){
  return Object.fromEntries(['total','steps'].filter(key=>{
    const text=raw?.[key];
    if(typeof text!=='string'||(key==='total'&&text.trim()===''))return false;
    return !check(parseCount(text),key==='total'?0:1,400);
  }).map(key=>[key,raw[key]]));
}

export function mount(root,api){
  const draft=api.load();
  let board=validDraft(draft?.board)?draft.board:blank(5,5);
  let pending=validDraft(draft?.board)?pendingCounts(draft.pending):{};
  let brush=kinds.includes(draft?.brush)?draft.brush:'empty';
  let isExample=draft?.example===true && validDraft(draft?.board);
  const undo=[];
  root.innerHTML=`<style>
    body[data-game=stolotobonustreasure]{--ribbon:#6a2733;--deep:#232347;--accent:#ffc76a}
    [data-theme=light] body[data-game=stolotobonustreasure]{--accent:#92391c}
    .treasure-size{display:flex;align-items:end;flex-wrap:wrap;gap:10px;margin:10px 0}
    .treasure-size label{flex:1 1 82px;min-width:0}
    .treasure-size input,.treasure-count input{display:block;width:100%;margin-top:4px}
    .treasure-size label,.treasure-count label{font-size:14px;font-weight:600}
    .treasure-tools{display:flex;flex-wrap:wrap;gap:7px;margin:12px 0}
    .treasure-tools button{padding:8px 11px}
    .treasure-tools button[aria-pressed=true]{background:var(--accent);color:var(--on-accent);border-color:var(--accent)}
    .treasure-scroll{overflow:auto;max-width:100%;padding:5px;margin-bottom:12px}
    .treasure-map{display:grid;gap:5px;width:max-content;margin:auto}
    .treasure-map .treasure-place{width:clamp(43px,5vw,56px);height:clamp(43px,5vw,56px);padding:0;display:grid;place-items:center;font-weight:600;font-size:18px}
    .treasure-map .treasure-place[data-kind=closed]{border:1px dashed var(--line);color:var(--muted);font-size:15px}
    .treasure-place[data-kind=found]{color:var(--on-accent);background:var(--accent);border-color:var(--accent)}
    .treasure-place[data-kind=empty]{background:var(--bg);color:var(--muted)}
    .treasure-summary,.treasure-numbers{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:14px 0}
    .treasure-summary>div,.treasure-numbers>div{border-radius:12px;background:var(--soft);padding:11px;min-width:0}
    .treasure-summary span,.treasure-numbers span{display:block;font-size:13px;color:var(--muted);overflow-wrap:anywhere}
    .treasure-summary b,.treasure-numbers b{display:block;margin-top:3px;font-size:21px;font-variant-numeric:tabular-nums}
    .treasure-summary .treasure-highlight,.treasure-hero .metric{color:var(--accent)}
    .treasure-count{display:grid;gap:12px;margin-bottom:14px}
    .treasure-hero{padding:14px;border:1px solid var(--line);border-radius:13px}
    .treasure-hero .metric{display:block;margin:5px 0}
    .treasure-numbers{grid-template-columns:repeat(2,minmax(0,1fr))}
    .treasure-details{margin-top:14px}
    .treasure-details summary{margin-bottom:7px}
    .treasure-table{max-height:240px;overflow:auto}
    .treasure-table table{width:100%;border-collapse:collapse;font-size:14px}
    .treasure-table th,.treasure-table td{padding:5px 0;text-align:left;border-bottom:1px solid var(--line)}
    .treasure-table tr>:last-child{text-align:right}
    .treasure-table thead th{position:sticky;top:0;background:var(--panel)}
    @media(max-width:480px){.treasure-summary>div,.treasure-numbers>div{padding:8px}.treasure-tools button{padding:8px}.treasure-numbers b{font-size:17px}.treasure-summary span{font-size:12px}}
  </style>
  <div class="grid">
    <section class="panel">
      <div class="row" style="justify-content:space-between"><h2 style="margin:0">Моя карта</h2><button id="treasure-example">Пример</button></div>
      <form id="treasure-config" class="treasure-size" novalidate>
        <label>Строки<input id="treasure-rows" type="text" inputmode="numeric"></label>
        <label>Столбцы<input id="treasure-cols" type="text" inputmode="numeric"></label>
        <button id="treasure-apply" type="submit" class="primary">Применить</button>
      </form>
      <p id="treasure-size-error" role="alert" class="warn" hidden></p>
      <p id="treasure-example-note" class="notice" hidden>Это учебная карта. «Отменить» вернёт предыдущие данные.</p>
      <p class="sub">При изменении размера карта очистится. Выберите отметку и перенесите на карту уже известные результаты.</p>
      <div id="treasure-tools" class="treasure-tools" role="group" aria-label="Отметка места">
        <button data-treasure-value="empty">− Пусто</button>
        <button data-treasure-value="found">◆ Находка</button>
        <button data-treasure-value="closed">? Закрыто</button>
      </div>
      <div class="treasure-scroll" role="region" aria-label="Карта с прокруткой"><div class="treasure-map" id="treasure-map"></div></div>
      <div class="row"><button id="treasure-undo">Отменить</button><button id="treasure-reset">Сбросить</button><span class="muted" id="treasure-dimensions"></span></div>
      <div class="treasure-summary">
        <div><span>Пусто</span><b id="treasure-empty"></b></div>
        <div><span>Находки</span><b id="treasure-found" class="treasure-highlight"></b></div>
        <div><span>Закрыто</span><b id="treasure-closed"></b></div>
      </div>
      <details class="treasure-details sub"><summary>Как исправить карту</summary>
        Чтобы убрать отметку, выберите «Закрыто» и нажмите на место. Стрелки перемещают фокус. Нажмите 0 для пустого места, 1 для находки или Delete для закрытого. Сброс очищает карту и параметры расчёта. Можно отменить последние 100 изменений за этот сеанс.
      </details>
    </section>
    <aside class="panel">
      <h2>Следующие открытия</h2>
      <div class="treasure-count">
        <label>Всего целей на карте<input id="treasure-total" type="text" inputmode="numeric" placeholder="Неизвестно" aria-describedby="treasure-tip"></label>
        <span class="sub" id="treasure-tip">Укажите число вместе с найденными целями. Если оно неизвестно, оставьте поле пустым.</span>
        <label>Сколько мест открыть<input id="treasure-steps" type="text" inputmode="numeric"></label>
      </div>
      <p id="treasure-status" role="status" class="sub"></p>
      <div id="treasure-results" hidden>
        <div class="treasure-hero">Шанс хотя бы одной находки<strong id="treasure-chance" class="metric"></strong><span class="sub" id="treasure-caption"></span></div>
        <div class="treasure-numbers">
          <div><span>Шанс на один шаг</span><b id="treasure-next"></b></div>
          <div><span>Находок в среднем</span><b id="treasure-expected"></b></div>
        </div>
        <details class="treasure-details"><summary>Все исходы серии</summary>
          <div class="treasure-table" role="region" aria-label="Число находок и вероятность" tabindex="0">
            <table><thead><tr><th scope="col">Находок</th><th scope="col">Вероятность</th></tr></thead><tbody id="treasure-distribution"></tbody></table>
          </div>
        </details>
      </div>
      <p class="notice" style="margin-top:14px">Модель предполагает равновероятное размещение целей, по одной на место. Каждое место открывается один раз. Условия игры на сайте могут отличаться. Определить координаты по этим данным нельзя.</p>
    </aside>
  </div>`;
  const $=id=>root.querySelector('#treasure-'+id);
  function save(){api.save({board,brush,example:isExample,pending});}
  function chooseBrush(value){
    brush=value;
    for(const b of $('tools').children)b.setAttribute('aria-pressed',String(b.dataset.treasureValue===brush));
  }
  function renderNumbers(){
    const total=$('total').value.trim()===''?null:parseCount($('total').value);
    const steps=parseCount($('steps').value);
    const result=analyzeMap({...board,total,steps}), ok=result.status==='ok';
    const status=$('status');
    status.dataset.status=result.status;
    status.className=result.status==='invalid'?'warn':'sub';
    $('steps').disabled=!result.closed||total===null;
    for(const k of ['total','steps'])$(k).setAttribute('aria-invalid',String(result.field===k));
    for(const k of ['found','empty','closed'])$(k).textContent=result[k];
    $('results').hidden=!ok;
    $('distribution').replaceChildren();
    if(!ok){
      for(const key of ['chance','caption','expected','next'])$(key).textContent='';
      status.textContent=result.message||(result.status==='complete'?'Все места открыты. Найдено целей — '+result.found+'.':
        'Открыто '+result.opened+' из '+board.cells.length+'. Пока общее число целей неизвестно, доступны только ваши отметки и счётчики.');
      return;
    }
    status.textContent='Закрытых мест осталось '+result.closed+', целей в них — '+result.remaining+'.';
    $('chance').textContent=result.labels.atLeastOne;
    $('caption').textContent='Открытий в серии — '+result.steps+'. Без находок — '+result.labels.none+'.';
    $('next').textContent=result.labels.next;
    $('expected').textContent=result.expected>0&&result.expected<.01?'<0,01':number.format(result.expected);
    for(const [i,{n}] of result.distribution.entries()){
      const tr=document.createElement('tr');
      tr.insertCell().textContent=n;
      tr.insertCell().textContent=result.labels.distribution[i];
      $('distribution').append(tr);
    }
  }
  function render(){
    for(const k of ['rows','cols','steps'])$(k).value=board[k];
    $('total').value=pending.total??board.total??'';
    $('steps').value=pending.steps??board.steps;
    $('size-error').hidden=true;$('example-note').hidden=!isExample;
    $('undo').disabled=!undo.length;
    $('dimensions').textContent=board.rows+' × '+board.cols;
    const map=$('map');
    map.style.gridTemplateColumns='repeat('+board.cols+', max-content)';
    if(map.children.length!==board.cells.length){
      map.replaceChildren();
      board.cells.forEach((_,i)=>{
        const el=document.createElement('button');
        el.className='treasure-place';el.dataset.treasureCell=i;el.tabIndex=i===0?0:-1;
        map.append(el);
      });
    }
    board.cells.forEach((kind,i)=>{
      const el=map.children[i];
      el.dataset.kind=kind;
      el.textContent=kind==='found'?'◆':kind==='empty'?'−':'?';
      el.title='Строка '+(Math.floor(i/board.cols)+1)+', столбец '+(i%board.cols+1)+'. '+labels[kind];
      el.setAttribute('aria-label',el.title);
    });
    renderNumbers();
  }
  function remember(){
    undo.push({board,example:isExample,pending});
    if(undo.length>100)undo.shift();
    $('undo').disabled=false;
  }
  function change(next,example=false,edits={}){
    remember();board=next;pending=edits;isExample=example;render();save();
  }
  function update(i,v){
    if(board.cells[i]===v)return;
    const cells=board.cells.slice(); cells[i]=v;
    const total=$('total').value,steps=$('steps').value;
    change({...board,cells},false,pending);
    $('total').value=total;$('steps').value=steps;renderNumbers();
  }
  for(const el of $('tools').children)el.onclick=()=>{chooseBrush(el.dataset.treasureValue);save();};
  $('map').onclick=e=>{
    if(e.target.matches('[data-treasure-cell]'))update(+e.target.dataset.treasureCell,brush);
  };
  $('map').onfocusin=e=>{
    if(!e.target.matches('[data-treasure-cell]'))return;
    const prior=$('map').querySelector('[tabindex="0"]');
    if(prior)prior.tabIndex=-1;
    e.target.tabIndex=0;
  };
  $('map').onkeydown=e=>{
    if(e.ctrlKey||e.metaKey||e.altKey||!e.target.matches('[data-treasure-cell]'))return;
    const i=+e.target.dataset.treasureCell,c=board.cols;
    if(e.key==='0'||e.key==='1')update(i,e.key==='0'?'empty':'found');
    else if(['Backspace','Delete'].includes(e.key))update(i,'closed');
    else{
      const offset={ArrowLeft:i%c?-1:0,ArrowRight:i%c===c-1?0:1,ArrowUp:-c,ArrowDown:c}[e.key];
      if(!Number.isInteger(offset))return;
      $('map').children[i+offset]?.focus();
    }
    e.preventDefault();
  };
  $('config').onsubmit=e=>{
    e.preventDefault();
    const rows=parseCount($('rows').value),cols=parseCount($('cols').value);
    if(!check(rows,1,20)||!check(cols,1,20)){
      $('size-error').hidden=false;
      $('size-error').textContent='Укажите от 1 до 20 строк и столбцов. Размер карты не изменён.';
      return;
    }
    $('size-error').hidden=true;
    if(rows!==board.rows||cols!==board.cols)change(blank(rows,cols));
  };
  for(const key of ['total','steps']){
    const input=$(key);
    let recorded=false;
    input.onblur=()=>{recorded=false;};
    input.oninput=()=>{
      const value=key==='total'&&input.value.trim()===''?null:parseCount(input.value);
      if(!recorded){remember();recorded=true;}
      pending=pendingCounts({...pending,[key]:input.value});
      if(!(key in pending))board={...board,[key]:value};
      isExample=false;$('example-note').hidden=true;
      save();
      renderNumbers();
    };
  }
  $('undo').onclick=()=>{
    const prior=undo.pop();
    if(prior){board=prior.board;pending=prior.pending;isExample=prior.example;render();save();}
  };
  $('example').onclick=()=>change(exampleMap(),true);
  $('reset').onclick=()=>change(blank(board.rows,board.cols));
  chooseBrush(brush);render();
}
