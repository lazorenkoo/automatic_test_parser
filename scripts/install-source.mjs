import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';

const root = fileURLToPath(new URL('../', import.meta.url));
const shellQuote = value => "'" + value.replaceAll("'", "'\\''") + "'";

function runNpm(args) {
  // These arguments are fixed by this script; paths are passed through cwd/env.
  const command = process.platform === 'win32' ? (process.env.ComSpec || 'cmd.exe') : 'npm';
  const argv = process.platform === 'win32' ? ['/d', '/s', '/c', 'npm ' + args.join(' ')] : args;
  const result = spawnSync(command, argv, { cwd: root, stdio: 'inherit', windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('Dependency setup failed. Check your internet connection and the output above.');
}

async function install() {
  const { version } = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
  if (Number(process.versions.node.split('.')[0]) < 24) throw new Error('Node.js 24 or newer is required: https://nodejs.org/en/download');
  if (!['win32', 'darwin'].includes(process.platform)) throw new Error('This installer supports Windows and macOS.');
  if (process.platform === 'win32' && process.arch !== 'x64') throw new Error('Windows x64 is required.');
  console.log('PDMU Tests — install from source');
  console.log('Keep this project folder: the shortcut and autostart will use it.');
  if (!process.argv.includes('--skip-dependencies')) {
    runNpm(['ci', '--include=dev', '--include=optional']);
    runNpm(['run', 'desktop:prepare']);
  }
  const binary = process.platform === 'win32'
    ? path.join(root, 'node_modules/electron/dist/electron.exe')
    : path.join(root, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
  // Electron's npm package may download its official runtime on first use.
  if (!(await fs.stat(binary).catch(() => null))) runNpm(['exec', '--', 'electron', '--version']);
  await fs.access(binary);
  if (process.platform === 'win32') {
    const script = `$ErrorActionPreference='Stop'; $desktop=[Environment]::GetFolderPath('DesktopDirectory'); if (!$desktop) { throw 'Desktop folder not found' }; $w=New-Object -ComObject WScript.Shell; $s=$w.CreateShortcut((Join-Path $desktop 'PDMU Tests Source.lnk')); $s.TargetPath=$env:PDMU_SOURCE_BINARY; $s.Arguments='"'+$env:PDMU_SOURCE_ROOT+'"'; $s.WorkingDirectory=$env:PDMU_SOURCE_ROOT; $s.IconLocation=(Join-Path $env:PDMU_SOURCE_ROOT 'desktop/icon.ico'); $s.Save()`;
    const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { env: { ...process.env, PDMU_SOURCE_BINARY: binary, PDMU_SOURCE_ROOT: root.replace(/[\\/]$/, '') }, stdio: 'inherit', windowsHide: true });
    if (result.error || result.status !== 0) throw new Error('Could not create the desktop shortcut. You can still run npm start in this folder.');
    console.log('Desktop shortcut: PDMU Tests Source');
  } else {
    const target = path.join(os.homedir(), 'Applications', 'PDMU Tests Source.app');
    const plist = path.join(target, 'Contents', 'Info.plist');
    const previous = await fs.readFile(plist, 'utf8').catch(() => null);
    if ((await fs.stat(target).catch(() => null)) && (!previous || !previous.includes('<string>com.pdmu.quizdesktop.source</string>'))) throw new Error('Applications/PDMU Tests Source.app already exists and is not our source launcher.');
    await fs.mkdir(path.join(target, 'Contents', 'MacOS'), { recursive: true });
    await fs.mkdir(path.join(target, 'Contents', 'Resources'), { recursive: true });
    await fs.writeFile(plist, `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>CFBundleIdentifier</key><string>com.pdmu.quizdesktop.source</string><key>CFBundleName</key><string>PDMU Tests Source</string><key>CFBundleExecutable</key><string>launch</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleVersion</key><string>${version}</string><key>CFBundleIconFile</key><string>app.icns</string><key>NSHighResolutionCapable</key><true/></dict></plist>`);
    await fs.writeFile(path.join(target, 'Contents', 'MacOS', 'launch'), `#!/bin/bash\ncd -- ${shellQuote(root)}\nexec ${shellQuote(binary)} ${shellQuote(root)} "$@"\n`, { mode: 0o755 });
    await fs.copyFile(path.join(root, 'node_modules/electron/dist/Electron.app/Contents/Resources/electron.icns'), path.join(target, 'Contents', 'Resources', 'app.icns'));
    console.log('Application: ' + target);
  }
  if (!process.argv.includes('--no-launch')) {
    const child = spawn(binary, [root], { cwd: root, detached: true, stdio: 'ignore' });
    child.on('error', error => console.error(error.message)); child.unref();
  }
  console.log('Installed. Updates: download new source into a separate folder and run its installer.');
}

install().catch(error => { console.error(error.message); process.exitCode = 1; });
