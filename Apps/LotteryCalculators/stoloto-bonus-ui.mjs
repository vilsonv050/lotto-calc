import { protectRepeatedClicks } from './stoloto-common.mjs';
import { mountJournal } from './stoloto-bonus-log.mjs';

export const games={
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
  },
  stolotobonustreasure:{
    title:'Поиск сокровищ', slug:'treasureIsland', calc:()=>import('./stolotobonustreasure.mjs'),
    method:'Перенесите размеры карты и отметьте открытые места. Если общее число целей неизвестно, оставьте его пустым. Тогда на экране будут только данные с вашей карты.',
    limit:'Расчёт вероятностей подходит, если цели равномерно распределены по клеткам, одна клетка содержит не больше одной цели и каждое место открывается один раз. Скрытые координаты определить нельзя.'
  },
  stolotobonuscarnival:{
    title:'Карнавал сладостей', slug:'sweetsCarnival', calc:()=>import('./stolotobonuscarnival.mjs'),
    method:'Выберите подходящую вашему полю модель и перенесите символы. Сравните обмены соседей для образования линий или найдите группы одинаковых символов с общей стороной.',
    limit:'Подсказки описывают введённую раскладку. Они не учитывают появление новых символов, цепные реакции и дополнительные эффекты. Если ваш режим устроен иначе, расчёт не применим.'
  },
  stolotobonuscharge:{
    title:'Заряд удачи', slug:'luckyCharge', calc:()=>import('./stolotobonuscharge.mjs'),
    method:'В журнале запишите расход и полученные бонусы за каждую партию. На вкладке «Анализ» выберите длину серии. Награды за пазлы входят в общий журнал отдельно и не искажают результат партий.',
    limit:'Расчёт сценария показывает суммарное списание и условный итог по вашим числам. Прошлые результаты и примеры не позволяют узнать вероятность следующей награды.'
  },
  stolotobonusvillage:{
    title:'Новогодняя деревня', seasonal:true, url:'https://derevnya2027.stoloto.ru/', calc:()=>import('./stolotobonusvillage.mjs'),
    method:'Сезон 2026–2027. Укажите ранг и остаток монет на момент начала учёта. Внесите дома и цены в порядке улучшения. Измените порядок, чтобы сравнить варианты. Дни накопления рассчитаны по вашему темпу без дополнительных трат.',
    limit:'25-й ранг нужен для участия в розыгрыше 1 000 000 ₽. Достижение ранга не гарантирует выигрыш. Изменение ранга после улучшений отмечайте вручную. Цены и правила сверяйте в игре.'
  }
};
const $=id=>document.getElementById(id);
// Saving one preference must not dismiss a failure for another.
const warnings=new Map();
function warn(name,text){
  if(text)warnings.set(name,text);
  else warnings.delete(name);
  $('storage-warning').textContent=[...warnings.values()].join(' ');
  $('storage-warning').hidden=warnings.size===0;
}
async function start(){
  const key=new URLSearchParams(location.search).get('game');
  if(!Object.hasOwn(games,key))throw Error('unknown game');
  const game=games[key];
  const prefix='fc.bonus.'+key+'.v1.';
  function read(name){
    try{return JSON.parse(localStorage.getItem(prefix+name)??'null');}
    catch{
      // A broken preference is independent of the journal and the village plan.
      if(name!=='theme')warn(name,'Не удалось прочитать локальные данные. Проверьте доступность хранилища.');
      return null;
    }
  }
  function save(name,data){
    try{localStorage.setItem(prefix+name,JSON.stringify(data));}
    catch{
      warn(name,(name==='theme'?'Тема не сохранена.':'Черновик не сохранён.')+' Проверьте свободное место и доступ к локальным данным.');
      return false;
    }
    if(warnings.has(name))warn(name);
    return true;
  }
  protectRepeatedClicks(document,'#log-items button,#v-plans button,#journal-restore');
  document.body.dataset.game=key;
  const logo=document.querySelector('.game-logo');
  logo.alt=game.title;
  logo.src='/'+key+'-logo.png';
  document.title=game.title+' — Столото · FortuneCollector';
  $('game-title').textContent=game.title;
  $('help-title').textContent='Как пользоваться калькулятором «'+game.title+'»';
  $('help-method').textContent=game.method;
  $('help-limit').textContent=game.limit;
  $('operator-link').href=game.url??('https://www.stoloto.ru/bonus/games/'+game.slug);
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
  const journal=game.seasonal?null:mountJournal($('journal'),{key:prefix+'journal',count:$('entries')});
  const {mount}=await game.calc();
  if(game.seasonal)mount($('workspace'),{key:prefix+'draft'});
  else mount($('workspace'),{journal,load:()=>read('draft'),save:data=>save('draft',data)});
  document.body.dataset.ready='true';
}
if(typeof document!=='undefined')start().catch(()=>warn('startup','Не удалось загрузить калькулятор. Откройте игру снова через меню программы.'));
