/**
 * System scan + setup recommendation for the first-run wizard.
 *
 * detectSystem()  -> what this PC has (CPU, RAM, GPU, disk, Python, ffmpeg ...)
 * recommend()     -> pure function: profile in, plan out (model, device, what
 *                    would be installed, how big). Kept pure so it can be
 *                    tested with made-up profiles.
 * installPython() -> Windows only: download and run the python.org installer.
 *
 * Nothing here installs anything on its own. The wizard shows the plan and
 * the user has to approve it before any install function is called.
 */

const os = require('os');
const fs = require('fs');
const path = require('path');
const https = require('https');
const { execFile, spawn } = require('child_process');

const GB = 1024 * 1024 * 1024;

// Approximate download sizes (MB), shown to the user before they agree.
const MODEL_INFO = {
  tiny: { mb: 75, label: 'Tiny' },
  base: { mb: 142, label: 'Base' },
  small: { mb: 461, label: 'Small' },
  turbo: { mb: 1500, label: 'Turbo' },
};
const TORCH_CPU_MB = 250;
const TORCH_CUDA_MB = 2800;
const WHISPER_PKG_MB = 150;
const PYTHON_MB = 25;

const PYTHON_VERSION = '3.12.8';
const PYTHON_URL = `https://www.python.org/ftp/python/${PYTHON_VERSION}/python-${PYTHON_VERSION}-amd64.exe`;

function exec(cmd, args, timeout = 8000) {
  return new Promise((resolve) => {
    try {
      execFile(cmd, args, { timeout, windowsHide: true, encoding: 'utf8' }, (err, stdout, stderr) => {
        resolve({ ok: !err, stdout: String(stdout || ''), stderr: String(stderr || '') });
      });
    } catch (e) {
      resolve({ ok: false, stdout: '', stderr: e.message });
    }
  });
}

async function detectNvidia() {
  const candidates = ['nvidia-smi'];
  if (process.platform === 'win32') {
    candidates.push(
      path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'nvidia-smi.exe'),
      'C:\\Program Files\\NVIDIA Corporation\\NVSMI\\nvidia-smi.exe',
    );
  }
  for (const bin of candidates) {
    // eslint-disable-next-line no-await-in-loop
    const r = await exec(bin, ['--query-gpu=name,memory.total,driver_version', '--format=csv,noheader,nounits']);
    if (r.ok && r.stdout.trim()) {
      const first = r.stdout.trim().split(/\r?\n/)[0];
      const [name, mem, driver] = first.split(',').map((s) => s.trim());
      const vramMb = parseInt(mem, 10);
      return {
        vendor: 'nvidia',
        name: name || 'NVIDIA GPU',
        vramGb: Number.isFinite(vramMb) ? Math.round((vramMb / 1024) * 10) / 10 : null,
        driver: driver || null,
      };
    }
  }
  return null;
}

async function detectAnyGpuName() {
  if (process.platform === 'win32') {
    const r = await exec('powershell', [
      '-NoProfile', '-Command',
      '(Get-CimInstance Win32_VideoController | Select-Object -ExpandProperty Name) -join "|"',
    ], 10000);
    if (r.ok && r.stdout.trim()) return r.stdout.trim().split('|').filter(Boolean);
  } else if (process.platform === 'linux') {
    const r = await exec('sh', ['-c', 'lspci 2>/dev/null | grep -i -E "vga|3d|display"']);
    if (r.ok && r.stdout.trim()) return r.stdout.trim().split(/\r?\n/).map((l) => l.replace(/^.*?: /, ''));
  } else if (process.platform === 'darwin') {
    const r = await exec('system_profiler', ['SPDisplaysDataType'], 10000);
    const m = r.stdout.match(/Chipset Model:\s*(.+)/);
    if (m) return [m[1].trim()];
  }
  return [];
}

function diskFreeGb(dir) {
  try {
    const s = fs.statfsSync(dir);
    return Math.round(((s.bavail * s.bsize) / GB) * 10) / 10;
  } catch (_) {
    return null;
  }
}

async function findPython(installer) {
  try {
    const cmd = installer && installer._detectPython ? installer._detectPython() : null;
    if (!cmd) return { found: false, version: null, command: null };
    const version = await installer._getPythonVersion(cmd);
    return { found: !!version, version, command: cmd, ok: version ? installer._isPythonVersionOk(version) : false };
  } catch (_) {
    return { found: false, version: null, command: null };
  }
}

async function detectFfmpeg() {
  const r = await exec(process.platform === 'win32' ? 'where' : 'which', ['ffmpeg']);
  return r.ok && !!r.stdout.trim();
}

function hasVcRuntime() {
  if (process.platform !== 'win32') return true;
  const sys = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32');
  return fs.existsSync(path.join(sys, 'vcruntime140.dll')) && fs.existsSync(path.join(sys, 'msvcp140.dll'));
}

/** Does the app's Whisper venv already exist, and does its torch see CUDA? */
async function probeWhisperRuntime(installer) {
  try {
    const py = installer.venvPaths.python;
    if (!fs.existsSync(py)) return { installed: false, cuda: false };
    const r = await exec(py, ['-c', 'import torch, whisper; print(torch.cuda.is_available())'], 60000);
    if (!r.ok) return { installed: false, cuda: false };
    return { installed: true, cuda: /true/i.test(r.stdout) };
  } catch (_) {
    return { installed: false, cuda: false };
  }
}

async function detectSystem({ installer, dataDir } = {}) {
  const cpus = os.cpus() || [];
  const nvidia = await detectNvidia();
  const gpuNames = nvidia ? [nvidia.name] : await detectAnyGpuName();
  const [python, ffmpeg, runtime] = await Promise.all([
    findPython(installer),
    detectFfmpeg(),
    installer ? probeWhisperRuntime(installer) : { installed: false, cuda: false },
  ]);

  return {
    platform: process.platform,
    arch: process.arch,
    osRelease: os.release(),
    cpu: {
      model: (cpus[0] && cpus[0].model ? cpus[0].model : 'Unknown CPU').replace(/\s+/g, ' ').trim(),
      threads: cpus.length || 1,
    },
    ramGb: Math.round((os.totalmem() / GB) * 10) / 10,
    gpu: nvidia || (gpuNames.length ? { vendor: 'other', name: gpuNames[0], vramGb: null, driver: null } : null),
    diskFreeGb: diskFreeGb(dataDir || os.homedir()),
    python,
    ffmpeg,
    vcRuntime: hasVcRuntime(),
    whisperRuntime: runtime,
  };
}

/** NVIDIA driver version -> PyTorch CUDA wheel index, or null if too old. */
function torchIndexForDriver(driver) {
  const major = parseInt(String(driver || '').split('.')[0], 10);
  if (!Number.isFinite(major)) return null;
  if (major >= 551) return 'cu124';
  if (major >= 452) return 'cu118';
  return null;
}

/**
 * Turn a profile into a plan. Rules, in order:
 *   NVIDIA GPU, 6 GB+ VRAM          -> Turbo on the GPU   (Performance)
 *   NVIDIA GPU, 3.5 GB+ VRAM        -> Small on the GPU   (Balanced)
 *   CPU only, 12+ threads, 16 GB+   -> Small on the CPU   (Balanced)
 *   CPU only, 6+ threads, 8 GB+     -> Base on the CPU    (Light)
 *   anything weaker                 -> Tiny on the CPU    (Minimal)
 */
function recommend(profile) {
  const reasons = [];
  const warnings = [];
  const gpu = profile.gpu && profile.gpu.vendor === 'nvidia' ? profile.gpu : null;
  const torchIndex = gpu ? torchIndexForDriver(gpu.driver) : null;
  const gpuUsable = !!(gpu && torchIndex && gpu.vramGb);

  let tier;
  let model;
  let device;

  if (gpuUsable && gpu.vramGb >= 6) {
    tier = 'performance'; model = 'turbo'; device = 'cuda';
    reasons.push(`${gpu.name} has ${gpu.vramGb} GB of video memory, enough for the most accurate model.`);
  } else if (gpuUsable && gpu.vramGb >= 3.5) {
    tier = 'balanced'; model = 'small'; device = 'cuda';
    reasons.push(`${gpu.name} (${gpu.vramGb} GB) can run a good model quickly. A larger one would not leave room for other apps.`);
  } else {
    device = 'cpu';
    if (gpu && !torchIndex) {
      warnings.push(`Your NVIDIA driver (${gpu.driver}) is too old for GPU speech recognition. Update it from nvidia.com to get GPU speed. Using the CPU for now.`);
    } else if (profile.gpu && !gpu) {
      reasons.push(`${profile.gpu.name} cannot accelerate Whisper, so the CPU does the work.`);
    }
    const threads = profile.cpu.threads;
    const ram = profile.ramGb;
    if (threads >= 12 && ram >= 15) {
      tier = 'balanced'; model = 'small';
      reasons.push(`${threads} CPU threads and ${ram} GB RAM are enough for a good model without a GPU.`);
    } else if (threads >= 6 && ram >= 7.5) {
      tier = 'light'; model = 'base';
      reasons.push(`${threads} CPU threads and ${ram} GB RAM suit a lighter model that stays responsive.`);
    } else {
      tier = 'minimal'; model = 'tiny';
      reasons.push(`This PC has limited CPU or memory (${threads} threads, ${ram} GB), so the smallest model keeps it usable.`);
      if (ram < 4 || threads < 2) {
        warnings.push('Local speech recognition will be slow here. Azure Speech (cloud) or typing questions may work better.');
      }
    }
  }

  const needsPython = !(profile.python && profile.python.found && profile.python.ok);
  const runtime = profile.whisperRuntime || { installed: false, cuda: false };
  const wantsCudaTorch = device === 'cuda' && !runtime.cuda;
  const runtimeNeeded = !runtime.installed || wantsCudaTorch;

  const items = [];
  if (needsPython) {
    items.push({ id: 'python', label: `Python ${PYTHON_VERSION} (from python.org, your user only)`, mb: PYTHON_MB });
  }
  if (runtimeNeeded) {
    const torchMb = device === 'cuda' ? TORCH_CUDA_MB : TORCH_CPU_MB;
    items.push({
      id: 'runtime',
      label: device === 'cuda' ? 'Whisper with GPU support (PyTorch CUDA)' : 'Whisper speech engine (PyTorch CPU)',
      mb: WHISPER_PKG_MB + torchMb,
    });
  }
  items.push({ id: 'model', label: `${MODEL_INFO[model].label} speech model`, mb: MODEL_INFO[model].mb, model });

  const totalMb = items.reduce((n, i) => n + i.mb, 0);
  if (profile.diskFreeGb != null && profile.diskFreeGb * 1024 < totalMb + 1024) {
    warnings.push(`Low disk space: about ${(totalMb / 1024).toFixed(1)} GB needed, ${profile.diskFreeGb} GB free.`);
  }
  if (profile.platform === 'win32' && !profile.vcRuntime) {
    warnings.push('The Microsoft Visual C++ runtime is missing. Whisper needs it. Install it from aka.ms/vs/17/release/vc_redist.x64.exe, then rerun this check.');
  }

  const tierLabels = {
    performance: 'Performance',
    balanced: 'Balanced',
    light: 'Light',
    minimal: 'Minimal',
  };

  return {
    tier,
    tierLabel: tierLabels[tier],
    model,
    device,
    torchIndex: device === 'cuda' ? torchIndex : null,
    reasons,
    warnings,
    items,
    totalMb,
    needsPython,
    runtimeNeeded,
    alreadyReady: !needsPython && !runtimeNeeded,
  };
}

/** Windows: download the python.org installer and run it for the current user. */
function installPython({ onProgress } = {}) {
  const log = (l) => { if (typeof onProgress === 'function') { try { onProgress(l); } catch (_) { /* ignore */ } } };
  return new Promise((resolve) => {
    if (process.platform !== 'win32') {
      resolve({
        ok: false,
        message: process.platform === 'darwin'
          ? 'Install Python 3 with Homebrew (brew install python) or from python.org, then rerun the check.'
          : 'Install Python 3 and python3-venv with your package manager (for example: sudo apt install python3 python3-venv), then rerun the check.',
      });
      return;
    }

    const target = path.join(os.tmpdir(), 'opencluely-python-setup.exe');
    log(`→ Downloading Python ${PYTHON_VERSION} from python.org…`);

    const fail = (message) => { log(`! ${message}`); resolve({ ok: false, message }); };

    const req = https.get(PYTHON_URL, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        fail(`Download failed (HTTP ${res.statusCode}).`);
        return;
      }
      const total = parseInt(res.headers['content-length'], 10) || 0;
      let got = 0;
      let lastPct = -10;
      const out = fs.createWriteStream(target);
      res.on('data', (chunk) => {
        got += chunk.length;
        if (total) {
          const pct = Math.floor((got / total) * 100);
          if (pct >= lastPct + 10) { lastPct = pct; log(`  downloaded ${pct}%`); }
        }
      });
      res.pipe(out);
      out.on('finish', () => {
        out.close(() => {
          log('→ Installing Python (a small progress window may appear)…');
          const child = spawn(target, [
            '/passive', 'InstallAllUsers=0', 'PrependPath=1', 'Include_launcher=1', 'Include_test=0', 'Include_doc=0',
          ], { windowsHide: false });
          child.on('error', (e) => fail(`Could not start the Python installer: ${e.message}`));
          child.on('close', (code) => {
            try { fs.unlinkSync(target); } catch (_) { /* ignore */ }
            if (code === 0) {
              log('✓ Python installed');
              resolve({ ok: true, message: 'Python installed' });
            } else {
              fail(`The Python installer exited with code ${code}.`);
            }
          });
        });
      });
      out.on('error', (e) => fail(`Could not save the installer: ${e.message}`));
    });
    req.setTimeout(30000, () => { req.destroy(new Error('Download timed out')); });
    req.on('error', (e) => fail(`Download failed: ${e.message}`));
  });
}

module.exports = {
  detectSystem,
  recommend,
  installPython,
  torchIndexForDriver,
  MODEL_INFO,
  PYTHON_VERSION,
};
