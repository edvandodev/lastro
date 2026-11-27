'use strict';

const storageKey = 'lastro:ledger:v1';
const maxAmount = 99_999_999_999;
const maxEntries = 20_000;
const byId = (id) => document.getElementById(id);
const moneyFormatter = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const amountFormatter = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const monthFormatter = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' });
const shortMonthFormatter = new Intl.DateTimeFormat('pt-BR', { month: 'short' });
const dateFormatter = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' });
const axisFormatter = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 2 });
const money = (cents) => moneyFormatter.format(cents / 100);
const titleCase = (value) => value.charAt(0).toLocaleUpperCase('pt-BR') + value.slice(1);
const twoDigits = (number) => String(number).padStart(2, '0');
const icon = (name) => `<svg aria-hidden="true"><use href="#${name}"/></svg>`;

const categories = {
  expense: {
    food: ['Alimentação', 'food', 'food'],
    market: ['Mercado', 'cart', 'market'],
    transport: ['Transporte', 'car', 'transport'],
    home: ['Moradia', 'home', 'home'],
    health: ['Saúde', 'heart', 'health'],
    leisure: ['Lazer', 'spark', 'leisure'],
    other: ['Outros', 'wallet', 'neutral'],
  },
  income: {
    salary: ['Salário', 'wallet', 'income'],
    shift: ['Plantão', 'medical', 'income'],
    service: ['Serviços', 'medical', 'income'],
    other: ['Outros', 'in', 'income'],
  },
};

function localDateKey(date = new Date()) {
  return `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`;
}

function parseDate(value) {
  return new Date(`${value}T12:00:00`);
}

function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && value >= '1900-01-01' && value <= '2199-12-31' && localDateKey(parseDate(value)) === value;
}

function parseAmount(value) {
  const clean = value.trim();
  if (!/^(?:\d+(?:[,.]\d{1,2})?|\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|[,.]\d{1,2})$/.test(clean)) return null;
  const normalized = clean.includes(',') ? clean.replaceAll('.', '').replace(',', '.') : clean.replace(/\.(?=\d{3}(?:\.|$))/g, '');
  const [whole, fraction = ''] = normalized.split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents > 0 && cents <= maxAmount ? cents : null;
}

function entryCount(count) {
  return `${count} ${count === 1 ? 'lançamento' : 'lançamentos'}`;
}

function validEntry(entry) {
  return entry && typeof entry.id === 'string' && /^[a-z0-9-]{1,80}$/i.test(entry.id)
    && Object.hasOwn(categories, entry.type) && Object.hasOwn(categories[entry.type], entry.category)
    && typeof entry.name === 'string' && entry.name.length <= 64 && entry.name.trim().length > 0
    && validDate(entry.date) && Number.isInteger(entry.amount) && entry.amount > 0 && entry.amount <= maxAmount;
}

function parseLedger(text) {
  const ledger = JSON.parse(text);
  if (ledger?.version !== 1 || !Array.isArray(ledger.entries) || ledger.entries.length > maxEntries) throw new Error('Invalid ledger');
  const ids = new Set();
  for (const entry of ledger.entries) {
    if (!validEntry(entry) || ids.has(entry.id)) throw new Error('Invalid entry');
    ids.add(entry.id);
  }
  return ledger.entries;
}

function loadEntries() {
  try {
    const stored = localStorage.getItem(storageKey);
    return stored === null ? null : parseLedger(stored);
  } catch {
    return null;
  }
}

function saveEntries(change) {
  try {
    const stored = localStorage.getItem(storageKey);
    const latest = stored === null ? [] : parseLedger(stored);
    const next = change(latest);
    if (next.length > maxEntries) return 'O limite de lançamentos deste aparelho foi atingido.';
    localStorage.setItem(storageKey, JSON.stringify({ version: 1, entries: next }));
    entries = next;
    return '';
  } catch {
    return 'Não foi possível salvar os dados no aparelho. Verifique o armazenamento do navegador.';
  }
}

const examples = [
  ['expense', 'food', 'Almoço', 26, 18700],
  ['income', 'shift', 'Plantão hospitalar', 25, 450000],
  ['expense', 'market', 'Supermercado', 24, 42360],
  ['expense', 'transport', 'Combustível', 22, 15480],
  ['income', 'service', 'Consultas', 19, 320000],
  ['expense', 'home', 'Condomínio', 18, 156000],
  ['expense', 'health', 'Farmácia', 16, 9565],
  ['income', 'shift', 'Plantão de fim de semana', 12, 230000],
  ['expense', 'home', 'Contas da casa', 10, 34890],
  ['income', 'salary', 'Pagamento da clínica', 6, 485000],
  ['expense', 'home', 'Aluguel', 5, 230000],
  ['expense', 'market', 'Compras da semana', 3, 31245],
];

function demoEntries() {
  const month = localDateKey().slice(0, 7);
  return examples.map(([type, category, name, day, amount], index) => ({
    id: `demo-${index}`, type, category, name, date: `${month}-${twoDigits(day)}`, amount,
  }));
}

let entries = loadEntries();
let selectedMonth = localDateKey().slice(0, 7);
let view = currentView();
let filter = 'all';
let hideBalance = false;
let periodYear = Number(selectedMonth.slice(0, 4));
let editingId = null;
let selectedWeek = null;
let toastTimer;

function currentView() {
  return location.hash === '#lancamentos' ? 'lancamentos' : 'inicio';
}

function monthEntries() {
  return (entries ?? demoEntries()).filter((entry) => entry.date.startsWith(selectedMonth))
    .slice().reverse().sort((first, second) => second.date.localeCompare(first.date));
}

function totalsFor(list) {
  const totals = { income: 0, expense: 0, incomeCount: 0, expenseCount: 0 };
  for (const entry of list) {
    totals[entry.type] += entry.amount;
    totals[`${entry.type}Count`] += 1;
  }
  return totals;
}

function render() {
  const showOverview = view === 'inicio';
  const demo = entries === null;
  byId('page-title').textContent = showOverview ? 'Visão geral' : 'Lançamentos';
  byId('page-subtitle').textContent = demo ? 'Prévia com valores de exemplo.' : 'Toque em um lançamento para editar.';
  byId('page-subtitle').hidden = !demo && showOverview;
  byId('overview-panel').hidden = !showOverview;
  byId('history-panel').hidden = showOverview;
  byId('demo-banner').hidden = !demo;
  const date = parseDate(`${selectedMonth}-01`);
  const monthLabel = titleCase(monthFormatter.format(date));
  byId('month-label').textContent = monthLabel;
  byId('month-short').textContent = `${titleCase(shortMonthFormatter.format(date).replace(/\.$/, ''))} ${date.getFullYear()}`;
  byId('month-label').closest('button').setAttribute('aria-label', monthLabel);
  for (const link of document.querySelectorAll('[data-view]')) {
    if (link.dataset.view === view) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  const list = monthEntries();
  if (showOverview) {
    const totals = totalsFor(list);
    renderBalance(totals);
    byId('income-total').textContent = money(totals.income);
    byId('expense-total').textContent = money(totals.expense);
    byId('income-count').textContent = entryCount(totals.incomeCount);
    byId('expense-count').textContent = entryCount(totals.expenseCount);
    renderChart(list);
    renderEntries(byId('recent-list'), list.slice(0, 5));
  } else {
    renderHistory(list);
  }
}

function renderBalance(totals) {
  const balance = byId('balance-amount');
  balance.textContent = hideBalance ? 'R$ ••••••' : money(totals.income - totals.expense);
  const toggle = byId('balance-toggle');
  toggle.setAttribute('aria-pressed', String(hideBalance));
  toggle.setAttribute('aria-label', hideBalance ? 'Mostrar saldo' : 'Ocultar saldo');
  toggle.innerHTML = icon(hideBalance ? 'eye-off' : 'eye');
}

function renderHistory(list) {
  const filtered = list.filter((entry) => filter === 'all' || entry.type === filter);
  byId('history-count').textContent = entryCount(filtered.length);
  for (const button of document.querySelectorAll('[data-filter]')) {
    button.setAttribute('aria-pressed', String(button.dataset.filter === filter));
  }
  renderEntries(byId('history-list'), filtered, filter !== 'all');
}

function renderEntries(target, list, filtered = false) {
  if (!list.length) {
    target.innerHTML = `<div class="entry-empty"><span class="metric-icon neutral">${icon('list')}</span><h3>${filtered ? 'Nenhum resultado' : 'Nenhum lançamento neste mês'}</h3>${filtered ? '<p>Escolha outro filtro para ver mais lançamentos.</p>' : `<button type="button" class="button secondary" data-open="entry">${icon('plus')}Novo lançamento</button>`}</div>`;
    return;
  }
  const rows = list.map((entry) => {
    const editable = entries !== null;
    const row = document.createElement(editable ? 'button' : 'div');
    row.className = 'entry-row';
    if (editable) {
      row.type = 'button';
      row.dataset.edit = entry.id;
    }
    const [category, categoryIcon, color] = categories[entry.type][entry.category];
    row.innerHTML = `<span class="entry-icon ${color}">${icon(categoryIcon)}</span><span class="entry-info"><span class="entry-title"></span><span class="entry-meta">${category}</span></span><span class="entry-numbers"><span class="entry-amount ${entry.type}"></span><time class="entry-date"></time></span>`;
    row.querySelector('.entry-title').textContent = entry.name;
    row.querySelector('.entry-amount').textContent = `${entry.type === 'income' ? '+' : '−'}${money(entry.amount)}`;
    const time = row.querySelector('time');
    time.dateTime = entry.date;
    time.textContent = dateFormatter.format(parseDate(entry.date)).replace(/\.$/, '');
    return row;
  });
  target.replaceChildren(...rows);
}

function chartStep(maximum) {
  const quarter = maximum / 4;
  const magnitude = 10 ** Math.floor(Math.log10(quarter));
  return Math.max(1, Math.ceil(quarter / magnitude) * magnitude);
}

function weekSummary(week) {
  return `${week.label}: ${money(week.income)} em entradas e ${money(week.expense)} em saídas.`;
}

function renderChart(list) {
  const chart = byId('chart');
  const detail = byId('chart-detail');
  detail.hidden = true;
  if (!list.length) {
    chart.innerHTML = '<div class="chart-empty">O gráfico aparece quando você fizer um lançamento.</div>';
    return;
  }
  const [year, month] = selectedMonth.split('-').map(Number);
  const monthEnd = new Date(year, month, 0).getDate();
  const weeks = [[1, 7], [8, 14], [15, 21], [22, monthEnd]].map(([from, to]) => ({
    label: `${twoDigits(from)}–${twoDigits(to)}`, income: 0, expense: 0,
  }));
  for (const entry of list) {
    const week = Math.min(Math.floor((Number(entry.date.slice(-2)) - 1) / 7), 3);
    weeks[week][entry.type] += entry.amount;
  }
  const step = chartStep(Math.max(...weeks.flatMap(({ income, expense }) => [income, expense])));
  const maximum = step * 4;
  const labels = [4, 3, 2, 1, 0].map((tick) => `<span>${axisFormatter.format(tick * step / 100)}</span>`).join('');
  chart.innerHTML = `<div class="chart-axis" aria-hidden="true">${labels}</div><div class="chart-main"><div class="chart-gridlines" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div><div class="chart-groups"></div></div>`;
  const groups = weeks.map((week, index) => {
    const group = document.createElement('button');
    group.type = 'button';
    group.className = 'chart-group';
    group.setAttribute('aria-label', `Dias ${weekSummary(week)}`);
    group.setAttribute('aria-pressed', String(index === selectedWeek));
    group.innerHTML = `<span class="bars" aria-hidden="true"><span class="bar income" style="height:${week.income / maximum * 100}%"></span><span class="bar expense" style="height:${week.expense / maximum * 100}%"></span></span><span class="chart-label" aria-hidden="true">${week.label}</span>`;
    group.addEventListener('click', () => {
      selectedWeek = selectedWeek === index ? null : index;
      groups.forEach((button, buttonIndex) => button.setAttribute('aria-pressed', String(buttonIndex === selectedWeek)));
      detail.hidden = selectedWeek === null;
      detail.textContent = selectedWeek === null ? '' : `Dias ${weekSummary(week)}`;
    });
    return group;
  });
  chart.querySelector('.chart-groups').append(...groups);
  if (selectedWeek !== null) {
    detail.textContent = `Dias ${weekSummary(weeks[selectedWeek])}`;
    detail.hidden = false;
  }
}

function notify(message) {
  const toast = byId('toast');
  clearTimeout(toastTimer);
  toast.textContent = message;
  toastTimer = setTimeout(() => { toast.textContent = ''; }, 4200);
}

function showMessage(id, message = '') {
  const box = byId(id);
  box.textContent = message;
  box.hidden = !message;
}

const form = byId('entry-form');
const entryDialog = byId('entry-dialog');
const periodDialog = byId('period-dialog');
const settingsDialog = byId('settings-dialog');
const entryDate = byId('entry-date');

function setCategories(type, selected) {
  const options = Object.entries(categories[type]).map(([value, [label]]) => new Option(label, value));
  const select = byId('entry-category');
  select.replaceChildren(...options);
  select.value = selected ?? 'other';
  byId('entry-name').placeholder = type === 'income' ? 'Ex.: Plantão' : 'Ex.: Mercado';
}

function openEntry(entry = null) {
  form.reset();
  const today = localDateKey();
  editingId = entry?.id ?? null;
  const type = entry?.type ?? 'expense';
  form.elements.type.value = type;
  byId('entry-amount').value = entry ? amountFormatter.format(entry.amount / 100) : '';
  byId('entry-name').value = entry?.name ?? '';
  entryDate.value = entry?.date ?? (today.startsWith(selectedMonth) ? today : `${selectedMonth}-01`);
  setCategories(type, entry?.category);
  byId('entry-title').textContent = entry ? 'Editar lançamento' : 'Novo lançamento';
  byId('entry-save').textContent = entry ? 'Salvar alterações' : 'Salvar lançamento';
  byId('entry-demo-note').hidden = entries !== null;
  byId('entry-delete').hidden = !entry;
  byId('delete-confirm').hidden = true;
  form.hidden = false;
  showMessage('entry-error');
  showMessage('delete-error');
  entryDialog.showModal();
}

function finishEntry(message, id) {
  entryDialog.close();
  render();
  if (id) document.querySelector(`[data-edit="${id}"]`)?.focus({ preventScroll: true });
  notify(message);
}

form.addEventListener('change', (event) => {
  if (event.target.name === 'type') setCategories(event.target.value);
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const values = new FormData(form);
  const amount = parseAmount(values.get('amount'));
  const date = values.get('date');
  const name = values.get('name').trim();
  if (!amount) {
    showMessage('entry-error', 'Digite um valor maior que zero, com até duas casas decimais.');
    byId('entry-amount').focus();
    return;
  }
  if (!name || !validDate(date)) {
    showMessage('entry-error', 'Preencha a descrição e uma data válida.');
    return;
  }
  const id = editingId ?? (globalThis.crypto?.randomUUID?.() ?? `lastro-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
  const entry = { id, type: values.get('type'), category: values.get('category'), name, date, amount };
  const message = saveEntries((latest) => {
    if (!editingId) return [...latest, entry];
    return latest.map((existing) => existing.id === id ? entry : existing);
  });
  if (message) {
    showMessage('entry-error', message);
    return;
  }
  if (editingId && !entries.some((existing) => existing.id === id)) {
    finishEntry('Este lançamento já foi excluído.');
    return;
  }
  selectedMonth = date.slice(0, 7);
  selectedWeek = null;
  if (filter !== 'all' && filter !== entry.type) filter = 'all';
  finishEntry(editingId ? 'Alterações salvas.' : 'Lançamento salvo.', editingId);
});

byId('entry-delete').addEventListener('click', () => {
  const entry = entries?.find(({ id }) => id === editingId);
  if (!entry) {
    finishEntry('Este lançamento já foi excluído.');
    return;
  }
  byId('delete-name').textContent = entry.name;
  byId('entry-title').textContent = 'Excluir lançamento';
  form.hidden = true;
  byId('delete-confirm').hidden = false;
  byId('delete-cancel').focus();
});

byId('delete-cancel').addEventListener('click', () => {
  form.hidden = false;
  byId('delete-confirm').hidden = true;
  byId('entry-title').textContent = 'Editar lançamento';
  byId('entry-delete').focus();
});

byId('delete-apply').addEventListener('click', () => {
  const message = saveEntries((latest) => latest.filter(({ id }) => id !== editingId));
  if (message) showMessage('delete-error', message);
  else finishEntry('Lançamento excluído.');
});

function renderPeriod() {
  byId('period-year').textContent = periodYear;
  byId('prev-year').disabled = periodYear <= 1900;
  byId('next-year').disabled = periodYear >= 2199;
  const buttons = Array.from({ length: 12 }, (_, index) => {
    const month = `${periodYear}-${twoDigits(index + 1)}`;
    const date = parseDate(`${month}-01`);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button secondary';
    button.textContent = titleCase(shortMonthFormatter.format(date).replace(/\.$/, ''));
    button.dataset.month = month;
    button.setAttribute('aria-label', titleCase(monthFormatter.format(date)));
    button.setAttribute('aria-pressed', String(month === selectedMonth));
    return button;
  });
  byId('period-months').replaceChildren(...buttons);
}

function chooseMonth(month) {
  selectedMonth = month;
  selectedWeek = null;
  periodDialog.close();
  render();
}

byId('prev-year').addEventListener('click', () => { periodYear -= 1; renderPeriod(); });
byId('next-year').addEventListener('click', () => { periodYear += 1; renderPeriod(); });
byId('current-month').addEventListener('click', () => chooseMonth(localDateKey().slice(0, 7)));

document.addEventListener('click', (event) => {
  const close = event.target.closest('[data-close]');
  if (close) close.closest('dialog').close();
  const edit = event.target.closest('[data-edit]');
  if (edit) {
    const entry = entries?.find(({ id }) => id === edit.dataset.edit);
    if (entry) openEntry(entry);
  }
  const open = event.target.closest('[data-open]')?.dataset.open;
  if (open === 'entry') openEntry();
  if (open === 'settings') {
    showMessage('settings-error');
    settingsDialog.showModal();
  }
  if (open === 'period') {
    periodYear = Number(selectedMonth.slice(0, 4));
    renderPeriod();
    periodDialog.showModal();
  }
  const month = event.target.closest('[data-month]')?.dataset.month;
  if (month) chooseMonth(month);
  const nextFilter = event.target.closest('[data-filter]')?.dataset.filter;
  if (nextFilter) {
    filter = nextFilter;
    renderHistory(monthEntries());
  }
});

window.addEventListener('hashchange', () => {
  view = currentView();
  render();
  window.scrollTo(0, 0);
});

window.addEventListener('storage', (event) => {
  if (event.key === storageKey || event.key === null) {
    entries = loadEntries();
    render();
  }
});

byId('balance-toggle').addEventListener('click', () => {
  hideBalance = !hideBalance;
  renderBalance(totalsFor(monthEntries()));
});

byId('start-empty').addEventListener('click', () => {
  const message = saveEntries((latest) => latest);
  if (message) notify(message);
  else {
    selectedMonth = localDateKey().slice(0, 7);
    selectedWeek = null;
    filter = 'all';
    render();
    notify('Tudo pronto para o primeiro lançamento.');
  }
});

byId('export-button').addEventListener('click', () => {
  const latest = loadEntries();
  if (!latest?.length) {
    showMessage('settings-error', 'Adicione um lançamento antes de exportar.');
    return;
  }
  showMessage('settings-error');
  const file = new Blob([JSON.stringify({ version: 1, entries: latest }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = `lastro-${localDateKey()}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
});

byId('import-button').addEventListener('click', () => byId('import-file').click());
byId('import-file').addEventListener('change', async (event) => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  let imported;
  try {
    if (file.size > 8_000_000) throw new Error('File too big');
    imported = parseLedger(await file.text());
  } catch {
    showMessage('settings-error', 'Selecione um arquivo válido exportado pelo Lastro.');
    return;
  }
  if (!imported.length) {
    showMessage('settings-error', 'Essa cópia não contém lançamentos.');
    return;
  }
  let importedCount = 0;
  const message = saveEntries((latest) => {
    const known = new Set(latest.map(({ id }) => id));
    const newEntries = imported.filter(({ id }) => !known.has(id));
    importedCount = newEntries.length;
    return [...latest, ...newEntries];
  });
  if (message) showMessage('settings-error', message);
  else {
    if (importedCount && !monthEntries().length) {
      const newestDate = imported.reduce((newest, entry) => entry.date > newest ? entry.date : newest, '');
      selectedMonth = newestDate.slice(0, 7);
      selectedWeek = null;
      filter = 'all';
    }
    settingsDialog.close();
    render();
    notify(importedCount ? `Importado: ${entryCount(importedCount)}.` : 'Os lançamentos dessa cópia já estão no aparelho.');
  }
});

render();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // The app remains usable online when registration is blocked by the browser.
    });
  });
}
