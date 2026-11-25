const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm');
const { create } = require('../dictionary-downloads.js');
class Element {
  constructor() { this.listeners = {}; this.value = ''; this.checked = false; this.textContent = ''; }
  addEventListener(name, handler) { this.listeners[name] = handler; }
  fire(name) { this.listeners[name]?.(); }
}
const html = fs.readFileSync('dictionary.html', 'utf8');
const nodes = Object.fromEntries([...html.matchAll(/id="(dictionaryDownload[^"]*)"/g)].map(match => [match[1], new Element()]));
nodes.dictionaryDownloadFormat.value = 'markdown'; nodes.dictionaryDownloadScope.value = 'defined';
const groups = Array.from({ length: 45 }, (_, index) => ({ word: `word${index}`, pronunciation: 'a', classification: index % 3 === 0 ? 'candidate' : 'defined',
  isDictionaryVisible: true, displayRecord: { rowId: `row${index}`, timestamp: index + 1, meaning: `meaning${index}`, user: 'alice', hearted: true },
  records: [], draftMeaning: 'NEVER INCLUDE' }));
groups.forEach(group => { group.records = [group.displayRecord]; });
let state = { groups, filteredGroups: groups.slice(0, 2), snapshot: groups.map(group => group.displayRecord), loaded: false, busy: false, verifiedAt: 1000, stale: false };
let resolutions = 0, fail = false; const files = [];
const ui = create({ document: { getElementById: id => nodes[id] }, getState: () => state, api: require('../dictionary-export.js'),
  relationships(snapshot) { resolutions++; assert.notEqual(snapshot, state.snapshot); return new Map(); },
  now: () => new Date('2026-10-25T12:00:00Z'), save(text, type, filename) { if (fail) throw new Error('download denied'); files.push({ text, type, filename }); } });
assert.equal(nodes.dictionaryDownloadBtn.disabled, true);
state.loaded = true; ui.update();
assert.equal(nodes.dictionaryDownloadBtn.disabled, false);
assert.equal(nodes.dictionaryDownloadCount.textContent, '30 entries', 'Full Defined count ignores active filters and rendered batches');
nodes.dictionaryDownloadBtn.fire('click');
assert.equal(resolutions, 0, 'Markdown never resolves relationship data');
assert.equal((files[0].text.match(/^\*\*word\d+\*\* \/a\/ — meaning\d+$/gm) || []).length, 30);
assert.doesNotMatch(files[0].text, /NEVER INCLUDE/);
assert.equal(files[0].filename, 'dictionary-2026-10-25.md');
nodes.dictionaryDownloadScope.value = 'filtered'; nodes.dictionaryDownloadScope.fire('change');
assert.equal(nodes.dictionaryDownloadCount.textContent, '2 entries');
nodes.dictionaryDownloadBtn.fire('click'); assert.match(files[1].text, /^\*\*word0\*\* \/a\/ \*candidate\* — meaning0$/m);
nodes.dictionaryDownloadFormat.value = 'csv'; nodes.dictionaryDownloadFormat.fire('change');
assert.equal(nodes.dictionaryDownloadMarkdownOptions.hidden, true); assert.equal(nodes.dictionaryDownloadScopeLabel.hidden, true);
state.filteredGroups = groups; ui.update(); nodes.dictionaryDownloadBtn.fire('click');
assert.equal(resolutions, 1); assert.equal(files[2].filename, 'dictionary-2026-10-25.csv');
assert.equal(files[2].text.split('\r\n').length, 47, 'All 45 matching words export even when only 30 are rendered');
state.busy = true; ui.update(); assert.equal(nodes.dictionaryDownloadBtn.disabled, true);
nodes.dictionaryDownloadBtn.fire('click'); assert.equal(files.length, 3, 'An event cannot bypass save-time validation');
state.busy = false; state.stale = true; ui.update(); assert.match(nodes.dictionaryDownloadFreshness.textContent, /may be stale/);
state.filteredGroups = []; ui.update(); assert.equal(nodes.dictionaryDownloadBtn.disabled, true);
state.filteredGroups = groups; fail = true; nodes.dictionaryDownloadBtn.fire('click');
assert.match(nodes.dictionaryDownloadError.textContent, /dictionary and edits are unchanged/);
assert.equal(nodes.dictionaryDownloadFormat.value, 'csv'); assert.equal(groups[0].draftMeaning, 'NEVER INCLUDE');
// Exercise real Blob/object-URL download cleanup without a browser or AWS.
const urls = [], revoked = [], timers = []; let clicked = 0, removed = 0, clickFails = false;
const browser = { Blob: class { constructor(parts, options) { this.parts = parts; this.options = options; } },
  URL: { createObjectURL(blob) { urls.push(blob); return `blob:${urls.length}`; }, revokeObjectURL(url) { revoked.push(url); } },
  document: { body: { append() {} }, createElement() { return { click() { clicked++; if (clickFails) throw new Error('blocked'); }, remove() { removed++; } }; } },
  setTimeout(callback) { timers.push(callback); } };
browser.window = browser;
vm.runInNewContext(fs.readFileSync('dictionary-downloads.js', 'utf8'), browser);
browser.SECRET_DICTIONARY_DOWNLOADS.saveFile('hello', 'text/markdown', 'dictionary.md');
assert.equal(clicked, 1); assert.equal(removed, 1); assert.equal(revoked.length, 0);
timers.shift()(); assert.deepEqual(revoked, ['blob:1']);
clickFails = true;
assert.throws(() => browser.SECRET_DICTIONARY_DOWNLOADS.saveFile('hi', 'text/csv', 'dictionary.csv'), /blocked/);
timers.shift()(); assert.deepEqual(revoked, ['blob:1', 'blob:2']); assert.equal(removed, 2);
assert.match(html, /<details id="dictionaryDownload"[^>]*>/); assert.doesNotMatch(html, /<details id="dictionaryDownload"[^>]*\bopen\b/);
assert.match(html, /data-protected-src="dictionary-downloads.js"/);
for (const match of html.matchAll(/(?:src|href|data-protected-src)="([^"]+)"/g)) if (!match[1].includes(':')) assert.ok(fs.existsSync(match[1]), match[1]);
console.log('Dictionary download controls, scope, batching, lazy resolution, failures and object-URL cleanup tests passed.');
