import { mountJournal } from './stoloto-bonus-log.mjs';

const games={
  stolotobonusmines:{
    title:'Сапёр', slug:'minesweeper', calc:()=>import('./stolotobonusmines.mjs'),
    method:'Если открытые числа показывают количество мин по соседству, перенесите поле и укажите общее число мин. Отмечайте только подтверждённые мины. Для поля без чисел используйте расчёт по числу закрытых клеток.',
    limit:'Риск рассчитан при равновероятных допустимых расстановках. Если в игре другие правила, выводы могут не совпасть с результатом. Без числовых подсказок выбрать конкретную безопасную клетку нельзя.'
  },
  stolotobonusbarrels:{
    title:'Волшебные бочонки', slug:'rl30', calc:()=>import('./stolotobonusbarrels.mjs'),
    method:'Выставьте размер поля, задайте последовательность символов от младшего к старшему и перенесите их на клетки. Сравните результат сдвига в четырёх направлениях.',
    limit:'Модель объединяет одинаковые соседние уровни один раз за ход. Сравнение заканчивается до появления нового символа. Оно не определяет результат всей партии.'
  },
  stolotobonusplinko:{
    title:'Плинко', slug:'plinko', calc:()=>import('./stolotobonusplinko.mjs'),
    method:'Задайте число рядов и вероятность отклонения вправо на каждом шаге. Если на вашем поле есть коэффициенты, внесите их слева направо. Значение 1 означает полный возврат стоимости попытки, 0 означает отсутствие начисления.',
    limit:'Используется модель независимых отклонений с одинаковой вероятностью на каждом ряду. Фактические вероятности и правила «Столото» не подтверждены. Модель не предсказывает место следующего попадания.'
  }
};
const $=id=>document.getElementById(id);
const key=new URLSearchParams(location.search).get('game');
function warn(text){
  $('storage-warning').textContent=text;
  $('storage-warning').hidden=false;
}
async function start(){
  if(!Object.hasOwn(games,key))throw Error('unknown game');
  const game=games[key];
  const prefix='fc.bonus.'+key+'.v1.';
  function read(name){
    try{return JSON.parse(localStorage.getItem(prefix+name)??'null');}
    catch{warn('Не удалось прочитать локальные данные. Проверьте доступность хранилища.');return null;}
  }
  function save(name,data){
    try{localStorage.setItem(prefix+name,JSON.stringify(data));return true;}
    catch{warn('Запись не сохранена. Проверьте свободное место и доступ к локальным данным.');return false;}
  }
  document.body.dataset.game=key;
  const logo=document.querySelector('.game-logo');
  logo.alt=game.title;
  logo.src='/'+key+'-logo.png';
  document.title=game.title+' — Столото · FortuneCollector';
  $('game-title').textContent=game.title;
  $('help-title').textContent='Как пользоваться калькулятором «'+game.title+'»';
  $('help-method').textContent=game.method;
  $('help-limit').textContent=game.limit;
  $('operator-link').href='https://www.stoloto.ru/bonus/games/'+game.slug;
  function theme(light){
    document.documentElement.dataset.theme=light?'light':'dark';
    $('theme').textContent=light?'☾':'☀';
    $('theme').title=light?'Тёмная тема':'Светлая тема';
    $('theme').setAttribute('aria-label',$('theme').title);
  }
  theme(read('theme')==='light');
  $('theme').onclick=()=>{
    theme(document.documentElement.dataset.theme!=='light');
    save('theme',document.documentElement.dataset.theme);
  };
  const tabs=[...document.querySelectorAll('nav [data-tab]')];
  for(const tab of tabs)tab.onclick=()=>{
    for(const t of tabs){
      if(t===tab)t.setAttribute('aria-current','page');
      else t.removeAttribute('aria-current');
      $(t.dataset.tab==='analysis'?'workspace':t.dataset.tab).hidden=t!==tab;
    }
    window.scrollTo(0,0);
  };
  mountJournal($('journal'),{read,save,count:$('entries')});
  const {mount}=await game.calc();
  mount($('workspace'),{load:()=>read('draft'),save:data=>save('draft',data)});
  document.body.dataset.ready='true';
}
start().catch(()=>warn('Не удалось загрузить калькулятор. Откройте игру снова через меню программы.'));
