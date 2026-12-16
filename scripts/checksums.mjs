import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
const directory = path.resolve('release');
for (const name of await fs.readdir(directory)) {
  if (!/^PDMU-Tests-.*\.(exe|dmg)$/.test(name)) continue;
  const hash = createHash('sha256').update(await fs.readFile(path.join(directory, name))).digest('hex');
  await fs.writeFile(path.join(directory, name + '.sha256'), `${hash}  ${name}\n`);
  console.log('SHA-256: ' + name);
}
