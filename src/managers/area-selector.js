const { BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const logger = require('../core/logger').createServiceLogger('AREA');

/**
 * Show a full-screen overlay on `display` with a frozen screenshot and let
 * the user drag a rectangle. Resolves with { x, y, width, height } in display
 * (DIP) coordinates, or null if cancelled.
 */
function selectArea({ display, image }) {
  return new Promise((resolve) => {
    const { x, y, width, height } = display.bounds;
    let settled = false;

    const win = new BrowserWindow({
      x, y, width, height,
      frame: false,
      show: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      hasShadow: false,
      backgroundColor: '#000000',
      webPreferences: {
        preload: path.join(__dirname, '../ui/selector-preload.js'),
        contextIsolation: true,
        nodeIntegration: false
      }
    });

    // Keep the overlay itself out of screen shares and recordings
    try { win.setContentProtection(true); } catch (_) { /* unsupported */ }
    win.setAlwaysOnTop(true, 'screen-saver');
    win.setBounds({ x, y, width, height });

    const finish = (rect) => {
      if (settled) return;
      settled = true;
      ipcMain.removeListener('selector-done', onDone);
      if (!win.isDestroyed()) win.destroy();
      resolve(rect);
    };
    const onDone = (event, rect) => {
      if (event.sender !== win.webContents) return;
      finish(rect && Number.isFinite(rect.width) ? rect : null);
    };
    ipcMain.on('selector-done', onDone);

    win.on('closed', () => finish(null));
    win.webContents.on('did-fail-load', (_e, code, desc) => {
      logger.error('Selector failed to load', { code, desc });
      finish(null);
    });
    win.webContents.once('did-finish-load', () => {
      const dataUrl = 'data:image/jpeg;base64,' + image.toJPEG(88).toString('base64');
      win.webContents.send('selector-init', { dataUrl });
      win.show();
      win.focus();
    });

    win.loadFile(path.join(__dirname, '../../selector.html'));
  });
}

module.exports = { selectArea };
