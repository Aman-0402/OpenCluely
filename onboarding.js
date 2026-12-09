/* eslint-disable no-undef */
/**
 * Onboarding wizard controller.
 *
 * Drives the 5-step flow rendered in onboarding.html and persists
 * everything via the electronAPI bridge exposed by preload.js:
 *
 *   1. Welcome
 *   2. Gemini API key: guided steps, paste button, live connection test
 *   3. System check: scan hardware/software, recommend a Whisper model and
 *      device, install it after the user approves (Python, PyTorch, model)
 *   4. Optional "choose something else": speech provider, Whisper install,
 *      model download (the original manual screens)
 *   5. Star-the-repo prompt + summary
 */

(function () {
  'use strict';

  // ── DOM refs ──────────────────────────────────────────────────────
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  // Quote the executable portion of a command string if it contains spaces.
  // This keeps Windows user profile paths (e.g. C:\Users\CANDAN SINGH\...) intact.
  function quoteCommandIfNeeded(cmd) {
    if (!cmd) return cmd;
    const firstSpace = cmd.indexOf(' ');
    if (firstSpace === -1) return cmd;
    const exe = cmd.slice(0, firstSpace);
    const rest = cmd.slice(firstSpace + 1);
    if (exe.startsWith('"') || rest.startsWith('"')) return cmd;
    return `"${exe}" ${rest}`;
  }

  const screens = $$('.screen');
  const stepperEl = $('#stepper');
  const stepBadge = $('#stepBadge');
  const backBtn = $('#backBtn');
  const nextBtn = $('#nextBtn');
  const skipBtn = $('#skipBtn');
  const nav = $('#wizard .nav'); // the centered nav container

  // ── State ─────────────────────────────────────────────────────────
  const state = {
    step: 0,
    geminiKey: '',
    geminiConfigured: false, // a key already exists in .env from a prior run
    speechProvider: null, // 'whisper' | 'azure' | 'skip'
    azureKey: '',
    azureRegion: '',
    whisperCmd: null,
    whisperDetected: false,
    skippingWhisper: false,
    modelDownloadChoice: null, // 'now' | 'later'
    modelDownloading: false,
    modelDownloaded: false,
    finished: false,
    // System check
    plan: null,
    profile: null,
    customize: false, // user chose the manual speech screens
    systemDone: false, // recommended setup installed
    systemSkipped: false,
    installingSystem: false,
    keyTestFailed: false,
  };

  // Screens: welcome → apikey → system → [speech → whisper → model-download] → finish
  // The bracketed manual screens only appear if the user picks "Choose
  // something else" on the system screen.

  // ── Step rendering ────────────────────────────────────────────────
  function refreshStepper() {
    const total = computeScreenOrder().length;
    const current = state.step + 1;
    stepBadge.textContent = `Step ${current} of ${total}`;
    while (stepperEl.children.length < total) {
      const d = document.createElement('div');
      d.className = 'step-dot';
      stepperEl.appendChild(d);
    }
    while (stepperEl.children.length > total) stepperEl.removeChild(stepperEl.lastChild);
    Array.from(stepperEl.children).forEach((dot, i) => {
      dot.classList.remove('active', 'done');
      if (i < state.step) dot.classList.add('done');
      else if (i === state.step) dot.classList.add('active');
    });
  }

  function showScreen(name) {
    screens.forEach((s) => {
      s.classList.toggle('active', s.dataset.screen === name);
    });
    // Welcome screen uses an inline hero CTA — hide the regular nav row.
    const wizardEl = document.getElementById('wizard');
    if (wizardEl) {
      wizardEl.classList.toggle('welcome-active', name === 'welcome');
    }
    refreshStepper();
    backBtn.style.visibility = state.step === 0 ? 'hidden' : 'visible';
    // Reset next button state unless we're actively downloading a model
    if (name !== 'model-download' || !state.modelDownloading) {
      nextBtn.disabled = false;
      nextBtn.classList.remove('success');
      nextBtn.classList.add('primary');
    }
    // The primary action label changes by step
    if (name === 'welcome') nextBtn.innerHTML = 'Get started <i class="fas fa-arrow-right"></i>';
    else if (name === 'finish') nextBtn.innerHTML = 'Finish <i class="fas fa-check"></i>';
    else nextBtn.innerHTML = 'Continue <i class="fas fa-arrow-right"></i>';
    // The system screen can only be passed after the setup is installed or skipped.
    if (name === 'system') nextBtn.disabled = !canAdvance();
  }

  function navigate(direction) {
    const order = computeScreenOrder();
    const idx = order.indexOf(currentScreenName());
    const next = direction === 'next' ? idx + 1 : idx - 1;
    if (next < 0 || next >= order.length) return;
    state.step = orderScreenToStep(order[next]);
    showScreen(order[next]);
  }

  function currentScreenName() {
    const active = Array.from(screens).find((s) => s.classList.contains('active'));
    return active ? active.dataset.screen : 'welcome';
  }

  // Order depends on choices — e.g. whisper path inserts the install screen.
  function computeScreenOrder() {
    const out = ['welcome', 'apikey', 'system'];
    if (state.customize) {
      out.push('speech');
      if (state.speechProvider === 'whisper') out.push('whisper', 'model-download');
    }
    out.push('finish');
    return out;
  }

  // Map a screen name to its position in the stepper (0..n).
  function orderScreenToStep(name) {
    return computeScreenOrder().indexOf(name);
  }

  // ── Validation gates before "Continue" ───────────────────────────
  function canAdvance() {
    const name = currentScreenName();
    switch (name) {
      case 'welcome':
        return true;
      case 'apikey':
        // A key already in .env is enough — don't force a re-entry.
        return !!state.geminiKey.trim() || state.geminiConfigured;
      case 'system':
        return state.systemDone;
      case 'speech':
        if (state.speechProvider === 'azure') {
          return !!state.azureKey.trim() && !!state.azureRegion.trim();
        }
        return !!state.speechProvider;
      case 'whisper':
        // Allow advancing whether whisper is detected OR user skipped
        return state.whisperDetected || state.skippingWhisper;
      case 'model-download':
        return !!state.modelDownloadChoice && !state.modelDownloading;
      case 'finish':
        return true;
      default:
        return true;
    }
  }

  // ── Wire up: API key ──────────────────────────────────────────────
  const geminiInput = $('#geminiKey');
  const toggleVis = $('#toggleVis');
  const keyStatus = $('#keyStatus');

  function setKeyStatus(state_, text) {
    keyStatus.className = `status-pill ${state_}`;
    keyStatus.style.display = 'inline-flex';
    const icon = keyStatus.querySelector('i');
    const txt = keyStatus.querySelector('.text');
    if (state_ === 'testing') {
      icon.className = 'fas fa-circle-notch fa-spin';
    } else if (state_ === 'success') {
      icon.className = 'fas fa-check-circle';
    } else if (state_ === 'error') {
      icon.className = 'fas fa-circle-xmark';
    } else {
      icon.className = 'fas fa-circle-info';
    }
    txt.textContent = text;
  }

  // Gemini keys look like AIza + 35 URL-safe characters.
  const KEY_FORMAT = /^AIza[0-9A-Za-z_-]{35}$/;

  function onKeyChanged() {
    state.geminiKey = geminiInput.value.trim();
    state.keyTestFailed = false;
    if (nextBtn && currentScreenName() === 'apikey') {
      nextBtn.innerHTML = 'Continue <i class="fas fa-arrow-right"></i>';
    }
    if (!state.geminiKey) {
      keyStatus.style.display = 'none';
    } else if (KEY_FORMAT.test(state.geminiKey)) {
      setKeyStatus('idle', 'Looks like a valid key. Click Continue to check it.');
    } else {
      setKeyStatus('idle', 'Keys usually start with AIza and are 39 characters long.');
    }
  }

  geminiInput.addEventListener('input', onKeyChanged);

  const openStudioBtn = $('#openStudioBtn');
  if (openStudioBtn) {
    openStudioBtn.addEventListener('click', () => {
      const url = 'https://aistudio.google.com/apikey';
      if (window.electronAPI && window.electronAPI.openExternal) window.electronAPI.openExternal(url);
      else window.open(url, '_blank');
    });
  }

  const pasteKeyBtn = $('#pasteKeyBtn');
  if (pasteKeyBtn) {
    pasteKeyBtn.addEventListener('click', async () => {
      let text = '';
      try {
        text = window.electronAPI && window.electronAPI.readClipboard
          ? await window.electronAPI.readClipboard()
          : await navigator.clipboard.readText();
      } catch (_) { /* ignore */ }
      text = (text || '').trim();
      if (!text) {
        setKeyStatus('error', 'The clipboard is empty. Copy the key in AI Studio first.');
        return;
      }
      geminiInput.value = text;
      onKeyChanged();
    });
  }

  toggleVis.addEventListener('click', () => {
    const showing = geminiInput.type === 'text';
    geminiInput.type = showing ? 'password' : 'text';
    toggleVis.innerHTML = showing
      ? '<i class="fas fa-eye"></i>'
      : '<i class="fas fa-eye-slash"></i>';
  });

  // ── Wire up: Speech choices ───────────────────────────────────────
  $$('#speechChoices .choice-card').forEach((card) => {
    card.addEventListener('click', () => {
      const value = card.dataset.value;
      state.speechProvider = value;
      $$('#speechChoices .choice-card').forEach((c) => c.classList.remove('selected'));
      card.classList.add('selected');
      const azurePanel = $('#azurePanel');
      azurePanel.style.display = value === 'azure' ? 'block' : 'none';
      if (value !== 'azure') {
        state.azureKey = '';
        state.azureRegion = '';
      }
    });
  });

  $('#azureKey').addEventListener('input', (e) => { state.azureKey = e.target.value.trim(); });
  $('#azureRegion').addEventListener('input', (e) => { state.azureRegion = e.target.value.trim(); });

  // ── Wire up: Whisper screen ───────────────────────────────────────
  const installLog = $('#installLog');
  const detectCmd = $('#detectCmd');
  const detectStatus = $('#detectStatus');
  const installList = $('#installList');
  const installCardTitle = $('#installCardTitle');

  function appendLog(line) {
    installLog.textContent += (installLog.textContent ? '\n' : '') + line;
    installLog.scrollTop = installLog.scrollHeight;
  }

  function setDetectStatus(state_, text) {
    detectStatus.className = `status-pill ${state_}`;
    const icon = detectStatus.querySelector('i');
    if (state_ === 'success') icon.className = 'fas fa-check-circle';
    else if (state_ === 'error') icon.className = 'fas fa-circle-xmark';
    else if (state_ === 'idle') icon.className = 'fas fa-circle-info';
    else icon.className = 'fas fa-circle-notch fa-spin';
    detectStatus.querySelector('.text').textContent = text;
  }

  async function runWhisperDetect() {
    detectCmd.textContent = 'scanning…';
    setDetectStatus('testing', 'Probing');
    try {
      const r = await window.electronAPI.detectWhisper();
      if (r.found) {
        state.whisperDetected = true;
        state.whisperCmd = r.command;
        detectCmd.textContent = r.command;
        setDetectStatus('success', `Found v${r.version || '?'}`);
        appendLog(`✓ Detected Whisper CLI: ${r.command}`);
      } else {
        detectCmd.textContent = 'not found';
        setDetectStatus('error', 'Not installed');
        appendLog('✗ No Whisper CLI detected on PATH or in known venvs');
      }
    } catch (e) {
      setDetectStatus('error', 'Probe failed');
      appendLog(`! Detection error: ${e.message || e}`);
    }
  }

  async function runWhisperInstall() {
    const btn = document.getElementById('installWhisperBtn');
    installLog.textContent = '';
    setDetectStatus('testing', 'Installing');
    appendLog('Starting install…');

    // Lock the button while installing so the user can't double-click
    // and spawn parallel installs. Change the label to "Installing…"
    // with a spinner so they see real progress.
    if (btn) {
      btn.disabled = true;
      btn.dataset.originalHtml = btn.dataset.originalHtml || btn.innerHTML;
      btn.innerHTML = '<span class="spinner"></span> Installing…';
    }

    // Subscribe to streamed progress lines from the main process.
    // `installWhisper()` only returns once install completes; live
    // output comes through `onInstallProgress` events.
    let progressHandler = null;
    if (window.electronAPI && window.electronAPI.onInstallProgress) {
      progressHandler = (line) => appendLog(line);
      window.electronAPI.onInstallProgress(progressHandler);
    }

    try {
      const r = await window.electronAPI.installWhisper();
      if (r.ok) {
        state.whisperDetected = true;
        state.whisperCmd = r.command;
        detectCmd.textContent = r.command;
        setDetectStatus('success', 'Installed');
        appendLog(`\n✓ ${r.message}`);
        if (btn) {
          // Keep button disabled — install is done. Show a checkmark
          // so the user sees the final state at a glance.
          btn.innerHTML = '<i class="fas fa-check-circle"></i> Installed';
          btn.classList.remove('primary');
          btn.classList.add('success');
        }
      } else {
        setDetectStatus('error', 'Install failed');
        appendLog(`\n✗ ${r.message}`);
        // Restore the button so the user can retry.
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = btn.dataset.originalHtml || '<i class="fas fa-download"></i> Install Whisper now';
        }
      }
    } catch (e) {
      setDetectStatus('error', 'Install error');
      appendLog(`\n! ${e.message || e}`);
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = btn.dataset.originalHtml || '<i class="fas fa-download"></i> Install Whisper now';
      }
    } finally {
      if (progressHandler && window.electronAPI.removeAllListeners) {
        try { window.electronAPI.removeAllListeners('install-progress'); } catch (_) { /* ignore */ }
      }
    }
  }

  // Whisper screen logic
  let whisperInitialized = false;
  function enterWhisperScreen() {
    if (whisperInitialized) return;
    whisperInitialized = true;
    const hints = {
      win32: {
        title: "We'll create a project-local venv and install openai-whisper",
        steps: [
          'Python 3.10+ must be on PATH (download from python.org if missing).',
          'A new <code>.venv-whisper\\</code> folder will be created in the app directory.',
          'Whisper will be installed into that venv (pip download, no admin rights needed).',
          'First transcription downloads the <code>small</code> model (~461 MB).',
        ],
      },
      darwin: {
        title: "We'll create a project-local venv and install openai-whisper",
        steps: [
          'Uses your existing Python 3 (install via Homebrew if missing).',
          'A new <code>.venv-whisper/</code> folder is created in the app data directory.',
          'Whisper installs into that venv — no <code>sudo</code> required.',
          'First transcription downloads the <code>small</code> model (~461 MB).',
        ],
      },
      other: {
        title: "We'll create a project-local venv and install openai-whisper",
        steps: [
          'Uses your system Python 3 (needs <code>python3-venv</code> on Debian/Ubuntu).',
          'A new <code>.venv-whisper/</code> folder is created in the app data directory.',
          'Whisper installs into that venv — avoids the externally-managed-environment error.',
          'First transcription downloads the <code>small</code> model (~461 MB).',
        ],
      },
    };
    const plat = navigator.platform.toLowerCase().includes('win')
      ? 'win32'
      : navigator.platform.toLowerCase().includes('mac')
        ? 'darwin'
        : 'other';
    const h = hints[plat];
    installCardTitle.textContent = h.title;
    installList.innerHTML = h.steps.map((s) => `<li>${s}</li>`).join('');
    runWhisperDetect();
  }

  // ── Wire up: Model Download screen ───────────────────────────────
  const modelDownloadLog = $('#modelDownloadLog');
  const modelDownloadChoices = $('#modelDownloadChoices');

  function appendModelLog(line) {
    modelDownloadLog.textContent += (modelDownloadLog.textContent ? '\n' : '') + line;
    modelDownloadLog.scrollTop = modelDownloadLog.scrollHeight;
  }

  let modelDownloadInitialized = false;
  function enterModelDownloadScreen() {
    if (!modelDownloadInitialized) {
      modelDownloadInitialized = true;

      // Set up choice card click handlers once
      $$('#modelDownloadChoices .choice-card').forEach((card) => {
        card.addEventListener('click', () => {
          const value = card.dataset.value;
          state.modelDownloadChoice = value;
          $$('#modelDownloadChoices .choice-card').forEach((c) => c.classList.remove('selected'));
          card.classList.add('selected');
          
          if (value === 'now') {
            // Start downloading the model immediately
            startModelDownload();
          } else {
            nextBtn.disabled = false;
          }
        });
      });
    }

    // Restore selection state when navigating back
    $$('#modelDownloadChoices .choice-card').forEach((card) => {
      card.classList.toggle('selected', card.dataset.value === state.modelDownloadChoice);
    });

    const nameEl = $('#modelNameNow');
    if (nameEl) nameEl.textContent = (state.plan && state.plan.model) || 'small';

    // Re-enable continue button if a choice has been made and not actively downloading
    if (state.modelDownloadChoice && !state.modelDownloading) {
      nextBtn.disabled = false;
    }
  }

  async function startModelDownload() {
    state.modelDownloading = true;
    nextBtn.disabled = true;
    nextBtn.innerHTML = '<span class="spinner"></span> Downloading…';

    appendModelLog('Starting model download…');

    let progressHandler = null;
    if (window.electronAPI && window.electronAPI.onInstallProgress) {
      progressHandler = (line) => appendModelLog(line);
      window.electronAPI.onInstallProgress(progressHandler);
    }

    try {
      const r = await window.electronAPI.downloadWhisperModel((state.plan && state.plan.model) || 'small');
      state.modelDownloading = false;
      if (r.ok) {
        state.modelDownloaded = true;
        appendModelLog(`\n✓ Model downloaded successfully: ${r.path}`);
        nextBtn.disabled = false;
        nextBtn.classList.remove('primary');
        nextBtn.classList.add('success');
        nextBtn.innerHTML = '<i class="fas fa-check-circle"></i> Continue';
      } else {
        appendModelLog(`\n✗ Download failed: ${r.message}`);
        // Let user continue anyway; they'll download on first use
        nextBtn.disabled = false;
      }
    } catch (e) {
      state.modelDownloading = false;
      appendModelLog(`\n! Error: ${e.message || e}`);
      nextBtn.disabled = false;
    } finally {
      if (progressHandler && window.electronAPI.removeAllListeners) {
        try { window.electronAPI.removeAllListeners('install-progress'); } catch (_) { /* ignore */ }
      }
    }
  }

  // ── Wire up: System check screen ─────────────────────────────────
  const scanLine = $('#scanLine');
  const scanResult = $('#scanResult');
  const specList = $('#specList');
  const planBadge = $('#planBadge');
  const planTitle = $('#planTitle');
  const planWhy = $('#planWhy');
  const planWarn = $('#planWarn');
  const taskList = $('#taskList');
  const planNote = $('#planNote');
  const installPlanBtn = $('#installPlanBtn');
  const customizeBtn = $('#customizeBtn');
  const skipSetupBtn = $('#skipSetupBtn');
  const rescanBtn = $('#rescanBtn');
  const sysLog = $('#sysLog');

  function sysAppend(line) {
    sysLog.textContent += (sysLog.textContent ? '\n' : '') + line;
    sysLog.scrollTop = sysLog.scrollHeight;
  }

  function formatSize(mb) {
    return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;
  }

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function specRow(icon, label, value, stateText, stateCls) {
    const row = el('div', 'spec-row');
    const i = el('span', 'spec-icon');
    i.innerHTML = `<i class="${icon}"></i>`;
    row.append(i, el('span', 'spec-label', label), el('span', 'spec-value', value));
    if (stateText) row.append(el('span', `spec-state ${stateCls || ''}`, stateText));
    return row;
  }

  function renderSpecs(p) {
    specList.textContent = '';
    const gpu = p.gpu;
    const gpuText = gpu ? `${gpu.name}${gpu.vramGb ? ` (${gpu.vramGb} GB)` : ''}` : 'None detected';
    const rt = p.whisperRuntime || {};
    specList.append(
      specRow('fas fa-microchip', 'Processor', `${p.cpu.model} (${p.cpu.threads} threads)`),
      specRow('fas fa-memory', 'Memory', `${p.ramGb} GB`),
      specRow('fas fa-display', 'Graphics', gpuText,
        gpu && gpu.vendor === 'nvidia' ? 'GPU capable' : 'CPU only',
        gpu && gpu.vendor === 'nvidia' ? 'ok' : 'warn'),
      specRow('fab fa-python', 'Python', p.python && p.python.found ? `Python ${p.python.version}` : 'Not found',
        p.python && p.python.found && p.python.ok ? 'Ready' : 'Needs install',
        p.python && p.python.found && p.python.ok ? 'ok' : 'warn'),
      specRow('fas fa-wave-square', 'Whisper', rt.installed ? (rt.cuda ? 'Installed, GPU enabled' : 'Installed, CPU') : 'Not installed',
        rt.installed ? 'Ready' : 'Needs install', rt.installed ? 'ok' : 'warn'),
    );
  }

  function renderPlan(plan) {
    const device = plan.device === 'cuda' ? 'your GPU' : 'your CPU';
    planBadge.textContent = plan.tierLabel;
    planTitle.textContent = `Whisper ${plan.model} model on ${device}`;
    planWhy.textContent = plan.reasons.join(' ');
    if (plan.warnings.length) {
      planWarn.style.display = 'flex';
      planWarn.textContent = plan.warnings.join(' ');
    } else {
      planWarn.style.display = 'none';
    }
    taskList.textContent = '';
    plan.items.forEach((item) => {
      const li = el('li', 'task');
      li.dataset.id = item.id;
      const icon = el('span', 'task-icon');
      icon.innerHTML = '<i class="far fa-circle"></i>';
      li.append(icon, el('span', 'task-label', item.label), el('span', 'task-size', formatSize(item.mb)));
      taskList.appendChild(li);
    });
    planNote.textContent = plan.alreadyReady
      ? 'The speech engine is already installed. Only the model is needed.'
      : `About ${formatSize(plan.totalMb)} to download. After that it works offline.`;
    installPlanBtn.innerHTML = plan.alreadyReady
      ? '<i class="fas fa-check"></i> Use this setup'
      : '<i class="fas fa-download"></i> Install and continue';
  }

  function setTask(id, status) {
    const li = taskList.querySelector(`[data-id="${id}"]`);
    if (!li) return;
    li.className = `task ${status}`;
    const icons = {
      running: 'fas fa-circle-notch fa-spin',
      done: 'fas fa-circle-check',
      fail: 'fas fa-circle-xmark',
      pending: 'far fa-circle',
    };
    li.querySelector('.task-icon').innerHTML = `<i class="${icons[status] || icons.pending}"></i>`;
  }

  function setSystemButtonsDisabled(disabled) {
    [installPlanBtn, customizeBtn, skipSetupBtn, rescanBtn].forEach((b) => { if (b) b.disabled = disabled; });
  }

  async function runSystemScan() {
    scanResult.style.display = 'none';
    scanLine.style.display = 'flex';
    sysLog.textContent = '';
    state.plan = null;
    let res = null;
    try {
      res = await window.electronAPI.detectSystem();
    } catch (e) {
      res = { ok: false, error: e.message || String(e) };
    }
    scanLine.style.display = 'none';
    if (!res || !res.ok) {
      // Scan failed: let the user continue without recommendations.
      scanResult.style.display = 'block';
      specList.textContent = '';
      planBadge.textContent = 'Manual';
      planTitle.textContent = 'Could not check this PC';
      planWhy.textContent = 'You can still choose your speech setup yourself.';
      planWarn.style.display = 'none';
      taskList.textContent = '';
      planNote.textContent = '';
      installPlanBtn.style.display = 'none';
      return;
    }
    installPlanBtn.style.display = '';
    state.profile = res.profile;
    state.plan = res.plan;
    renderSpecs(res.profile);
    renderPlan(res.plan);
    scanResult.style.display = 'block';
    setSystemButtonsDisabled(false);
  }

  let systemScanned = false;
  function enterSystemScreen() {
    if (systemScanned) return;
    systemScanned = true;
    runSystemScan();
  }

  async function runSystemInstall() {
    const plan = state.plan;
    if (!plan || state.installingSystem || state.systemDone) return;
    state.installingSystem = true;
    setSystemButtonsDisabled(true);
    installPlanBtn.innerHTML = '<span class="spinner"></span> Installing...';
    sysLog.textContent = '';
    plan.items.forEach((i) => setTask(i.id, 'pending'));

    let progressHandler = null;
    if (window.electronAPI.onInstallProgress) {
      progressHandler = (line) => sysAppend(line);
      window.electronAPI.onInstallProgress(progressHandler);
    }

    let current = null;
    try {
      if (plan.needsPython) {
        current = 'python';
        setTask('python', 'running');
        const r = await window.electronAPI.installPython();
        if (!r.ok) throw new Error(r.message || 'Python install failed');
        setTask('python', 'done');
      }

      let cmd = null;
      if (plan.runtimeNeeded) {
        current = 'runtime';
        setTask('runtime', 'running');
        const r = await window.electronAPI.installWhisper({ torchIndex: plan.torchIndex });
        if (!r.ok) throw new Error(r.message || 'Whisper install failed');
        cmd = r.command;
        setTask('runtime', 'done');
      } else {
        const det = await window.electronAPI.detectWhisper();
        if (det && det.found) cmd = det.command;
      }

      current = 'model';
      setTask('model', 'running');
      const m = await window.electronAPI.downloadWhisperModel(plan.model);
      if (!m.ok) throw new Error(m.message || 'Model download failed');
      setTask('model', 'done');

      const payload = { speechProvider: 'whisper', whisperModel: plan.model, whisperDevice: 'auto' };
      if (cmd) payload.whisperCommand = quoteCommandIfNeeded(cmd);
      await window.electronAPI.saveSettings(payload);

      state.whisperDetected = true;
      state.whisperCmd = cmd;
      state.modelDownloaded = true;
      state.speechProvider = 'whisper';
      state.systemDone = true;
      sysAppend('\n✓ Speech recognition is ready.');
      installPlanBtn.innerHTML = '<i class="fas fa-check-circle"></i> Installed';
      installPlanBtn.classList.remove('primary');
      installPlanBtn.classList.add('success');
      installPlanBtn.disabled = true;
      nextBtn.disabled = false;
    } catch (e) {
      if (current) setTask(current, 'fail');
      sysAppend(`\n✗ ${e.message || e}`);
      installPlanBtn.innerHTML = '<i class="fas fa-rotate-right"></i> Try again';
      setSystemButtonsDisabled(false);
    } finally {
      state.installingSystem = false;
      if (progressHandler && window.electronAPI.removeAllListeners) {
        try { window.electronAPI.removeAllListeners('install-progress'); } catch (_) { /* ignore */ }
      }
    }
  }

  installPlanBtn.addEventListener('click', runSystemInstall);
  rescanBtn.addEventListener('click', runSystemScan);

  customizeBtn.addEventListener('click', () => {
    state.customize = true;
    nextBtn.disabled = false;
    const order = computeScreenOrder();
    const next = order[order.indexOf('system') + 1];
    state.step = orderScreenToStep(next);
    showScreen(next);
  });

  skipSetupBtn.addEventListener('click', () => {
    state.systemSkipped = true;
    state.customize = false;
    const order = computeScreenOrder();
    const finishName = order[order.length - 1];
    state.step = orderScreenToStep(finishName);
    showScreen(finishName);
    populateSummary();
  });

  // ── Wire up: Finish screen ────────────────────────────────────────
  function populateSummary() {
    const rows = [];
    rows.push({
      label: '<i class="fas fa-key"></i> Gemini API',
      value: (state.geminiKey || state.geminiConfigured) ? 'Configured' : 'Missing',
      cls: (state.geminiKey || state.geminiConfigured) ? 'ok' : 'skip',
    });
    if (state.systemDone && state.plan) {
      rows.push({
        label: '<i class="fas fa-microphone"></i> Speech',
        value: `Whisper ${state.plan.model} on ${state.plan.device === 'cuda' ? 'GPU' : 'CPU'}`,
        cls: 'ok',
      });
    } else if (state.speechProvider === 'whisper') {
      rows.push({
        label: '<i class="fas fa-microphone"></i> Speech',
        value: state.whisperDetected ? `Whisper (${state.whisperCmd || 'cli'})` : 'Whisper (not installed)',
        cls: state.whisperDetected ? 'ok' : 'skip',
      });
    } else if (state.speechProvider === 'azure') {
      rows.push({
        label: '<i class="fas fa-cloud"></i> Speech',
        value: 'Azure',
        cls: 'ok',
      });
    } else {
      rows.push({
        label: '<i class="fas fa-microphone"></i> Speech',
        value: 'Skipped (configure later)',
        cls: 'skip',
      });
    }
    rows.push({
      label: '<i class="fas fa-file-lines"></i> Config saved to',
      value: '.env',
      cls: 'ok',
    });
    $('#summaryList').innerHTML = rows
      .map((r) => `
        <div class="summary-row">
          <div class="label">${r.label}</div>
          <div class="value ${r.cls}">${r.value}</div>
        </div>
      `)
      .join('');
  }

  $('#starBtn').addEventListener('click', () => {
    if (window.electronAPI && window.electronAPI.openExternal) {
      window.electronAPI.openExternal('https://github.com/Aman-0402/OpenCluely');
    } else {
      window.open('https://github.com/Aman-0402/OpenCluely', '_blank');
    }
  });
  $('#skipStarBtn').addEventListener('click', () => {
    // No-op — just visual closure
  });

  // ── Wire up: Hero CTA (welcome screen) ────────────────────────────
  // The big inline "Get Started" button on the welcome screen reuses
  // the existing nav-button handler so all validation, persistence,
  // and navigation logic stays in one place.
  const heroCtaBtn = $('#heroCtaBtn');
  if (heroCtaBtn) {
    heroCtaBtn.addEventListener('click', () => nextBtn.click());
  }

  // ── Wire up: nav buttons ──────────────────────────────────────────
  nextBtn.addEventListener('click', async () => {
    const name = currentScreenName();
    if (!canAdvance()) {
      // Lightly nudge the user
      if (name === 'apikey') setKeyStatus('error', 'Enter a Gemini API key');
      return;
    }

    // Persist settings on speech selection (Azure path), since we
    // already saved geminiKey on test; do it here too if user skipped
    // testing.
    if (name === 'apikey' && state.geminiKey && window.electronAPI) {
      nextBtn.disabled = true;
      setKeyStatus('testing', 'Checking your key...');
      let verified = false;
      let reason = '';
      try {
        await window.electronAPI.saveSettings({ geminiKey: state.geminiKey });
        const r = await window.electronAPI.testGeminiConnection();
        verified = !!(r && r.success);
        if (!verified) reason = String((r && r.error) || 'no reply from Google').slice(0, 120);
      } catch (e) {
        reason = String((e && e.message) || e).slice(0, 120);
      }
      nextBtn.disabled = false;
      if (verified) {
        setKeyStatus('success', 'Key works');
      } else if (!state.keyTestFailed) {
        state.keyTestFailed = true;
        setKeyStatus('error', `Could not verify the key (${reason}). Check it, or click Continue again to keep it anyway.`);
        nextBtn.innerHTML = 'Continue anyway <i class="fas fa-arrow-right"></i>';
        return;
      }
    }
    if (name === 'speech' && window.electronAPI) {
      try {
        const payload = {
          speechProvider:
            state.speechProvider === 'skip' ? 'whisper' : state.speechProvider,
        };
        if (state.speechProvider === 'azure') {
          payload.azureKey = state.azureKey;
          payload.azureRegion = state.azureRegion;
        }
        if (state.speechProvider === 'whisper' && state.whisperCmd) {
          payload.whisperCommand = quoteCommandIfNeeded(state.whisperCmd);
        }
        await window.electronAPI.saveSettings(payload);
      } catch (_) { /* surfaced elsewhere */ }
    }

    // Whisper screen: kick off detection on entry
    if (name === 'speech' && state.speechProvider === 'whisper') {
      // (deferred: will run via enterWhisperScreen)
    }

    // Whisper screen "Continue" — if user wants to skip install, mark and proceed
    if (name === 'whisper') {
      // Persist whatever whisper command we found (could be empty if skipped)
      if (window.electronAPI && state.whisperCmd) {
        try {
          await window.electronAPI.saveSettings({ whisperCommand: quoteCommandIfNeeded(state.whisperCmd) });
        } catch (_) { /* ignore */ }
      }
    }

    // Model download screen: persist choice
    if (name === 'model-download') {
      if (window.electronAPI && state.modelDownloadChoice) {
        try {
          await window.electronAPI.saveSettings({ whisperModelDownload: state.modelDownloadChoice });
        } catch (_) { /* ignore */ }
      }
    }

    // Finish: close onboarding
    if (name === 'finish') {
      try {
        await window.electronAPI.completeFirstRun();
      } catch (_) { /* ignore */ }
      try {
        await window.electronAPI.closeOnboarding();
      } catch (_) { /* ignore */ }
      state.finished = true;
      return;
    }

    // Move forward, with whisper-screen insertion handled by order logic
    const order = computeScreenOrder();
    const idx = order.indexOf(name);
    const nextName = order[idx + 1];
    if (!nextName) return;

    // Compute new step index
    state.step = orderScreenToStep(nextName);
    showScreen(nextName);
    if (nextName === 'system') enterSystemScreen();
    if (nextName === 'whisper') enterWhisperScreen();
    if (nextName === 'model-download') enterModelDownloadScreen();
    if (nextName === 'finish') populateSummary();

    // Re-render stepper with new total
    refreshStepper();
  });

  backBtn.addEventListener('click', () => {
    const name = currentScreenName();
    const order = computeScreenOrder();
    const idx = order.indexOf(name);
    const prevName = order[idx - 1];
    if (!prevName) return;
    state.step = orderScreenToStep(prevName);
    showScreen(prevName);
  });

  // Skip button: only shown on the whisper screen, lets user skip install
  // even if the CLI isn't present (they can configure later).
  function refreshSkipVisibility() {
    skipBtn.style.display = currentScreenName() === 'whisper' && !state.whisperDetected
      ? 'inline-flex'
      : 'none';
  }

  // Hook into showScreen to keep skip visibility in sync
  const _origShowScreen = showScreen;
  showScreen = function (name) {
    _origShowScreen(name);
    refreshSkipVisibility();
    refreshStepper();
  };

  skipBtn.addEventListener('click', () => {
    state.skippingWhisper = true;
    // Jump to finish without installing
    const order = computeScreenOrder();
    const finishName = order[order.length - 1];
    state.step = orderScreenToStep(finishName);
    showScreen(finishName);
    populateSummary();
  });

  // ── Manual install button (added dynamically) ─────────────────────
  function addManualInstallButton() {
    if (document.getElementById('installWhisperBtn')) return;
    const btn = document.createElement('button');
    btn.id = 'installWhisperBtn';
    btn.type = 'button';
    btn.className = 'btn primary';
    btn.style.marginTop = '12px';
    btn.innerHTML = '<i class="fas fa-download"></i> Install Whisper now';
    btn.addEventListener('click', runWhisperInstall);
    document.querySelector('[data-screen="whisper"]').appendChild(btn);
  }

  // Show install button after detection runs and finds nothing
  const _origDetect = runWhisperDetect;
  runWhisperDetect = async function () {
    await _origDetect();
    if (!state.whisperDetected) addManualInstallButton();
  };

  // ── Boot ──────────────────────────────────────────────────────────
  showScreen('welcome');

  // Pre-populate Gemini key from existing .env (if any) so users with
  // a partial config don't have to retype.
  if (window.electronAPI && window.electronAPI.getFirstRunStatus) {
    window.electronAPI.getFirstRunStatus().then((s) => {
      if (s && s.geminiConfigured) {
        // We can't read the key back (settings returns empty for keys),
        // but we can mark status as success if the env file already has one
        // and let the user advance without retyping it.
        state.geminiConfigured = true;
        setKeyStatus('success', 'Already configured — click Continue');
        geminiInput.placeholder = '•••••••••••••••• (already set)';
      }
    }).catch(() => {});
  }
})();
