import { Tunnel } from './tunnel.js';

// Race only during connection/recovery. Once ready, keep a single tunnel alive.
export class Connection {
  constructor(binary, options = {}, createTunnel = (file, config) => new Tunnel(file, config)) {
    this.tunnels = ['ssh', 'cloudflare'].map(initialProvider => createTunnel(binary, { ...options, initialProvider, allowFailover: false }));
    this.state = { status: 'offline', url: null, error: null };
    this.stopped = true;
  }
  start(port) {
    this.port = port; this.stopped = false;
    this.state = { status: 'connecting', url: null, error: null };
    for (const tunnel of this.tunnels) tunnel.start(port);
    this.tick();
    clearInterval(this.timer);
    this.timer = setInterval(() => this.tick(), 500); this.timer.unref?.();
  }
  tick() {
    if (this.stopped) return;
    const winner = this.active?.state.status === 'online' ? this.active : this.tunnels.find(t => t.state.status === 'online');
    if (winner) {
      this.active = winner; this.state = { ...winner.state };
      for (const tunnel of this.tunnels) if (tunnel !== winner && !tunnel.stopped) tunnel.stop();
      return;
    }
    this.active = null;
    this.state = { status: 'connecting', url: null, error: this.tunnels.find(t => t.state.error)?.state.error || null };
    for (const tunnel of this.tunnels) if (tunnel.stopped) tunnel.start(this.port);
  }
  stop() {
    this.stopped = true; clearInterval(this.timer); this.active = null;
    for (const tunnel of this.tunnels) tunnel.stop();
    this.state = { status: 'offline', url: null, error: null };
  }
  restart() { const port = this.port; this.stop(); this.start(port); }
}
