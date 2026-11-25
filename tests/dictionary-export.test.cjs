const assert = require('node:assert/strict');
const api = require('../dictionary-export.js');
const definitions = require('../definition-workflow.js');
const requests = require('../meaning-requests.js');
const rows = [
  { rowId: 'old', timestamp: 1, word: 'etos', pronunciation: 'etos', meaning: 'old heat', user: 'bob', hearted: true },
  { rowId: 'latest', timestamp: 2, meaningUpdatedTimestamp: 2000, word: 'etos', pronunciation: 'ɛtos', meaning: 'hot; fire\n<burn> & [heat]', user: 'bob', meaningEditedBy: 'alice', hearted: true },
  { rowId: 'heart', timestamp: 3, word: 'etos', pronunciation: 'etos', user: 'alice', hearted: true },
  { rowId: 'unheart', timestamp: 4, word: 'etos', pronunciation: 'etos', user: 'bob', hearted: false, heartUpdatedTimestamp: 4000 },
  { rowId: 'legacy', timestamp: 5, word: 'etos', pronunciation: 'etos', user: 'legacy:id', hearted: true },
  { rowId: 'candidate', timestamp: 6, word: '=ka', pronunciation: 'ka', meaning: '+sun,"bright"', user: 'alice', definitionReview: { status: 'candidate' }, hearted: true },
  { rowId: 'undefined', timestamp: 7, word: 'mi', pronunciation: 'mi', user: 'alice', hearted: true },
  { rowId: 'note1', timestamp: 0, noteData: { kind: 'note', id: 'n1', word: 'etos', text: 'A note\nwith, "quotes"', author: 'bob', createdAt: 1000 } },
  { rowId: 'read', timestamp: 0, noteData: { kind: 'read', id: 'n1', word: 'etos', reader: 'alice' } },
  { rowId: 'settings', timestamp: 0, activeRules: {} },
  { rowId: 'request', timestamp: 0, conceptData: { id: 'wish', text: 'wanted' } }
];
function groups(raw) {
  return requests.groupWords(raw).map(word => ({ word: word.word, pronunciation: word.pronunciation,
    classification: definitions.classification(word), isDictionaryVisible: true, records: word.records, displayRecord: word,
    draftMeaning: 'NEVER EXPORT THIS DRAFT' }));
}
const grouped = groups(rows);
const result = api.entries(grouped.concat(grouped[0]), rows);
assert.equal(result.length, 3, 'One entry per spelling, excluding metadata');
const heat = result.find(entry => entry.spelling === 'etos');
assert.equal(heat.definition, 'hot; fire\n<burn> & [heat]');
assert.equal(heat.ipa, 'ɛtos');
assert.equal(heat.definition_author, 'bob'); assert.equal(heat.definition_editor, 'alice');
assert.equal(heat.definition_updated_at, '1970-01-01T00:00:02.000Z');
assert.deepEqual(heat.hearted_users, ['alice', 'legacy:id']); assert.equal(heat.hearted_user_count, 2);
assert.equal(heat.notes.length, 1); assert.equal(heat.notes[0].author, 'bob');
assert.equal(result.find(entry => entry.spelling === 'mi').definition_updated_at, '');
const missing = api.entries([{ word: 'old', pronunciation: 'o', classification: 'defined', isDictionaryVisible: true,
  displayRecord: { rowId: 'ancient', timestamp: 999, meaning: 'legacy definition' }, records: [] }], [{ rowId: 'ancient', timestamp: 0, word: 'old', meaning: 'legacy definition' }])[0];
assert.equal(missing.definition_updated_at, '', 'Missing legacy dates are never synthesized from normalized timestamps');
assert.equal(missing.definition_author, ''); assert.equal(missing.definition_editor, '');
const advancedSnapshot = rows.map(row => row.rowId === 'latest' ? { ...row, user: 'someone', meaningEditedBy: 'else', meaningUpdatedTimestamp: 9000, meaning: 'new content not yet rendered' } : row);
const frozen = api.entries(grouped, advancedSnapshot).find(entry => entry.spelling === 'etos');
assert.equal(frozen.definition, heat.definition); assert.equal(frozen.definition_author, heat.definition_author);
assert.equal(frozen.definition_editor, heat.definition_editor); assert.equal(frozen.definition_updated_at, heat.definition_updated_at);
const md = api.markdown(result);
assert.doesNotMatch(md, /1970-01-01|A note|NEVER EXPORT/);
assert.match(md, /^\*\*etos\*\* \/ɛtos\/ — hot; fire &lt;burn&gt; &amp; \\\[heat\\\]$/m, 'Entry is one line: word, IPA, definition');
assert.match(md, /^\*\*=ka\*\* \/ka\/ \*candidate\* — \+sun,"bright"$/m);
assert.match(md, /^\*\*mi\*\* \/mi\/ \*undefined\*$/m);
assert.deepEqual(md.match(/^## .*/gm), ['## Other', '## E', '## M'], 'Guide letters group entries');
assert.equal(md.match(/^\*\*/gm).length, 3);
const rich = api.markdown(result, { includeNotes: true, includeDates: true, filtered: true });
assert.match(rich, /^\*\*etos\*\* .* \(1970-01-01\)$/m, 'Optional date stays on the entry line');
assert.match(rich, /^- bob \(1970-01-01\): A note with, "quotes"$/m);
assert.match(rich, /Current filtered dictionary/);
assert.doesNotMatch(rich, /^\*\*mi\*\*.*\(/m, 'Undefined words have no definition date');
assert.match(api.markdown([{ ...heat, spelling: 'a*b', ipa: 'a.b', definition: '# not\n- a list' }]),
  /^\*\*a\\\*b\*\* \/a\.b\/ — # not - a list$/m, 'User text cannot add emphasis or blocks; IPA dots stay readable');
function parseCsv(text) {
  const out = []; let row = [], value = '', quoted = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') { if (quoted && text[i + 1] === '"') { value += '"'; i++; } else quoted = !quoted; }
    else if (!quoted && ch === ',') { row.push(value); value = ''; }
    else if (!quoted && ch === '\r' && text[i + 1] === '\n') { row.push(value); out.push(row); row = []; value = ''; i++; }
    else value += ch;
  }
  return out;
}
const csv = api.csv(result); assert.ok(csv.startsWith('\uFEFF'));
const parsed = parseCsv(csv); assert.deepEqual(parsed[0], api.columns);
assert.equal(parsed.length, 4); assert.equal(parsed[1][0], "'=ka"); assert.equal(parsed[1][2], "'+sun,\"bright\"");
const parsedHeat = Object.fromEntries(api.columns.map((name, index) => [name, parsed.find(row => row[0] === 'etos')[index]]));
assert.deepEqual(JSON.parse(parsedHeat.hearted_users), heat.hearted_users);
assert.deepEqual(JSON.parse(parsedHeat.notes), heat.notes);
assert.equal(parsedHeat.definition, heat.definition);
for (const text of ['=1+2', '+SUM(1)', '-1+2', '@SUM(A1)', '  =CMD()', '\tformula', '\rtext', '\ntext']) {
  const safe = parseCsv(api.csv([{ ...heat, spelling: text }]))[1][0];
  assert.equal(safe, "'" + text);
}
assert.equal(api.iso('bad'), ''); assert.equal(api.iso(0), '');
globalThis.SECRET_DEFINITIONS = definitions; globalThis.SECRET_MEANING_REQUESTS = requests;
const service = require('../word-relationships.js').create({ client: () => { throw new Error('No database reads/writes allowed'); }, table: 'test', user: () => 'alice' });
const live = { rowId: 'live', timestamp: 10, word: 'renamed', pronunciation: 'renamed', meaning: 'new name', hearted: true };
const root = { rowId: 'root', timestamp: 11, word: 'ka', pronunciation: 'ka', meaning: 'sun', hearted: true };
service.load([live, root,
  { rowId: 'id-live', timestamp: 0, lexemeData: { spelling: 'old-name', source: { rowId: 'live', timestamp: 10 } } },
  { rowId: 'id-root', timestamp: 0, lexemeData: { spelling: 'ka', source: { rowId: 'root', timestamp: 11 } } },
  { rowId: 'link', timestamp: 0, relationshipData: { from: 'id-live', to: 'id-root', type: 'derived', explanation: 'from sun' } },
  { rowId: 'recipe', timestamp: 0, recipeData: { result: 'id-live', parts: [
    { id: 'id-root', spelling: 'ka', sense: 'sun' }, { id: 'deleted', spelling: 'lost', pronunciation: 'lost', meaning: 'historic', sense: 'old' }
  ] } }
]);
const relationships = api.relationshipIndex(service);
assert.equal(relationships.get('renamed')[0].relationship, 'Derived from');
assert.ok(relationships.get('ka').some(edge => edge.relationship === 'Derived words' && edge.spelling === 'renamed'));
assert.ok(relationships.get('renamed').some(edge => edge.source === 'composition' && edge.spelling === 'lost' && !edge.available));
console.log('Dictionary Markdown/CSV content, dates, notes, hearts, safety and relationship export tests passed.');
