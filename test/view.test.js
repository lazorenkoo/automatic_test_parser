import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM, VirtualConsole } from 'jsdom';
import { renderPlayer } from '../src/player.js';

const quiz = { slug: 'view-check', title: 'Перевірка тесту', questions: Array.from({ length: 10 }, (_, n) => ({ q: `Question ${n + 1}`, options: ['Right', 'Wrong', 'Other'], correctIndex: 0 })) };

test('restored quiz offers original selection and timer controls; first N and timer expiry work', async t => {
  let now = Date.now(), tick;
  const errors = [];
  const console = new VirtualConsole(); console.on('jsdomError', e => { if (e.type === 'unhandled-exception') errors.push(e); });
  const dom = new JSDOM(renderPlayer(quiz), { runScripts: 'dangerously', url: 'http://localhost/quiz/view-check', virtualConsole: console, beforeParse(w) {
    w.confirm = () => true; w.Date.now = () => now;
    w.setInterval = fn => { tick = fn; return 1; }; w.clearInterval = () => {};
  } });
  t.after(() => dom.window.close());
  await new Promise(resolve => dom.window.addEventListener('load', resolve, { once: true }));
  const d = dom.window.document, get = id => d.getElementById(id);
  assert.deepEqual([...get('questionModeSelect').options].map(o => o.textContent), ['Усі питання', 'Перші N питань', 'Випадкові N питання']);
  assert.deepEqual([...get('timerModeSelect').options].map(o => o.value), ['off', 'question', 'total']);
  get('questionModeSelect').value = 'manual'; get('questionModeSelect').dispatchEvent(new dom.window.Event('change'));
  get('questionLimitInput').value = '3';
  get('timerModeSelect').value = 'question'; get('timerModeSelect').dispatchEvent(new dom.window.Event('change'));
  get('timerPerQuestionInput').value = '5'; get('timerPerQuestionInput').dispatchEvent(new dom.window.Event('input'));
  get('startBtn').click();
  assert.equal(get('qText').textContent, 'Question 1');
  assert.equal(get('jumpInput').max, '3');
  [...get('options').children].find(b => b.textContent === 'Right').click();
  assert.ok([...get('options').children].some(b => b.classList.contains('correct')));
  now += 5100; tick();
  assert.equal(get('qText').textContent, 'Question 2');
  get('finish').click();
  assert.equal(get('results').classList.contains('hidden'), false);
  assert.equal(get('resultsList').children.length, 1);
  assert.ok(get('resultsList').textContent.includes('Question 1'));
  assert.equal(d.getElementById('explainBtn'), null);
  assert.equal(d.querySelector('script[src]'), null);
  assert.deepEqual(errors, []);
});
