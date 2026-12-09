#!/usr/bin/env node
/**
 * Private update feed helper.
 *
 *   npm run feed:build     build the Windows installer with the update token baked in
 *   npm run feed:publish   upload the built installer to the private releases repo
 *
 * Settings live in `.feed.env` (git-ignored), one KEY=value per line:
 *   GHOSTCUE_UPDATE_TOKEN=<fine-grained token, read-only "Contents" on the releases repo>
 *
 * The token ships inside every installer, so give it read access to the releases
 * repo only. If it leaks, revoke it on GitHub and ship a new build.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const pkg = require(path.join(root, 'package.json'));
const feed = pkg.build.publish[0];
const REPO = `${feed.owner}/${feed.repo}`;
const tokenFile = path.join(root, 'src', 'core', 'update-token.js');

function loadEnv() {
  const file = path.join(root, '.feed.env');
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !line.trim().startsWith('#')) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32', ...opts });
  if (r.status !== 0) {
    console.error(`\n${cmd} ${args[0]} failed`);
    process.exit(r.status || 1);
  }
}

function build() {
  const token = loadEnv().GHOSTCUE_UPDATE_TOKEN;
  if (!token) {
    console.error('Missing GHOSTCUE_UPDATE_TOKEN in .feed.env. See the header of scripts/feed.js.');
    process.exit(1);
  }
  fs.writeFileSync(tokenFile, `module.exports = { token: ${JSON.stringify(token)} };\n`);
  try {
    run('npx', ['electron-builder', '--win', 'nsis', '--x64', '--publish', 'never']);
  } finally {
    fs.rmSync(tokenFile, { force: true });
  }
  console.log(`\nBuilt dist/GhostCue-Setup-${pkg.version}.exe. Next: npm run feed:publish`);
}

function publish() {
  const v = pkg.version;
  const dist = path.join(root, 'dist');
  const files = [`GhostCue-Setup-${v}.exe`, `GhostCue-Setup-${v}.exe.blockmap`, 'latest.yml'].map((f) => path.join(dist, f));
  for (const f of files) {
    if (!fs.existsSync(f)) {
      console.error(`Missing ${f}. Run npm run feed:build first.`);
      process.exit(1);
    }
  }
  // Always name the repo with -R: bare `gh` here resolves to the upstream project.
  const tag = `v${v}`;
  const exists = spawnSync('gh', ['release', 'view', tag, '-R', REPO], { cwd: root, shell: process.platform === 'win32' }).status === 0;
  if (!exists) {
    run('gh', ['release', 'create', tag, '-R', REPO, '--title', `GhostCue ${v}`, '--notes', `GhostCue ${v} (private update feed)`]);
  }
  run('gh', ['release', 'upload', tag, '-R', REPO, '--clobber', ...files]);
  console.log(`\nPublished ${tag} to ${REPO}. Installed copies pick it up within 6 hours.`);
}

const cmd = process.argv[2];
if (cmd === 'build') build();
else if (cmd === 'publish') publish();
else {
  console.error('Usage: node scripts/feed.js build|publish');
  process.exit(1);
}
