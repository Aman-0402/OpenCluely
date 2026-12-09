const test = require('node:test');
const assert = require('node:assert/strict');
const llm = require('../src/services/llm.service');

test('listen mode tells the model to reply with the IGNORE marker for non-questions', () => {
  const prompt = llm.getIntelligentTranscriptionPrompt('programming', 'auto', { listenMode: true });
  assert.match(prompt, /\[\[IGNORE\]\]/);
});

test('normal mode keeps the original behavior', () => {
  const prompt = llm.getIntelligentTranscriptionPrompt('programming', 'auto');
  assert.doesNotMatch(prompt, /\[\[IGNORE\]\]/);
  assert.match(prompt, /I'm listening/);
});
