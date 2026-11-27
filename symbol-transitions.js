(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const analytics = node ? require("./symbol-analytics.js") : root.SECRET_SYMBOL_ANALYTICS;
  const grouping = node ? require("./meaning-requests.js") : root.SECRET_MEANING_REQUESTS;
  // Configured symbols are never empty, so "" is free to mean the word
  // boundary: as a previous state it is the start, as a next state the end.
  const START = "", END = "";
  const categoryOf = word => !word.hasDefinition ? "undefined"
    : word.definitionReview?.status === "candidate" ? "candidate" : "defined";

  // First-order Markov model: counts of each symbol following the previous
  // symbol (or the start of a word), including the transition to the end.
  function build(raw, config, options = {}) {
    const selected = new Set(options.categories || analytics.categories);
    const inventory = analytics.inventory(config || {});
    const symbols = inventory.map(entry => entry.symbol);
    const words = (options.groupedWords || grouping.groupWords(raw || [])).filter(word => selected.has(categoryOf(word)));
    const counts = new Map(), totals = new Map(), excluded = [];
    let analyzed = 0, longest = 0;
    function add(previous, next) {
      if (!counts.has(previous)) counts.set(previous, new Map());
      const row = counts.get(previous);
      row.set(next, (row.get(next) || 0) + 1);
      totals.set(previous, (totals.get(previous) || 0) + 1);
    }
    for (const word of words) {
      const result = analytics.tokenize(word.word, symbols);
      if (!result.tokens) { excluded.push({ word: word.word, reason: result.reason }); continue; }
      analyzed++; longest = Math.max(longest, result.tokens.length);
      let previous = START;
      for (const token of result.tokens) { add(previous, token); previous = token; }
      add(previous, END);
    }
    return { inventory, counts, totals, selected: words.length, analyzed, excluded, longest };
  }
  function count(model, previous, next) { return model.counts.get(previous)?.get(next) || 0; }
  function probability(model, previous, next) {
    const total = model.totals.get(previous) || 0;
    return total ? count(model, previous, next) / total : 0;
  }
  // Matrix axes in configured inventory order, limited to observed states.
  function axes(model) {
    const present = model.inventory.filter(entry => model.totals.has(entry.symbol)).map(entry => entry.symbol);
    const following = new Set([...model.counts.values()].flatMap(row => [...row.keys()]));
    return {
      rows: model.totals.has(START) ? [START, ...present] : present,
      columns: [...model.inventory.map(entry => entry.symbol).filter(symbol => following.has(symbol)),
        ...(following.has(END) ? [END] : [])]
    };
  }
  function choose(row, random) {
    let target = random() * [...row.values()].reduce((sum, value) => sum + value, 0);
    for (const [next, value] of row) { target -= value; if (target < 0) return next; }
    return [...row.keys()].pop();
  }
  function sample(model, random = Math.random, maxLength = model.longest + 2) {
    const tokens = [];
    let previous = START;
    for (;;) {
      const row = model.counts.get(previous);
      if (!row) return null;
      const next = choose(row, random);
      if (next === END) return tokens.length ? tokens : null;
      if (tokens.length >= maxLength) return null;
      tokens.push(next); previous = next;
    }
  }
  // Samples until a word is new and fits the active rules. The rule analysis
  // supplies the syllable breaks and IPA, exactly as the dictionary checks them.
  function generate(model, { config, analyze, excluded = new Set(), random = Math.random, attempts = 200 }) {
    if (!model.analyzed) return { candidate: null,
      message: "No saved words in the selected categories can be analyzed. Select more categories or save words first." };
    let existing = 0, invalid = 0;
    for (let attempt = 0; attempt < attempts; attempt++) {
      const tokens = sample(model, random);
      if (!tokens) { invalid++; continue; }
      const word = tokens.join("");
      if (excluded.has(word)) { existing++; continue; }
      const analysis = analyze({ word, config });
      if (!analysis.available || !analysis.matchesRules || !analysis.expectedPronunciation) { invalid++; continue; }
      return { candidate: { word, ipa: analysis.expectedPronunciation,
        syllables: analysis.segmentation, symbols: analysis.segmentation.flat() }, message: "" };
    }
    return { candidate: null, message: `Could not find a new word in ${attempts} tries: ${existing} matched saved or ` +
      `generated words and ${invalid} broke the current rules. Include more categories or add words to widen the distribution.` };
  }
  const api = { START, END, build, count, probability, axes, sample, generate, categoryOf };
  root.SECRET_SYMBOL_TRANSITIONS = api;
  if (node) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
