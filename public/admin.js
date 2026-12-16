const $ = id => document.getElementById(id);
let state, draft, questionIndex = 0, notification;
const selectedQuizzes = new Set();
function renderMergeBar() {
  $('mergeBar').classList.toggle('hidden', selectedQuizzes.size === 0);
  $('mergeCount').textContent = `Обрано: ${selectedQuizzes.size}`;
  $('mergeBtn').disabled = selectedQuizzes.size < 2;
}
async function api(url, options = {}) {
  const response = await fetch('/api' + url, options);
  if (!response.ok) { const body = await response.json().catch(() => ({})); throw new Error(body.error || 'Не вдалося виконати дію.'); }
  return response.status === 204 || response.status === 202 ? null : response.json();
}
const json = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
function message(text) { clearTimeout(notification); $('message').textContent = text; $('message').classList.remove('hidden'); notification = setTimeout(() => $('message').classList.add('hidden'), 6000); }
function button(text, action, className = '') {
  const el = document.createElement('button'); el.textContent = text; el.className = className;
  el.onclick = async () => { el.disabled = true; try { await action(); } catch (e) { message(e.message); } finally { el.disabled = false; } }; return el;
}
function askTitle(current) {
  return new Promise(resolve => {
    const dialog = document.createElement('dialog'); dialog.className = 'card';
    const form = document.createElement('form'); form.method = 'dialog';
    const label = document.createElement('label'); label.className = 'field'; label.textContent = 'Назва тесту';
    const input = document.createElement('input'); input.value = current; input.maxLength = 200; input.required = true;
    const save = document.createElement('button'); save.textContent = 'Зберегти'; save.className = 'primary';
    const cancel = document.createElement('button'); cancel.type = 'button'; cancel.textContent = 'Скасувати'; cancel.onclick = () => dialog.close();
    label.append(input); form.append(label, save, cancel); dialog.append(form); document.body.append(dialog);
    form.onsubmit = event => { event.preventDefault(); dialog.close(input.value); };
    dialog.onclose = () => { resolve(dialog.returnValue || null); dialog.remove(); };
    dialog.showModal(); input.focus(); input.select();
  });
}
function renderList() {
  const list = $('list'); list.replaceChildren();
  renderMergeBar();
  if (!state.quizzes.length) {
    const empty = document.createElement('div'); empty.className = 'empty';
    const heading = document.createElement('h2'); heading.textContent = 'Тут будуть ваші тести';
    const info = document.createElement('p'); info.className = 'muted'; info.textContent = 'Додайте PDF, Word або текстовий файл.'; empty.append(heading, info); list.append(empty); return;
  }
  state.quizzes.forEach(quiz => {
    const row = document.createElement('article'); row.className = 'quiz-row';
    const info = document.createElement('div'); info.className = 'row-info';
    const title = document.createElement('h2'); title.className = 'quiz-name'; title.textContent = quiz.title;
    const titleRow = document.createElement('div'); titleRow.className = 'quiz-title-row';
    const pick = document.createElement('input'); pick.type = 'checkbox'; pick.className = 'quiz-select'; pick.checked = selectedQuizzes.has(quiz.slug); pick.setAttribute('aria-label', 'Обрати тест «' + quiz.title + '»');
    pick.onchange = () => { if (pick.checked) selectedQuizzes.add(quiz.slug); else selectedQuizzes.delete(quiz.slug); renderMergeBar(); };
    titleRow.append(pick, title);
    const expired = quiz.expiresAt && quiz.expiresAt <= Date.now();
    const meta = document.createElement('p'); meta.className = 'quiz-meta';
    meta.textContent = `${quiz.count} питань · ${expired ? 'Термін завершився' : quiz.paused ? 'Призупинено' : 'Активний'}${quiz.expiresAt ? ' · до ' + new Date(quiz.expiresAt).toLocaleString('uk-UA') : ''}`;
    info.append(titleRow, meta);
    const link = state.connection.url ? state.connection.url + '/quiz/' + quiz.slug : null;
    if (link && !expired && !quiz.paused) { const field = document.createElement('input'); field.className = 'link-input'; field.readOnly = true; field.value = link; field.setAttribute('aria-label', 'Посилання на тест'); field.onclick = () => field.select(); info.append(field); }
    const actions = document.createElement('div'); actions.className = 'toolbar';
    const copy = button('Скопіювати посилання', async () => { await navigator.clipboard.writeText(link); message('Посилання скопійовано'); }, 'primary'); copy.disabled = !link || expired || quiz.paused;
    const open = document.createElement('a'); open.href = '/quiz/' + quiz.slug; open.target = '_blank'; open.rel = 'noopener'; open.textContent = 'Відкрити';
    const menu = document.createElement('details'); menu.className = 'action-menu';
    const toggle = document.createElement('summary'); toggle.className = 'menu-button'; toggle.setAttribute('aria-label', 'Керування тестом'); toggle.title = 'Керування тестом';
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 24 24'); icon.setAttribute('aria-hidden', 'true');
    for (const y of [3, 11, 19]) {
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      for (const [name, value] of Object.entries({ x: 3, y, width: 18, height: 2, rx: 1 })) line.setAttribute(name, String(value));
      icon.append(line);
    }
    toggle.append(icon);
    const panel = document.createElement('div'); panel.className = 'menu-panel';
    panel.append(
      button('Перейменувати', async () => { menu.open = false; const title = await askTitle(quiz.title); if (title?.trim()) await api('/quizzes/' + quiz.slug, json('PATCH', { title })); await refresh(); }),
      button(quiz.paused ? 'Відновити' : 'Призупинити', async () => { menu.open = false; await api('/quizzes/' + quiz.slug, json('PATCH', { paused: !quiz.paused })); await refresh(); }),
      button('Видалити', async () => { menu.open = false; if (confirm('Видалити «' + quiz.title + '»?')) { await api('/quizzes/' + quiz.slug, { method: 'DELETE' }); await refresh(); } }, 'danger'),
    );
    menu.append(toggle, panel);
    actions.append(copy, open, menu); row.append(info, actions); list.append(row);
  });
}
document.addEventListener('click', event => { document.querySelectorAll('.action-menu[open]').forEach(menu => { if (!menu.contains(event.target)) menu.open = false; }); });
document.addEventListener('keydown', event => { if (event.key === 'Escape') document.querySelectorAll('.action-menu[open]').forEach(menu => { menu.open = false; menu.querySelector('summary').focus(); }); });
async function refresh() {
  const next = await api('/state');
  const changed = !state || JSON.stringify(state.quizzes) !== JSON.stringify(next.quizzes) || state.connection.url !== next.connection.url;
  state = next;
  for (const slug of selectedQuizzes) if (!state.quizzes.some(quiz => quiz.slug === slug)) selectedQuizzes.delete(slug);
  const labels = { online: 'Доступний в інтернеті', connecting: 'Підключення до інтернету…', offline: 'Без інтернет-посилання' };
  $('connectionText').textContent = labels[state.connection.status] || labels.offline;
  $('connection').classList.toggle('online', state.connection.status === 'online');
  $('connection').title = state.connection.error || '';
  $('autoLaunch').checked = state.settings.autoLaunch; $('preventSleep').checked = state.settings.preventSleep;
  if (changed) renderList();
}
$('mergeBtn').onclick = () => {
  $('mergeTitle').value = 'Об’єднаний тест'; $('mergeLifetime').value = '168';
  $('mergeError').textContent = ''; $('mergeDialog').showModal(); $('mergeTitle').focus(); $('mergeTitle').select();
};
$('clearSelection').onclick = () => { selectedQuizzes.clear(); renderList(); };
$('mergeCancel').onclick = () => $('mergeDialog').close();
$('mergeForm').onsubmit = async event => {
  event.preventDefault(); $('mergeSubmit').disabled = true; $('mergeError').textContent = '';
  try {
    const slugs = state.quizzes.filter(quiz => selectedQuizzes.has(quiz.slug)).map(quiz => quiz.slug);
    const merged = await api('/quizzes/merge', json('POST', { slugs, title: $('mergeTitle').value, lifetimeHours: Number($('mergeLifetime').value) }));
    selectedQuizzes.clear(); $('mergeDialog').close(); await refresh(); message(`Тест створено: ${merged.count} питань`);
  } catch (e) { $('mergeError').textContent = e.message; }
  finally { $('mergeSubmit').disabled = false; }
};
function drawQuestion() {
  const q = draft.questions[questionIndex];
  $('questionNumber').textContent = `${questionIndex + 1} / ${draft.questions.length}`;
  $('questionText').value = q.q; $('questionText').oninput = () => { q.q = $('questionText').value; };
  $('answerOptions').replaceChildren();
  q.options.forEach((text, index) => {
    const row = document.createElement('label'); row.className = 'answer-edit';
    const radio = document.createElement('input'); radio.type = 'radio'; radio.name = 'correctAnswer'; radio.checked = q.correctIndex === index; radio.onchange = () => { q.correctIndex = index; };
    const input = document.createElement('textarea'); input.value = text; input.setAttribute('aria-label', 'Відповідь ' + (index + 1)); input.oninput = () => { q.options[index] = input.value; };
    row.append(radio, input); $('answerOptions').append(row);
  });
  $('prevQuestion').disabled = questionIndex === 0;
  $('nextQuestion').disabled = questionIndex === draft.questions.length - 1;
  $('removeQuestion').disabled = draft.questions.length === 1;
  $('parseInfo').textContent = `${draft.questions.length} питань розпізнано. Можна відредагувати текст і відповіді.`;
}
$('addBtn').onclick = () => { $('creator').classList.remove('hidden'); $('sourceFile').focus(); };
$('cancel').onclick = () => { if (draft && !confirm('Закрити без збереження?')) return; draft = null; $('creator').classList.add('hidden'); $('review').classList.add('hidden'); $('uploadForm').classList.remove('hidden'); };
$('uploadForm').onsubmit = async event => {
  event.preventDefault(); const btn = $('parseBtn'); btn.disabled = true; btn.textContent = 'Розпізнаємо…';
  try {
    draft = await api('/parse', { method: 'POST', body: new FormData(event.currentTarget) }); questionIndex = 0;
    $('title').value = draft.title; $('uploadForm').classList.add('hidden'); $('review').classList.remove('hidden');
    $('notes').replaceChildren(); draft.notes.forEach(text => { const li = document.createElement('li'); li.textContent = text; $('notes').append(li); });
    $('notesBox').classList.toggle('hidden', !draft.notes.length); drawQuestion();
  } catch (e) { message(e.message); } finally { btn.disabled = false; btn.textContent = 'Розпізнати'; }
};
$('prevQuestion').onclick = () => { if (questionIndex) { questionIndex--; drawQuestion(); } };
$('nextQuestion').onclick = () => { if (questionIndex < draft.questions.length - 1) { questionIndex++; drawQuestion(); } };
$('removeQuestion').onclick = () => { if (draft.questions.length > 1) { draft.questions.splice(questionIndex, 1); questionIndex = Math.min(questionIndex, draft.questions.length - 1); drawQuestion(); } };
$('createBtn').onclick = async () => {
  $('createBtn').disabled = true;
  try {
    await api('/quizzes', json('POST', { title: $('title').value, questions: draft.questions, lifetimeHours: Number($('lifetime').value) }));
    draft = null; $('creator').classList.add('hidden'); $('review').classList.add('hidden'); $('uploadForm').classList.remove('hidden'); $('uploadForm').reset(); await refresh(); message('Тест створено');
  } catch (e) { message(e.message); } finally { $('createBtn').disabled = false; }
};
$('settingsBtn').onclick = () => $('settings').classList.toggle('hidden');
$('closeSettings').onclick = () => $('settings').classList.add('hidden');
let savingSettings = false;
async function saveSettings() {
  if (savingSettings) return; savingSettings = true;
  $('autoLaunch').disabled = $('preventSleep').disabled = true;
  try { await api('/settings', json('POST', { autoLaunch: $('autoLaunch').checked, preventSleep: $('preventSleep').checked })); }
  catch (e) { message(e.message); }
  finally { savingSettings = false; $('autoLaunch').disabled = $('preventSleep').disabled = false; await refresh().catch(() => {}); }
}
$('autoLaunch').onchange = saveSettings; $('preventSleep').onchange = saveSettings;
$('reconnect').onclick = async () => { try { await api('/tunnel/restart', { method: 'POST' }); await refresh(); } catch (e) { message(e.message); } };
refresh().catch(e => message(e.message));
setInterval(() => { if (!savingSettings) refresh().catch(() => { $('connectionText').textContent = 'Сервер недоступний'; }); }, 3000);
