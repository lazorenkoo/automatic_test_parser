import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export class LocalStore {
  constructor(dir) {
    fs.mkdirSync(dir, { recursive: true });
    this.file = path.join(dir, 'library.json');
    this.data = fs.existsSync(this.file) ? JSON.parse(fs.readFileSync(this.file, 'utf8')) : { quizzes: [], settings: { autoLaunch: false, preventSleep: false } };
  }
  save() {
    const temp = this.file + '.tmp';
    fs.writeFileSync(temp, JSON.stringify(this.data));
    fs.renameSync(temp, this.file);
  }
  list() { return this.data.quizzes; }
  add({ title, questions, lifetimeHours }) {
    const createdAt = Date.now();
    const quiz = { slug: randomUUID(), title, questions, createdAt, expiresAt: lifetimeHours ? createdAt + lifetimeHours * 3600000 : null, paused: false };
    this.data.quizzes.unshift(quiz); this.save(); return quiz;
  }
  update(slug, patch) {
    const quiz = this.list().find(q => q.slug === slug);
    if (!quiz) return null;
    Object.assign(quiz, patch); this.save(); return quiz;
  }
  remove(slug) { this.data.quizzes = this.list().filter(q => q.slug !== slug); this.save(); }
}
