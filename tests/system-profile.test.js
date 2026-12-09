const test = require('node:test');
const assert = require('node:assert/strict');
const { recommend, torchIndexForDriver } = require('../src/core/system-profile');

const base = {
  platform: 'win32',
  cpu: { threads: 4 },
  ramGb: 6,
  gpu: null,
  diskFreeGb: 50,
  python: { found: true, ok: true },
  vcRuntime: true,
  whisperRuntime: { installed: false, cuda: false },
};
const nvidia = (vramGb, driver = '560.94') => ({ vendor: 'nvidia', name: 'Test GPU', vramGb, driver });

test('low-end PC gets the tiny model on the CPU', () => {
  const r = recommend(base);
  assert.equal(r.tier, 'minimal');
  assert.equal(r.model, 'tiny');
  assert.equal(r.device, 'cpu');
});

test('mid-range CPU gets base, strong CPU gets small', () => {
  assert.equal(recommend({ ...base, cpu: { threads: 8 }, ramGb: 16 }).model, 'base');
  assert.equal(recommend({ ...base, cpu: { threads: 16 }, ramGb: 32 }).model, 'small');
});

test('NVIDIA GPU picks the model by video memory', () => {
  const big = recommend({ ...base, gpu: nvidia(8) });
  assert.equal(big.model, 'turbo');
  assert.equal(big.device, 'cuda');
  assert.equal(big.torchIndex, 'cu124');
  const small = recommend({ ...base, gpu: nvidia(4) });
  assert.equal(small.model, 'small');
  assert.equal(small.device, 'cuda');
});

test('an old NVIDIA driver falls back to the CPU with a warning', () => {
  const r = recommend({ ...base, cpu: { threads: 8 }, ramGb: 16, gpu: nvidia(6, '430.1') });
  assert.equal(r.device, 'cpu');
  assert.equal(r.torchIndex, null);
  assert.ok(r.warnings.some((w) => /driver/i.test(w)));
});

test('a non-NVIDIA GPU is not used', () => {
  const r = recommend({ ...base, cpu: { threads: 8 }, ramGb: 16, gpu: { vendor: 'other', name: 'AMD Radeon', vramGb: null } });
  assert.equal(r.device, 'cpu');
});

test('missing Python is part of the plan, and an installed runtime is not repeated', () => {
  const noPython = recommend({ ...base, python: { found: false } });
  assert.ok(noPython.items.some((i) => i.id === 'python'));
  const ready = recommend({ ...base, whisperRuntime: { installed: true, cuda: false } });
  assert.equal(ready.items.some((i) => i.id === 'runtime'), false);
  assert.equal(ready.alreadyReady, true);
});

test('low disk space produces a warning', () => {
  const r = recommend({ ...base, diskFreeGb: 0.5 });
  assert.ok(r.warnings.some((w) => /disk/i.test(w)));
});

test('driver version maps to a CUDA wheel index', () => {
  assert.equal(torchIndexForDriver('560.94'), 'cu124');
  assert.equal(torchIndexForDriver('470.1'), 'cu118');
  assert.equal(torchIndexForDriver('430.1'), null);
  assert.equal(torchIndexForDriver(''), null);
});
