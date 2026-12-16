const { app, BrowserWindow, Menu, Tray, nativeImage, powerSaveBlocker, shell, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { randomBytes } = require('node:crypto');

let window, tray, service, tunnel, blocker, quitting = false;
app.setName('PDMU Tests');
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => openWindow());
  app.whenReady().then(boot).catch(error => { dialog.showErrorBox('PDMU Tests', error.message); app.exit(1); });
}
function openWindow() {
  if (!window) return;
  window.show(); window.focus();
}
function loginSettings(enabled) {
  if (process.platform === 'darwin') {
    // A user LaunchAgent also works for unsigned GitHub builds.
    const dir = path.join(app.getPath('home'), 'Library', 'LaunchAgents');
    const file = path.join(dir, 'com.pdmu.quizdesktop.plist');
    if (!enabled) { if (fs.existsSync(file)) fs.unlinkSync(file); return; }
    const escape = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
    fs.mkdirSync(dir, { recursive: true });
    const args = [process.execPath, ...(!app.isPackaged ? [app.getAppPath()] : []), '--hidden'];
    fs.writeFileSync(file, `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>Label</key><string>com.pdmu.quizdesktop</string><key>ProgramArguments</key><array>${args.map(arg => `<string>${escape(arg)}</string>`).join('')}</array><key>RunAtLoad</key><true/></dict></plist>`);
  } else {
    const args = app.isPackaged ? ['--hidden'] : [`"${app.getAppPath()}"`, '--hidden'];
    app.setLoginItemSettings({ openAtLogin: enabled, path: process.execPath, args });
    if (app.getLoginItemSettings({ path: process.execPath, args }).openAtLogin !== enabled) throw new Error('Не вдалося змінити автозапуск Windows.');
  }
}
async function applySettings(settings) {
  loginSettings(settings.autoLaunch);
  if (settings.preventSleep && blocker === undefined) blocker = powerSaveBlocker.start('prevent-app-suspension');
  else if (!settings.preventSleep && blocker !== undefined) { powerSaveBlocker.stop(blocker); blocker = undefined; }
  return settings;
}
async function boot() {
  const { startLocalServer } = await import('../src/local-server.js');
  const { Connection } = await import('../src/connection.js');
  const token = randomBytes(32).toString('hex');
  const binary = path.join(app.isPackaged ? process.resourcesPath : app.getAppPath(), 'vendor', process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared');
  tunnel = new Connection(binary, { knownHosts: app.isPackaged ? path.join(process.resourcesPath, 'vendor', 'localhost.run.known_hosts') : path.join(app.getAppPath(), 'desktop', 'localhost.run.known_hosts') });
  service = await startLocalServer({ dataDir: app.getPath('userData'), token, onSettings: applySettings, tunnel });
  const settings = service.store.data.settings;
  // Apply sleep prevention without changing login registration on every startup.
  if (settings.preventSleep) blocker = powerSaveBlocker.start('prevent-app-suspension');
  const origin = `http://127.0.0.1:${service.port}`;
  window = new BrowserWindow({ width: 1120, height: 800, minWidth: 760, minHeight: 540, backgroundColor: '#f5efe4', show: false, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } });
  // The token never enters page JavaScript, URLs, logs, or the public tunnel.
  window.webContents.session.webRequest.onBeforeSendHeaders({ urls: [origin + '/api/*'] }, (details, callback) => {
    const headers = { ...details.requestHeaders };
    if (details.webContentsId === window.webContents.id) headers['x-pdmu-token'] = token;
    callback({ requestHeaders: headers });
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(origin + '/quiz/')) shell.openExternal(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, url) => { if (!url.startsWith(origin + '/')) event.preventDefault(); });
  window.webContents.on('will-attach-webview', event => event.preventDefault());
  window.webContents.session.setPermissionRequestHandler((_wc, permission, callback) => callback(permission === 'clipboard-sanitized-write'));
  window.on('close', event => { if (!quitting) { event.preventDefault(); window.hide(); } });
  Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ label: 'PDMU Tests', submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'quit' }] }, { role: 'editMenu' }, { role: 'windowMenu' }]) : null);
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect x="1" y="1" width="30" height="30" rx="8" fill="#b45309"/><path d="M9 16l5 5 10-11" fill="none" stroke="white" stroke-width="3"/></svg>';
  const image = nativeImage.createFromDataURL('data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64'));
  // Chromium supports PNG reliably on all tray implementations.
  const rendered = nativeImage.createFromPath(path.join(app.getAppPath(), 'desktop', 'icon.png')).resize({ width: 32, height: 32 });
  tray = new Tray(rendered.isEmpty() ? image : rendered);
  tray.setToolTip('PDMU Tests — сервер працює');
  tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Відкрити PDMU Tests', click: openWindow }, { label: 'Оновити посилання', click: () => tunnel.restart() }, { type: 'separator' }, { label: 'Вийти та зупинити сервер', click: () => app.quit() }]));
  tray.on('click', openWindow);
  await window.loadURL(origin);
  if (!process.argv.includes('--hidden')) window.show();
  tunnel.start(service.port);
}
app.on('activate', openWindow);
app.on('window-all-closed', () => {});
app.on('before-quit', () => { quitting = true; tunnel?.stop(); service?.server.close(); if (blocker !== undefined) powerSaveBlocker.stop(blocker); });
