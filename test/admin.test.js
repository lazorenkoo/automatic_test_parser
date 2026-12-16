import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';

test('select quizzes, name the merged quiz, submit in list order and clear selection', async t => {
  const data = { quizzes: [{ slug: 'a', title: 'A', count: 2 }, { slug: 'b', title: 'B', count: 3 }], settings: {}, connection: { status: 'offline', url: null } };
  let submitted;
  const dom = new JSDOM(fs.readFileSync('public/admin.html', 'utf8'), { runScripts: 'outside-only', url: 'http://localhost' });
  t.after(() => dom.window.close());
  dom.window.setInterval = () => 1;
  dom.window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  dom.window.HTMLDialogElement.prototype.close = function () { this.open = false; };
  dom.window.fetch = async (url, options) => {
    if (url === '/api/quizzes/merge') {
      submitted = JSON.parse(options.body); data.quizzes.unshift({ slug: 'merged', title: submitted.title, count: 5 });
      return { ok: true, status: 201, json: async () => ({ count: 5 }) };
    }
    return { ok: true, status: 200, json: async () => structuredClone(data) };
  };
  dom.window.eval(fs.readFileSync('public/admin.js', 'utf8'));
  await new Promise(resolve => setImmediate(resolve));
  const d = dom.window.document, get = id => d.getElementById(id);
  const picks = d.querySelectorAll('.quiz-select');
  picks[1].click(); assert.equal(get('mergeBtn').disabled, true);
  picks[0].click(); assert.equal(get('mergeBtn').disabled, false);
  get('mergeBtn').click(); assert.equal(get('mergeDialog').open, true);
  get('mergeTitle').value = 'My combined quiz'; get('mergeLifetime').value = '24';
  get('mergeForm').dispatchEvent(new dom.window.Event('submit', { cancelable: true }));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(submitted, { slugs: ['a', 'b'], title: 'My combined quiz', lifetimeHours: 24 });
  assert.equal(get('mergeDialog').open, false);
  assert.equal(get('mergeBar').classList.contains('hidden'), true);
  assert.equal(d.querySelectorAll('.quiz-row').length, 3);
  assert.ok([...d.querySelectorAll('.quiz-select')].every(pick => !pick.checked));
  assert.ok(get('list').textContent.includes('My combined quiz'));
});
