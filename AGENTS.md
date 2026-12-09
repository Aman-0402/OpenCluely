# GhostCue — Agent Notes

Invisible AI interview copilot. Electron desktop app. Overlay windows stay out of
screen-share/recording capture; user asks by voice or screenshot, Gemini answers,
response streams into overlay/chat.

**Branding history**: OpenCluely (upstream, TechyCSR, Apache-2.0) -> Echoly -> **GhostCue** (current).
Windows-only product (the owner has no Mac; system-audio loopback is Windows-only). Repo:
`github.com/Aman-0402/GhostCue` (renamed from OpenCluely; old URLs redirect). Never push to `upstream`.
Keep upstream credit in `NOTICE`/README.

**Names that intentionally still say `opencluely`** (so existing users keep settings, the Whisper venv and
history): `package.json` `name` (it decides the userData folder `%APPDATA%\opencluely`), the first-run
sentinel `.opencluely-firstrun-completed`, the chat-history localStorage key and `updaterCacheDirName`.
Do not rename them. Everything user-facing says GhostCue; appId is `com.ghostcue.app`.

## Tech Stack

- **Runtime**: Node.js, Electron 29 (CommonJS, not ESM)
- **AI**: Google Gemini via `@google/genai` — only provider wired up, hardcoded in `src/services/llm.service.js`
- **Speech**: Local Whisper (Python CLI, via `.venv-whisper`) or Azure Speech — optional, picked via `SPEECH_PROVIDER`
- **UI**: Plain HTML/CSS/JS windows (no framework) — `index.html`, `chat.html`, `llm-response.html`, `onboarding.html`, `settings.html`
- **Styling**: Tailwind CSS (`tailwind.config.js`, `src/input.css`) + `src/styles/common.css`
- **Packaging**: electron-builder (`npm run build:win|mac|linux`); auto-update via `electron-updater` (private GitHub feed, see Releasing)
- **Tests**: Node's built-in runner, `npm test` (`node --test tests/*.test.js` — the glob is required on Node 22)
- **Logging**: winston + winston-daily-rotate-file (`src/core/logger.js`)

## Run / Build

```bash
npm install
npm start          # node scripts/start.js  (cross-platform; strips ELECTRON_RUN_AS_NODE, passes extra args to Electron)
npm run dev         # same + --no-sandbox --disable-gpu
npm test            # unit tests (system-profile recommendation tiers, listen-mode prompt)
```

- `npm start`/`npm run dev` go through `scripts/start.js`, so they work in PowerShell, cmd and Git Bash.
- `./setup.sh` (Git Bash/WSL/macOS/Linux) does full first-time setup: deps, `.env`, Whisper venv, launch.
- `npm run build` / `build:win` / `build:mac` / `build:linux` → electron-builder, output in `dist/`.

## Project Structure

```
main.js                    # Electron main process entry — window lifecycle, IPC, .env persistence, stealth app-name/icon swap
preload.js                 # contextBridge IPC surface exposed to renderer windows
index.html / chat.html / llm-response.html / onboarding.html / settings.html   # renderer windows (plain JS, no bundler)
speech-recognition.js       # renderer-side mic capture glue
onboarding.js               # renderer script for onboarding.html (first-run wizard, incl. Whisper install UI)
prompt-loader.js            # loads prompt templates from prompts/
lib/                        # renderer helpers: markdown.js, mathrender.js
webapp/                     # static landing site, 7 pages (index, features, how-it-works, privacy, get, faq, contact .html + style.css, script.js, favicon.svg, assets/) — not part of the Electron app, excluded from the installer
docs/                       # PRIVACY.md, TERMS.md (drafts with placeholders, need a lawyer), RELEASE-CHECKLIST.md (DONE / YOU / LATER)
downloads/                  # local copy of the installer (git-ignored) + SHA256SUMS.txt (tracked)
tests/                      # node:test unit tests
NOTICE                      # Apache-2.0 attribution to the original OpenCluely author
.github/workflows/          # release.yml (tag push builds + releases), pages.yml (deploys webapp/ to GitHub Pages)
build/                      # electron-builder resources: icon.ico (multi-size) + icon.png, generated from aman.png
src/
  core/
    config.js               # reads/merges config + env vars
    first-run.js             # onboarding/first-run detection (checks .env, sentinel file)
    logger.js                 # winston logger factory (createServiceLogger)
    whisper-installer.js       # bootstraps local Whisper venv (optionally installs CUDA torch first via torchIndex)
    system-profile.js          # detects CPU/RAM/GPU/driver/Python/VC++ runtime; recommends a Whisper model + install plan; installs Python
    updater.js                 # electron-updater wiring (packaged builds that have an update token only; GHOSTCUE_DISABLE_UPDATES=1 turns it off)
  managers/
    session.manager.js        # conversation/session memory
    window.manager.js          # creates/shows/hides/broadcasts to the 4 windows (main, chat, llmResponse, settings)
  services/
    llm.service.js            # Gemini client — init, generation config, streaming
    capture.service.js        # screenshot capture (primary)
    fallback-capture.service.js
    speech.service.js         # dispatches to whisper or azure
    whisper-worker.service.js  # spawns/talks to local whisper_worker.py
  ui/                         # renderer-side controllers per window
scripts/
  whisper_worker.py           # long-lived Python worker process for local transcription
  test-speech.js
  post-install-nsis.nsh       # Windows installer hook: asks permission, installs Python 3.12 and the VC++ runtime if missing
  post-install-deb.sh         # deb hook (no-op)
  gen-og.js                   # STALE: renders webapp/og-image.html, which no longer exists (safe to delete)
prompts/                      # prompt templates (per skill/language), asar-unpacked in build
assests/icons/                # stealth-mode icons (terminal/activity/settings) — note the misspelling "assests" is intentional/existing, not a typo to fix
aman.png                      # the product logo (1254x1254); source for build/icon.*; excluded from the installer
```

## Key Conventions

- **CommonJS**, not ESM — `require`/`module.exports` throughout, no `"type": "module"` in package.json.
- **No renderer framework/bundler** — windows are hand-written HTML + vanilla JS, loaded directly by Electron.
- **`chat.html` has its own inline `<script>` implementation** — it does **not** load `src/ui/chat-window.js`. That file looks like the chat window's controller but is dead code, never included by any `<script src>`. **Always edit the inline script in `chat.html` directly for chat-window behavior changes**; editing `chat-window.js` alone does nothing.
- **IPC**: `preload.js` bridges main ↔ renderer via `contextBridge`/`ipcRenderer`; broadcasts fan out to all 4 windows (`window.manager.js`), each renderer filters by `isVisible`/relevance.
- **Recording state must be driven by the dedicated `onRecordingStarted`/`onRecordingStopped` IPC events, never by matching substrings in the human-readable `onSpeechStatus` text.** The final status string is literally `"Recording stopped"`, which contains the substring `"Recording"` — a naive `status.includes('Recording') → treat as started` check false-triggers on it and desyncs the mic button after one cycle. `main-window.js` always used the dedicated events (worked); `chat.html`'s inline script used to also toggle state off the status text and got clobbered — fixed by removing state-toggling from the status listener there.
- **`.env` resolution** (`main.js`, top of file): prefers project-root `.env` in dev *only if it already exists*; otherwise resolves to `app.getPath("userData")/.env` (e.g. `%APPDATA%\opencluely\.env` on Windows) so packaged builds always have a writable location. **Check the userData path, not just the repo root, when debugging config/env issues** — the app may be reading/writing there instead.
- **Settings persistence**: Settings window writes back into that resolved `.env` at runtime (`Persisted .env updates` log line) — no restart needed for most keys.
- **Stealth mode**: app renames itself (window title, process name, icon) on startup to blend in — see `[MAIN] App name updated for stealth mode` in logs; this is intentional product behavior, not a bug.
- **Logging**: use `logger.createServiceLogger('NAME')` per module; logs go to console + rotating files. Prefer this over `console.log`.
- **LLM provider is single-vendor**: `src/services/llm.service.js` only supports Gemini (`GoogleGenAI` from `@google/genai`). Adding another provider (e.g. Claude) means adding a new client + provider-switch logic here, not swapping a config flag.
- **Cursor is forced to default everywhere** (`*, *:hover { cursor: default !important; }` in `src/styles/common.css`, plus inline in `llm-response.html`/`onboarding.html` since they don't load `common.css`) — no hand/pointer cursor on any clickable element, per product preference. This also removes the text-beam cursor in inputs/textareas; that's a known trade-off, not an oversight.
- **Chat answer scroll behavior** (`chat.html`): a new assistant message scrolls its own top into view (`scrollIntoView({block:'start'})`), not the chat container's bottom. This is deliberate — snapping to the absolute bottom on a long answer used to force the user to scroll back up to read it from the start. Only the *first* appended piece of a rendered response scrolls (`addMessage`/`addCodeSnippet` take a `scroll` param) — code blocks appended after the text must not re-scroll past the text's top.

- **Live listening mode** (system audio): the app should answer only questions it hears, after the speaker pauses.
  `llm.service.js` `getIntelligentTranscriptionPrompt(..., { listenMode: true })` tells Gemini to reply exactly `[[IGNORE]]`
  for statements. `main.js` `processTranscriptionWithLLM` holds the UI back until the stream shows the reply is not that marker
  (`announce()`), sends `transcription-ignored` so `chat.html` hides its thinking dots, and suppresses the failure fallback.
  The wait before answering is `LISTEN_PAUSE_MS` (default 1800; Settings -> Voice "Answer after pause": 1000/1800/3000).
- **Clear chat has no confirmation**: it clears at once and shows an 8 s Undo toast (`#undoToast` in `chat.html`, snapshot of DOM + history).
  End call and session-cleared clear without undo.
- **First-run wizard** (`onboarding.html` / `onboarding.js`): welcome -> API key (guided, with clipboard paste + live key check) -> system scan ->
  [speech choice -> whisper -> model download, only when the user picks "Choose something else"] -> finish. Stepper dots are dynamic.
  Recommendation tiers live in `system-profile.js` `recommend()`: NVIDIA >=6 GB VRAM -> turbo/cuda; >=3.5 GB -> small/cuda; CPU: >=12 threads and
>=15 GB -> small, >=6 threads and >=7.5 GB -> base, else tiny. Driver -> torch index: >=551 cu124, >=452 cu118, else CPU with a warning.
  Nothing is installed without the user approving the listed items. Footer credit ("Built by Aman") is in the wizard and the landing page.
- **Security**: every window has a CSP `<meta>` (`default-src 'self' file:`, inline script/style allowed, no remote connect). Add any new
  remote origin there or it will be blocked. Run `npm audit` before releases.
- **Logs** live in `~/.GhostCue/logs` (config.js / logger.js), not in userData.

## Packaging / Installer

- Windows installer: `npx electron-builder --win nsis --x64` → `dist/GhostCue-Setup-1.0.0.exe` (~87.6 MB; NSIS, non-one-click, per-user, choose install dir, Desktop + Start Menu shortcuts). **Always use this exact command**: full `npm run build:win` also builds `ia32` and `portable` (~173 MB each) that we do not ship. Mac/Linux are unsupported (never built or tested).
- `build.files` excludes `webapp`, `docs`, `downloads`, `tests`, `.vscode`, `aman.png`, `*.md`, `.git`, `.env*`, venvs. After changing it, list the archive (`npx asar list dist/win-unpacked/resources/app.asar`) and check nothing private slipped in.
- **Logo**: `aman.png` is the product logo. `build/icon.ico` (16–256px PNG frames) and `build/icon.png` (512) are generated from it and referenced by `win.icon`, `mac.icon`, `linux.icon`, and `nsis.installerIcon`/`uninstallerIcon`/`installerHeaderIcon`. Regenerate them if the logo changes (System.Drawing script, or any ICO tool). Without `win.icon` electron-builder logs `default Electron icon is used`.
- **Stealth vs installer icon**: the installed exe/shortcuts use the aman logo, but at runtime stealth mode (`updateAppIcon` in `main.js`) swaps window/taskbar icon to `assests/icons/terminal.png` etc. Intentional.
- **Dependency handling**: only real system dependency is Python 3.10+ (local Whisper). `scripts/post-install-nsis.nsh` (`customInstall`) checks `py -3` then `python`; if missing it shows a Yes/No prompt, then downloads Python 3.12.8 from python.org and runs it with `/passive InstallAllUsers=0 PrependPath=1` (per-user, no admin). Skipped in silent installs and on "No". ffmpeg is **not** needed on Windows — `whisper_worker.py` reads the app's PCM WAV directly.
- The installer does **not** create the Whisper venv or pip-install `openai-whisper`. The onboarding wizard does that on first launch via `src/core/whisper-installer.js`, into `app.getPath("userData")/.venv-whisper` (models in `.whisper-models`). Reason: `app.setName()` stealth renames make the exact userData folder hard to predict from NSIS.
- `package.json` `build.files` excludes `.env*`, `.venv-whisper`, `.whisper-models`; `prompts/**`, `assests/icons/**` and `scripts/whisper_worker.py` are `asarUnpack`ed so Python and file paths work.
- Installer is **unsigned** (`win.sign: null`) → SmartScreen "unknown publisher" warning on other PCs.
- The NSIS Python and VC++ prompts only show in interactive installs. They have **not** been exercised on a machine lacking Python/VC++ (the dev PC has both; a silent install skips them). Test on a VM or a fresh Windows user without Python after changing `post-install-nsis.nsh`.
- **Install testing without a VM** (dev PC is Windows 11 Home: no Sandbox/Hyper-V): `GhostCue-Setup-1.0.0.exe /S /D=<dir>` installs silently into a scratch folder; launch `<dir>\GhostCue.exe --user-data-dir=<scratch> --remote-debugging-port=<port>` to get a first-run profile you can drive over CDP; uninstall with `"<dir>\Uninstall GhostCue.exe" /S _?=<dir>`. Verified this way: install, first-run wizard, system detection, venv creation + tiny-model download (CPU), uninstall cleanup.
- Debug tip: this machine's own `%APPDATA%\opencluely` holds the dev user's real settings and a CUDA venv. Always pass `--user-data-dir` for experiments so you do not touch them.

## Releasing

**Delivery is private. The site offers no download.** Visitors buy or try through WhatsApp or a call (`+91 98521 04967`); the installer goes to buyers by hand (WhatsApp, Drive, etc.). The public `v1.0.0` GitHub release was deleted on purpose, so do not recreate a public release for the installer. The git tag `v1.0.0` still exists.

**Private update feed**: installers are published to the private repo `Aman-0402/GhostCue-releases` (releases only). Installed apps check it with a read-only token baked into the build.
- Setup once: create a fine-grained GitHub token (Repository access: only `GhostCue-releases`; permission Contents: Read-only) and put `GHOSTCUE_UPDATE_TOKEN=...` in `.feed.env` (git-ignored; also excluded from the installer).
- `npm run feed:build` writes the token into `src/core/update-token.js` (git-ignored, deleted after the build) and builds `dist/GhostCue-Setup-<version>.exe`, its `.blockmap` and `latest.yml`.
- `npm run feed:publish` creates/updates release `v<version>` in the private repo and uploads those three files. Bump `version` in `package.json` first or installed apps see no update.
- Builds made any other way (`npm run build:win`) have no token, so auto-update is off in them.
- The token ships in every installer and can be extracted. It can only read the releases repo, which buyers already have the contents of. If it leaks, revoke it on GitHub, make a new one, and ship a new build by hand.
- Copies installed before this feed existed (v1.0.0) point at the old public repo and never update. Give those users the next installer by hand once.

1. `npm test`, then build and sanity-launch `dist/win-unpacked/GhostCue.exe` (isolated `--user-data-dir`).
2. `sha256sum` the exe and put the hash in `downloads/SHA256SUMS.txt`. Send buyers the hash with the file. The hash is not on the website.
3. Keep a copy of each installer in `downloads/` (git-ignored). Never upload it to a public GitHub release or commit it.
4. **Pushing a `v*` tag runs `release.yml`, which builds and publishes a public release with the exe.** Do not push version tags unless you want that.
5. First-time buyers still get the installer by hand (the private repo has no public link). Updates after that arrive automatically.
6. Landing page: `https://aman-0402.github.io/GhostCue/`, seven static pages built from `webapp/*.html` (hand-edited). Deployed by `pages.yml` on pushes touching `webapp/**`. Pages on a private repo needs a paid plan, so the repo stays public (Apache-2.0, so the source is public too).
7. The installer is unsigned: SmartScreen shows "Unknown publisher" until a code-signing certificate is bought. Open items live in `docs/RELEASE-CHECKLIST.md`.
8. Two `gh` repos exist here: `origin` is `Aman-0402/GhostCue`, `upstream` is `TechyCSR/OpenCluely`, and bare `gh` commands resolve to **upstream**. Always pass `-R Aman-0402/GhostCue` (e.g. `gh release ...`).

## Skill / Prompt System

- Prompts live in `prompts/*.md`, loaded by `prompt-loader.js`. Currently three: `dsa.md` (strict single-language code-only DSA solver), `programming.md` (adaptive — conceptual/coding/system-design/debugging/internals/framework-specific questions across the full stack), and `business-ai.md` (AI-for-business curriculum — prompt engineering, ethics, business writing, Excel/PowerPoint/Canva/Copilot, marketing/HR/finance/ops AI, automation/agents, case studies/capstone).
- Default active skill is `"programming"` (was hardcoded to `"dsa"` in `main.js`, `session.manager.js`, `main-window.js` — changed in all three; keep them in sync if adding a new default).
- Skill selection surfaces read from `availableSkills`/`getAvailableSkills()` in **two separate places that must both stay in sync**, since it's easy to fix one and miss the other:
  - Dynamic (auto-picks up new `.md` files, no code change needed): `prompt-loader.js`'s `getAvailableSkills()` (returns whatever's actually loaded), and `main.js`'s `navigateSkill()` (the main-process-authoritative skill-cycle, e.g. tied to a global shortcut) — this one used to be hardcoded to `["dsa"]` even after the default skill changed to `"programming"`, silently breaking the cycle (index -1, early return) until fixed to call `promptLoader.getAvailableSkills()`.
  - Manual (needs a new line added per skill): `settings.html`'s `#activeSkill` `<select>` (plain hardcoded `<option>`s, not populated from JS), `main-window.js`'s own `this.availableSkills` array (renderer-side click-cycle for the skill badge, separate from main.js's copy), the `skillNames` label map in `main-window.js` (appears 3x, same object literal — used for display text on the badge/response), and `prompt-loader.js`'s `normalizeSkillName()` `skillMap` (name aliases, e.g. `'coding' → 'programming'`).
- The coding-language dropdowns (`index.html`, `settings.html`) list the language sent to Gemini for `dsa`'s strict "output ONLY in this language" lock; `prompt-loader.js`'s `injectProgrammingLanguage()` has a `languageMap`/`fenceTagMap` per language for correct casing/fence tags — add new entries there when adding dropdown options, or it falls back to a naive capitalize (wrong for e.g. `C#`).

## Local Whisper / GPU

- `.venv-whisper`'s `torch` installs as a **CPU-only build by default** (`pip install openai-whisper` pulls plain `torch`), even when an NVIDIA GPU is present — silently slow, no error. Fix: `pip install --force-reinstall --no-cache-dir torch --index-url https://download.pytorch.org/whl/cu124` (or matching CUDA version) inside the venv. Verify with `python -c "import torch; print(torch.cuda.is_available())"`.
- The first Whisper inference after a (re)load pays a one-time CUDA kernel/cudnn JIT-compile cost (~15-30s even on GPU) that plain model-loading doesn't trigger. `speech.service.js` now runs a dummy `warmup()` (which itself runs a silent-audio `transcribe()` in `whisper_worker.py`) right at app startup, before the user's first real question, so that cost doesn't land on them.
- `WHISPER_DEVICE=auto` in `.env` resolves to `cuda` automatically once `torch.cuda.is_available()` is `True` — no explicit device config needed once CUDA torch is installed.
- **`WHISPER_GPU_IDLE_MS` (idle-unload timer) is the single biggest real-world latency lever** — default was 60s, which in practice means the model unloads between almost every question (natural gaps in conversation), so nearly every question repays the ~15-25s CUDA reload/JIT-compile cost. Default raised to 30 min (`1800000`) in both `speech.service.js`'s fallback and `env.example`. If "listening feels slow" is reported and per-call `processingTime` in the logs is already low (1-5s), suspect this setting or a recent unload before jumping to model/GPU theories — check for `"Whisper model unloaded after idle timeout"` log lines right before the slow call.
- **VAD end-of-question timing** (`_ingestWhisperAudio` in `speech.service.js`): `WHISPER_SILENCE_HANGOVER_MS` (default 700ms in code, currently overridden to `2000` in this user's `.env`) controls how long a pause must last before the question is considered finished and sent to the LLM. Too short (700ms) cuts off long/situational questions on natural mid-sentence pauses; too long (5000ms, tried and reverted) makes every short question feel sluggish. `WHISPER_MAX_UTTERANCE_MS` (default 15000, raised to `120000` here) is a hard cap regardless of pauses — also needs raising for long questions or it force-flushes mid-sentence.
- **Local Whisper has no interim/partial transcription built in** — unlike the Azure path (which streams `interim-transcription` natively from its continuous recognizer), Whisper only produces text once a segment is flushed. Added a periodic (`WHISPER_INTERIM_INTERVAL_MS`, default 2500ms) non-destructive preview: while `vadSpeaking` is true, `_emitInterimPreview()` transcribes a *copy* of the buffer accumulated so far (without touching the buffer the final flush owns) and emits `interim-transcription`, so the UI's live-preview overlay (already wired in `chat.html` via `showInterimText`) works for local Whisper too, not just Azure.

## UI / Window Positioning

- **Floating bar dragging**: the main command-tab bar drags via native OS `-webkit-app-region: drag` (works fine) — but `window.manager.js`'s `positionBoundWindows()` used to hardcode a fixed top-center position and re-run it on every LLM loading-state/response/resize (i.e. on every question), snapping the bar back regardless of where the user dragged it. Fixed: it now reads `mainWindow.getPosition()` and treats that as the anchor (falling back to top-center only if the position looks like the off-screen screen-share-hide parking spot, `< -5000`). The `move-bound-windows` IPC handler / `moveBoundWindows()` exists for programmatic nudging (arrow-key shortcuts) but no renderer code ever drives it for mouse drags — don't assume it's the drag mechanism.
- Image/screenshot instruction sent alongside the captured PNG lives in `llm.service.js`'s `formatImageInstruction()` — kept skill-agnostic (tells Gemini to locate the actual question among surrounding UI and match answer format to question type) rather than hardcoding `"for a {SKILL} question"` / forcing code output, since the active skill is no longer always DSA.

## Windows-Specific Gotchas

- Do not blanket-kill `electron.exe` when restarting: other Electron apps (VS Code, Claude desktop) share the name. Stop only processes whose command line mentions this repo and are not `--type=` children, plus the `whisper_worker` python.
- Hidden/offscreen Electron windows cannot be screenshotted over CDP; make them visible or assert on the DOM instead.
- `DXGI` capture errors (`IDXGIDuplicateOutput does not use RGBA...`) in logs during screen-share-hide polling are benign/cosmetic on some Windows/GPU combos — not a functional failure unless capture actually stops working.
- Killing the app: `npm start` run inside an agent/VSCode-integrated shell dies when that shell's parent (e.g. VSCode) closes. For a persistent run, launch from a standalone terminal, or use a detached launcher — see `start-ghostcue.vbs`.
- **`start-ghostcue.vbs`** (repo root) is a detached launcher a desktop shortcut can point at. It finds the project folder from its own location, then runs `node_modules\electron\dist\electron.exe .` hidden (no console window), so it survives the parent terminal/VSCode closing. It runs the current source tree (not a packaged build), so it needs no updates when app code changes. If `node_modules` is missing it shows a message asking for `npm install`. The shortcut icon is `build/shortcut.ico`. The desktop shortcut is `GhostCue.lnk` pointing at it.

## Environment

- `GEMINI_API_KEY` — required. Real Gemini keys start `AIza...`; anything else (e.g. an OAuth/session-token-shaped string) will likely fail auth even if "configured" per first-run checks.
- `SPEECH_PROVIDER` — `whisper` or `azure`, optional (mic UI hides if unset).
- `AZURE_SPEECH_KEY` / `AZURE_SPEECH_REGION` — required if `SPEECH_PROVIDER=azure`.
- `WHISPER_COMMAND` / `WHISPER_MODEL` / `WHISPER_LANGUAGE` / `WHISPER_MODEL_DIR` — local Whisper config, if `SPEECH_PROVIDER=whisper`.
- `LISTEN_PAUSE_MS` — silence before a heard question is answered (default 1800).
- `GHOSTCUE_DISABLE_UPDATES=1` — turn off auto-update (use it for test instances of a packaged build).
- Full `.env` template: `env.example`.
