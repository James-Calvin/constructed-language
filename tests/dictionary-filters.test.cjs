const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm');
const source = fs.readFileSync('dictionary.js', 'utf8');
const functionSource = name => { const start = source.search(new RegExp(`function ${name}\\(`)); assert.ok(start >= 0, name); return source.slice(start, source.indexOf('\n}', start) + 2); };
const filters = { DEFINED: 'defined', CANDIDATE: 'candidate', UNDEFINED: 'undefined', ALL: 'all' };
const buttons = Object.values(filters).map(filter => ({ dataset: { filter }, classList: { toggle() {} },
  setAttribute(key, value) { this[key] = value; }, count: {}, querySelector() { return this.count; } }));
const group = (word, classification, user = 'bob') => ({ word, classification, isDictionaryVisible: true, hasCurrentUserHeart: word !== 'c',
  definitionHistory: [{ meaning: 'bright sun', user, definitionReview: { status: classification } }] });
const context = { FILTERS: filters, GROUP_CLASSIFICATIONS: filters, EMPTY_STATUS_BY_FILTER: { defined: 'No defined words yet.' },
  activeFilters: new Set(['defined']), groups: [group('a', 'candidate', 'alice'), group('b', 'defined'), group('c', 'candidate'), group('d', 'undefined')],
  showOnlyMyHearts: false, dictionarySearch: { value: '' }, currentUserId: 'alice', filterButtons: buttons, myHeartsToggle: null,
  dictionaryDownloads: { update() {} }, SECRET_DEFINITIONS: require('../definition-workflow.js'),
  trimOrEmpty: value => String(value || '').trim(), renderedGroupCount: 30, selectedWord: '', refreshDictionaryView() { context.updateFilterControls(); } };
vm.createContext(context);
for (const name of ['isValidFilter', 'getEmptyStatusMessage', 'matchesDictionarySearch', 'isGroupVisible', 'getFilteredGroups', 'getFilterCounts', 'updateFilterControls', 'handleFilterClick']) vm.runInContext(functionSource(name), context);
const click = filter => context.handleFilterClick({ target: { closest: () => ({ dataset: { filter } }) } });
const words = () => Array.from(context.getFilteredGroups(), group => group.word);
assert.deepEqual(words(), ['b']);
click('candidate'); assert.deepEqual(words(), ['a', 'b', 'c']);
assert.equal(buttons[0]['aria-pressed'], 'true'); assert.equal(buttons[1]['aria-pressed'], 'true');
click('defined'); assert.deepEqual(words(), ['c', 'a'], 'Candidate-only retains approvable-users-first ordering');
click('candidate'); assert.deepEqual(words(), []); assert.match(context.getEmptyStatusMessage(), /Enable at least one/);
click('all'); assert.deepEqual(words(), ['a', 'b', 'c', 'd']); assert.equal(buttons[3]['aria-pressed'], 'true');
click('all'); assert.equal(context.activeFilters.size, 3, 'All is enable-only');
click('undefined'); assert.deepEqual(words(), ['a', 'b', 'c']); assert.equal(buttons[3]['aria-pressed'], 'false');
context.showOnlyMyHearts = true; assert.deepEqual(words(), ['a', 'b']);
context.dictionarySearch.value = 'bright'; assert.deepEqual(words(), ['a', 'b']);
context.dictionarySearch.value = 'b'; assert.deepEqual(words(), ['a', 'b']); // Both definitions contain "bright".
context.dictionarySearch.value = 'sun';
context.updateFilterControls();
assert.equal(buttons[1].count.textContent, '1'); assert.equal(buttons[2].count.textContent, '1', 'Disabled categories retain their matching counts');
context.dictionarySearch.value = 'nothing'; assert.deepEqual(words(), []);
assert.match(source, /activeFilters\.add\(FILTERS\.CANDIDATE\)/);
assert.match(source, /activeFilters\.add\(FILTERS\.DEFINED\)/);
assert.match(source, /activeFilters\.add\(FILTERS\.UNDEFINED\)/);
assert.doesNotMatch(source, /\bactiveFilter\b/);
assert.match(source, /if \(linkedWord[\s\S]*?activeFilters = new Set\(\[FILTERS\.DEFINED, FILTERS\.CANDIDATE, FILTERS\.UNDEFINED\]\)/);
console.log('Dictionary combined category toggles, counts, search, hearts and candidate ordering tests passed.');
