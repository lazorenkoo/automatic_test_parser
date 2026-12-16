import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { startLocalServer } from '../src/local-server.js';
import { Tunnel } from '../src/tunnel.js';
import { Connection } from '../src/connection.js';

const questions = [{ q: 'Питання <script>alert(1)</script>', options: ['Так', 'Ні'], correctIndex: 1 }];
test('merge keeps selected order, duplicates and correct answers without altering source quizzes', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pdmu-merge-'));
  const service = await startLocalServer({ dataDir: dir, token: 'secret' });
  t.after(async () => { await service.close(); await fs.rm(dir, { recursive: true, force: true }); });
  const a = service.store.add({ title: 'A', questions: [...questions, { q: 'Second', options: ['X', 'Y'], correctIndex: 0 }], lifetimeHours: 24 });
  const b = service.store.add({ title: 'B', questions: [{ ...questions[0], correctIndex: 0 }], lifetimeHours: 24 });
  service.store.update(b.slug, { paused: true, expiresAt: Date.now() - 1 });
  const expected = structuredClone([...a.questions, ...b.questions]);
  const url = `http://127.0.0.1:${service.port}`;
  const payload = { title: 'Combined', slugs: [a.slug, b.slug], lifetimeHours: 24 };
  const merge = (body, authenticated = true) => fetch(url + '/api/quizzes/merge', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(authenticated ? { 'x-pdmu-token': 'secret' } : {}) }, body: JSON.stringify(body) });
  assert.equal((await merge(payload, false)).status, 403);
  assert.equal((await merge({ ...payload, slugs: [a.slug] })).status, 400);
  assert.equal((await merge({ ...payload, slugs: [a.slug, a.slug] })).status, 400);
  assert.equal((await merge({ ...payload, slugs: [a.slug, 'missing'] })).status, 404);
  assert.equal((await merge({ ...payload, title: ' ' })).status, 400);
  assert.equal(service.store.list().length, 2);
  const response = await merge(payload); assert.equal(response.status, 201);
  const result = await response.json(); assert.equal(result.count, 3); assert.equal(result.paused, false); assert.ok(result.expiresAt > Date.now());
  assert.deepEqual(service.store.list().find(q => q.slug === result.slug).questions, expected);
  assert.deepEqual(a.questions, expected.slice(0, 2)); assert.deepEqual(b.questions, expected.slice(2));
  assert.equal(service.store.list().length, 3);
  service.store.remove(a.slug); service.store.remove(b.slug);
  assert.equal((await fetch(url + '/quiz/' + result.slug)).status, 200);
});

test('local library: protected management, parsing, publish, expiry, persistence and deletion', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pdmu-test-'));
  let service = await startLocalServer({ dataDir: dir, token: 'secret' });
  t.after(async () => { await service.close(); await fs.rm(dir, { recursive: true, force: true }); });
  const request = (route, options = {}) => fetch(`http://127.0.0.1:${service.port}${route}`, options);
  const auth = { 'x-pdmu-token': 'secret', 'Content-Type': 'application/json' };
  assert.equal((await request('/api/state')).status, 403);
  assert.equal((await request('/api/quizzes', { method: 'POST', headers: { origin: 'https://other.example' } })).status, 403);
  const form = new FormData(); form.set('sourceFile', new Blob([JSON.stringify({ title: 'Imported', questions })]), 'quiz.json'); form.set('optionCount', 'auto');
  const parsed = await request('/api/parse', { method: 'POST', headers: { 'x-pdmu-token': 'secret' }, body: form });
  assert.equal(parsed.status, 200); assert.equal((await parsed.json()).questions[0].correctIndex, 1);
  assert.equal((await request('/api/quizzes', { method: 'POST', headers: auth, body: JSON.stringify({ title: 'Bad', questions: [{ ...questions[0], correctIndex: 4 }], lifetimeHours: 24 }) })).status, 400);
  const created = await request('/api/quizzes', { method: 'POST', headers: auth, body: JSON.stringify({ title: 'Test', questions, lifetimeHours: 24 }) });
  assert.equal(created.status, 201); const quiz = await created.json(); assert.equal(quiz.count, 1);
  let page = await request('/quiz/' + quiz.slug); assert.equal(page.status, 200);
  const html = await page.text(); assert.ok(!html.includes('<h2>Питання <script>')); assert.ok(!html.includes('puter')); assert.ok(!html.includes('telegram'));
  await service.close(); service = await startLocalServer({ dataDir: dir, token: 'secret' });
  assert.equal((await request('/quiz/' + quiz.slug)).status, 200);
  await request('/api/quizzes/' + quiz.slug, { method: 'PATCH', headers: auth, body: JSON.stringify({ paused: true }) });
  assert.equal((await request('/quiz/' + quiz.slug)).status, 404);
  service.store.update(quiz.slug, { paused: false, expiresAt: Date.now() - 1 });
  assert.equal((await request('/quiz/' + quiz.slug)).status, 404);
  await request('/api/quizzes/' + quiz.slug, { method: 'DELETE', headers: auth });
  assert.equal(service.store.list().length, 0);
  assert.equal((await request('/api/settings', { method: 'POST', headers: auth, body: JSON.stringify({ preventSleep: true }) })).status, 200);
  assert.equal(service.store.data.settings.preventSleep, true);
});

test('tunnel only publishes after public verification and ignores old process exit during restart', async () => {
  const children = [];
  const tunnel = new Tunnel('cloudflared', { probe: async () => true, spawnProcess: () => { const child = new EventEmitter(); child.stdout = new EventEmitter(); child.stderr = new EventEmitter(); child.kill = () => {}; children.push(child); return child; } });
  tunnel.start(1234); children[0].stderr.emit('data', Buffer.from('https://sample-test.trycloudflare.com\n'));
  assert.equal(tunnel.state.url, null);
  children[0].stderr.emit('data', Buffer.from('Registered tunnel connection\n'));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(tunnel.state.url, 'https://sample-test.trycloudflare.com');
  tunnel.restart(); children[0].emit('exit', 0);
  children[1].stderr.emit('data', Buffer.from('https://new-test.trycloudflare.com\nRegistered tunnel connection\n'));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(tunnel.state.url, 'https://new-test.trycloudflare.com');
  children[1].stderr.emit('data', Buffer.from('Retrying connection\n'));
  children[1].stderr.emit('data', Buffer.from('Unrelated diagnostic\n'));
  assert.equal(tunnel.state.url, null);
  tunnel.stop(); children[1].emit('exit', 0); assert.equal(tunnel.state.status, 'offline');
});

test('failed primary automatically switches to a verified temporary SSH link', async t => {
  const children = [], calls = [];
  const tunnel = new Tunnel('cloudflared', { retryMs: 1, probe: async () => true, spawnProcess: (file, args) => {
    calls.push({ file, args });
    const child = new EventEmitter(); child.stdout = new EventEmitter(); child.stderr = new EventEmitter(); child.kill = () => {}; children.push(child); return child;
  } });
  t.after(() => tunnel.stop());
  tunnel.start(1234); children[0].emit('exit', 1);
  await new Promise(resolve => setTimeout(resolve, 15));
  assert.equal(children.length, 2);
  assert.ok(calls[1].args.includes('StrictHostKeyChecking=yes'));
  assert.ok(calls[1].args.includes('IdentityAgent=none'));
  children[1].stdout.emit('data', Buffer.from('https://sample.app.lhr.life\n' + 'x'.repeat(20000) + '\n'));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(tunnel.state.status, 'online');
  assert.equal(tunnel.state.url, 'https://sample.app.lhr.life');
});

test('connection chooses the first verified service without waiting for the slower one, then keeps only one', t => {
  const clients = [];
  const connection = new Connection('unused', {}, (_file, config) => {
    const client = { provider: config.initialProvider, stopped: true, state: { status: 'offline' }, start() { this.stopped = false; this.state = { status: 'connecting' }; }, stop() { this.stopped = true; this.state = { status: 'offline' }; } };
    clients.push(client); return client;
  });
  t.after(() => connection.stop());
  connection.start(1234);
  assert.ok(clients.every(c => !c.stopped));
  clients[0].state = { status: 'online', url: 'https://ready.app.lhr.life' };
  connection.tick();
  assert.equal(connection.state.url, 'https://ready.app.lhr.life');
  assert.equal(clients[1].stopped, true);
  clients[0].state = { status: 'connecting' }; connection.tick();
  assert.equal(clients[1].stopped, false);
  clients[1].state = { status: 'online', url: 'https://ready.trycloudflare.com' }; connection.tick();
  assert.equal(connection.state.url, 'https://ready.trycloudflare.com');
  assert.equal(clients[0].stopped, true);
});
