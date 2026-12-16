// Daily — щоденник стану, думок та вдячності

const APP_VERSION = 'v1.8';
const STORAGE_ENTRIES = 'daily-entries';

// Психологічний стан — у circumplex.js, фізичний — у body.js

const MIN_GRATITUDE_ROWS = 1;

// ---------- Сховище ----------

function loadEntries() {
  try {
    const raw = localStorage.getItem(STORAGE_ENTRIES);
    return migrateEntries(raw ? JSON.parse(raw) : {});
  } catch {
    return {};
  }
}

// Старі шкали (настрій, психологічний стан 1–8, енергія, фізичний стан 1–8)
// замінені циркумплексом і питаннями про тіло.
// Їхні значення лишаються в записі, але більше не показуються
function migrateEntries(data) {
  Object.values(data).forEach((entry) => {
    delete entry.emotions;
    // Тестова версія з трьома моделями: лишаємо тільки циркумплекс
    if (entry.psych) {
      if (entry.psych.circumplex && !entry.state) entry.state = entry.psych.circumplex;
      delete entry.psych;
    }
  });
  return data;
}

let entries = loadEntries();

function saveEntries() {
  localStorage.setItem(STORAGE_ENTRIES, JSON.stringify(entries));
}

function isEntryEmpty(entry) {
  return !entry.state
    && !entry.body
    && !entry.factors
    && !(entry.thoughts || []).length
    && !(entry.gratitude || []).some((g) => g.trim());
}

function getEntry(date) {
  return entries[date] || { state: null, body: null, factors: null, rated: false, gratitude: [], thoughts: [] };
}

function updateEntry(date, changes) {
  const entry = { ...getEntry(date), ...changes, updatedAt: new Date().toISOString() };
  if (isEntryEmpty(entry)) {
    delete entries[date];
  } else {
    entries[date] = entry;
  }
  saveEntries();
  flashSaved();
}

// ---------- Дати ----------

function toISODate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function fromISODate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function shiftDate(s, days) {
  const d = fromISODate(s);
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

function todayISO() {
  return toISODate(new Date());
}

function capitalize(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function formatDate(s, weekday) {
  const date = fromISODate(s);
  const options = { weekday, day: 'numeric', month: 'long' };
  if (date.getFullYear() !== new Date().getFullYear()) options.year = 'numeric';
  return date.toLocaleDateString('uk-UA', options);
}

function formatLongDate(s) {
  return formatDate(s, 'long');
}

function nowTime() {
  return new Date().toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' });
}

// ---------- Вкладки та модальні вікна ----------

document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

function switchTab(tab) {
  document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${tab}`));
  if (tab === 'tasks') {
    renderTasks();
    // Відкрили з пуша на «Щоденнику» — ранковий звіт чекає першого переходу на «Задачі»
    showDayReport();
  }
  if (tab === 'stats') renderStats();
  window.scrollTo(0, 0);
}

document.querySelectorAll('[data-close-modal]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.getElementById(btn.dataset.closeModal).hidden = true;
    // Повернулись з пункту налаштувань — оновлюємо значення в списку
    if (!document.getElementById('settings-modal').hidden) renderSettingsList();
  });
});

// ---------- Сьогодні ----------

let currentDate = todayISO();

const dateLabel = document.getElementById('date-label');

// Крапка під днем: зелена — день оцінено, сіра — є записи, але оцінки ще немає
const todayWeek = createWeekPicker(document.getElementById('today-week'), {
  statusFor: (date) => (entries[date]?.rated ? 'done' : entries[date] ? 'open' : 'none'),
});

// Обраний день спільний для «Сьогодні» і «Задач»
function setDate(date) {
  currentDate = date;
  renderToday();
  renderTasks();
}

function renderToday() {
  const entry = getEntry(currentDate);
  todayWeek.render();
  // Підпис дня видно лише під час кроків оцінки, коли тиждень сховано
  const isToday = currentDate === todayISO();
  dateLabel.textContent = isToday ? `Сьогодні, ${formatLongDate(currentDate)}` : capitalize(formatLongDate(currentDate));

  renderGratitude(entry.gratitude || []);
  showRateStep(entry.rated ? 'summary' : 'intro');
  renderThoughts(entry.thoughts || []);
  document.getElementById('save-status').classList.remove('visible');
}

// ---------- Оцінити день ----------

const RATE_STEPS = ['state', 'body', 'factors', 'gratitude'];

function showRateStep(step) {
  RATE_STEPS.forEach((s) => {
    document.getElementById(`rate-step-${s}`).hidden = s !== step;
  });
  document.getElementById('rate-intro').hidden = step !== 'intro';
  document.getElementById('rate-summary').hidden = step !== 'summary';
  // Під час проходження кроків панель вибору дня ховаємо, щоб не відволікала
  document.getElementById('tab-today').classList.toggle('rating', RATE_STEPS.includes(step));
  if (RATE_STEPS.includes(step)) window.scrollTo(0, 0);
  if (step === 'state') {
    resetStateScreen(getEntry(currentDate).state);
    renderStateStep();
  }
  if (step === 'body') renderBodyStep();
  if (step === 'factors') renderFactorsStep();

  const progress = document.getElementById('rate-progress');
  if (step === 'intro') {
    progress.textContent = '';
    progress.classList.remove('done');
  } else if (step === 'summary') {
    renderRateSummary();
    progress.textContent = '✓ Оцінено';
    progress.classList.add('done');
  } else {
    progress.textContent = `Крок ${RATE_STEPS.indexOf(step) + 1} з ${RATE_STEPS.length}`;
    progress.classList.remove('done');
  }
  updateStepButtons();
}

function updateStepButtons() {
  const entry = getEntry(currentDate);
  document.querySelector('#rate-step-state .primary-btn').disabled = !isStateFilled(entry.state);
  document.querySelector('#rate-step-body .primary-btn').disabled = !isBodyFilled(entry.body);
  document.querySelector('#rate-step-factors .primary-btn').disabled = !isFactorsFilled(entry.factors);
  document.getElementById('rate-done-btn').disabled = !(entry.gratitude || []).some((g) => g.trim());
}

document.querySelectorAll('[data-next-step]').forEach((btn) => {
  btn.addEventListener('click', () => {
    showRateStep(btn.dataset.nextStep);
    if (btn.dataset.nextStep === 'gratitude') {
      const empty = [...gratitudeList.querySelectorAll('input')].find((i) => !i.value.trim());
      if (empty) empty.focus();
    }
  });
});

document.getElementById('rate-done-btn').addEventListener('click', () => {
  updateEntry(currentDate, { rated: true });
  todayWeek.render();
  renderGratitude(getEntry(currentDate).gratitude || []);
  showRateStep('summary');
});

document.getElementById('rate-start-btn').addEventListener('click', () => showRateStep(RATE_STEPS[0]));

document.getElementById('rate-edit-btn').addEventListener('click', () => showRateStep(RATE_STEPS[0]));

function renderRateSummary() {
  const entry = getEntry(currentDate);

  const stateEl = document.getElementById('summary-state');
  stateEl.innerHTML = '';
  if (isStateFilled(entry.state)) {
    const zone = CIRCUMPLEX_ZONES[entry.state.zone];
    const { v, a } = stateScores(entry.state);
    stateEl.innerHTML = `
      ${stateMiniMap(entry.state)}
      <div class="summary-state-info">
        <div class="stat-label">Психологічно</div>
        <div class="summary-state-title"></div>
        <div class="summary-state-words"></div>
        <div class="summary-state-scores">Приємність <b>${formatScore(v)}</b> · Енергія <b>${formatScore(a)}</b></div>
      </div>`;
    const title = stateEl.querySelector('.summary-state-title');
    title.textContent = zone.name;
    title.style.color = zone.text;
    stateEl.querySelector('.summary-state-words').textContent = entry.state.words.join(' · ');
  }

  const bodyEl = document.getElementById('summary-body');
  bodyEl.innerHTML = '';
  if (isBodyFilled(entry.body)) {
    bodyEl.innerHTML = `
      <div class="body-index"><b></b><span>/100</span></div>
      <div>
        <div class="stat-label">Фізично · індекс тіла</div>
        <ul class="summary-body-parts"></ul>
      </div>`;
    bodyEl.querySelector('.body-index b').textContent = bodyIndex(entry.body);
    const parts = bodyEl.querySelector('.summary-body-parts');
    bodySummaryParts(entry.body).forEach((text) => {
      const li = document.createElement('li');
      li.textContent = text;
      parts.appendChild(li);
    });
  }

  const factorsEl = document.getElementById('summary-factors');
  factorsEl.innerHTML = '';
  if (isFactorsFilled(entry.factors)) {
    factorsEl.innerHTML = `
      <div>
        <div class="stat-label">Що вплинуло</div>
        <div class="summary-factor-items"></div>
        <div class="summary-factor-why"></div>
      </div>`;
    factorsEl.querySelector('.summary-factor-items').textContent = entry.factors.items.map(factorLabel).join(' · ');
    factorsEl.querySelector('.summary-factor-why').textContent = entry.factors.why?.trim() || '';
  }

  const list = document.getElementById('summary-gratitude');
  list.innerHTML = '';
  (entry.gratitude || []).filter((g) => g.trim()).forEach((g) => {
    const li = document.createElement('li');
    li.textContent = g;
    list.appendChild(li);
  });
}

// ---------- Психологічний стан ----------

function renderStateStep() {
  renderState(document.getElementById('state-body'), getEntry(currentDate).state, (state) => {
    updateEntry(currentDate, { state });
    renderStateStep();
    updateStepButtons();
  });
}

// ---------- Фізичний стан ----------

function renderBodyStep() {
  renderBody(document.getElementById('body-form'), getEntry(currentDate).body, (body) => {
    updateEntry(currentDate, { body });
    renderBodyStep();
    updateStepButtons();
  });
}

// ---------- Що вплинуло ----------

function renderFactorsStep() {
  renderFactors(document.getElementById('factors-form'), getEntry(currentDate).factors, (factors, options = {}) => {
    updateEntry(currentDate, { factors });
    if (!options.silent) renderFactorsStep();
    updateStepButtons();
  });
}

// ---------- Вдячність ----------

const gratitudeList = document.getElementById('gratitude-list');

function renderGratitude(items) {
  gratitudeList.innerHTML = '';
  const filled = items.filter((g) => g.trim());
  const rows = Math.max(MIN_GRATITUDE_ROWS, filled.length);
  for (let i = 0; i < rows; i++) {
    addGratitudeRow(filled[i] || '', i);
  }
}

function addGratitudeRow(value, index) {
  const row = document.createElement('div');
  row.className = 'gratitude-row';

  const num = document.createElement('span');
  num.className = 'gratitude-num';
  num.textContent = index + 1;

  const input = document.createElement('input');
  input.type = 'text';
  input.value = value;
  input.placeholder = 'Я вдячний за...';
  input.addEventListener('input', saveGratitude);

  row.append(num, input);

  if (index >= MIN_GRATITUDE_ROWS) {
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'gratitude-remove';
    remove.title = 'Прибрати';
    remove.textContent = '✕';
    remove.addEventListener('click', () => {
      row.remove();
      saveGratitude();
      renderGratitude(getEntry(currentDate).gratitude || []);
    });
    row.appendChild(remove);
  }

  gratitudeList.appendChild(row);
  return input;
}

function saveGratitude() {
  const values = [...gratitudeList.querySelectorAll('input')].map((i) => i.value);
  // Порожні рядки в кінці не зберігаємо, але проміжні лишаємо, щоб нумерація не стрибала
  while (values.length && !values[values.length - 1].trim()) values.pop();
  updateEntry(currentDate, { gratitude: values });
  updateStepButtons();
}

document.getElementById('add-gratitude-btn').addEventListener('click', () => {
  const count = gratitudeList.querySelectorAll('.gratitude-row').length;
  addGratitudeRow('', count).focus();
});

// ---------- Думки ----------

const thoughtsList = document.getElementById('thoughts-list');
const thoughtInput = document.getElementById('thought-input');

function renderThoughts(thoughts) {
  updateThoughtsButton(thoughts.length);
  thoughtsList.innerHTML = '';
  // Найновіші зверху, одразу під полем вводу
  [...thoughts].reverse().forEach((thought) => {
    const item = document.createElement('div');
    item.className = 'thought';

    const head = document.createElement('div');
    head.className = 'thought-head';
    head.innerHTML = `<span>${thought.time || ''}</span>`;

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'thought-remove';
    remove.title = 'Видалити думку';
    remove.textContent = '✕';
    // Підтвердження другим тапом: confirm() не показується у застосунку з початкового екрана iOS
    let confirmTimer = null;
    remove.addEventListener('click', () => {
      if (!remove.classList.contains('confirming')) {
        remove.classList.add('confirming');
        remove.textContent = 'Видалити?';
        confirmTimer = setTimeout(() => {
          remove.classList.remove('confirming');
          remove.textContent = '✕';
        }, 3000);
        return;
      }
      clearTimeout(confirmTimer);
      const rest = getEntry(currentDate).thoughts.filter((t) => t.id !== thought.id);
      updateEntry(currentDate, { thoughts: rest });
      renderThoughts(rest);
    });
    head.appendChild(remove);

    const text = document.createElement('div');
    text.className = 'thought-text';
    text.textContent = thought.text;
    text.title = 'Натисніть, щоб редагувати';
    text.addEventListener('click', () => startEditThought(item, text, thought));

    item.append(head, text);
    thoughtsList.appendChild(item);
  });
}

function startEditThought(item, textEl, thought) {
  const area = document.createElement('textarea');
  area.className = 'thought-edit';
  area.rows = Math.max(2, thought.text.split('\n').length);
  area.value = thought.text;
  textEl.replaceWith(area);
  area.focus();

  const finish = () => {
    const value = area.value.trim();
    const thoughts = getEntry(currentDate).thoughts.map((t) => (t.id === thought.id ? { ...t, text: value } : t))
      .filter((t) => t.text);
    updateEntry(currentDate, { thoughts });
    renderThoughts(thoughts);
  };
  area.addEventListener('blur', finish, { once: true });
}

// ---------- Історія думок ----------
// Усі думки за днями, найновіші зверху; у картці дня — стан, справи й зірки, індекс тіла

const thoughtsHistory = document.getElementById('thoughts-history');
const thoughtsSearch = document.getElementById('thoughts-search');

function pluralThoughts(n) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return 'думка';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'думки';
  return 'думок';
}

function totalThoughts() {
  return Object.values(entries).reduce((sum, e) => sum + (e.thoughts || []).filter((t) => t.text).length, 0);
}

function updateThoughtsTotal() {
  const badge = document.getElementById('thoughts-total');
  const total = totalThoughts();
  badge.hidden = !total;
  badge.textContent = total;
}

function dayInfoChips(date) {
  const entry = entries[date] || {};
  const chips = [];
  if (isStateFilled(entry.state)) {
    const zone = CIRCUMPLEX_ZONES[entry.state.zone];
    const label = entry.state.zone === 'neutral' ? zone.name : entry.state.words.join(' · ');
    chips.push({ text: `${zone.dot} ${label}`, style: `background:${zone.bg};color:${zone.text}` });
  } else {
    chips.push({ text: 'День не оцінено', cls: 'neutral' });
  }
  const done = doneCountOn(date);
  if (done) {
    const stars = chartDayStars({ date, done });
    chips.push(stars
      ? { text: `${'★'.repeat(stars)} ${done} ${pluralTasks(done)}`, cls: 'stars' }
      : { text: `${done} ${pluralTasks(done)}`, cls: 'neutral' });
  }
  if (isBodyFilled(entry.body)) chips.push({ text: `Тіло ${Math.round(bodyIndex(entry.body))}`, cls: 'neutral' });
  return chips;
}

function renderThoughtsHistory() {
  const list = document.getElementById('thoughts-history-list');
  const query = thoughtsSearch.value.trim().toLowerCase();
  list.innerHTML = '';
  const today = todayISO();
  const days = Object.keys(entries).sort().reverse();
  let shown = 0;
  days.forEach((date) => {
    const thoughts = (entries[date].thoughts || [])
      .filter((t) => t.text && (!query || t.text.toLowerCase().includes(query)))
      .reverse();
    if (!thoughts.length) return;
    shown++;
    const day = document.createElement('section');
    day.className = 'history-day';
    const title = date === today ? `Сьогодні, ${formatDayMonth(date)}` : capitalize(formatDate(date, 'short'));
    day.innerHTML = `
      <div class="history-day-head"><b></b><span>${thoughts.length} ${pluralThoughts(thoughts.length)}</span></div>
      <button type="button" class="history-day-card">
        <span class="history-day-info"></span>
      </button>`;
    day.querySelector('b').textContent = title;
    const card = day.querySelector('.history-day-card');
    const info = day.querySelector('.history-day-info');
    dayInfoChips(date).forEach((c) => {
      const chip = document.createElement('span');
      chip.className = `history-chip ${c.cls || ''}`;
      if (c.style) chip.style.cssText = c.style;
      chip.textContent = c.text;
      info.appendChild(chip);
    });
    thoughts.forEach((t) => {
      const item = document.createElement('span');
      item.className = 'history-thought';
      item.innerHTML = '<time></time><span></span>';
      item.querySelector('time').textContent = t.time || '';
      item.querySelector('span').textContent = t.text;
      card.appendChild(item);
    });
    // Тап по дню — відкриваємо його в «Щоденнику»
    card.addEventListener('click', () => {
      thoughtsHistory.hidden = true;
      document.getElementById('thoughts-modal').hidden = true;
      setDate(date);
      switchTab('today');
    });
    list.appendChild(day);
  });
  if (!shown) {
    list.innerHTML = `<p class="card-hint history-empty">${query ? 'Нічого не знайдено.' : 'Тут з\'являться всі ваші думки, згруповані за днями.'}</p>`;
  }
}

document.getElementById('open-thoughts-history').addEventListener('click', () => {
  thoughtsSearch.value = '';
  renderThoughtsHistory();
  thoughtsHistory.hidden = false;
  thoughtsHistory.scrollTop = 0;
});
thoughtsSearch.addEventListener('input', renderThoughtsHistory);

function updateThoughtsButton(count) {
  updateThoughtsTotal();
  const badge = document.getElementById('thoughts-count');
  badge.hidden = !count;
  badge.textContent = count;
}

document.getElementById('open-thoughts-btn').addEventListener('click', () => {
  const isToday = currentDate === todayISO();
  document.getElementById('thoughts-date').textContent = isToday
    ? `Сьогодні, ${formatLongDate(currentDate)}`
    : capitalize(formatLongDate(currentDate));
  renderThoughts(getEntry(currentDate).thoughts || []);
  document.getElementById('thoughts-modal').hidden = false;
});

document.getElementById('add-thought-btn').addEventListener('click', () => {
  const text = thoughtInput.value.trim();
  if (!text) {
    thoughtInput.focus();
    return;
  }
  const thought = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), time: nowTime(), text };
  const thoughts = [...(getEntry(currentDate).thoughts || []), thought];
  updateEntry(currentDate, { thoughts });
  thoughtInput.value = '';
  renderThoughts(thoughts);
});

let savedTimer = null;
function showToast(text, duration = 1500) {
  const el = document.getElementById('save-status');
  el.textContent = text;
  el.classList.add('visible');
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => el.classList.remove('visible'), duration);
}

function flashSaved() {
  showToast('Збережено ✓');
}

// ---------- Статистика ----------

let statsDays = 7;

document.querySelectorAll('.period-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    statsDays = Number(btn.dataset.days);
    document.querySelectorAll('.period-btn').forEach((b) => b.classList.toggle('active', b === btn));
    renderStats();
  });
});

function periodDates(days) {
  const today = todayISO();
  const result = [];
  for (let i = days - 1; i >= 0; i--) result.push(shiftDate(today, -i));
  return result;
}

function average(values) {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

function currentStreak() {
  let date = todayISO();
  if (!entries[date]) date = shiftDate(date, -1);
  let streak = 0;
  while (entries[date]) {
    streak++;
    date = shiftDate(date, -1);
  }
  return streak;
}

function periodStateScores(periodEntries) {
  return periodEntries.filter((e) => isStateFilled(e.state)).map((e) => stateScores(e.state));
}

// Бал стану (-5…+5) як частка від 0 до 1 — для графіка
function stateShare(entry, key) {
  return entry && isStateFilled(entry.state) ? (stateScores(entry.state)[key] + CIRCUMPLEX_RANGE) / (2 * CIRCUMPLEX_RANGE) : null;
}

function renderStats() {
  const dates = periodDates(statsDays);
  const periodEntries = dates.map((d) => entries[d]).filter(Boolean);
  const gratitudeCount = periodEntries.reduce((sum, e) => sum + (e.gratitude || []).filter((g) => g.trim()).length, 0);

  const fmt = (v, max, digits = 1) => (v == null ? '—' : `${v.toFixed(digits)}<span class="stat-max">/${max}</span>`);
  const fmtNumber = (v) => (v == null ? '—' : v.toFixed(1));
  const bodies = periodEntries.map((e) => e.body).filter(isBodyFilled);
  const sleepAvg = average(bodies.map((b) => b.sleepHours).filter((h) => h != null));
  const fmtScore = (v) => (v == null ? '—' : formatScore(Math.round(v * 10) / 10));
  const scores = periodStateScores(periodEntries);
  const pleasant = scores.length ? `${Math.round((scores.filter((s) => s.v > 0).length / scores.length) * 100)}%` : '—';

  const tiles = [
    { value: fmtScore(average(scores.map((s) => s.v))), label: 'Середня приємність' },
    { value: fmtScore(average(scores.map((s) => s.a))), label: 'Середня енергія' },
    { value: fmt(average(bodies.map(bodyIndex)), 100, 0), label: 'Індекс тіла' },
    { value: fmtNumber(average(bodies.map((b) => b.pain))), label: 'Середній біль (0–10)' },
    { value: sleepAvg == null ? '—' : formatHours(Math.round(sleepAvg * 10) / 10), label: 'Середній сон' },
    { value: pleasant, label: 'Приємних днів' },
    { value: `${periodEntries.length}/${statsDays}`, label: 'Днів із записами' },
    { value: `${currentStreak()} 🔥`, label: 'Днів поспіль' },
    { value: gratitudeCount, label: 'Подяк за період' },
  ];
  document.getElementById('stats-summary').innerHTML = tiles
    .map((t) => `<div class="stat-tile"><div class="stat-value">${t.value}</div><div class="stat-label">${t.label}</div></div>`)
    .join('');

  safeRender('Стан по днях', () => drawChart(dates));
  safeRender('Що впливає', () => renderFactorStats(periodEntries));
  safeRender('Статистика задач', () => renderTaskStats(dates));
}

// Перемикач «Щоденник | Задачі» на вкладці статистики; вибір запам'ятовуємо
const STORAGE_STATS_VIEW = 'daily-stats-view';

function setStatsView(view) {
  document.querySelectorAll('#stats-switch .segment').forEach((btn) => {
    const active = btn.dataset.stats === view;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', active);
  });
  document.getElementById('stats-diary').hidden = view !== 'diary';
  document.getElementById('stats-tasks').hidden = view !== 'tasks';
  try {
    localStorage.setItem(STORAGE_STATS_VIEW, view);
  } catch {}
  // Полотна графіків малюються за розміром, тож перемальовуємо, коли вони знову видимі
  if (view === 'diary') drawChart(periodDates(statsDays));
  if (view === 'tasks') renderTaskStats(periodDates(statsDays));
}

document.querySelectorAll('#stats-switch .segment').forEach((btn) => {
  btn.addEventListener('click', () => setStatsView(btn.dataset.stats));
});

(() => {
  let view = 'diary';
  try {
    view = localStorage.getItem(STORAGE_STATS_VIEW) || 'diary';
  } catch {}
  setStatsView(view);
})();

function renderFactorStats(periodEntries) {
  const container = document.getElementById('stats-factors');
  const stats = factorStats(periodEntries);
  if (!stats.length) {
    container.innerHTML = '<p class="card-hint">Тут з\'являться фактори, які найчастіше впливають на ваші дні, — щойно ви оціните кілька днів.</p>';
    return;
  }
  container.innerHTML = '';
  stats.forEach((s) => {
    const factor = findFactor(s.id);
    const v = average(s.valences);
    const row = document.createElement('div');
    row.className = 'factor-stat-row';
    row.innerHTML = `
      <span class="factor-stat-name"></span>
      <span class="factor-stat-counts"><span class="up">👍 ${s.up}</span><span class="down">👎 ${s.down}</span></span>
      <span class="factor-stat-v" title="Середня приємність у ці дні">${v == null ? '—' : formatScore(Math.round(v * 10) / 10)}</span>`;
    row.querySelector('.factor-stat-name').textContent = `${factor.emoji} ${factor.name}`;
    container.appendChild(row);
  });
  const hint = document.createElement('p');
  hint.className = 'card-hint factor-stat-hint';
  hint.textContent = 'Праворуч — середня приємність стану в дні з цим фактором';
  container.appendChild(hint);
}

function drawChart(dates) {
  const styles = getComputedStyle(document.documentElement);
  const color = (name) => styles.getPropertyValue(name).trim();
  // Шкали різні, тому малюємо частку від найгіршого до найкращого
  drawLineChart(document.getElementById('stats-chart'), dates, [
    { color: color('--accent-green'), valueAt: (d) => (isBodyFilled(entries[d]?.body) ? bodyIndex(entries[d].body) / 100 : null) },
    { color: color('--accent-warm'), valueAt: (d) => stateShare(entries[d], 'a') },
    { color: color('--accent'), valueAt: (d) => stateShare(entries[d], 'v') },
  ]);
}

window.addEventListener('resize', () => {
  if (!document.getElementById('tab-stats').classList.contains('active')) return;
  drawChart(periodDates(statsDays));
  renderTaskStats(periodDates(statsDays));
});

// ---------- Резервна копія ----------

const backupStatus = document.getElementById('backup-status');

// Налаштування — список пунктів, як в iOS; кожен відкривається окремим екраном поверх списку
function renderSettingsList() {
  const reminder = loadReminder();
  document.getElementById('settings-reminder-value').textContent = reminder.enabled ? reminder.time : 'Вимкнено';
  document.getElementById('settings-stars-value').textContent = tiersOn(shiftDate(todayISO(), 1)).join(' · ');
}

document.getElementById('open-settings-btn').addEventListener('click', () => {
  renderSettingsList();
  document.getElementById('settings-modal').hidden = false;
});

document.querySelectorAll('[data-open-settings]').forEach((row) => {
  row.addEventListener('click', () => {
    const id = row.dataset.openSettings;
    if (id === 'settings-backup') backupStatus.textContent = `Записів: ${Object.keys(entries).length}`;
    if (id === 'settings-stars') renderStarTierSettings();
    const screen = document.getElementById(id);
    screen.hidden = false;
    screen.scrollTop = 0;
  });
});

document.getElementById('export-btn').addEventListener('click', async () => {
  const data = { app: 'daily', version: APP_VERSION, exportedAt: new Date().toISOString(), entries, tasks: taskStore, shop: shopStore };
  const json = JSON.stringify(data, null, 2);
  const fileName = `daily-backup-${todayISO()}.json`;
  const file = new File([json], fileName, { type: 'application/json' });

  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Daily — резервна копія' });
      backupStatus.textContent = 'Копію експортовано ✓';
      return;
    }
  } catch (err) {
    if (err.name === 'AbortError') return;
  }

  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  backupStatus.textContent = 'Копію збережено ✓';
});

const importFile = document.getElementById('import-file');
document.getElementById('import-btn').addEventListener('click', () => importFile.click());

importFile.addEventListener('change', async () => {
  const file = importFile.files[0];
  importFile.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!data.entries || typeof data.entries !== 'object') throw new Error('bad format');
    const imported = migrateEntries(data.entries);
    const count = Object.keys(imported).length;
    Object.entries(imported).forEach(([date, entry]) => {
      entries[date] = mergeEntries(entries[date], entry);
    });
    saveEntries();
    if (data.tasks) {
      taskStore = mergeTaskStores(taskStore, data.tasks);
      saveTasks();
    }
    if (data.shop) {
      shopStore = mergeShopStores(shopStore, data.shop);
      saveShop();
    }
    renderToday();
    renderTasks();
    backupStatus.textContent = `Імпортовано ${count} записів${data.tasks ? ` і ${data.tasks.tasks?.length || 0} задач` : ''} ✓`;
  } catch {
    backupStatus.textContent = 'Не вдалося прочитати файл. Це точно резервна копія Daily?';
  }
});

function mergeEntries(existing, incoming) {
  if (!existing) return incoming;
  const unique = (arr) => [...new Set(arr)];
  const thoughts = [...(existing.thoughts || [])];
  (incoming.thoughts || []).forEach((t) => {
    if (!thoughts.some((e) => e.id === t.id)) thoughts.push(t);
  });
  return {
    ...existing,
    body: existing.body || incoming.body || null,
    factors: existing.factors || incoming.factors || null,
    state: existing.state || incoming.state || null,
    rated: Boolean(existing.rated || incoming.rated),
    gratitude: unique([...(existing.gratitude || []), ...(incoming.gratitude || [])].filter((g) => g.trim())),
    thoughts,
  };
}

// ---------- Ініціалізація ----------

renderToday();
const startupPenalties = settlePenalties();
renderTasks();
// За замовчуванням відкриваються «Задачі»; з нагадування про оцінку дня — «Щоденник»
if (location.hash === '#today') {
  switchTab('today');
  history.replaceState(null, '', location.pathname + location.search);
  announcePenalties(startupPenalties);
} else {
  // Ранковий звіт за вчора; тост про штрафи — вже після нього
  showDayReport(() => announcePenalties(startupPenalties));
}

// Якщо застосунок лишався відкритим через північ — повертаємось на новий день
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  const today = todayISO();
  if (lastSeenToday !== today) {
    const missed = settlePenalties();
    showDayReport(() => announcePenalties(missed));
  } else {
    // Відкрили вночі, а повернулись уже зранку — звіт за вчора ще не показували
    showDayReport();
  }
  if (lastSeenToday !== today && currentDate === lastSeenToday) setDate(today);
  lastSeenToday = today;
});
let lastSeenToday = todayISO();

const appVersionEl = document.getElementById('app-version');
if (appVersionEl) appVersionEl.textContent = APP_VERSION;

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}
