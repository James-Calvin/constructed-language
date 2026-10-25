(function (root) {
  "use strict";
  function saveFile(text, type, filename) {
    const blob = new root.Blob([text], { type });
    const url = root.URL.createObjectURL(blob);
    const link = root.document.createElement("a");
    try {
      link.href = url; link.download = filename; link.hidden = true;
      root.document.body.append(link); link.click();
    } finally {
      link.remove();
      root.setTimeout(() => root.URL.revokeObjectURL(url), 1000);
    }
  }
  function create({ getState, relationships, document = root.document, api = root.SECRET_DICTIONARY_EXPORT, save = saveFile, now = () => new Date() }) {
    const el = id => document.getElementById(id);
    const format = el("dictionaryDownloadFormat"), scope = el("dictionaryDownloadScope"), button = el("dictionaryDownloadBtn");
    function selected(state) {
      return format.value === "csv" || scope.value === "filtered" ? state.filteredGroups
        : state.groups.filter(group => group.isDictionaryVisible && group.classification === "defined");
    }
    function update() {
      const state = getState(), csv = format.value === "csv", count = selected(state).length;
      el("dictionaryDownloadMarkdownOptions").hidden = csv;
      el("dictionaryDownloadScopeLabel").hidden = csv;
      el("dictionaryDownloadDescription").textContent = csv || scope.value === "filtered"
        ? "Exports all matching words across the selected categories, search, and My Hearts filters—not just loaded cards."
        : "Exports the entire accepted Defined dictionary, regardless of search or filters.";
      el("dictionaryDownloadCount").textContent = `${count} ${count === 1 ? "entry" : "entries"}`;
      button.disabled = !state.loaded || state.busy || !count;
      el("dictionaryDownloadFreshness").textContent = !state.loaded ? "Load dictionary data before downloading."
        : `Snapshot verified: ${state.verifiedAt ? new Date(state.verifiedAt).toLocaleString() : "unknown"}.${state.stale ? " Cached data may be stale; use the dictionary refresh control to update it." : ""}`;
    }
    function changed() { el("dictionaryDownloadError").textContent = ""; update(); }
    for (const control of [format, scope]) control.addEventListener("change", changed);
    el("dictionaryDownload").addEventListener("toggle", update);
    button.addEventListener("click", () => {
      const error = el("dictionaryDownloadError"); error.textContent = "";
      try {
        const state = getState();
        if (!state.loaded || state.busy) { update(); return; }
        const source = selected(state);
        if (!source.length) { update(); return; }
        // Copy confirmed values, never editor draft fields; no asynchronous reads
        // or DOM rebuilding may alter the snapshot used by this download.
        const captured = JSON.parse(JSON.stringify({ groups: source.map(group => ({ word: group.word,
          pronunciation: group.pronunciation, classification: group.classification, isDictionaryVisible: group.isDictionaryVisible,
          displayRecord: group.displayRecord, records: group.records })), snapshot: state.snapshot }));
        const csv = format.value === "csv";
        const entries = api.entries(captured.groups, captured.snapshot, csv ? relationships(captured.snapshot) : new Map());
        const text = csv ? api.csv(entries) : api.markdown(entries, { filtered: scope.value === "filtered",
          includeNotes: el("dictionaryDownloadNotes").checked, includeDates: el("dictionaryDownloadDates").checked });
        save(text, csv ? "text/csv;charset=utf-8" : "text/markdown;charset=utf-8",
          `dictionary-${now().toISOString().slice(0, 10)}.${csv ? "csv" : "md"}`);
      } catch { error.textContent = "Could not create the download. Your dictionary and edits are unchanged; please try again."; }
    });
    update(); return { update };
  }
  const api = { create, saveFile };
  root.SECRET_DICTIONARY_DOWNLOADS = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
