(function (root) {
  "use strict";
  const STORAGE_KEY = "secret.generator-distribution.v1";
  // Rules mode and Current distribution mode are mutually exclusive: in
  // distribution mode, word length and symbols come from saved words, so the
  // syllable range and rule constraints (starts/ends with, normalization) are off.
  function create({ document, config, rules, onChange, requestRefresh, group, storage = null,
    random = Math.random, transitions = root.SECRET_SYMBOL_TRANSITIONS }) {
    const el = id => document.getElementById(id);
    const modeRules = el("generatorModeRules"), modeDistribution = el("generatorModeDistribution");
    const panel = el("distributionOptions"), status = el("distributionStatus"), retry = el("distributionRetry");
    const checks = [...document.querySelectorAll('input[name="distributionCategory"]')];
    let data = [], loaded = false, failed = false, revision = 0, grouped = null, modelKey = "", model = null;
    try {
      const saved = JSON.parse(storage?.getItem(STORAGE_KEY) || "null");
      if (saved?.mode === "distribution") { modeDistribution.checked = true; modeRules.checked = false; }
      if (Array.isArray(saved?.categories)) for (const input of checks) input.checked = saved.categories.includes(input.value);
    } catch { /* Ignore unreadable preferences and keep the page defaults. */ }
    const enabled = () => Boolean(modeDistribution.checked);
    const categories = () => checks.filter(input => input.checked).map(input => input.value);
    function persist() {
      try { storage?.setItem(STORAGE_KEY, JSON.stringify({ mode: enabled() ? "distribution" : "rules", categories: categories() })); }
      catch { /* Preferences are optional; generation still works. */ }
    }
    function words() { if (!grouped) grouped = group(data); return grouped; }
    function current() {
      const active = config(), selected = categories(), key = JSON.stringify([revision, active, selected]);
      if (key !== modelKey) { model = transitions.build(data, active, { categories: selected, groupedWords: words() }); modelKey = key; }
      return model;
    }
    function layout() {
      const on = enabled();
      panel.hidden = !on;
      for (const id of ["minSyllables", "maxSyllables"]) { const input = el(id); if (input) input.disabled = on; }
      const ruleConstraints = el("ruleConstraints");
      if (ruleConstraints) ruleConstraints.hidden = on;
    }
    function updateStatus() {
      retry.hidden = !enabled() || !failed;
      if (!enabled()) { status.textContent = ""; return; }
      if (!categories().length) { status.textContent = "Select at least one category to learn from."; return; }
      if (!loaded) {
        status.textContent = failed ? "Could not load saved words. Retry to use the current distribution." : "Loading saved words…";
        return;
      }
      const { analyzed, excluded } = current();
      status.textContent = `Learning from ${analyzed} saved word${analyzed === 1 ? "" : "s"}` +
        (excluded.length ? ` (${excluded.length} skipped: unknown or ambiguous symbols)` : "") + "." +
        (failed ? " Could not refresh; using the last successful snapshot." : "");
    }
    function changed() {
      persist(); layout(); updateStatus(); onChange();
      if (enabled() && !loaded) requestRefresh();
    }
    for (const input of [modeRules, modeDistribution, ...checks]) input.addEventListener("change", changed);
    retry.addEventListener("click", () => requestRefresh({ force: true }));
    layout(); updateStatus();
    // The mode lives inside Constraints; show it when a restored mode is
    // disabling the syllable range, so the reason is visible.
    if (enabled()) { const constraints = document.querySelector(".prefix-options"); if (constraints) constraints.open = true; }
    return {
      enabled,
      availability() {
        if (!enabled()) return { ready: true, message: "" };
        if (!categories().length) return { ready: false, message: "Select at least one category for the current distribution." };
        if (!loaded) return { ready: false, message: "Saved words are required for the current distribution. See its load status and Retry." };
        return { ready: true, message: "" };
      },
      generate(generated = new Set()) {
        const excluded = new Set([...generated, ...words().map(word => word.word)]);
        return transitions.generate(current(), { config: config(), analyze: rules.analyzeEntryAgainstRuleConfig, excluded, random });
      },
      accept(items) { data = items; revision++; grouped = null; loaded = true; failed = false; updateStatus(); onChange(); },
      success() { failed = false; updateStatus(); },
      error() { failed = true; updateStatus(); onChange(); },
      remember(item) {
        if (!loaded) return;
        data = data.filter(existing => existing.rowId !== item.rowId || existing.timestamp !== item.timestamp);
        data.push(item); revision++; grouped = null; updateStatus(); onChange();
      }
    };
  }
  const api = { create, STORAGE_KEY };
  root.SECRET_GENERATOR_DISTRIBUTION = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
