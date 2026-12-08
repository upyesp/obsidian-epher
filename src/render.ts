// The pure renderer (ADR-0100): a fence's source and its analysis entry
// in, a DOM subtree out. It imports nothing from Obsidian, so the
// rendering contract is tested in jsdom against the engine's own fixture
// payloads, and the post processor on top of it stays a thin adapter.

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
  values: ValueEntry[];
  diagnostics: DiagnosticEntry[];
  graphs: GraphEntry[];
}

/** What the renderer needs from its host. `doc` makes the result belong
 *  to the Obsidian document; `highlight` is the shared Prism grammar,
 *  passed in so the renderer never imports Prism or Obsidian itself. */
export interface RenderOptions {
  source: string;
  entry: FenceEntry | null;
  doc: Document;
  highlight: (code: string) => string;
}

/** A fence's source and values as the two-column grid of a note. */
export function renderBlock({ source, entry, doc, highlight }: RenderOptions): HTMLElement {
  const block = doc.createElement("div");
  block.className = "epher-block";

  const grid = doc.createElement("div");
  grid.className = "epher-grid";
  grid.setAttribute("role", "table");
  block.append(grid);

  const lines = source.split(/\r?\n/);
  const valuesByLine = groupByLine(entry?.values ?? [], lines.length);
  const diagnosticsByLine = groupByLine(entry?.diagnostics ?? [], lines.length);
  const graphsByLine = groupByLine(entry?.graphs ?? [], lines.length);

  for (const [index, line] of lines.entries()) {
    const row = doc.createElement("div");
    row.className = "epher-row";
    row.setAttribute("role", "row");

    const sourceCell = doc.createElement("div");
    sourceCell.className = "epher-source";
    sourceCell.setAttribute("role", "cell");
    sourceCell.innerHTML = highlight(line);
    row.append(sourceCell);

    const valueCell = doc.createElement("div");
    valueCell.className = "epher-value";
    valueCell.setAttribute("role", "cell");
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

/** The longest value label shown whole; a longer one is truncated behind
 *  an expand button, because the two-column grid stays aligned. */
const MAX_LABEL = 80;

/** Put one line's joined value label in its cell. The cell's accessible
 *  name is always the full label, even while the visible text is cut. */
function fillValueCell(doc: Document, cell: HTMLElement, label: string): void {
  cell.setAttribute("aria-label", label);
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

  cell.append(text, button);
}

/** One graph statement's snapshots as a full-width row under its line. */
function graphRow(doc: Document, graph: GraphEntry): HTMLElement {
  const row = doc.createElement("div");
  row.className = "epher-graph";
  row.setAttribute("role", "row");

  const cell = doc.createElement("div");
  cell.className = "epher-graph-cell";
  cell.setAttribute("role", "cell");
  cell.setAttribute("aria-colspan", "2");

  for (const text of graph.svgs) {
    const host = doc.createElement("div");
    host.className = "epher-graph-svg";
    // Parse as XML and import the root, so an SVG the engine emitted is
    // inserted as nodes and never as raw markup on the HTML parser.
    const parsed = new DOMParser().parseFromString(text, "image/svg+xml");
    const root = parsed.documentElement;
    if (parsed.getElementsByTagName("parsererror").length === 0 && root.localName === "svg") {
      host.append(doc.importNode(root, true));
      cell.append(host);
    }
  }

  row.append(cell);
  return row;
}

/** One diagnostic as a full-width row under its statement's line. */
function diagnosticRow(doc: Document, diagnostic: DiagnosticEntry): HTMLElement {
  const row = doc.createElement("div");
  row.className = `epher-diagnostic ${severityClass(diagnostic.severity)}`;
  row.setAttribute("role", "row");

  const message = doc.createElement("div");
  message.className = "epher-message";
  message.setAttribute("role", "cell");
  message.setAttribute("aria-colspan", "2");
  message.textContent = diagnostic.message;

  row.append(message);
  return row;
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
