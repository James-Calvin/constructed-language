const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm');
const api = require('../symbol-transitions.js');
const requests = require('../meaning-requests.js');

// Real rules: symbols include a digraph, CV/CVC syllables, no word-final "ch".
const context = { console, localStorage: { getItem: () => null, setItem() {} }, addEventListener() {} };
context.window = context; vm.createContext(context);
vm.runInContext(fs.readFileSync('rules-config.js', 'utf8'), context);
const rules = context.LOVE_LANGUAGE_RULES;
const config = { ...rules.getDefaultRuleConfig(),
  vowels: [{ symbol: 'a', ipa: 'a' }, { symbol: 'o', ipa: 'o' }],
  consonants: [{ symbol: 'ch', ipa: 't͡ʃ' }, { symbol: 'k', ipa: 'k' }, { symbol: 'n', ipa: 'n' }],
  syllablePatterns: { single: ['CV', 'CVC'], initial: ['CV'], medial: ['CV'], final: ['CV', 'CVC'] },
  transitionRules: [], wordEndBans: ['ch'], syllableEndBans: [] };
assert.ok(rules.validateRuleConfig(config).isValid);

const raw = [
  { rowId: '1', timestamp: 1, word: 'cha', pronunciation: 't͡ʃa', meaning: 'hand', hearted: true },
  { rowId: '2', timestamp: 2, word: 'chako', pronunciation: 't͡ʃa.ko', meaning: 'hug', hearted: true },
  { rowId: '3', timestamp: 3, word: 'kon', pronunciation: 'kon', meaning: 'night', hearted: true, definitionReview: { status: 'candidate' } },
  { rowId: '4', timestamp: 4, word: 'nok', pronunciation: 'nok', hearted: true },
  { rowId: '5', timestamp: 5, word: 'xyz', pronunciation: 'xyz', meaning: 'unknown symbols', hearted: true }
];

const model = api.build(raw, config, { categories: ['defined', 'candidate'] });
assert.equal(model.selected, 4, 'Undefined words are left out when not selected');
assert.equal(model.analyzed, 3); assert.deepEqual(model.excluded.map(item => item.word), ['xyz']);
assert.equal(model.longest, 4, 'Length is counted in symbols: ch-a-k-o');
assert.equal(api.count(model, api.START, 'ch'), 2, 'Digraphs are one symbol');
assert.equal(api.probability(model, api.START, 'ch'), 2 / 3);
assert.equal(api.probability(model, api.START, 'k'), 1 / 3);
assert.equal(api.probability(model, 'a', api.END), 1 / 2);
assert.equal(api.probability(model, 'a', 'k'), 1 / 2);
assert.equal(api.probability(model, 'n', api.END), 1);
assert.equal(api.probability(model, 'c', 'h'), 0, 'Single letters inside a digraph are never states');
for (const previous of model.totals.keys()) {
  const sum = [...model.counts.get(previous).values()].reduce((a, b) => a + b, 0) / model.totals.get(previous);
  assert.ok(Math.abs(sum - 1) < 1e-9, 'Each row is a probability distribution');
}
const { rows, columns } = api.axes(model);
assert.deepEqual(rows, [api.START, 'a', 'o', 'ch', 'k', 'n'], 'Rows: start, then observed symbols in inventory order');
assert.deepEqual(columns, ['a', 'o', 'ch', 'k', 'n', api.END], 'Columns: observed next symbols, then end');

const withUndefined = api.build(raw, config, { categories: ['defined', 'candidate', 'undefined'] });
assert.equal(withUndefined.analyzed, 4); assert.equal(api.count(withUndefined, api.START, 'n'), 1);
const grouped = api.build([], config, { groupedWords: requests.groupWords(raw), categories: ['defined'] });
assert.equal(grouped.analyzed, 2, 'Pre-grouped words are reused');

// Seeded sampling follows only observed transitions.
function seeded(seed) { return () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }; }
const random = seeded(7);
for (let i = 0; i < 300; i++) {
  const tokens = api.sample(model, random);
  if (!tokens) continue;
  assert.ok(tokens.length <= model.longest + 2);
  let previous = api.START;
  for (const token of [...tokens, api.END]) { assert.ok(api.count(model, previous, token) > 0, `${previous}→${token} was observed`); previous = token; }
}
assert.deepEqual(api.sample(model, () => 0), ['ch', 'a'], 'Deterministic for a fixed random source');
const loop = api.build([{ rowId: 'l', timestamp: 1, word: 'aaaa', pronunciation: 'a', meaning: 'x', hearted: true }],
  { vowels: [{ symbol: 'a' }], consonants: [] }, {});
assert.equal(api.sample(loop, () => 0), null, 'Runaway words longer than the cap are rejected');

// Generation: new words only, each validated and syllabified by the real rules.
const analyze = rules.analyzeEntryAgainstRuleConfig;
const existing = new Set(['cha', 'chako', 'kon']);
const seen = new Set();
const generateRandom = seeded(42);
for (let i = 0; i < 40; i++) {
  const result = api.generate(model, { config, analyze, excluded: existing, random: generateRandom });
  if (!result.candidate) continue;
  const { word, ipa, syllables, symbols } = result.candidate;
  seen.add(word);
  assert.ok(!existing.has(word), 'Saved words are never returned');
  assert.equal(syllables.flat().join(''), word); assert.deepEqual(symbols, syllables.flat());
  assert.equal(analyze({ word, pronunciation: ipa, config }).matchesRules, true, `${word} /${ipa}/ fits the rules`);
  assert.ok(!word.endsWith('ch'), 'Word-end bans still apply');
}
assert.ok(seen.size > 1, 'Several distinct new words are produced');
const everything = new Set(seen);
for (let i = 0; i < 500; i++) { const word = api.sample(model, generateRandom)?.join(''); if (word) everything.add(word); }
const exhausted = api.generate(model, { config, analyze, excluded: everything, random: seeded(3), attempts: 50 });
assert.equal(exhausted.candidate, null);
assert.match(exhausted.message, /in 50 tries: \d+ matched saved or generated words and \d+ broke the current rules/);
const empty = api.generate(api.build([], config, {}), { config, analyze });
assert.match(empty.message, /No saved words in the selected categories/);
console.log('Symbol transition model, sampling and rule-checked generation tests passed.');
