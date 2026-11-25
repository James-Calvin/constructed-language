(function (root) {
  "use strict";
  const requests = typeof module !== "undefined" && module.exports ? require("./meaning-requests.js") : root.SECRET_MEANING_REQUESTS;
  const notesApi = typeof module !== "undefined" && module.exports ? require("./word-notes.js") : root.SECRET_WORD_NOTES;
  const compare = (a, b) => a.spelling.localeCompare(b.spelling, undefined, { sensitivity: "base", numeric: true }) || a.spelling.localeCompare(b.spelling);
  function iso(value) {
    if (value == null || value === "") return "";
    const time = typeof value === "number" ? value : /^\d+$/.test(String(value)) ? Number(value) : Date.parse(value);
    return Number.isFinite(time) && time > 0 && !Number.isNaN(new Date(time).getTime()) ? new Date(time).toISOString() : "";
  }
  function relationshipIndex(service) {
    const result = new Map();
    for (const endpoint of service.choices()) {
      if (endpoint.kind !== "word" || !endpoint.id) continue;
      result.set(endpoint.spelling, service.relationships(endpoint.id).map(edge => ({
        relationship: edge.label, spelling: edge.target.spelling || "", ipa: edge.target.pronunciation || "",
        meaning: edge.target.meaning || "", explanation: edge.data.explanation || "",
        available: edge.target.kind !== "unavailable", source: edge.recipe ? "composition" : "manual",
        order: edge.data.order ?? null
      })));
    }
    return result;
  }
  function entries(groups, snapshot, relationships = new Map()) {
    const byKey = new Map(snapshot.map(row => [JSON.stringify([row.rowId, row.timestamp]), row]));
    const byId = new Map(snapshot.map(row => [row.rowId, row]));
    const notes = new Map();
    for (const row of snapshot) {
      if (!notesApi.validNote(row)) continue;
      const note = row.noteData;
      if (!notes.has(note.word)) notes.set(note.word, []);
      notes.get(note.word).push({ text: note.text, author: note.author, created_at: iso(note.createdAt) });
    }
    for (const list of notes.values()) list.sort((a, b) => a.created_at.localeCompare(b.created_at) || a.text.localeCompare(b.text));
    const seen = new Set();
    return groups.filter(group => {
      if (!group.isDictionaryVisible || seen.has(group.word)) return false;
      seen.add(group.word); return true;
    }).map(group => {
      const record = group.displayRecord || {};
      const raw = byKey.get(JSON.stringify([record.rowId, record.timestamp])) || byId.get(record.rowId) || record;
      const defined = group.classification !== "undefined";
      const users = [...new Set((group.records || []).map(row => String(row.user || "").trim()).filter(Boolean))]
        .filter(user => requests.hasUserHeart(group.records, user)).sort((a, b) => a.localeCompare(b));
      return {
        spelling: group.word, ipa: group.pronunciation || record.pronunciation || "",
        definition: defined ? String(record.meaning || "").trim() : "",
        category: group.classification === "candidate" ? "Candidate" : defined ? "Defined" : "Undefined",
        definition_author: defined ? String(record.user || "").trim() : "",
        definition_editor: defined ? String(record.meaningEditedBy || "").trim() : "",
        // A cache read can finish while the displayed dictionary is protected by
        // an editor. Keep displayed definition attribution together, using raw
        // data only to detect missing dates normalized to Date.now() by the UI.
        definition_updated_at: defined && !(String(raw.meaning || "").trim() === String(record.meaning || "").trim() &&
          !iso(raw.meaningUpdatedTimestamp || raw.meaningEditedAt || raw.updatedTimestamp || raw.timestamp))
          ? iso(record.meaningUpdatedTimestamp || record.meaningEditedAt || record.updatedTimestamp || record.timestamp) : "",
        hearted_user_count: users.length, hearted_users: users,
        notes: notes.get(group.word) || [], relationships: relationships.get(group.word) || []
      };
    }).sort(compare);
  }
  // Every exported line starts with fixed Markdown (`**`, `- `), so
  // user text only needs inline escaping; whitespace is collapsed so each
  // entry stays on one line and text cannot start a new block.
  function markdownText(value) {
    return String(value).replace(/\s+/g, " ").trim().replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/([\\`*_\[\]~|])/g, "\\$1");
  }
  function guideLetter(spelling) {
    const first = [...spelling.normalize("NFD")][0] || "";
    return /\p{L}/u.test(first) ? first.toLocaleUpperCase() : "Other";
  }
  function markdown(data, { includeNotes = false, includeDates = false, filtered = false } = {}) {
    const lines = ["# Dictionary", "", filtered ? "Current filtered dictionary." : "Accepted Defined words."];
    let letter = null;
    for (const entry of [...data].sort(compare)) {
      const next = guideLetter(entry.spelling);
      if (next !== letter) { letter = next; lines.push("", `## ${letter}`); }
      let line = `**${markdownText(entry.spelling)}**`;
      if (entry.ipa) line += ` /${markdownText(entry.ipa)}/`;
      if (entry.category !== "Defined") line += ` *${entry.category.toLowerCase()}*`;
      if (entry.definition) line += ` — ${markdownText(entry.definition)}`;
      if (includeDates && entry.definition_updated_at) line += ` (${entry.definition_updated_at.slice(0, 10)})`;
      lines.push("", line);
      if (includeNotes) for (const note of entry.notes) {
        lines.push(`- ${markdownText(note.author)}${note.created_at ? ` (${note.created_at.slice(0, 10)})` : ""}: ${markdownText(note.text)}`);
      }
    }
    return lines.join("\n") + "\n";
  }
  const columns = ["spelling", "ipa", "definition", "category", "definition_author", "definition_editor", "definition_updated_at",
    "hearted_user_count", "hearted_users", "notes", "relationships"];
  function csvCell(value) {
    let text = typeof value === "object" && value !== null ? JSON.stringify(value) : String(value ?? "");
    if (/^[\s\u0000-\u001f]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
    return `"${text.replace(/"/g, '""')}"`;
  }
  function csv(data) {
    return "\uFEFF" + [columns, ...[...data].sort(compare).map(entry => columns.map(column => entry[column]))]
      .map(row => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
  }
  const api = { entries, markdown, csv, relationshipIndex, columns, iso };
  root.SECRET_DICTIONARY_EXPORT = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
