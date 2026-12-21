// https://milliard.stoloto.ru/ • тираж 1911 • проверено 21.12.2026
export const DRAW=1911;
export const PRICE=200;
const closing=Date.parse('2027-01-01T15:30:00+03:00');

export function budget(value){
  return typeof value==='string' && /^(?:[1-9][0-9]{0,2}|1000)$/.test(value) ? Number(value)*PRICE : null;
}

export function drawState(latest,found,now=Date.now()){
  if(found)return 'result';
  if(latest>=DRAW||now>=closing)return 'waiting';
  return 'upcoming';
}

export function mountMilliard({openResult,onSwitch}){
  const el=id=>document.getElementById(id);
  const logo=document.querySelector('.game-logo');
  const regular={src:logo.getAttribute('src'),title:logo.alt,page:document.title};
  const root=document.createElement('section');
  root.id='milliard-panel';
  root.setAttribute('aria-label','Новогодний Миллиард');
  root.hidden=true;
  root.innerHTML=`<div class="m-info">
    <div class="m-edition">Русское лото · Специальный тираж № 1911</div>
    <h2>Новогодний Миллиард</h2>
    <p>1 января 2027 года · 15:30 мск</p>
    <div class="m-actions"><button type="button" id="milliard-result" disabled>Ходы тиража № 1911</button>
      <span id="milliard-status" role="status"></span></div>
  </div>
  <div class="m-budget"><label for="milliard-count">Билетов по 200 ₽</label>
    <div><input id="milliard-count" type="number" inputmode="numeric" min="1" max="1000" step="1" value="1">
      <output id="milliard-cost" for="milliard-count"></output></div>
    <small>Стоимость только для № 1911</small></div>
  <details><summary>Условия тиража и призы</summary>
    <p>В продаже готовые билеты с двумя полями по 15 чисел. Перенесите числа по строкам на вкладке «Мои билеты». Архив и журнал общие с «Русским лото».</p>
    <p>В первом туре выигрывает первая закрытая строка. Джекпот разыгрывают за все 15 чисел одного поля на 15-м ходу. Если джекпот не разыгран, 1 млрд ₽ разыгрывают во втором туре за первое закрытое поле. Если джекпот разыгран, приз второго тура составляет 1 млн ₽.</p>
    <p>В третьем туре за первое закрытие всех 30 чисел разыгрывают 100 млн ₽. Если победителей тура несколько, приз делится между ними. Точное число ходов и выплаты сверяйте с оператором. Закрытие чисел само по себе не подтверждает приз.</p>
    <a href="https://milliard.stoloto.ru/" target="_blank" rel="noopener noreferrer">Условия на сайте «Столото» ↗</a>
  </details>`;
  el('toolbar').before(root);
  const count=el('milliard-count'),out=el('milliard-cost'),result=el('milliard-result');
  const calc=()=>{
    const value=budget(count.value);
    count.setAttribute('aria-invalid',String(value===null));
    out.dataset.cost=value??'';
    out.textContent=value===null?'Введите от 1 до 1 000':value.toLocaleString('ru-RU')+' ₽';
  };
  count.addEventListener('input',calc);
  calc();
  result.addEventListener('click',openResult);
  let latest=0,found=false;
  const state=()=>drawState(latest,found);
  function update(rows,index){
    latest=rows.at(-1)?.id??0;
    found=index.has(DRAW);
    result.disabled=!found;
    root.dataset.state=state();
    el('milliard-status').textContent=found?'Результат в архиве':
      state()==='waiting'?'В архиве пока нет результата. Обновите архив.':'Результат появится после розыгрыша.';
  }
  update([],new Map());
  document.body.dataset.design='russian';
  window.fortuneDesign=value=>{
    if(!['russian','milliard'].includes(value))return false;
    if(document.body.dataset.design===value)return true;
    const enabled=value==='milliard';
    document.body.dataset.design=value;
    root.hidden=!enabled;
    const title=enabled?'Новогодний Миллиард':regular.title;
    logo.src=enabled?'/stolotorussian-milliard-logo.svg':regular.src;
    logo.alt=title;
    document.title=enabled?title+' — Столото · FortuneCollector':regular.page;
    onSwitch(enabled);
    return true;
  };
  return {id:DRAW,update,state,active:()=>!root.hidden};
}
