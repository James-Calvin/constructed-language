const assert = require('node:assert/strict'), fs = require('node:fs');
const html = fs.readFileSync('index.html', 'utf8');
for (const id of ['generatorModeRules', 'generatorModeDistribution', 'distributionOptions', 'distributionStatus', 'distributionRetry'])
  assert.match(html, new RegExp(`id="${id}"`));
assert.match(html, /id="generatorModeRules"[^>]*checked/, 'Rules mode is the default');
assert.match(html, /<div id="distributionOptions"[^>]*hidden/);
// Layout: syllable range, then the Constraints dropdown holding the mode
// choice above the rule constraints, then Generate.
const at = text => html.indexOf(text);
assert.ok(at('id="minSyllables"') < at('<details class="prefix-options">'));
assert.ok(at('<summary>Constraints</summary>') < at('class="generator-mode"'), 'The mode choice is inside Constraints');
assert.ok(at('class="generator-mode"') < at('<div id="ruleConstraints">'));
assert.ok(at('<div id="ruleConstraints">') < at('id="wordPrefix"') && at('id="normalizationRows"') < at('</details>'));
assert.ok(at('</details>') < at('id="generateBtn"'), 'Constraints stays above the Generate button');
const order = name => html.indexOf(`data-protected-src="${name}"`);
assert.ok(order('symbol-analytics.js') < order('symbol-transitions.js'));
assert.ok(order('meaning-requests.js') < order('symbol-transitions.js'));
assert.ok(order('symbol-transitions.js') < order('generator-distribution.js'));
assert.ok(order('generator-distribution.js') < order('script.js'));

const { create, STORAGE_KEY } = require('../generator-distribution.js');
const transitions = require('../symbol-transitions.js');
const requests = require('../meaning-requests.js');
class Element {
  constructor(props = {}) { Object.assign(this, { listeners: {}, hidden: false, disabled: false, checked: false, textContent: '' }, props); }
  addEventListener(name, callback) { this.listeners[name] = callback; }
  fire(name = 'change') { this.listeners[name]?.(); }
}
function setup(saved = null) {
  const nodes = {
    generatorModeRules: new Element({ checked: true }), generatorModeDistribution: new Element(),
    distributionOptions: new Element({ hidden: true }), distributionStatus: new Element(), distributionRetry: new Element({ hidden: true }),
    minSyllables: new Element(), maxSyllables: new Element(), ruleConstraints: new Element()
  };
  const constraints = nodes.ruleConstraints, details = new Element({ open: false });
  const checks = [['defined', true], ['candidate', true], ['undefined', false]].map(([value, checked]) => new Element({ value, checked }));
  const store = new Map(saved ? [[STORAGE_KEY, saved]] : []);
  const storage = { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
  const calls = { change: 0, refresh: [], groups: 0 };
  const config = { vowels: [{ symbol: 'a', ipa: 'a' }, { symbol: 'o', ipa: 'o' }], consonants: [{ symbol: 'k', ipa: 'k' }, { symbol: 'n', ipa: 'n' }] };
  const analyzed = [];
  const controller = create({
    document: { getElementById: id => nodes[id], querySelectorAll: () => checks, querySelector: selector => selector === '.prefix-options' ? details : null },
    config: () => config, transitions, storage, random: Math.random,
    rules: { analyzeEntryAgainstRuleConfig({ word, config: active }) {
      assert.equal(active, config); analyzed.push(word);
      return { available: true, matchesRules: true, expectedPronunciation: word, segmentation: [[...word]] };
    } },
    onChange: () => calls.change++, requestRefresh: (options = {}) => calls.refresh.push(options),
    group: items => { calls.groups++; return requests.groupWords(items); }
  });
  return { controller, nodes, constraints, details, checks, store, calls, analyzed };
}

// Rules mode: nothing changes on the page and no dictionary is needed.
let t = setup();
assert.equal(t.controller.enabled(), false);
assert.deepEqual(t.controller.availability(), { ready: true, message: '' });
assert.equal(t.nodes.distributionOptions.hidden, true); assert.equal(t.constraints.hidden, false);
assert.equal(t.nodes.minSyllables.disabled, false); assert.equal(t.calls.refresh.length, 0);

// Switching modes is mutually exclusive with syllables and Constraints.
t.nodes.generatorModeDistribution.checked = true; t.nodes.generatorModeRules.checked = false; t.nodes.generatorModeDistribution.fire();
assert.equal(t.controller.enabled(), true);
assert.equal(t.nodes.distributionOptions.hidden, false);
assert.equal(t.constraints.hidden, true, 'Starts/ends with and normalization are hidden; the dropdown and mode choice stay');
assert.equal(t.nodes.minSyllables.disabled, true); assert.equal(t.nodes.maxSyllables.disabled, true);
assert.equal(t.calls.refresh.length, 1, 'Entering the mode loads saved words');
assert.equal(t.controller.availability().ready, false);
assert.match(t.nodes.distributionStatus.textContent, /Loading saved words/);
assert.deepEqual(JSON.parse(t.store.get(STORAGE_KEY)), { mode: 'distribution', categories: ['defined', 'candidate'] });

t.controller.error();
assert.equal(t.nodes.distributionRetry.hidden, false); assert.match(t.nodes.distributionStatus.textContent, /Could not load/);
t.nodes.distributionRetry.fire('click'); assert.deepEqual(t.calls.refresh.at(-1), { force: true });

const data = [
  { rowId: '1', timestamp: 1, word: 'kan', pronunciation: 'kan', meaning: 'one', hearted: true },
  { rowId: '2', timestamp: 2, word: 'nok', pronunciation: 'nok', meaning: 'two', hearted: true },
  { rowId: '3', timestamp: 3, word: 'ka', pronunciation: 'ka', hearted: true }
];
t.controller.accept(data);
assert.equal(t.controller.availability().ready, true); assert.equal(t.nodes.distributionRetry.hidden, true);
assert.match(t.nodes.distributionStatus.textContent, /Learning from 2 saved words\./, 'Undefined words are off by default');
const result = t.controller.generate(new Set(['kok']));
assert.ok(result.candidate, result.message);
assert.ok(!['kan', 'nok', 'ka', 'kok'].includes(result.candidate.word), 'Saved (any category) and generated words are excluded');
assert.ok(t.analyzed.every(word => !['kan', 'nok', 'ka', 'kok'].includes(word)), 'Duplicates are skipped before rule checks');
const groups = t.calls.groups; t.controller.generate(); assert.equal(t.calls.groups, groups, 'Grouping is cached between generations');

t.checks[2].checked = true; t.checks[2].fire();
assert.match(t.nodes.distributionStatus.textContent, /Learning from 3 saved words/);
t.controller.remember({ rowId: '4', timestamp: 4, word: 'on', pronunciation: 'on', meaning: 'three', hearted: true });
assert.match(t.nodes.distributionStatus.textContent, /Learning from 4 saved words/);
t.controller.error(); assert.match(t.nodes.distributionStatus.textContent, /last successful snapshot/);
assert.equal(t.controller.availability().ready, true, 'A failed refresh keeps the last loaded words usable');
t.controller.success();

t.checks.forEach(input => { input.checked = false; }); t.checks[0].fire();
assert.equal(t.controller.availability().ready, false);
assert.match(t.controller.availability().message, /at least one category/);

// Back to Rules restores the other generator options.
t.nodes.generatorModeRules.checked = true; t.nodes.generatorModeDistribution.checked = false; t.nodes.generatorModeRules.fire();
assert.equal(t.constraints.hidden, false); assert.equal(t.nodes.minSyllables.disabled, false);
assert.equal(t.nodes.distributionOptions.hidden, true); assert.equal(t.nodes.distributionStatus.textContent, '');

// Preferences restore per browser; unreadable preferences fall back to defaults.
t = setup(JSON.stringify({ mode: 'distribution', categories: ['undefined'] }));
assert.equal(t.controller.enabled(), true); assert.equal(t.constraints.hidden, true);
assert.equal(t.details.open, true, 'A restored distribution mode opens Constraints so the mode is visible');
assert.deepEqual(t.checks.map(input => input.checked), [false, false, true]);
t = setup('{not json');
assert.equal(t.details.open, false, 'Rules mode leaves Constraints closed');
assert.equal(t.controller.enabled(), false); assert.deepEqual(t.checks.map(input => input.checked), [true, true, false]);

// script.js routes generation, availability and the shared refresh through distribution mode.
const script = fs.readFileSync('script.js', 'utf8');
assert.match(script, /if \(generatorDistribution\.enabled\(\)\) \{\s*const result = generatorDistribution\.generate\(generatedWords\)/);
assert.match(script, /const usesConstrainedSearch = \(\) => !generatorDistribution\.enabled\(\)/);
for (const method of ['accept', 'remember', 'success', 'error'])
  assert.equal(script.split(`generatorConstraints.${method}(`).length - 1, 1, `Only the shared wrapper calls generatorConstraints.${method}`);
console.log('Generator distribution mode, exclusivity, persistence and loading tests passed.');
