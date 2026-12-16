import express from 'express';
import multer from 'multer';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { timingSafeEqual } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { LocalStore } from './local-store.js';
import { parseQuizFromFile, parseAnswerKeyFromFile, SUPPORTED_UPLOAD_EXTENSIONS } from './parser.js';
import { renderPlayer } from './player.js';

const publicDir = fileURLToPath(new URL('../public/', import.meta.url));
export async function startLocalServer({ dataDir, token, port = 0, onSettings = async s => s, tunnel = null }) {
  const store = new LocalStore(dataDir);
  const app = express();
  app.disable('x-powered-by');
  app.get('/health', (_req, res) => res.set('Cache-Control', 'no-store').json({ service: 'pdmu-tests' }));
  app.use((_req, res, next) => { res.set('X-Content-Type-Options', 'nosniff'); res.set('Referrer-Policy', 'no-referrer'); next(); });
  const authorized = req => {
    const supplied = Buffer.from(req.get('x-pdmu-token') || '');
    const expected = Buffer.from(token);
    return supplied.length === expected.length && timingSafeEqual(supplied, expected);
  };
  app.use('/api', (req, res, next) => {
    if (!authorized(req)) return res.status(403).json({ error: 'Доступ лише з програми.' });
    next();
  });
  app.use(express.json({ limit: '30mb' }));
  app.use(express.static(publicDir, { index: 'admin.html' }));
  app.get('/quiz/:slug', (req, res) => {
    const quiz = store.list().find(q => q.slug === req.params.slug);
    if (!quiz || quiz.paused || (quiz.expiresAt && quiz.expiresAt <= Date.now())) return res.status(404).send('Тест недоступний.');
    const html = renderPlayer(quiz);
    res.set('Cache-Control', 'no-store').type('html').vary('Accept-Encoding');
    if (req.acceptsEncodings('gzip')) return res.set('Content-Encoding', 'gzip').send(gzipSync(html));
    res.send(html);
  });
  const summary = q => ({ ...q, questions: undefined, count: q.questions.length });
  app.get('/api/state', (_req, res) => res.json({ quizzes: store.list().map(summary), settings: store.data.settings, connection: tunnel?.state || { status: 'offline', url: null } }));
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 30 * 1024 * 1024, files: 2, fields: 8 } });
  app.post('/api/parse', upload.fields([{ name: 'sourceFile', maxCount: 1 }, { name: 'answerFile', maxCount: 1 }]), async (req, res) => {
    try {
      const source = req.files?.sourceFile?.[0];
      if (!source) throw new Error('Оберіть файл.');
      const filename = Buffer.from(source.originalname, 'latin1').toString('utf8');
      if (!SUPPORTED_UPLOAD_EXTENSIONS.includes(path.extname(filename).toLowerCase())) throw new Error('Непідтримуваний формат файлу.');
      const optionCount = req.body.optionCount === 'auto' ? 'auto' : Number(req.body.optionCount);
      const answerIndex = Number(req.body.answerIndex || 1);
      if (optionCount !== 'auto' && (!Number.isInteger(optionCount) || optionCount < 2 || optionCount > 6)) throw new Error('Оберіть від 2 до 6 відповідей.');
      if (!Number.isInteger(answerIndex) || answerIndex < 1 || answerIndex > 6) throw new Error('Неправильний номер відповіді.');
      const key = req.files?.answerFile?.[0];
      const answerKey = key ? await parseAnswerKeyFromFile({ buffer: key.buffer, filename: key.originalname }) : null;
      const parsed = await parseQuizFromFile({ buffer: source.buffer, filename, optionCount, answerIndex, answerKey });
      if (!parsed.questions.length) throw new Error('Питання не знайдено.');
      res.json({ title: parsed.title, questions: parsed.questions, notes: parsed.notes || [] });
    } catch (error) { res.status(400).json({ error: error.message }); }
  });
  app.post('/api/quizzes', (req, res) => {
    const { title, questions, lifetimeHours } = req.body;
    if (typeof title !== 'string' || !title.trim() || title.length > 200 || !Array.isArray(questions) || !questions.length || questions.length > 10000) return res.status(400).json({ error: 'Перевірте назву та питання.' });
    const valid = questions.every(q => q && typeof q.q === 'string' && q.q.trim() && Array.isArray(q.options) && q.options.length >= 2 && q.options.length <= 10 && q.options.every(o => typeof o === 'string') && Number.isInteger(q.correctIndex) && q.correctIndex >= 0 && q.correctIndex < q.options.length);
    if (!valid || ![0, 24, 72, 168, 720].includes(Number(lifetimeHours))) return res.status(400).json({ error: 'Перевірте варіанти та правильні відповіді.' });
    const clean = questions.map(q => ({ q: q.q.trim(), options: q.options, correctIndex: q.correctIndex }));
    res.status(201).json(summary(store.add({ title: title.trim(), questions: clean, lifetimeHours: Number(lifetimeHours) })));
  });
  app.post('/api/quizzes/merge', (req, res) => {
    const { slugs, title, lifetimeHours = 168 } = req.body;
    if (!Array.isArray(slugs) || slugs.length < 2 || slugs.length > 100 || slugs.some(slug => typeof slug !== 'string') || new Set(slugs).size !== slugs.length) return res.status(400).json({ error: 'Оберіть щонайменше два різні тести.' });
    if (typeof title !== 'string' || !title.trim() || title.length > 200 || ![0, 24, 72, 168, 720].includes(Number(lifetimeHours))) return res.status(400).json({ error: 'Перевірте назву та термін доступу.' });
    const sources = slugs.map(slug => store.list().find(quiz => quiz.slug === slug));
    if (sources.some(quiz => !quiz)) return res.status(404).json({ error: 'Один із вибраних тестів уже видалено.' });
    const count = sources.reduce((sum, quiz) => sum + quiz.questions.length, 0);
    if (!count || count > 10000) return res.status(400).json({ error: 'Об’єднаний тест може містити від 1 до 10 000 питань.' });
    const questions = sources.flatMap(quiz => quiz.questions.map(question => ({ ...question, options: [...question.options] })));
    res.status(201).json(summary(store.add({ title: title.trim(), questions, lifetimeHours: Number(lifetimeHours) })));
  });
  app.patch('/api/quizzes/:slug', (req, res) => {
    const patch = {};
    if (typeof req.body.title === 'string' && req.body.title.trim() && req.body.title.length <= 200) patch.title = req.body.title.trim();
    if (typeof req.body.paused === 'boolean') patch.paused = req.body.paused;
    const quiz = store.update(req.params.slug, patch);
    res.status(quiz ? 200 : 404).json(quiz ? summary(quiz) : { error: 'Тест не знайдено.' });
  });
  app.delete('/api/quizzes/:slug', (req, res) => { store.remove(req.params.slug); res.sendStatus(204); });
  app.post('/api/settings', async (req, res, next) => {
    try {
      const desired = { autoLaunch: req.body.autoLaunch === true, preventSleep: req.body.preventSleep === true };
      const applied = await onSettings(desired);
      store.data.settings = applied; store.save(); res.json(applied);
    } catch (e) { next(e); }
  });
  app.post('/api/tunnel/restart', (_req, res) => { tunnel?.restart(); res.sendStatus(202); });
  app.use((err, _req, res, _next) => res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'Максимальний розмір файлу — 30 МБ.' : err.message }));
  const server = await new Promise((resolve, reject) => { const s = app.listen(port, '127.0.0.1', () => resolve(s)); s.on('error', reject); });
  return { server, store, port: server.address().port, close: () => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }) };
}
