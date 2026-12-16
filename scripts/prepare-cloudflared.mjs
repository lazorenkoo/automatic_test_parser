import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const targets = { 'win32-x64': 'cloudflared-windows-amd64.exe', 'darwin-x64': 'cloudflared-darwin-amd64.tgz', 'darwin-arm64': 'cloudflared-darwin-arm64.tgz' };
const assetName = targets[process.platform + '-' + process.arch];
if (!assetName) throw new Error('Supported build hosts: Windows x64, macOS x64/arm64.');
const headers = { 'User-Agent': 'PDMU-Tests-Build', ...(process.env.GH_TOKEN ? { Authorization: `Bearer ${process.env.GH_TOKEN}` } : {}) };
const response = await fetch('https://api.github.com/repos/cloudflare/cloudflared/releases/latest', { headers, signal: AbortSignal.timeout(30000) });
if (!response.ok) throw new Error(`Cloudflare release metadata: ${response.status}`);
const release = await response.json();
const asset = release.assets.find(a => a.name === assetName);
if (!asset?.digest?.startsWith('sha256:')) throw new Error('Cloudflare artifact has no SHA-256 digest.');
const vendor = path.resolve('vendor'); await fs.mkdir(vendor, { recursive: true });
await fs.copyFile('desktop/localhost.run.known_hosts', path.join(vendor, 'localhost.run.known_hosts'));
const license = await fetch(`https://raw.githubusercontent.com/cloudflare/cloudflared/${encodeURIComponent(release.tag_name)}/LICENSE`, { signal: AbortSignal.timeout(30000) });
if (!license.ok) throw new Error('Could not download the cloudflared license.');
await fs.writeFile(path.join(vendor, 'cloudflared-LICENSE.txt'), await license.text());
if (process.platform === 'win32') {
  const cached = await fs.readFile(path.join(vendor, 'cloudflared.exe')).catch(() => null);
  if (cached && 'sha256:' + createHash('sha256').update(cached).digest('hex') === asset.digest) {
    await fs.writeFile(path.join(vendor, 'cloudflared-version.txt'), `${release.tag_name}\n${asset.digest}\nCloudflare cloudflared: Apache-2.0\nhttps://github.com/cloudflare/cloudflared\n`);
    console.log(`Using cached Cloudflare ${release.tag_name}, SHA-256 verified.`);
    process.exit(0);
  }
}
const download = await fetch(asset.browser_download_url, { signal: AbortSignal.timeout(120000) });
if (!download.ok) throw new Error(`Cloudflare download: ${download.status}`);
const bytes = Buffer.from(await download.arrayBuffer());
if ('sha256:' + createHash('sha256').update(bytes).digest('hex') !== asset.digest) throw new Error('Cloudflare download checksum mismatch.');
if (process.platform === 'win32') {
  const file = path.join(vendor, 'cloudflared.exe');
  const current = await fs.readFile(file).catch(() => null);
  if (!current?.equals(bytes)) await fs.writeFile(file, bytes);
}
else {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'pdmu-cloudflared-'));
  try { const archive = path.join(temp, 'cloudflared.tgz'); await fs.writeFile(archive, bytes); execFileSync('tar', ['-xzf', archive, '-C', temp]); await fs.copyFile(path.join(temp, 'cloudflared'), path.join(vendor, 'cloudflared')); await fs.chmod(path.join(vendor, 'cloudflared'), 0o755); }
  finally { await fs.rm(temp, { recursive: true, force: true }); }
}
await fs.writeFile(path.join(vendor, 'cloudflared-version.txt'), `${release.tag_name}\n${asset.digest}\nCloudflare cloudflared: Apache-2.0\nhttps://github.com/cloudflare/cloudflared\n`);
console.log(`Bundled Cloudflare ${release.tag_name} (${process.arch}), SHA-256 verified.`);
