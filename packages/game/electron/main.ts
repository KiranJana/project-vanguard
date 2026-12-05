import { app, BrowserWindow, Menu } from 'electron';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const devUrl = process.env.VITE_DEV_SERVER_URL;
/** Dev tools only for development: the dev server, or the packaged app started with --debug. */
const allowDevTools = Boolean(devUrl) || process.argv.includes('--debug');

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1600,
    height: 900,
    show: false, // shown on ready-to-show, so the player never sees an empty white frame
    backgroundColor: '#1b1d23',
    title: 'Vanguard',
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, devTools: allowDevTools },
  });
  win.once('ready-to-show', () => win.show());
  // A dropped file or stray link must never navigate away from a running match.
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  // There is no menu to carry accelerators, so the two window keys are handled here.
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') { e.preventDefault(); win.setFullScreen(!win.isFullScreen()); }
    else if (input.key === 'F12' && allowDevTools) { e.preventDefault(); win.webContents.toggleDevTools(); }
  });
  if (devUrl) void win.loadURL(devUrl);
  else void win.loadFile(path.join(here, '..', 'dist', 'index.html'));
}

app.whenReady().then(() => {
  // No default menu: Cmd/Ctrl+R would reload mid-match. macOS keeps a minimal app menu so Cmd+Q / Cmd+H still work.
  Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }]) : null);
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => app.quit());
