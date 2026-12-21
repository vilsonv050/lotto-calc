// Карточка «Столото» от 21.12.2026 • https://www.stoloto.ru/ml • zvezdnaya_ekspedosiya
export default {
  key: "spacewalk",
  title: "Звездная экспедиция",
  price: 100,
  ratePct: 50,
  total: 1000000,
  derived: true,
  asOf: "2026-12-21",
  opening: "match",
  prizes: [
    {amount: 100, count: 350000},
    {amount: 500, count: 25000},
    {amount: 1000, count: 1000},
    {amount: 100000, count: 5},
    {amount: 1000000, count: 1},
  ]
};

export function checkSpaceBlock(game, values) {
  if (game.key !== 'spacewalk' || !Array.isArray(values) || values.length !== 3) {
    return {status:'invalid', message:'Нужны три билета одного блока.'};
  }
  const remaining = new Map(game.prizes.map(p => [p.amount, p.count]));
  let paid = 0, filled = 0;
  for (const value of values) {
    if (value == null || value === '') continue;
    if (value !== 0) {
      if (!(remaining.get(value) > 0)) return {status:'invalid', message:'Такой набор выплат невозможен по таблице выпуска. Сверьте блок у оператора.'};
      remaining.set(value, remaining.get(value)-1);
      paid += value;
    }
    filled++;
  }
  if (filled < 3) return {status:'incomplete', message:`Отмечено билетов — ${filled} из 3.`};
  if (!paid) return {status:'invalid', message:'По данным «Столото», в каждом блоке есть выигрыш. Сверьте три билета у оператора.'};
  return {status:'ready', paid, net:paid-3*game.price};
}

export function mountSpaceBlock(root, game, journal) {
  const panel=document.createElement('details');
  panel.id='spacewalk-block';
  panel.className='ic-card';
  const money=n=>n.toLocaleString('ru-RU')+' ₽';
  panel.innerHTML=`<summary>Проверить блок из 3 билетов</summary>
    <p>Цена блока — ${money(3*game.price)}. Выберите итоговые выплаты по каждому билету. Если уже записали их по одному, повторно добавлять блок не нужно.</p>
    <div class="ic-block-fields">${['Верхний','Снизу слева','Снизу справа'].map((v,i)=>
      `<label>${v}<select data-block-field="${i}"></select></label>`).join('')}</div>
    <div id="block-result" role="status" aria-live="polite">
      <div class="ic-block-totals" hidden>Выплата за блок <b id="block-paid"></b> · С учётом цены <b id="block-net"></b></div>
      <p id="block-message"></p>
    </div>
    <div class="ic-actions"><button type="button" id="block-add" disabled>Добавить 3 билета в журнал</button>
      <button type="button" id="block-reset" disabled>Очистить</button></div>`;
  root.append(panel);
  const fields=[...panel.querySelectorAll('select')];
  const find=name=>panel.querySelector('#block-'+name);
  const values=()=>fields.map(f=>f.value===''?null:Number(f.value));
  let saved=false;
  function render(){
    const input=values(), state=checkSpaceBlock(game,input);
    const ready=state.status==='ready';
    find('result').dataset.status=saved?'saved':state.status;
    panel.querySelector('.ic-block-totals').hidden=!ready;
    find('paid').textContent=ready?money(state.paid):'';
    find('net').textContent=ready?(state.net>0?'+':'')+money(state.net):'';
    find('net').className=state.net<0?'negative':state.net>0?'positive':'';
    find('message').textContent=saved?'Три билета добавлены в журнал.':state.message||'Каждый билет будет записан отдельно.';
    find('add').disabled=saved||!ready;
    find('reset').disabled=input.every(v=>v===null);
    find('reset').textContent=saved?'Новый блок':'Очистить';
    for(const field of fields)field.disabled=saved;
  }
  for(const f of fields){
    f.add(new Option('Результат',''));
    f.add(new Option('Без приза · 0 ₽','0'));
    for(const {amount} of game.prizes)f.add(new Option(money(amount),String(amount)));
    f.addEventListener('change',render);
  }
  find('add').addEventListener('click',()=>{
    if(saved||find('add').disabled)return;
    find('add').disabled=true;
    saved=journal.recordBlock(values());
    render();
    if(!saved)find('message').textContent='Ошибка записи. Проверьте сообщение в журнале.';
  });
  find('reset').addEventListener('click',()=>{
    for(const f of fields)f.value='';
    saved=false;
    render();
    fields[0].focus();
  });
  render();
}
