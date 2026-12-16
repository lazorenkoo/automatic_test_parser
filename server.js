import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { startLocalServer } from './src/local-server.js';
const token = randomBytes(32).toString('hex');
const service = await startLocalServer({ dataDir: path.resolve('data/desktop'), token, port: Number(process.env.PORT || 3000) });
console.log(`Server: http://127.0.0.1:${service.port}. Use npm start for the desktop management panel.`);
process.on('SIGINT', async () => { await service.close(); process.exit(); });
