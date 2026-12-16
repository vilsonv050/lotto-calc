import { coverage, profiles, normalizeTicket, evaluate, replay, suggest } from "/math.mjs";
import { generate } from "/generator.mjs";
import { helpFor } from "/help.mjs";

function startCalculator() {
  const game = document.body.dataset.game;
  const profile = profiles[game];
  const panel = document.getElementById('panel');
  const notice = document.getElementById('notice');
  const tabs = {
    archive: 'Архив', stats: 'Частоты и паузы', tickets: 'Мои наборы',
    proposals: 'Предложенные наборы', generator: 'Генератор', replay: 'Прогон',
    compare: 'Сравнение', help: 'Справка',
  };
  const help = helpFor(game);
  const dialog = Object.assign(document.createElement('dialog'), { id: 'help-dialog', className: 'help-dialog' });
  dialog.setAttribute('aria-labelledby', 'help-dialog-title');
  document.body.append(dialog);
  let helpTrigger;
  const integer = new Intl.NumberFormat('ru-RU');
  const decimal = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
  const liveTime = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' });
  const savedKey = `lottery-calculators/v1/${game}/tickets`;
  const smallWindow = 20;
  const archivePageSize = 20;
  const defaults = {
    start: '', end: '', mode: 'verified', budget: '', stopLoss: '', takeProfit: '',
    maxDraws: '', event: 'prize', category: profile.defaultCategory,
  };
  const state = {
    archive: { rows: [], sources: [], warnings: [] }, archiveRevision: 0, loaded: false, pending: false,
    tickets: readTickets(), edit: editor(), offset: 0, selectedDraw: null,
    drawQuery: '', scenario: { ...defaults }, statsPeriod: '500', statsEvent: 'prize',
    statsCategory: profile.defaultCategory, proposals: null, replay: null, compare: null,
    proposalForm: { lines: '2', budget: String(profile.price * 2), goal: 'any', category: profile.defaultCategory, mode: 'verified' },
    generatorForm: { limit: '2', budget: '', maxMainOverlap: '', avoidMirrors: game === 'top' },
    generated: null,
    compareGroups: { a: [], b: [] }, runOffset: 0,
    live: null, liveLoading: false, liveQueued: false, liveLoadError: false,
  };

  function escape(value = '') {
    return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  }
  function editor(ticket) {
    return ticket
      ? { ...ticket, fields: ticket.fields.map(field => [...field]) }
      : { id: null, label: '', quantity: 1, fields: profile.fields.map(() => []) };
  }
  function readTickets() {
    try {
      const raw = JSON.parse(localStorage.getItem(savedKey) || '[]');
      if (!Array.isArray(raw)) return [];
      return raw.map(ticket => ({
        id: String(ticket.id), label: String(ticket.label).slice(0, 100),
        quantity: Math.max(1, Math.min(100, Math.trunc(Number(ticket.quantity) || 1))),
        fields: normalizeTicket(game, ticket.fields), active: ticket.active !== false,
      }));
    } catch { return []; }
  }
  function persistTickets() {
    localStorage.setItem(savedKey, JSON.stringify(state.tickets));
    state.replay = null;
    state.compare = null;
  }
  function dateLabel(date) {
    const parts = String(date || '').slice(0, 10).split('-');
    return parts.length === 3 ? parts.reverse().join('.') : '—';
  }
  function idLabel(id) { return Number.isInteger(Number(id)) && id !== null && id !== '' ? `№${String(id).padStart(6, '0')}` : '—'; }
  function num(value) { return value == null ? '—' : integer.format(value); }
  function money(value) { return value == null ? '—' : `${decimal.format(value)} ₽`; }
  function percent(value) { return Number.isFinite(value) ? `${decimal.format(value * 100)}%` : '—'; }
  function signedClass(value) { return value < 0 ? 'loss' : value > 0 ? 'gain' : ''; }
  function say(message, error = false) {
    notice.hidden = !message;
    notice.dataset.error = String(error);
    notice.textContent = message;
  }
  function currentTab() {
    const key = location.hash.slice(1);
    return Object.hasOwn(tabs, key) ? key : 'archive';
  }
  function stat(label, value, css = '') {
    return `<div class="stat"><span class="stat-label">${escape(label)}</span><strong class="stat-value ${css}">${escape(value)}</strong></div>`;
  }
  function helpButton(topic, label = tabs[topic]) {
    return `<button type="button" class="help-trigger" data-help="${topic}" aria-haspopup="dialog" aria-label="Справка — ${escape(label)}" title="${escape(help.tips[topic])}">?</button>`;
  }
  function heading(title, topic, level = 2) {
    return `<div class="help-heading"><h${level}>${escape(title)}</h${level}>${helpButton(topic, title)}</div>`;
  }
  function helpSection(section) {
    return `<div class="help-copy"><p>${escape(section.summary)}</p>${section.items.map(item =>
      `<div><h3>${escape(item.title)}</h3><p>${escape(item.body)}</p></div>`).join('')}</div>`;
  }
  function helpView() {
    const slug = game === 'top' ? 'digital-12x24' : 'digital-trilogy';
    return `<div class="stack"><section class="panel help-overview">
      <h2>Как пользоваться калькулятором</h2><p>${escape(help.intro)}</p>
      <ol>${help.workflow.map(step => `<li>${escape(step)}</li>`).join('')}</ol>
      <a href="https://nloto.ru/lottery/${slug}/rules" target="_blank" rel="noopener noreferrer">Правила «${escape(profile.title)}» на НЛОТО</a>
      </section><section class="panel help-index"><h2>Справка по разделам</h2>${Object.entries(help.sections)
        .map(([topic, section]) => `<details class="help-entry" data-help-topic="${topic}"><summary>${escape(tabs[topic])}</summary>${helpSection(section)}</details>`).join('')}</section></div>`;
  }
  function openHelp(topic, trigger) {
    const section = help.sections[topic];
    if (!section) return;
    helpTrigger = trigger;
    dialog.innerHTML = `<div class="help-dialog-inner">
      <div class="toolbar"><h2 id="help-dialog-title">${escape(tabs[topic])}</h2><button class="button" type="button" data-close-help autofocus>Закрыть</button></div>
      ${helpSection(section)}
      <a href="#help" data-close-help>Открыть общую справку</a>
      </div>`;
    dialog.showModal();
  }
  function numbers(fields, matchingFields = []) {
    return `<div class="number-fields">${fields.map((field, index) =>
      `<span class="numbers" aria-label="Поле ${index + 1}">${field.map(value =>
        `<span class="chip${matchingFields[index]?.includes(value) ? ' match' : ''}">${value}</span>`).join('')}</span>`
    ).join('<span class="divider" aria-hidden="true"></span>')}</div>`;
  }
  function selectOptions(items, value) {
    return items.map(([key, label]) => `<option value="${escape(key)}"${String(key) === String(value) ? ' selected' : ''}>${escape(label)}</option>`).join('');
  }
  function categoryOptions(value) {
    return selectOptions(profile.tiers.map(tier => [tier.key, tier.label]), value);
  }
  function numberInput(label, name, value, { min = 1, max = 100000000, group = '' } = {}) {
    return `<label class="field">${escape(label)}<input type="number" min="${min}" max="${max}" step="1" name="${escape(name)}" ${group ? `data-group="${group}"` : ''} value="${escape(value)}"></label>`;
  }
  function activeTickets() { return state.tickets.filter(ticket => ticket.active); }
  function drawRange() {
    const from = Number(state.scenario.start);
    const to = Number(state.scenario.end);
    if (!from || !to || from > to) return [];
    return state.archive.rows.filter(draw => draw.id >= from && draw.id <= to);
  }
  async function api(endpoint, payload) {
    const options = payload === undefined ? {} : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    };
    const response = await fetch(`/api/${endpoint}?game=${game}`, options);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || `Ответ ${response.status}`);
    return data;
  }
  function replaceArchive(archive) {
    state.archive = { ...archive, rows: [...archive.rows].sort((a, b) => a.id - b.id) };
    state.archiveRevision++;
    state.loaded = true;
    state.liveLoadError = false;
  }
  function receive(archive, resetRange = false) {
    replaceArchive(archive);
    if (resetRange || !state.scenario.end) useRecent(smallWindow);
    state.replay = null;
    state.compare = null;
    state.proposals = null;
  }
  function useRecent(count) {
    const rows = state.archive.rows;
    state.scenario.start = rows.at(-count)?.id ?? rows[0]?.id ?? '';
    state.scenario.end = rows.at(-1)?.id ?? '';
  }
  function updateArchiveLabels() {
    const last = state.archive.rows.at(-1);
    const pill = document.getElementById('archive-state');
    pill.dataset.latest = String(last?.id ?? 0);
    pill.dataset.count = String(state.archive.rows.length);
    pill.textContent = state.loaded
      ? last ? `${num(state.archive.rows.length)} тиражей · ${idLabel(last.id)}` : 'Архив пуст'
      : state.pending ? 'Читаю архив…' : 'Ожидает загрузки';
    const notice = document.getElementById('lottery-live-status');
    if (!notice || !state.live) return;
    const { enabled, checkedAt, message, cycle, websiteLatest, added, sharedMessage } = state.live;
    notice.dataset.cycle = String(cycle ?? 0);
    const timestamp = checkedAt ? new Date(checkedAt) : null;
    const checked = timestamp && Number.isFinite(timestamp.getTime());
    notice.hidden = false;
    notice.dataset.checked = String(Boolean(checked));
    const parts = [enabled ? 'Фоновая сверка с НЛОТО включена.' : 'Фоновая сверка приостановлена в трее.'];
    if (checked) parts.push('К ' + liveTime.format(timestamp) + ' на НЛОТО ' + idLabel(websiteLatest) +
      (added ? '. Добавлено тиражей за проверку — ' + num(added) + '.' : '.'));
    if (sharedMessage) parts.push(sharedMessage + '.');
    if (enabled && message) parts.push(message);
    if (state.liveLoadError) parts.push('Окно повторит загрузку архива при следующей проверке.');
    notice.textContent = parts.join(' ');
  }
  async function loadLiveArchive() {
    if (!state.liveQueued || state.pending || state.liveLoading) return;
    state.liveLoading = true;
    try {
      while (state.liveQueued && !state.pending) {
        state.liveQueued = false;
        const revision = state.archiveRevision;
        const archive = await api('archive');
        if (state.pending || revision !== state.archiveRevision) {
          state.liveQueued = true;
          continue;
        }
        const previousEnd = state.archive.rows.at(-1)?.id;
        const followLatest = currentTab() === 'archive' && !state.replay && !state.compare &&
          Number(state.scenario.end) === previousEnd;
        replaceArchive(archive);
        if (!state.scenario.end) useRecent(smallWindow);
        else if (followLatest) state.scenario.end = state.archive.rows.at(-1)?.id ?? '';
        if (currentTab() === 'archive' && !dialog.open && !document.activeElement?.closest('#archive-search')) render();
        else updateArchiveLabels();
      }
    } catch {
      state.liveLoadError = true;
      updateArchiveLabels();
    } finally { state.liveLoading = false; }
  }
  async function remote(endpoint, payload, onSuccess, loadingText) {
    if (state.pending) return;
    state.pending = true;
    say(loadingText);
    render();
    try { onSuccess(await api(endpoint, payload)); }
    catch (error) { say(error.message || 'Ошибка при чтении архива.', true); }
    finally { state.pending = false; render(); void loadLiveArchive(); }
  }

  function archiveView() {
    const archive = state.archive;
    const all = archive.rows;
    const latest = all.at(-1);
    const matchesId = state.drawQuery.trim().replace(/^№\s*/, '');
    const rows = matchesId ? all.filter(draw => String(draw.id).padStart(6, '0').includes(matchesId)) : all;
    const lastOffset = Math.max(0, Math.floor((rows.length - 1) / archivePageSize) * archivePageSize);
    const offset = Math.min(state.offset, lastOffset);
    const page = rows.slice(Math.max(0, rows.length - offset - archivePageSize), rows.length - offset).reverse();
    const selected = all.find(draw => draw.id === state.selectedDraw);
    const gaps = archive.missingCount;
    const buttonsDisabled = state.pending ? 'disabled' : '';
    return `<div class="stack">
      <p class="side-note" id="lottery-live-status" role="status" hidden></p>
      <div class="stats">
        ${stat('Тиражей в расчёте', num(all.length))}
        ${stat('Последний в файлах', idLabel(archive.latestLocal))}
        ${stat('Сверен с сайтом', idLabel(archive.latestOfficial))}
        ${stat('Последний в расчёте', idLabel(latest?.id))}
      </div>
      <section class="panel">
        <div class="toolbar">${heading('Источники архива', 'archive')}<div class="actions">
          <button type="button" class="button" data-do="read-local" ${buttonsDisabled}>Перечитать файлы</button>
          <button type="button" class="button primary" data-do="refresh" ${buttonsDisabled}>Проверить свежие</button>
        </div></div>
        ${archive.sources.map(source => `<div><strong>${escape(source.name)}</strong> <span class="muted">${num(source.count)} · ${idLabel(source.first)}–${idLabel(source.last)}</span>${source.path ? `<br><code>${escape(source.path)}</code>` : ''}</div>`).join('')}
        ${archive.warnings.map(warning => `<p class="side-note">${escape(warning)}</p>`).join('')}
        ${gaps > 0 ? `<p class="side-note">Официальный источник пока не подтвердил ${num(gaps)} промежуточных тиражей.</p>` : ''}
        <a href="https://nloto.ru/lottery/${game === 'top' ? 'digital-12x24' : 'digital-trilogy'}/history" target="_blank" rel="noopener noreferrer">Официальный архив</a>
      </section>
      <section class="panel">
        <div class="toolbar">${heading('Тиражи', 'archive')}
          <form id="archive-search" class="actions"><input type="search" name="draw" value="${escape(state.drawQuery)}" inputmode="numeric" placeholder="Номер тиража" aria-label="Номер тиража"><button class="button" type="submit">Найти</button></form>
        </div>
        ${selected ? drawDetail(selected) : ''}
        <div class="table-wrap"><table><thead><tr><th>Тираж</th><th>Дата</th><th>Выпавшие числа</th><th>Цена линии</th></tr></thead><tbody>
          ${page.map(draw => `<tr><td class="nowrap"><button class="text-button" type="button" data-do="show-draw" data-id="${draw.id}">${idLabel(draw.id)}</button></td><td class="nowrap">${dateLabel(draw.date)}</td><td>${numbers(draw.fields)}</td><td class="nowrap">${money(draw.price)}</td></tr>`).join('') || '<tr><td colspan="4">Тиражи не найдены.</td></tr>'}
        </tbody></table></div>
        <div class="actions"><button type="button" class="button" data-do="archive-newer" ${offset <= 0 ? 'disabled' : ''}>Новее</button><button type="button" class="button" data-do="archive-older" ${offset >= lastOffset ? 'disabled' : ''}>Старее</button></div>
      </section>
    </div>`;
  }
  function drawDetail(draw) {
    const selected = activeTickets();
    const payoutItems = Object.entries(draw.payouts ?? {});
    return `<div class="side-note stack"><div class="toolbar"><strong>${idLabel(draw.id)} · ${dateLabel(draw.date)}</strong>
      <div class="actions"><button class="button" data-do="single-settlement" data-id="${draw.id}" ${state.pending ? 'disabled' : ''}>Сверить выплаты</button>
      <a target="_blank" rel="noopener noreferrer" href="https://nloto.ru/lottery/${game === 'top' ? 'digital-12x24' : 'digital-trilogy'}/history/${String(draw.id).padStart(6, '0')}">Карточка НЛОТО</a></div></div>
      ${payoutItems.length ? `<p>Опубликовано за одну линию — ${payoutItems.map(([key, value]) => `${escape(key)}: ${money(value)}`).join(' · ')}</p>` : '<p>Подтверждённые выплаты ещё не загружены.</p>'}
      ${selected.map(ticket => {
        const result = evaluate(game, ticket.fields, draw);
        return `<div><strong>${escape(ticket.label)}</strong> · ${escape(result.hits.join('+'))} · ${money(result.payout)}${numbers(ticket.fields, draw.fields)}</div>`;
      }).join('')}
    </div>`;
  }
  function ticketsView() {
    const ticket = state.edit;
    const selected = activeTickets();
    return `<div class="columns wide-left">
      <section class="panel">
        <div class="toolbar">${heading(ticket.id ? 'Изменить набор' : 'Новый набор', 'tickets')}<button class="button" type="button" data-do="example">Заполнить пример</button></div>
        <form id="ticket-form" class="stack">
          <div class="fields">
            <label class="field">Название<input name="label" maxlength="100" placeholder="Например, Основной" value="${escape(ticket.label)}" autocomplete="off"></label>
            ${numberInput('Копий линии', 'quantity', ticket.quantity, { max: 100 })}
          </div>
          ${profile.fields.map((field, index) => `<div class="stack">
            <div class="toolbar"><h3>${escape(field.label || `Поле ${index + 1}`)}</h3><span class="muted" id="field-count-${index}">${ticket.fields[index].length} из ${field.count}</span></div>
            <div class="ball-grid" role="group" aria-label="${escape(field.label || `Поле ${index + 1}`)}">
              ${Array.from({ length: field.max }, (_, pos) => pos + 1).map(value => `<button class="ball" type="button" data-do="choose-ball" data-field="${index}" data-value="${value}" aria-pressed="${ticket.fields[index].includes(value)}">${value}</button>`).join('')}
            </div></div>`).join('')}
          <div class="actions"><button class="button primary" type="submit">${ticket.id ? 'Сохранить изменения' : 'Сохранить набор'}</button>
            <button type="button" class="button" data-do="reset-ticket">Очистить</button></div>
        </form>
      </section>
      <section class="panel">
        <div class="toolbar">${heading('Сохранённые наборы', 'tickets')}<span class="muted">В прогоне ${selected.length} из ${state.tickets.length}</span></div>
        ${state.tickets.length ? state.tickets.map(saved => `<article class="ticket">
          <label class="check"><input type="checkbox" data-select-ticket="${escape(saved.id)}" ${saved.active ? 'checked' : ''}><strong>${escape(saved.label)}</strong> <small>× ${saved.quantity}</small></label>
          ${numbers(saved.fields)}
          <div class="actions"><button class="button" type="button" data-do="edit-ticket" data-id="${escape(saved.id)}">Изменить</button><button class="text-button" type="button" data-do="remove-ticket" data-id="${escape(saved.id)}">Удалить</button></div>
        </article>`).join('') : '<p class="muted">Выберите числа или сохраните вариант из «Предложенных наборов».</p>'}
        ${selected.length > 1 ? `<p class="side-note">${groupNote(selected)}</p>` : ''}
      </section>
    </div>`;
  }
  function groupNote(entries) {
    const keys = new Map();
    for (const ticket of entries) {
      const first = ticket.fields[0];
      const direct = first.join(',');
      const complement = game === 'top'
        ? Array.from({ length: 24 }, (_, i) => i + 1).filter(value => !first.includes(value)).join(',')
        : direct;
      const key = direct < complement ? direct : complement;
      if (keys.has(key)) {
        const other = keys.get(key);
        return game === 'top'
          ? `«${escape(other)}» и «${escape(ticket.label)}» покрывают одни и те же призовые исходы.`
          : `«${escape(other)}» и «${escape(ticket.label)}» имеют одинаковое первое поле и попадают в призовые категории в одних и тех же тиражах.`;
      }
      keys.set(key, ticket.label);
    }
    return `${entries.length} разных ${game === 'top' ? 'вариантов покрытия' : 'основных полей'}.`;
  }

  function statsView() {
    const selected = activeTickets();
    const all = state.archive.rows;
    const count = state.statsPeriod === 'all' ? all.length : Number(state.statsPeriod);
    const rows = all.slice(Math.max(0, all.length - count));
    const frequencies = profile.fields.map(field => Array(field.max + 1).fill(0));
    for (const draw of rows) {
      draw.fields.forEach((field, index) => field.forEach(value => { frequencies[index][value] += 1; }));
    }
    return `<div class="stack">
      <section class="panel">
        <div class="toolbar">${heading('Частоты по полям', 'stats')}<label class="field">Период<select data-stat="period">${selectOptions([['100', '100 последних'], ['500', '500 последних'], ['1000', '1 000 последних'], ['5000', '5 000 последних'], ['all', 'Весь архив']], state.statsPeriod)}</select></label></div>
        <p class="muted">${num(rows.length)} тиражей · ${idLabel(rows[0]?.id)}–${idLabel(rows.at(-1)?.id)}</p>
        <div class="columns">${profile.fields.map((field, index) => {
          const values = frequencies[index];
          const max = Math.max(1, ...values);
          return `<div><h3>${escape(field.label || `Поле ${index + 1}`)}</h3><small>Ожидание на одно число ${decimal.format(rows.length * field.count / field.max)}</small>
            ${values.slice(1).map((count, i) => `<div class="freq"><span>${i + 1}</span><div class="freq-track"><span style="width:${(100 * count / max).toFixed(2)}%"></span></div><span class="freq-value">${num(count)}</span></div>`).join('')}</div>`;
        }).join('')}</div>
      </section>
      <section class="panel">
        <div class="toolbar">${heading('Паузы по наборам', 'stats')}<div class="fields">
          <label class="field">Событие<select data-stat="event">${selectOptions([['prize', 'Любая призовая категория'], ['profit', 'Подтверждённая прибыль'], ['category', 'Выбранная категория']], state.statsEvent)}</select></label>
          ${state.statsEvent === 'category' ? `<label class="field">Категория<select data-stat="category">${categoryOptions(state.statsCategory)}</select></label>` : ''}
        </div></div>
        ${selected.length && rows.length ? statsTable(selected, rows) : '<p class="muted">Сохраните набор и включите его в расчёт на вкладке «Мои наборы».</p>'}
      </section>
    </div>`;
  }
  function statsTable(entries, rows) {
    const settings = { event: state.statsEvent, category: state.statsCategory };
    return `<div class="table-wrap"><table><thead><tr><th>Набор</th><th>Событий</th><th>Текущая пауза</th><th>Макс. закрытая</th><th>Последнее событие</th></tr></thead><tbody>${entries.map(entry => {
      const { pauses } = replay(game, [entry], rows, settings);
      return `<tr><td>${escape(entry.label)}</td><td>${num(pauses.events)}</td><td>${num(pauses.current)}</td><td>${num(pauses.longestClosed)}</td><td>${idLabel(pauses.lastEventId)}</td></tr>`;
    }).join('')}</tbody></table></div>`;
  }
  function proposalsView() {
    const form = state.proposalForm;
    return `<div class="stack"><section class="panel">
      ${heading('Цель подбора', 'proposals')}
      <form class="stack" id="proposal-form">
        <div class="fields">
          ${numberInput('Линий в группе', 'lines', form.lines, { min: 1, max: 8, group: 'proposal' })}
          ${numberInput('Бюджет на тираж, ₽', 'budget', form.budget, { group: 'proposal' })}
          <label class="field">Цель<select name="goal" data-group="proposal">${selectOptions([['any', 'Больше исходов с выплатой'], ['category', 'Покрытие категории'], ['payout', 'Сконцентрировать выплаты']], form.goal)}</select></label>
          ${form.goal === 'category' ? `<label class="field">Категория<select name="category" data-group="proposal">${categoryOptions(form.category)}</select></label>` : ''}
          <label class="field">Деньги на проверке<select name="mode" data-group="proposal">${selectOptions([['verified', 'Архивные цены и выплаты'], ['model', 'Модель для отсутствующих данных']], form.mode)}</select></label>
        </div>
        <div class="actions"><button class="button primary" type="submit">Предложить наборы</button><button type="button" class="button" data-do="proposal-settlements" ${state.pending || !state.archive.rows.length ? 'disabled' : ''}>Сверить последние выплаты</button><span class="muted">${money(profile.price)} за линию в расчётной модели</span></div>
      </form>
    </section>
    ${state.proposals ? `<section class="panel" data-result>${heading('Варианты для сравнения', 'proposals')}
      ${state.proposals.length ? state.proposals.map(proposalView).join('') : '<p>Для выбранного бюджета подходящих групп нет.</p>'}
    </section>` : ''}</div>`;
  }
  function proposalView(proposal, index) {
    const holds = proposal.holdout?.totals ?? proposal.holdout;
    const pauses = proposal.holdout?.pauses;
    return `<article class="proposal">
      <div class="toolbar"><h3>${escape(proposal.title)}</h3><strong>${money(proposal.cost)} за тираж</strong></div>
      <p class="muted">${escape(proposal.rationale)}</p>
      ${proposal.tickets.map(ticket => numbers(ticket.fields ?? ticket)).join('')}
      <div class="actions"><span>${proposal.coverage?.exact ? 'Расчётное покрытие' : 'Оценка покрытия'} <strong>${percent(proposal.coverage?.probability)}</strong></span>
        ${holds ? `<span class="muted">· Проверка ${idLabel(proposal.holdoutStart)}–${idLabel(proposal.holdoutEnd)} · ${num(holds.prizeDraws)} призовых из ${num(proposal.holdoutDraws)}</span>` : ''}
      </div>
      ${proposal.coverage?.goal === 'payout' ? `<small>Средняя фиксированная выплата при призовом исходе ${money(proposal.coverage.expectedFixedPayoutPerPrizeDraw)}. Суперприз считается отдельно.</small>` : ''}
      ${holds ? `<div class="stats">
        ${stat('Текущая / макс. закрытая пауза', `${num(pauses?.current)} / ${num(pauses?.longestClosed)}`)}
        ${stat('Расходы на проверке', money(holds.spent))}
        ${stat('Выплаты на проверке', money(holds.payout))}
        ${stat('Чистый итог проверки', money(holds.net), signedClass(holds.net))}
      </div>` : ''}
      ${holds?.unknownPriceDraws || holds?.unknownPayoutDraws ? '<small>Для полного денежного результата нужны карточки выплат или расчётная модель.</small>' : ''}
      ${holds?.modelPriceDraws || holds?.modelPayoutDraws ? `<small>Модель заполнила цены в ${num(holds.modelPriceDraws)} тиражах и выплаты в ${num(holds.modelPayoutDraws)}.</small>` : ''}
      <div class="actions"><button class="button" type="button" data-do="save-proposal" data-index="${index}" ${proposal.saved ? 'disabled' : ''}>${proposal.saved ? 'Сохранено' : 'Сохранить в «Мои наборы»'}</button></div>
    </article>`;
  }

  function generatorField(field, index) {
    const form = state.generatorForm;
    const minimumSum = field.count * (field.count + 1) / 2;
    const maximumSum = field.count * (2 * field.max - field.count + 1) / 2;
    const bound = (label, name, min, max) => numberInput(label, `${name}-${index}`, form[`${name}-${index}`] ?? '',
      { min, max, group: 'generator' });
    return `<fieldset class="generator-field">
      <legend>${escape(field.label)}${game === 'trilogy' ? ` · ${field.count} из ${field.max}` : ''}</legend>
      <div class="generator-lists">
        <label class="field">Обязательные числа<input name="include-${index}" data-group="generator" maxlength="120" value="${escape(form[`include-${index}`])}" autocomplete="off" placeholder="Например, 1, 3"></label>
        <label class="field">Исключить числа<input name="exclude-${index}" data-group="generator" maxlength="120" value="${escape(form[`exclude-${index}`])}" autocomplete="off" placeholder="Например, ${field.max}"></label>
      </div>
      <div class="fields generator-bounds">
        ${bound('Нечётных от', 'minOdd', 0, field.count)}
        ${bound('Нечётных до', 'maxOdd', 0, field.count)}
        ${bound('Сумма от', 'minSum', minimumSum, maximumSum)}
        ${bound('Сумма до', 'maxSum', minimumSum, maximumSum)}
      </div>
    </fieldset>`;
  }
  function ticketKey(fields) { return fields.map(field => field.join(',')).join('|'); }
  function generatorView() {
    const form = state.generatorForm;
    return `<div class="stack"><section class="panel">
      ${heading('Условия для линий', 'generator')}
      <form class="stack" id="generator-form">
        <p class="muted">Перечисляйте числа через запятую или пробел. Пустое поле оставляет условие свободным.</p>
        ${profile.fields.map(generatorField).join('')}
        ${heading('Условия для группы', 'generator', 3)}
        <div class="fields">
          ${numberInput('Линий в группе', 'limit', form.limit, { min: 1, max: 20, group: 'generator' })}
          ${numberInput('Бюджет на тираж, ₽', 'budget', form.budget, { min: 0, group: 'generator' })}
          ${numberInput(game === 'top' ? 'Общих чисел между линиями, не более' : 'Общих чисел в первых полях, не более',
            'maxMainOverlap', form.maxMainOverlap, { min: 0, max: profile.fields[0].count, group: 'generator' })}
        </div>
        ${game === 'top' ? `<label class="check"><input type="checkbox" name="avoidMirrors" data-group="generator" ${form.avoidMirrors ? 'checked' : ''}>Исключать зеркальные линии в одной группе</label>` : ''}
        <div class="actions"><button class="button primary" type="submit">Сгенерировать</button><span class="muted">Расчётная цена линии ${money(profile.price)}</span></div>
      </form>
    </section>${state.generated ? generatorResults(state.generated) : ''}</div>`;
  }
  function generatorResults(result) {
    const existing = new Set(state.tickets.map(ticket => ticketKey(ticket.fields)));
    const saved = result.tickets.map(ticket => existing.has(ticketKey(ticket)));
    const explanation = {
      budget: result.allowed ? `На этот бюджет помещается до ${num(result.allowed)} линий.` : 'Бюджета недостаточно для одной линии.',
      'no-lines': 'Ни одна одиночная линия не проходит эти условия. Измените списки чисел или границы.',
      'group-exhausted': 'Проверили все подходящие линии. К уже собранной группе остальные не подходят по совместным условиям.',
      'search-limit': `Проверено до ${num(result.searchLimit)} кандидатов. Могут остаться другие варианты. Упростите совместные условия или повторите генерацию.`,
    }[result.status];
    return `<section class="panel" id="generator-results" data-generated-result>
      ${heading('Результат генерации', 'generator')}
      <div class="stats">
        ${stat('Одиночных линий по условиям', num(result.candidateCount))}
        ${stat('Проверено для группы', num(result.examined))}
        ${stat('Собрано из запрошенных', `${num(result.tickets.length)} / ${num(result.requested)}`)}
        ${stat('Расчётная стоимость', money(result.cost))}
        ${result.maximumOverlap === null ? '' : stat(game === 'top' ? 'Макс. общих чисел' : 'Макс. общих в первых полях', num(result.maximumOverlap))}
        ${result.coverage ? stat('Покрытие любой выплаты', percent(result.coverage.probability)) : ''}
      </div>
      ${explanation ? `<p class="side-note">${escape(explanation)}</p>` : ''}
      ${result.tickets.map((ticket, index) => `<article class="ticket">
        <div class="toolbar"><h3>Линия ${index + 1}</h3><button class="button" type="button" data-do="save-generated" data-index="${index}" ${saved[index] ? 'disabled' : ''}>${saved[index] ? 'В моих наборах' : 'Сохранить линию'}</button></div>
        ${numbers(ticket)}
      </article>`).join('')}
      ${result.tickets.length ? `<div class="actions"><button class="button primary" type="button" data-do="save-generated" ${saved.every(Boolean) ? 'disabled' : ''}>Сохранить все линии</button><a href="#tickets">Мои наборы</a></div>` : ''}
    </section>`;
  }
  function parseNumberList(raw, label) {
    const text = (raw ?? '').trim();
    if (!text) return [];
    const entries = text.split(/[,;\s]+/).filter(Boolean);
    if (entries.some(value => !/^\d{1,3}$/.test(value))) throw new Error(`${label}. Укажите числа через запятую или пробел.`);
    return entries.map(Number);
  }
  function runGenerator() {
    const form = state.generatorForm;
    const optional = key => form[key] ? Number(form[key]) : undefined;
    const fields = profile.fields.map((field, index) => ({
      include: parseNumberList(form[`include-${index}`], `${field.label}, обязательные числа`),
      exclude: parseNumberList(form[`exclude-${index}`], `${field.label}, исключённые числа`),
      minOdd: optional(`minOdd-${index}`), maxOdd: optional(`maxOdd-${index}`),
      minSum: optional(`minSum-${index}`), maxSum: optional(`maxSum-${index}`),
    }));
    const result = generate(game, {
      fields, limit: optional('limit') ?? 2, budget: optional('budget'),
      maxMainOverlap: optional('maxMainOverlap'), avoidMirrors: form.avoidMirrors,
    });
    state.generated = { ...result, coverage: result.tickets.length ? coverage(game, result.tickets) : null };
  }
  function saveGenerated(index) {
    const all = state.generated?.tickets ?? [];
    const lines = index === undefined ? all : all.slice(Number(index), Number(index) + 1);
    const existing = new Set(state.tickets.map(ticket => ticketKey(ticket.fields)));
    const labels = new Set(state.tickets.map(ticket => ticket.label));
    let number = 1;
    let added = 0;
    for (const fields of lines) {
      const key = ticketKey(fields);
      if (existing.has(key)) continue;
      while (labels.has(`Генератор · ${number}`)) number++;
      const label = `Генератор · ${number}`;
      state.tickets.push({ id: crypto.randomUUID(), label, fields, quantity: 1, active: true });
      existing.add(key);
      labels.add(label);
      added++;
    }
    if (added) persistTickets();
    say(added ? `Добавлено в «Мои наборы» — ${num(added)}.` : 'Выбранные линии уже есть в «Моих наборах».');
  }

  function scenarioView() {
    const settings = state.scenario;
    const range = drawRange();
    const verified = range.filter(draw => draw.verified).length;
    return `<form class="stack" id="scenario-form">
      <div class="fields">
        ${numberInput('От тиража', 'start', settings.start, { group: 'scenario' })}
        ${numberInput('До тиража', 'end', settings.end, { group: 'scenario' })}
        <button class="button" type="button" data-do="recent-20">Последние 20</button>
        <button class="button" type="button" data-do="all-draws">Весь архив</button>
        <button class="button" type="button" data-do="settlements" ${state.pending ? 'disabled' : ''}>Сверить выплаты</button>
      </div>
      <div class="fields">
        <label class="field">Денежный расчёт<select name="mode" data-group="scenario">${selectOptions([['verified', 'Только архивные цены и выплаты'], ['model', 'Модель для отсутствующих данных']], settings.mode)}</select></label>
        ${numberInput('Лимит расходов, ₽', 'budget', settings.budget, { group: 'scenario' })}
        ${numberInput('Остановить при убытке, ₽', 'stopLoss', settings.stopLoss, { group: 'scenario' })}
        ${numberInput('Остановить при прибыли, ₽', 'takeProfit', settings.takeProfit, { group: 'scenario' })}
        ${numberInput('Макс. тиражей', 'maxDraws', settings.maxDraws, { group: 'scenario' })}
      </div>
      <div class="fields">
        <label class="field">Событие для пауз<select name="event" data-group="scenario">${selectOptions([['prize', 'Любая призовая категория'], ['profit', 'Чистая прибыль'], ['category', 'Выбранная категория']], settings.event)}</select></label>
        ${settings.event === 'category' ? `<label class="field">Категория<select name="category" data-group="scenario">${categoryOptions(settings.category)}</select></label>` : ''}
        <span class="muted" id="range-info">${rangeCaption(range, verified)}</span>
      </div>
    </form>`;
  }
  function rangeCaption(range, verified = range.filter(draw => draw.verified).length) {
    return `${num(range.length)} тиражей · карточки выплат сверены для ${num(verified)}`;
  }
  function options() {
    const settings = state.scenario;
    return {
      model: settings.mode === 'model', event: settings.event, category: settings.category,
      ...Object.fromEntries(['budget', 'stopLoss', 'takeProfit', 'maxDraws']
        .filter(key => Number(settings[key]) > 0).map(key => [key, Number(settings[key])])),
    };
  }
  function replayView() {
    const selected = activeTickets();
    const result = state.replay;
    return `<div class="stack">
      <section class="panel"><div class="toolbar">${heading('Прогон по архиву', 'replay')}<span class="muted">Наборов в расчёте ${selected.length}</span></div>
      ${scenarioView()}
      <div class="actions"><button class="button primary" data-do="run" ${selected.length ? '' : 'disabled'}>Рассчитать</button><a href="#tickets">Выбрать наборы</a></div></section>
      ${result ? resultView(result, true) : ''}
    </div>`;
  }
  function resultView(result, withTable = false) {
    const { totals, pauses } = result;
    const stopMessage = {
      budget: 'Достигнут лимит расходов.', 'stop-loss': 'Достигнут предел убытка.',
      'take-profit': 'Достигнута цель прибыли.', 'max-draws': 'Достигнут предел тиражей.',
      'missing-price': 'Для проверки лимита нужна архивная цена следующего тиража.',
      'missing-balance': 'Для условия остановки нужна подтверждённая цена и выплата.',
    }[result.stopReason];
    return `<section class="panel" data-result>
      ${withTable ? heading('Результат прогона', 'replay') : ''}
      <div class="stats">
        ${result.coverage ? stat('Расчётное покрытие любой выплаты', percent(result.coverage.probability)) : ''}
        ${stat('Тиражей', num(totals.draws))}
        ${stat('Затраты', money(totals.spent))}
        ${stat('Выплаты', money(totals.payout))}
        ${stat('Чистый итог', money(totals.net), signedClass(totals.net))}
        ${stat('Тиражей с призовой категорией', num(totals.prizeDraws))}
        ${stat('Тиражей с прибылью', num(totals.profitableDraws))}
        ${stat('Макс. просадка', money(totals.maxDrawdown))}
        ${stat('Текущая / макс. закрытая пауза', `${num(pauses.current)} / ${num(pauses.longestClosed)}`)}
      </div>
      ${stopMessage ? `<p class="side-note">${escape(stopMessage)}</p>` : ''}
      ${totals.unknownPriceDraws || totals.unknownPayoutDraws ? `<p class="side-note">Цена требует сверки в ${num(totals.unknownPriceDraws)} тиражах, выплата — в ${num(totals.unknownPayoutDraws)}. Подтверждённые расходы ${money(totals.knownSpent)}, выплаты ${money(totals.knownPayout)}.</p>` : ''}
      ${totals.modelPriceDraws || totals.modelPayoutDraws ? `<p class="side-note">В результате использованы модельные цены для ${num(totals.modelPriceDraws)} тиражей и модельные выплаты для ${num(totals.modelPayoutDraws)}.</p>` : ''}
      ${withTable ? replayTable(result.rows) : ''}
    </section>`;
  }
  function replayTable(rows) {
    const page = rows.slice(state.runOffset, state.runOffset + 30);
    return `<div class="table-wrap"><table><thead><tr><th>Тираж</th><th>Совпадения по наборам</th><th>Затраты</th><th>Выплата</th><th>Итог</th><th>Накоплено</th></tr></thead><tbody>
      ${page.map(row => `<tr><td class="nowrap"><button class="text-button" data-do="open-replay-draw" data-id="${row.id}">${idLabel(row.id)}</button></td><td>${row.entries.map(entry => `<div>${escape(entry.label)} · ${escape(entry.hits.join('+'))} · ${money(entry.payout)}${entry.quantity > 1 ? ` × ${entry.quantity}` : ''}${entry.payoutSource === 'model' ? ' <small>модель</small>' : ''}</div>`).join('')}</td><td class="nowrap">${money(row.spent ?? row.price)}</td><td class="nowrap">${money(row.payout)}</td><td class="nowrap ${signedClass(row.net)}">${money(row.net)}</td><td class="nowrap ${signedClass(row.balance)}">${money(row.balance)}</td></tr>`).join('')}
    </tbody></table></div><div class="actions"><button class="button" data-do="run-prev" ${state.runOffset ? '' : 'disabled'}>Назад</button><button class="button" data-do="run-next" ${state.runOffset + 30 < rows.length ? '' : 'disabled'}>Дальше</button></div>`;
  }
  function comparisonView() {
    const hasGroups = state.compareGroups.a.length && state.compareGroups.b.length;
    return `<div class="stack"><section class="panel">${heading('Сравнение групп', 'compare')}
      ${scenarioView()}
      ${state.tickets.length ? `<div class="columns">${['a', 'b'].map((group, i) => `<fieldset class="panel"><legend>Группа ${i + 1}</legend>${state.tickets.map(ticket => `<label class="check"><input type="checkbox" data-compare="${group}" value="${escape(ticket.id)}"${state.compareGroups[group].includes(ticket.id) ? ' checked' : ''}>${escape(ticket.label)} · × ${ticket.quantity}</label>`).join('')}</fieldset>`).join('')}</div>` : '<p class="muted">Сначала сохраните варианты в «Мои наборы».</p>'}
      <div class="actions"><button class="button primary" data-do="compare" ${hasGroups ? '' : 'disabled'}>Сравнить</button></div>
    </section>${state.compare ? `<div class="columns" data-result>${state.compare.map((item, index) => `<div class="stack"><h2>Группа ${index + 1}</h2>${resultView(item)}</div>`).join('')}</div>` : ''}</div>`;
  }

  function render() {
    const current = currentTab();
    document.getElementById('sections').innerHTML = Object.entries(tabs)
      .map(([key, label]) => `<a href="#${key}"${current === key ? ' aria-current="page"' : ''}>${label}</a>`).join('');
    panel.innerHTML = ({
      archive: archiveView, stats: statsView, tickets: ticketsView, proposals: proposalsView,
      generator: generatorView, replay: replayView, compare: comparisonView, help: helpView,
    })[current]();
    updateArchiveLabels();
  }
  function captureFormInput(event) {
    const input = event.target;
    if (input.form?.id === 'ticket-form' && input.name) state.edit[input.name] = input.value;
    if (input.dataset.group === 'scenario') {
      state.scenario[input.name] = input.value;
      state.replay = null;
      state.compare = null;
      panel.querySelectorAll('[data-result]').forEach(element => element.remove());
      const rangeInfo = document.getElementById('range-info');
      if (rangeInfo && ['start', 'end'].includes(input.name)) rangeInfo.textContent = rangeCaption(drawRange());
    }
    if (input.dataset.group === 'proposal') {
      state.proposalForm[input.name] = input.value;
      state.proposals = null;
      panel.querySelector('[data-result]')?.remove();
    }
    if (input.dataset.group === 'generator') {
      state.generatorForm[input.name] = input.type === 'checkbox' ? input.checked : input.value;
      state.generated = null;
      panel.querySelector('[data-generated-result]')?.remove();
    }
  }
  panel.addEventListener('input', captureFormInput);
  panel.addEventListener('change', event => {
    const input = event.target;
    captureFormInput(event);
    if (input.dataset.selectTicket) {
      state.tickets.find(ticket => ticket.id === input.dataset.selectTicket).active = input.checked;
      persistTickets();
    }
    if (input.dataset.compare) {
      const group = state.compareGroups[input.dataset.compare];
      if (input.checked) group.push(input.value);
      else group.splice(group.indexOf(input.value), 1);
      state.compare = null;
    }
    if (input.dataset.stat === 'period') state.statsPeriod = input.value;
    if (input.dataset.stat === 'event') state.statsEvent = input.value;
    if (input.dataset.stat === 'category') state.statsCategory = input.value;
    if (input.dataset.selectTicket || input.dataset.compare || input.dataset.stat ||
      (input.dataset.group && input.tagName === 'SELECT')) render();
  });
  panel.addEventListener('submit', event => {
    event.preventDefault();
    say('');
    try {
      if (event.target.id === 'archive-search') {
        state.drawQuery = new FormData(event.target).get('draw').trim();
        state.offset = 0;
      }
      if (event.target.id === 'ticket-form') {
        const current = state.edit;
        const id = current.id ?? crypto.randomUUID();
        const quantity = Number(current.quantity);
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) throw new Error('Количество копий должно быть от 1 до 100.');
        const entry = {
          id, label: current.label.trim() || `Набор ${state.tickets.length + 1}`,
          fields: normalizeTicket(game, current.fields), quantity, active: current.active !== false,
        };
        const position = state.tickets.findIndex(ticket => ticket.id === id);
        if (position === -1) state.tickets.push(entry);
        else state.tickets[position] = entry;
        persistTickets();
        state.edit = editor();
        say(`Набор «${entry.label}» сохранён.`);
      }
      if (event.target.id === 'proposal-form') {
        const form = state.proposalForm;
        state.proposals = suggest(game, state.archive.rows, {
          lines: Number(form.lines), budget: form.budget, goal: form.goal, category: form.category, count: 3,
          holdoutLimit: smallWindow, model: form.mode === 'model',
        });
      }
      if (event.target.id === 'generator-form') runGenerator();
      render();
    } catch (error) { say(error.message, true); }
  });
  panel.addEventListener('click', event => {
    const helpButton = event.target.closest('button[data-help]');
    if (helpButton) { openHelp(helpButton.dataset.help, helpButton); return; }
    const button = event.target.closest('button[data-do]');
    if (!button) return;
    const action = button.dataset.do;
    const id = button.dataset.id;
    say('');
    try {
      if (action === 'choose-ball') {
        const index = Number(button.dataset.field);
        const value = Number(button.dataset.value);
        const field = state.edit.fields[index];
        const position = field.indexOf(value);
        if (position >= 0) field.splice(position, 1);
        else {
          if (field.length >= profile.fields[index].count) throw new Error('Снимите отметку с одного числа для замены.');
          field.push(value);
        }
        button.setAttribute('aria-pressed', String(position < 0));
        document.getElementById(`field-count-${index}`).textContent = `${field.length} из ${profile.fields[index].count}`;
        return;
      }
      if (action === 'example') {
        state.edit.fields = game === 'top'
          ? [Array.from({ length: 12 }, (_, index) => index + 1)]
          : [[11, 12, 21, 24], [6, 7], [1]];
      }
      if (action === 'reset-ticket') state.edit = editor();
      if (action === 'edit-ticket') state.edit = editor(state.tickets.find(ticket => ticket.id === id));
      if (action === 'remove-ticket') {
        state.tickets = state.tickets.filter(ticket => ticket.id !== id);
        for (const group of Object.keys(state.compareGroups)) {
          state.compareGroups[group] = state.compareGroups[group].filter(other => other !== id);
        }
        if (state.edit.id === id) state.edit = editor();
        persistTickets();
      }
      if (action === 'save-proposal') {
        const proposal = state.proposals[Number(button.dataset.index)];
        proposal.tickets.forEach((ticket, index) => state.tickets.push({
          id: crypto.randomUUID(), label: `${proposal.title} · линия ${index + 1}`,
          fields: normalizeTicket(game, ticket.fields ?? ticket), quantity: 1, active: true,
        }));
        persistTickets();
        proposal.saved = true;
        say(`В «Мои наборы» добавлено ${num(proposal.tickets.length)} линий.`);
      }
      if (action === 'save-generated') saveGenerated(button.dataset.index);
      if (action === 'show-draw' || action === 'open-replay-draw') {
        state.selectedDraw = Number(id);
        if (action === 'open-replay-draw') location.hash = 'archive';
      }
      if (action === 'archive-newer') state.offset = Math.max(0, state.offset - archivePageSize);
      if (action === 'archive-older') state.offset += archivePageSize;
      if (action === 'recent-20' || action === 'all-draws') {
        useRecent(action === 'recent-20' ? smallWindow : state.archive.rows.length);
        state.replay = null;
        state.compare = null;
      }
      if (action === 'run') {
        const range = drawRange();
        if (!range.length) throw new Error('В выбранном диапазоне нет тиражей. Проверьте начало и конец периода.');
        state.replay = replay(game, activeTickets(), range, options());
        state.runOffset = 0;
      }
      if (action === 'run-prev') state.runOffset = Math.max(0, state.runOffset - 30);
      if (action === 'run-next') state.runOffset += 30;
      if (action === 'compare') {
        const range = drawRange();
        if (!range.length) throw new Error('В выбранном диапазоне нет тиражей. Проверьте начало и конец периода.');
        state.compare = ['a', 'b'].map(group => {
          const tickets = state.tickets.filter(ticket => state.compareGroups[group].includes(ticket.id));
          return { ...replay(game, tickets, range, options()), coverage: coverage(game, tickets) };
        });
      }
      if (action === 'read-local') return remote('archive', undefined, data => {
        receive(data);
        say('Архивы перечитаны.');
      }, 'Читаю локальные архивы…');
      if (action === 'refresh') return remote('refresh', {}, data => {
        const followLatest = Number(state.scenario.end) === (state.archive.rows.at(-1)?.id ?? 0);
        receive(data);
        if (followLatest) state.scenario.end = state.archive.rows.at(-1)?.id ?? '';
        state.offset = 0;
        if (data.refreshFailed) say('Сайт не подтвердил обновление. Сохранённые тиражи доступны.', true);
        else say(`Последний подтверждённый тираж ${idLabel(data.latestOfficial)}. Добавлено новых ${num(data.newCount)}.`);
      }, 'Сверяю последние тиражи с НЛОТО…');
      if (action === 'settlements' || action === 'single-settlement' || action === 'proposal-settlements') {
        const range = action === 'proposal-settlements' ? state.archive.rows.slice(-smallWindow) : drawRange();
        if (action !== 'single-settlement' && !range.length) throw new Error('В выбранном диапазоне нет тиражей.');
        const batch = action === 'single-settlement' ? [Number(id)] : range
          .filter(draw => !draw.verified).slice(-smallWindow).map(draw => draw.id);
        if (!batch.length) { say('Карточки выбранных тиражей уже сверены.'); return; }
        return remote('settlements', { ids: batch }, data => {
          receive(data);
          const unresolved = data.unresolvedIds ?? [];
          say(`Сверено ${num(data.enrichedCount ?? batch.length - unresolved.length)}. ${unresolved.length ? `Остались без подтверждения ${unresolved.map(idLabel).join(', ')}.` : ''}`);
        }, 'Загружаю официальные карточки тиражей…');
      }
      render();
    } catch (error) { say(error.message, true); }
  });
  dialog.addEventListener('click', event => {
    if (event.target === dialog || event.target.closest('[data-close-help]')) dialog.close();
  });
  dialog.addEventListener('close', () => {
    if (helpTrigger?.isConnected) helpTrigger.focus();
    helpTrigger = null;
  });
  window.addEventListener('hashchange', () => { say(''); render(); });
  window.addEventListener('fortune-lottery-live', event => {
    state.live = event.detail;
    updateArchiveLabels();
    if (state.live?.loadArchive || (state.live?.enabled && state.liveLoadError)) {
      state.liveQueued = true;
      void loadLiveArchive();
    }
  });
  render();
  remote('archive', undefined, data => { receive(data, true); say(''); }, 'Читаю локальные архивы…');
}

startCalculator();
