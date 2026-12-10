// The pure renderer (ADR-0100): a fence's source and its analysis entry
// in, a DOM subtree out. It imports nothing from Obsidian, so the
// rendering contract is tested in jsdom against the engine's own fixture
// payloads, and the post processor on top of it stays a thin adapter.
//
// That independence is why the nodes below are built with
// `doc.createElement` rather than Obsidian's `createEl` helpers. The
// directory's scan reports `prefer-create-el`; it is a deliberate
// deviation, recorded in docs/developing.md ("Lint deviations"), not an
// oversight.

/** One inline value, anchored at the statement's last line. */
export interface ValueEntry {
  line: number;
  character: number;
  label: string;
}

/** One diagnostic, as a fence-relative range with the LSP severity. */
export interface DiagnosticEntry {
  line: number;
  character: number;
  endLine: number;
  endCharacter: number;
  severity: number;
  message: string;
}

/** The plot state after one graph statement. */
export interface GraphEntry {
  line: number;
  svgs: string[];
}

/** One fence's analysis entry, as the engine's payload carries it. */
export interface FenceEntry {
  content: string;
  /** The 0-based markdown line of the fence's first content line. The
   *  payload's only absolute coordinate; it exists for identity, so two
   *  identical fences can each be matched to their own entry. */
  startLine: number;
  values: ValueEntry[];
  diagnostics: DiagnosticEntry[];
  graphs: GraphEntry[];
}

/** A line shown above the grid instead of values: a cap's message or a
 *  wasm trap's one error line. */
export interface BlockMessage {
  text: string;
  severity: "notice" | "error";
}

/** What the renderer needs from its host. `doc` makes the result belong
 *  to the Obsidian document; `highlight` is the shared Prism grammar,
 *  passed in so the renderer never imports Prism or Obsidian itself. */
export interface RenderOptions {
  source: string;
  entry: FenceEntry | null;
  doc: Document;
  highlight: (code: string) => string;
  /** A cap or trap line above the table, or `null` for none. */
  message?: BlockMessage | null;
  /** The prefix for the ids that tie each value cell to its source cell.
   *  A host passes one per fence so two identical fences still get
   *  distinct ids; without it the source's hash is the prefix, which
   *  keeps the renderer pure and deterministic. */
  idPrefix?: string;
}

/** A fence's source and values as the two-column grid of a note. The grid
 *  is a real `<table>`: a row is a `<tr>`, the source and the value are
 *  `<td>`s, and each value cell is named by its source cell through
 *  `aria-labelledby`, so assistive technology keeps the pair together. */
export function renderBlock({
  source,
  entry,
  doc,
  highlight,
  message = null,
  idPrefix,
}: RenderOptions): HTMLElement {
  const block = doc.createElement("div");
  block.className = "epher-block";
  if (message) block.append(messageRow(doc, message));

  const grid = doc.createElement("table");
  grid.className = "epher-grid";
  const caption = doc.createElement("caption");
  caption.className = "epher-caption";
  caption.textContent = "epher fence source and values";
  grid.append(caption);
  block.append(grid);

  const prefix = idPrefix ?? `epher-${hashText(source)}`;
  const lines = source.split(/\r?\n/);
  const valuesByLine = groupByLine(entry?.values ?? [], lines.length);
  const diagnosticsByLine = groupByLine(entry?.diagnostics ?? [], lines.length);
  const graphsByLine = groupByLine(entry?.graphs ?? [], lines.length);

  for (const [index, line] of lines.entries()) {
    const row = doc.createElement("tr");
    row.className = "epher-row";

    const sourceCell = doc.createElement("td");
    sourceCell.className = "epher-source";
    sourceCell.id = `${prefix}-source-${index}`;
    appendHighlighted(doc, sourceCell, highlight(line));
    row.append(sourceCell);

    const valueCell = doc.createElement("td");
    valueCell.className = "epher-value";
    valueCell.setAttribute("aria-labelledby", sourceCell.id);
    const labels = valuesByLine.get(index)?.map((value) => value.label);
    if (labels && labels.length > 0) {
      fillValueCell(doc, valueCell, labels.join("; "));
    }
    row.append(valueCell);

    grid.append(row);

    for (const diagnostic of diagnosticsByLine.get(index) ?? []) {
      grid.append(diagnosticRow(doc, diagnostic));
    }
    for (const graph of graphsByLine.get(index) ?? []) {
      grid.append(graphRow(doc, graph));
    }
  }

  return block;
}

/** Put one line's highlighted markup in its cell without handing the
 *  string to an HTML sink on the live document. The highlighter's output
 *  is parsed in an inert document and only its nodes are imported, the
 *  same way a graph's SVG is; a script element in the string is dropped
 *  first, so nothing in the markup can run. */
function appendHighlighted(doc: Document, cell: HTMLElement, html: string): void {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  for (const script of Array.from(parsed.querySelectorAll("script"))) script.remove();
  const fragment = doc.createDocumentFragment();
  for (const node of Array.from(parsed.body.childNodes)) {
    fragment.append(doc.importNode(node, true));
  }
  cell.append(fragment);
}

/** The longest value label shown whole; a longer one is truncated behind
 *  an expand button, because the two-column grid stays aligned. */
const MAX_LABEL = 80;

/** Put one line's joined value label in its cell. A label longer than
 *  the limit is cut behind an expand button, because the two-column grid
 *  stays aligned. The cell is named by its source cell, so the value is
 *  always announced with the statement it belongs to. */
function fillValueCell(doc: Document, cell: HTMLElement, label: string): void {
  if (label.length <= MAX_LABEL) {
    cell.textContent = label;
    return;
  }

  const truncated = `${label.slice(0, MAX_LABEL)}...`;
  const text = doc.createElement("span");
  text.className = "epher-value-text";
  text.textContent = truncated;

  const button = doc.createElement("button");
  button.type = "button";
  button.className = "epher-expand";
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-label", "Show full value");
  button.textContent = "more";
  button.addEventListener("click", () => {
    const expanded = button.getAttribute("aria-expanded") === "true";
    button.setAttribute("aria-expanded", expanded ? "false" : "true");
    button.setAttribute("aria-label", expanded ? "Show full value" : "Collapse value");
    button.textContent = expanded ? "more" : "less";
    text.textContent = expanded ? truncated : label;
  });

  // Live Preview wraps the grid in Obsidian's code block widget, which
  // focuses the block on mousedown. Stop the press and the click at the
  // control, so expanding a value cannot also enter editing. The toggle
  // above is on this button, so stopPropagation does not suppress it;
  // the adapter's mousedown skip stays as a second guard.
  button.addEventListener("mousedown", (event) => event.stopPropagation());
  button.addEventListener("click", (event) => event.stopPropagation());

  cell.append(text, button);
}

/** The line above the grid, for a capped note or a trap. */
function messageRow(doc: Document, message: BlockMessage): HTMLElement {
  const row = doc.createElement("div");
  const severity =
    message.severity === "error" ? "epher-severity-error" : "epher-severity-information";
  row.className = `epher-block-message ${severity}`;
  row.textContent = message.text;
  return row;
}

/** One graph statement's snapshots as a full-width row under its line. */
function graphRow(doc: Document, graph: GraphEntry): HTMLElement {
  const row = doc.createElement("tr");
  row.className = "epher-graph";

  const cell = doc.createElement("td");
  cell.className = "epher-graph-cell";
  cell.colSpan = 2;

  for (const text of graph.svgs) {
    const host = doc.createElement("div");
    host.className = "epher-graph-svg";
    // Parse as XML and import the root, so an SVG the engine emitted is
    // inserted as nodes and never as raw markup on the HTML parser.
    const parsed = new DOMParser().parseFromString(text, "image/svg+xml");
    const root = parsed.documentElement;
    if (parsed.getElementsByTagName("parsererror").length === 0 && root.localName === "svg") {
      const imported = doc.importNode(root, true);
      scopeGraphStyles(imported, text);
      host.append(imported);
      cell.append(host);
    }
  }

  row.append(cell);
  return row;
}

/** One diagnostic as a full-width row under its statement's line. */
function diagnosticRow(doc: Document, diagnostic: DiagnosticEntry): HTMLElement {
  const row = doc.createElement("tr");
  row.className = `epher-diagnostic ${severityClass(diagnostic.severity)}`;

  const message = doc.createElement("td");
  message.className = "epher-message";
  message.colSpan = 2;
  message.textContent = diagnostic.message;

  row.append(message);
  return row;
}

/** Scope one graph's stylesheet to a class unique to that SVG document.
 *  The engine's SVG carries a `<style>` whose rules (`.curve`, `.grid`,
 *  `.axis`, ...) are document-wide once the SVG is inserted, so an
 *  unscoped graph would restyle the vault; prefixing every selector with
 *  the root's own class keeps the rules inside the picture. */
function scopeGraphStyles(root: Element, source: string): void {
  const style = root.querySelector("style");
  if (!style || !style.textContent) return;
  const scope = `epher-svg-${hashText(source)}`;
  root.classList.add(scope);
  style.textContent = scopeCss(style.textContent, scope);
}

/** A stable short hash of an SVG document. Identical documents share a
 *  scope (and identical rules), different ones get different scopes, and
 *  the same block renders the same markup every time. */
function hashText(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36);
}

/**
 * Prefix every selector in a stylesheet with `.<scope>`, so the rules
 * reach only the descendants of the element carrying that class.
 * Selector lists are scoped one by one; `@media` and `@supports` keep
 * their prelude and have their inner rules scoped; other at-rules
 * (`@keyframes`, `@font-face`) pass through untouched, because their
 * inner blocks are positions or descriptors, not selectors.
 */
export function scopeCss(css: string, scope: string): string {
  const prefix = `.${scope}`;
  const rules: string[] = [];
  let index = 0;

  while (index < css.length) {
    const open = nextBrace(css, index);
    if (open === -1) break;
    const close = matchingBrace(css, open);
    if (close === -1) break;
    const prelude = css.slice(index, open).trim();
    const body = css.slice(open + 1, close);

    if (prelude.startsWith("@")) {
      rules.push(
        /^@(media|supports)\b/i.test(prelude)
          ? `${prelude} {${scopeCss(body, scope)}}`
          : `${prelude} {${body}}`,
      );
    } else {
      const selectors = prelude
        .split(",")
        .map((selector) => `${prefix} ${selector.trim()}`)
        .join(", ");
      rules.push(`${selectors} {${body}}`);
    }
    index = close + 1;
  }

  return rules.join(" ");
}

/** The next `{` in the stylesheet, skipping comments and quoted text. */
function nextBrace(css: string, from: number): number {
  let index = from;
  while (index < css.length) {
    const character = css[index]!;
    if (character === "/" && css[index + 1] === "*") {
      const end = css.indexOf("*/", index + 2);
      if (end === -1) return -1;
      index = end + 2;
    } else if (character === '"' || character === "'") {
      index = skipString(css, index);
    } else if (character === "{") {
      return index;
    } else {
      index += 1;
    }
  }
  return -1;
}

/** The `}` matching the `{` at `open`, skipping comments, strings and
 *  nested blocks. */
function matchingBrace(css: string, open: number): number {
  let depth = 0;
  let index = open;
  while (index < css.length) {
    const character = css[index]!;
    if (character === "/" && css[index + 1] === "*") {
      const end = css.indexOf("*/", index + 2);
      if (end === -1) return -1;
      index = end + 2;
    } else if (character === '"' || character === "'") {
      index = skipString(css, index);
    } else {
      if (character === "{") depth += 1;
      else if (character === "}") {
        depth -= 1;
        if (depth === 0) return index;
      }
      index += 1;
    }
  }
  return -1;
}

/** The index just past the string starting at `start`. */
function skipString(css: string, start: number): number {
  const quote = css[start];
  let index = start + 1;
  while (index < css.length) {
    if (css[index] === "\\") index += 2;
    else if (css[index] === quote) return index + 1;
    else index += 1;
  }
  return index;
}

/** The protocol's severity numbers as classes: 1 error, 2 warning,
 *  3 information, 4 hint. An unknown number counts as an error, like the
 *  engine's own default. */
function severityClass(severity: number): string {
  switch (severity) {
    case 2:
      return "epher-severity-warning";
    case 3:
      return "epher-severity-information";
    case 4:
      return "epher-severity-hint";
    default:
      return "epher-severity-error";
  }
}

/** The entries of each line, in payload order. A line outside the source
 *  is clamped to the nearest one, so a malformed entry still renders. */
function groupByLine<T extends { line: number }>(
  entries: readonly T[],
  lineCount: number,
): Map<number, T[]> {
  const byLine = new Map<number, T[]>();
  for (const entry of entries) {
    const line = Math.min(Math.max(0, entry.line), lineCount - 1);
    const bucket = byLine.get(line);
    if (bucket) bucket.push(entry);
    else byLine.set(line, [entry]);
  }
  return byLine;
}
