// Optional live integration check. Creates a temporary public quiz, then removes it.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const positional = process.argv.slice(2).filter(arg => !arg.startsWith('--'));
const root = path.resolve(positional[0] || '.');
const { startLocalServer } = await import(pathToFileURL(path.join(root, 'src/local-server.js')));
const { Tunnel } = await import(pathToFileURL(path.join(root, 'src/tunnel.js')));
const { Connection } = await import(pathToFileURL(path.join(root, 'src/connection.js')));
const binary = positional[1] || path.resolve('vendor', process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared');
const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pdmu-smoke-'));
const token = randomBytes(32).toString('hex');
const tunnelOptions = { knownHosts: path.join(path.dirname(binary), 'localhost.run.known_hosts') };
const tunnel = process.argv.includes('--fallback') ? new Tunnel(binary, { ...tunnelOptions, initialProvider: 'ssh' }) : new Connection(binary, tunnelOptions);
let service;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
try {
  service = await startLocalServer({ dataDir, token, tunnel });
  const local = `http://127.0.0.1:${service.port}`;
  const headers = { 'x-pdmu-token': token };
  let questions;
  for (const extension of ['docx', 'pdf']) {
    const form = new FormData();
    form.set('sourceFile', new Blob([await fs.readFile(`test/fixtures/quiz.${extension}`)]), `quiz.${extension}`);
    form.set('optionCount', '5'); form.set('answerIndex', '2');
    const response = await fetch(local + '/api/parse', { method: 'POST', headers, body: form });
    const parsed = await response.json();
    assert.equal(response.status, 200, JSON.stringify(parsed));
    assert.equal(parsed.questions.length, 1);
    assert.equal(parsed.questions[0].correctIndex, 1);
    questions = parsed.questions;
    console.log(`PARSED_${extension.toUpperCase()}: 1 question, correct answer 2`);
  }
  const created = await fetch(local + '/api/quizzes', { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'PDMU connection check', questions, lifetimeHours: 24 }) });
  assert.equal(created.status, 201);
  const quiz = await created.json();
  assert.equal((await fetch(local + '/quiz/' + quiz.slug)).status, 200);
  if (!process.argv.includes('--local')) {
  tunnel.start(service.port);
  const deadline = Date.now() + 100000;
  while (tunnel.state.status !== 'online' && Date.now() < deadline) await wait(1000);
  assert.equal(tunnel.state.status, 'online', tunnel.state.error || 'Tunnel startup timed out');
  console.log('TUNNEL_CONNECTED: ' + tunnel.state.url);
  let publicResponse, publicHtml;
  for (let attempt = 0; attempt < 12; attempt++) {
    try { publicResponse = await fetch(tunnel.state.url + '/quiz/' + quiz.slug, { signal: AbortSignal.timeout(45000) }); publicHtml = await publicResponse.text(); if (publicResponse.status === 200) break; console.log('PUBLIC_RETRY_HTTP: ' + publicResponse.status); } catch (e) { publicResponse = null; console.log('PUBLIC_RETRY: ' + (e.cause?.code || e.message)); }
    await wait(2000);
  }
  assert.equal(publicResponse?.status, 200, 'Public quiz is unreachable');
  assert.ok(publicHtml.includes('PDMU connection check'));
  console.log('PUBLIC_QUIZ_HTTPS_OK');
  let protectedResponse;
  for (let attempt = 0; attempt < 3; attempt++) {
    try { protectedResponse = await fetch(tunnel.state.url + '/api/state', { signal: AbortSignal.timeout(45000), headers: { Connection: 'close' } }); break; }
    catch (e) { if (attempt === 2) throw e; await wait(1000); }
  }
  assert.equal(protectedResponse.status, 403);
  console.log('PUBLIC_HTTPS_OK; PUBLIC_MANAGEMENT_BLOCKED');
  // Verify replacement URL after reconnect; old URLs are intentionally temporary.
  const old = tunnel.state.url; tunnel.restart();
  while ((tunnel.state.status !== 'online' || tunnel.state.url === old) && Date.now() < deadline + 60000) await wait(1000);
  assert.equal(tunnel.state.status, 'online'); assert.notEqual(tunnel.state.url, old);
  console.log('RECONNECT_OK: new public URL assigned');
  } else console.log('LOCAL_APP_OK');
} finally {
  tunnel.stop(); if (service) await service.close();
  await fs.rm(dataDir, { recursive: true, force: true });
}
