(function (root) {
  "use strict";
  const api = root.SECRET_SYMBOL_ANALYTICS;
  const rules = root.LOVE_LANGUAGE_RULES;
  const transitions = root.SECRET_SYMBOL_TRANSITIONS;
  const runtime = root.LOVE_LANGUAGE_SHARED.createAwsRuntime();
  const el = id => document.getElementById(id);
  const checks = [...document.querySelectorAll('input[name="category"]')];
  let rows = [];
  let loaded = false;
  function node(tag, text, className) {
    const element = document.createElement(tag);
    if (text != null) element.textContent = text;
    if (className) element.className = className;
    return element;
  }
  // P(next | previous) as a heatmap table: one sequential hue (the accent),
  // brighter for likelier transitions; every cell also carries its number.
  function transitionSection(categories) {
    const model = transitions.build(rows, rules.loadActiveRuleConfig(), { categories });
    const { rows: previous, columns } = transitions.axes(model);
    const label = (symbol, side) => symbol === transitions.START && side === "row" ? "Start"
      : symbol === transitions.END && side === "column" ? "End" : symbol;
    const section = node("section", null, "analytics-chart analytics-transitions");
    section.appendChild(node("h2", "Symbol transitions"));
    section.appendChild(node("p", "Each row is the previous symbol (or the start of a word). Each cell is the chance, in percent, that the column's symbol comes next (or that the word ends). Rows add up to 100%, give or take rounding. Hover a cell for its counts. Uses the selected categories; word position doesn't apply.", "analytics-note"));
    if (!previous.length) { section.appendChild(node("p", "No analyzed words in the selected categories.")); return section; }
    const wrapper = node("div", null, "analytics-table-scroll");
    const table = node("table", null, "analytics-transition-table");
    table.appendChild(node("caption", "Probability of each next symbol given the previous symbol, in percent"));
    const head = node("thead"), headings = node("tr");
    const corner = node("th", "Previous ↓ · Next →"); corner.setAttribute("scope", "col"); headings.appendChild(corner);
    for (const symbol of columns) { const cell = node("th", label(symbol, "column")); cell.setAttribute("scope", "col"); headings.appendChild(cell); }
    head.appendChild(headings); table.appendChild(head);
    const body = node("tbody");
    for (const from of previous) {
      const row = node("tr"), total = model.totals.get(from);
      const heading = node("th", `${label(from, "row")} (${total})`); heading.setAttribute("scope", "row"); row.appendChild(heading);
      for (const to of columns) {
        const count = transitions.count(model, from, to), p = count / total;
        const cell = node("td", count ? String(Math.round(p * 100)) : "");
        if (count) cell.style.background = `rgba(0, 153, 255, ${(0.1 + 0.55 * p).toFixed(3)})`;
        cell.title = `${label(to, "column")} after ${label(from, "row")}: ${(p * 100).toFixed(1)}% (${count} of ${total})`;
        row.appendChild(cell);
      }
      body.appendChild(row);
    }
    table.appendChild(body); wrapper.appendChild(table); section.appendChild(wrapper);
    return section;
  }
  function render() {
    const scroll = [root.scrollX, root.scrollY];
    const focusedTable = document.activeElement?.closest?.(".analytics-data")?.dataset.type;
    const categories = checks.filter(input => input.checked).map(input => input.value);
    const report = api.analyze(rows, rules.loadActiveRuleConfig(), {
      categories, position: el("analyticsPosition").value
    });
    el("analyticsSummary").textContent = !categories.length ? "Select at least one category to see its distribution."
      : `${report.selected} selected words · ${report.analyzed} analyzed · ${report.excluded.length} excluded · ${report.occurrences} symbol occurrences`;
    el("analyticsGuidance").hidden = report.symbols.length > 0;
    const charts = el("analyticsCharts");
    charts.replaceChildren();
    if (categories.length && report.symbols.length && loaded) {
      const max = Math.max(1, ...report.symbols.map(entry => entry.total));
      for (const type of ["vowels", "consonants"]) {
        const section = node("section", null, "analytics-chart");
        section.appendChild(node("h2", type === "vowels" ? "Vowels" : "Consonants"));
        const data = report.symbols.filter(entry => entry.type === type);
        if (!data.length) section.appendChild(node("p", "No symbols configured in this group."));
        const bars = node("div");
        bars.setAttribute("aria-hidden", "true");
        for (const entry of data) {
          const row = node("div", null, "analytics-bar-row");
          row.appendChild(node("span", entry.symbol, "analytics-symbol"));
          const track = node("div", null, "analytics-bar-track");
          const stack = node("div", null, "analytics-bar-stack");
          stack.style.width = `${entry.total / max * 100}%`;
          for (const category of api.categories) {
            const segment = node("span", null, `analytics-segment analytics-${category}`);
            segment.style.width = `${entry.total ? entry[category] / entry.total * 100 : 0}%`;
            stack.appendChild(segment);
          }
          track.appendChild(stack);
          row.appendChild(track);
          row.appendChild(node("span", `${entry.total} (${entry.percentage.toFixed(1)}%)`, "analytics-count"));
          bars.appendChild(row);
        }
        section.appendChild(bars);
        const details = node("details", null, "analytics-data");
        details.dataset.type = type;
        details.open = openTables.has(type);
        details.addEventListener("toggle", () => details.open ? openTables.add(type) : openTables.delete(type));
        details.appendChild(node("summary", "View counts as a table"));
        const wrapper = node("div", null, "analytics-table-scroll");
        const table = node("table");
        table.appendChild(node("caption", `${type === "vowels" ? "Vowel" : "Consonant"} symbol distribution`));
        const head = node("thead");
        const headings = node("tr");
        for (const label of ["Symbol", "Defined", "Candidates", "Undefined", "Total", "Share"]) {
          const cell = node("th", label); cell.setAttribute("scope", "col"); headings.appendChild(cell);
        }
        head.appendChild(headings); table.appendChild(head);
        const body = node("tbody");
        for (const entry of data) {
          const row = node("tr");
          const heading = node("th", entry.symbol); heading.setAttribute("scope", "row"); row.appendChild(heading);
          for (const value of [entry.defined, entry.candidate, entry.undefined, entry.total, `${entry.percentage.toFixed(1)}%`]) row.appendChild(node("td", value));
          body.appendChild(row);
        }
        table.appendChild(body); wrapper.appendChild(table); details.appendChild(wrapper); section.appendChild(details);
        charts.appendChild(section);
      }
      charts.appendChild(transitionSection(categories));
    }
    el("analyticsDiagnostics").hidden = !categories.length || !report.excluded.length || !report.symbols.length;
    el("analyticsDiagnosticsTitle").textContent = `Excluded spellings (${report.excluded.length})`;
    el("analyticsExcluded").replaceChildren(...report.excluded.map(item => node("li", `${item.word} — ${item.reason}`)));
    if (focusedTable) charts.querySelector(`[data-type="${focusedTable}"] > summary`)?.focus({ preventScroll: true });
    root.scrollTo(...scroll);
  }
  const openTables = new Set();
  async function read() {
    if (!runtime.isHeartsConfigured || !await runtime.ensureAwsCredentials()) throw new Error("Database access is unavailable.");
    const result = [];
    let cursor;
    do {
      const page = await runtime.getHeartsTableClient().scan({ TableName: runtime.awsConfig.heartsTableName,
        ConsistentRead: true, ...(cursor ? { ExclusiveStartKey: cursor } : {}) }).promise();
      result.push(...(page.Items || []));
      cursor = page.LastEvaluatedKey;
    } while (cursor);
    return result;
  }
  // Chart nodes are non-interactive; controls and diagnostics remain mounted.
  // Defer replacement while a user is focused inside a data-table disclosure.
  const sync = root.SECRET_COOPERATIVE_REFRESH.start({
    read, apply(data) { rows = data; loaded = true; render(); },
    isBusy: () => el("analyticsCharts").contains(document.activeElement),
    onSuccess() { el("analyticsStatus").textContent = "Up to date. Refreshes every 30 seconds while this page is visible and focused."; },
    onError() { el("analyticsStatus").textContent = loaded
      ? "Could not refresh. Showing the last successful data; retrying while active. You can also press Refresh."
      : "Could not load saved words. Retrying while active; press Refresh to try again."; }
  });
  checks.forEach(input => input.addEventListener("change", render));
  el("analyticsPosition").addEventListener("change", render);
  el("analyticsRefresh").addEventListener("click", () => { void sync.request(); });
  root.addEventListener("secret-rules-imported", render);
  root.addEventListener("storage", event => { if (event.key === rules.storageKeys.active) render(); });
  root.addEventListener("beforeunload", () => sync.stop());
  render();
  void sync.request();
})(window);
