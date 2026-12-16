import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export class Tunnel {
  constructor(binary, { spawnProcess = spawn, retryMs = 3000, initialProvider = 'cloudflare', allowFailover = true, knownHosts = fileURLToPath(new URL('../desktop/localhost.run.known_hosts', import.meta.url)), probe = async url => {
    const response = await fetch(url + '/health', { signal: AbortSignal.timeout(8000), cache: 'no-store', headers: { Connection: 'close' } });
    return response.ok && (await response.json()).service === 'pdmu-tests';
  } } = {}) {
    this.binary = binary; this.spawnProcess = spawnProcess; this.retryMs = retryMs;
    this.probe = probe;
    this.provider = initialProvider; this.knownHosts = knownHosts;
    this.allowFailover = allowFailover;
    this.state = { status: 'offline', url: null, error: null };
    this.stopped = true;
  }
  start(port) { this.port = port; this.stopped = false; this.launch(); }
  launch() {
    if (this.stopped || this.child) return;
    this.state = { status: 'connecting', url: null, error: null };
    let child;
    try {
      const ssh = process.platform === 'win32' ? path.join(process.env.WINDIR || 'C:\\Windows', 'System32', 'OpenSSH', 'ssh.exe') : '/usr/bin/ssh';
      const args = this.provider === 'cloudflare'
        ? ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${this.port}`, '--protocol', 'http2', '--metrics', '127.0.0.1:0']
        : ['-F', 'none', '-o', 'StrictHostKeyChecking=yes', '-o', `UserKnownHostsFile="${this.knownHosts.replaceAll('\\', '/').replaceAll('"', '\\"')}"`, '-o', 'IdentityAgent=none', '-o', 'IdentityFile=none', '-o', 'IdentitiesOnly=yes', '-o', 'PreferredAuthentications=none', '-o', 'BatchMode=yes', '-o', 'ExitOnForwardFailure=yes', '-o', 'ServerAliveInterval=15', '-o', 'ServerAliveCountMax=2', '-o', 'ConnectTimeout=15', '-o', 'LogLevel=ERROR', '-T', '-R', `80:127.0.0.1:${this.port}`, 'nokey@localhost.run'];
      child = this.spawnProcess(this.provider === 'cloudflare' ? this.binary : ssh, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    }
    catch (e) { this.failed(e.message); return; }
    this.child = child;
    let buffer = ''; let assignedUrl = null; let checking = false;
    const verify = async () => {
      if (checking || this.child !== child || this.stopped) return;
      checking = true;
      let ready = false;
      try { ready = await this.probe(assignedUrl); } catch {}
      checking = false;
      if (this.child !== child || this.stopped) return;
      if (ready) {
        clearTimeout(this.watchdog); this.watchdog = null;
        this.state = { status: 'online', url: assignedUrl, error: null };
      } else {
        this.state = { status: 'connecting', url: null, error: 'Перевіряємо доступність посилання…' };
        watch();
      }
      clearTimeout(this.checkTimer);
      this.checkTimer = setTimeout(verify, ready ? 60000 : 4000); this.checkTimer.unref?.();
    };
    const watch = () => {
      if (this.watchdog) return;
      this.watchdog = setTimeout(() => { this.watchdog = null; if (this.child === child && this.state.status !== 'online') child.kill(); }, 45000);
      this.watchdog.unref?.();
    };
    const read = chunk => {
      if (this.child !== child) return;
      buffer += chunk.toString();
      const lines = buffer.split('\n'); buffer = lines.pop().slice(-8000);
      for (const line of lines) {
        const match = line.match(/https:\/\/(?:[a-z0-9-]+\.trycloudflare\.com|[a-z0-9-]+(?:\.app)?\.lhr\.(?:life|rocks))\b/);
        if (match && assignedUrl !== match[0]) { assignedUrl = match[0]; if (this.provider === 'ssh') void verify(); }
        if (assignedUrl && /Registered tunnel connection/.test(line)) {
          void verify();
        } else if (/Retrying connection|Unregistered tunnel connection|failed to serve tunnel connection/i.test(line)) {
          this.state = { status: 'connecting', url: null, error: 'Відновлюємо з’єднання…' }; watch();
        }
      }
    };
    child.stdout.on('data', read); child.stderr.on('data', read);
    let ended = false;
    const end = error => {
      if (ended) return; ended = true;
      if (this.child !== child) return;
      clearTimeout(this.watchdog);
      clearTimeout(this.checkTimer);
      this.watchdog = null;
      if (this.child === child) this.child = null;
      if (!this.stopped) this.failed(error || 'З’єднання перервано. Повторна спроба…');
    };
    child.on('error', e => end(e.message));
    child.on('exit', () => end());
    watch();
  }
  failed(error) {
    if (this.allowFailover) this.provider = this.provider === 'cloudflare' ? 'ssh' : 'cloudflare';
    this.state = { status: 'connecting', url: null, error };
    clearTimeout(this.retry);
    this.retry = setTimeout(() => this.launch(), this.retryMs); this.retry.unref?.();
  }
  stop() {
    this.stopped = true; clearTimeout(this.retry); clearTimeout(this.watchdog); clearTimeout(this.checkTimer);
    this.watchdog = null;
    const child = this.child; this.child = null; child?.kill();
    this.state = { status: 'offline', url: null, error: null };
  }
  restart() { const port = this.port; this.stop(); this.start(port); }
}
