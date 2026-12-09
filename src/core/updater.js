/**
 * Automatic updates for installed (packaged) builds.
 *
 * Checks the releases of the PRIVATE repo set in package.json "build.publish"
 * (Aman-0402/GhostCue-releases), using a read-only token that `npm run feed:build`
 * bakes into src/core/update-token.js (git-ignored). Downloads a newer version in
 * the background and asks before restarting.
 * Does nothing when running from source (npm start) or when the user sets
 * GHOSTCUE_DISABLE_UPDATES=1.
 */

const SIX_HOURS = 6 * 60 * 60 * 1000;

function initAutoUpdate({ app, dialog, logger }) {
  if (!app.isPackaged || process.env.GHOSTCUE_DISABLE_UPDATES === '1') {
    return null;
  }

  let token = '';
  try {
    ({ token } = require('./update-token'));
  } catch (_) {
    // Builds made without `npm run feed:build` have no token, so no feed access.
  }
  if (!token) {
    logger.info('Auto-update off: this build has no update token');
    return null;
  }
  // electron-updater reads GH_TOKEN for a private GitHub feed (providerFactory.js).
  process.env.GH_TOKEN = token;

  let autoUpdater;
  try {
    ({ autoUpdater } = require('electron-updater'));
  } catch (error) {
    logger.warn('Auto-update unavailable', { error: error.message });
    return null;
  }

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = null;

  autoUpdater.on('error', (error) => {
    logger.warn('Auto-update check failed', { error: error && error.message });
  });
  autoUpdater.on('update-available', (info) => {
    logger.info('Update available, downloading', { version: info && info.version });
  });
  autoUpdater.on('update-downloaded', (info) => {
    logger.info('Update downloaded', { version: info && info.version });
    dialog
      .showMessageBox({
        type: 'info',
        buttons: ['Restart now', 'Later'],
        defaultId: 0,
        cancelId: 1,
        title: 'Update ready',
        message: `GhostCue ${info && info.version ? info.version : ''} is ready to install.`,
        detail: 'Restart to finish updating. If you choose Later, it installs when you quit.',
      })
      .then((result) => {
        if (result.response === 0) {
          autoUpdater.quitAndInstall();
        }
      })
      .catch(() => {});
  });

  const check = () => autoUpdater.checkForUpdates().catch((error) => {
    logger.warn('Auto-update check failed', { error: error && error.message });
  });
  setTimeout(check, 30 * 1000);
  setInterval(check, SIX_HOURS).unref();
  return autoUpdater;
}

module.exports = { initAutoUpdate };
