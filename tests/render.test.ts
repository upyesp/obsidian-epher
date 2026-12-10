import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import Prism from "prismjs";
import grammar from "../vendor/epher.prism.js";
import { renderBlock, scopeCss, type FenceEntry } from "../src/render";
import { fixtureNames, fixturePayload } from "./fixtures";

const ROOT = process.cwd();

function payload(name: string): { fences: FenceEntry[] } {
  return fixturePayload<{ fences: FenceEntry[] }>(name);
}

const highlight = (code: string): string =>
  Prism.highlight(code, grammar as Prism.Grammar, "epher");

function renderFixture(name: string, index = 0): HTMLElement {
  const entry = payload(name).fences[index];
  if (!entry) throw new Error(`${name} has no fence ${index}`);
  return renderBlock({ source: entry.content, entry, doc: document, highlight });
}

function emptyEntry(overrides: Partial<FenceEntry> = {}): FenceEntry {
  return {
    content: "",
    startLine: 0,
    values: [],
    diagnostics: [],
    graphs: [],
    ...overrides,
  };
}

/** The source rows, in document order. */
function sourceRows(block: HTMLElement): HTMLElement[] {
  return [...block.querySelectorAll<HTMLElement>(".epher-grid > .epher-row")];
}

function valueText(row: HTMLElement): string {
  return row.querySelector(".epher-value")?.textContent ?? "";
}

describe("renderBlock values", () => {
  it("puts each value on its statement's row", () => {
    const block = renderFixture("values");
    const rows = sourceRows(block);

    expect(rows).toHaveLength(3);
    expect(rows.map((row) => row.querySelector(".epher-source")?.textContent)).toEqual([
      "width = 6 * 7",
      "height = width / 2",
      "width * height",
    ]);
    expect(rows.map(valueText)).toEqual(["= 42", "= 21", "= 882"]);
  });

  it("joins several values on one line with a semicolon", () => {
    const entry = emptyEntry({
      values: [
        { line: 0, character: 3, label: "= 1" },
        { line: 0, character: 7, label: "= 2" },
      ],
    });
    const block = renderBlock({ source: "x = 1; y = 2", entry, doc: document, highlight });

    expect(valueText(sourceRows(block)[0]!)).toBe("= 1; = 2");
  });

  it("renders every fixture with a row per source line and its values in place", () => {
    for (const name of fixtureNames()) {
      const fences = payload(name).fences;
      for (const [index, entry] of fences.entries()) {
        const block = renderBlock({
          source: entry.content,
          entry,
          doc: document,
          highlight,
        });
        const rows = sourceRows(block);
        expect(rows, `${name} fence ${index} rows`).toHaveLength(
          entry.content.split(/\r?\n/).length,
        );

        for (const [line, row] of rows.entries()) {
          const expected = entry.values
            .filter((value) => value.line === line)
            .map((value) => value.label)
            .join("; ");
          expect(valueText(row), `${name} fence ${index} line ${line}`).toBe(expected);
        }
        expect(block.querySelectorAll(".epher-diagnostic"), `${name} diagnostics`).toHaveLength(
          entry.diagnostics.length,
        );
        for (const diagnostic of entry.diagnostics) {
          expect(block.textContent, `${name} diagnostic text`).toContain(diagnostic.message);
        }
        expect(block.querySelectorAll(".epher-graph"), `${name} graphs`).toHaveLength(
          entry.graphs.length,
        );
        expect(block.querySelectorAll(".epher-graph svg"), `${name} graph svgs`).toHaveLength(
          entry.graphs.reduce((count, graph) => count + graph.svgs.length, 0),
        );
      }
    }
  });
});

describe("renderBlock diagnostics", () => {
  it("renders a diagnostic row after its line with the message and severity", () => {
    const block = renderFixture("error-mid-note", 1);
    const rows = sourceRows(block);
    const diagnostic = block.querySelector<HTMLElement>(".epher-diagnostic");

    expect(rows).toHaveLength(1);
    expect(diagnostic).not.toBeNull();
    expect(diagnostic!.tagName).toBe("TR");
    expect(diagnostic!.textContent).toContain("division by zero");
    expect(diagnostic!.classList.contains("epher-severity-error")).toBe(true);
    expect(diagnostic!.querySelector("td")?.tagName).toBe("TD");
    expect(diagnostic!.querySelector("td")?.getAttribute("colspan")).toBe("2");
    expect(diagnostic!.querySelector("td")?.textContent).toContain("division by zero");
    expect(rows[0]!.nextElementSibling).toBe(diagnostic);
  });

  it("maps each severity number to a severity class", () => {
    const severities = [1, 2, 3, 4];
    const entry = emptyEntry({
      diagnostics: severities.map((severity, index) => ({
        line: 0,
        character: 0,
        endLine: 0,
        endCharacter: 1,
        severity,
        message: `message ${severity}`,
      })),
    });
    const block = renderBlock({ source: "1 / 0", entry, doc: document, highlight });
    const classes = [...block.querySelectorAll(".epher-diagnostic")].map((row) =>
      [...row.classList].find((name) => name.startsWith("epher-severity-")),
    );

    expect(classes).toEqual([
      "epher-severity-error",
      "epher-severity-warning",
      "epher-severity-information",
      "epher-severity-hint",
    ]);
  });
});

describe("renderBlock escaping and highlighting", () => {
  it("never emits the raw source as HTML", () => {
    const source = "<script>alert(\"x\")</script>";
    const block = renderBlock({
      source,
      entry: emptyEntry(),
      doc: document,
      highlight,
    });

    expect(block.querySelector("script")).toBeNull();
    expect(block.querySelector(".epher-source")?.textContent).toBe(source);
  });

  it("renders value labels and diagnostic messages as text, not HTML", () => {
    const entry = emptyEntry({
      values: [{ line: 0, character: 1, label: "<b>bold</b>" }],
      diagnostics: [
        {
          line: 0,
          character: 0,
          endLine: 0,
          endCharacter: 1,
          severity: 1,
          message: "<img src=x onerror=alert(1)>",
        },
      ],
    });
    const block = renderBlock({ source: "x", entry, doc: document, highlight });

    expect(block.querySelector("b")).toBeNull();
    expect(block.querySelector("img")).toBeNull();
    expect(valueText(sourceRows(block)[0]!)).toBe("<b>bold</b>");
    expect(block.querySelector(".epher-diagnostic")?.textContent).toBe(
      "<img src=x onerror=alert(1)>",
    );
  });

  it("uses the shared Prism grammar's token classes", () => {
    const block = renderFixture("values");
    const firstSource = sourceRows(block)[0]!.querySelector(".epher-source")!;

    expect([...firstSource.querySelectorAll(".token.number")].map((token) => token.textContent)).toEqual([
      "6",
      "7",
    ]);
    expect([...firstSource.querySelectorAll(".token.operator")].map((token) => token.textContent)).toEqual([
      "=",
      "*",
    ]);
  });

  it("highlights comments with the grammar", () => {
    const block = renderBlock({
      source: "x = 1 # a note",
      entry: emptyEntry(),
      doc: document,
      highlight,
    });

    expect(block.querySelector(".token.comment")?.textContent).toBe("# a note");
  });
});

describe("renderBlock purity", () => {
  it("imports nothing from Obsidian", () => {
    const source = readFileSync(join(ROOT, "src", "render.ts"), "utf8");

    expect(source).not.toMatch(/from\s+["']obsidian["']/);
    expect(source).not.toMatch(/require\(\s*["']obsidian["']\s*\)/);
  });
});

describe("renderBlock accessibility", () => {
  it("builds a real table with a row per statement", () => {
    const block = renderFixture("values");
    expect(block.classList.contains("epher-block")).toBe(true);

    const grid = block.querySelector(".epher-grid")!;
    expect(grid.tagName).toBe("TABLE");
    expect(grid.getAttribute("role")).toBeNull();

    const caption = grid.querySelector("caption");
    expect(caption).not.toBeNull();
    expect(caption!.classList.contains("epher-caption")).toBe(true);
    expect(caption!.textContent).not.toBe("");

    for (const row of sourceRows(block)) {
      expect(row.tagName).toBe("TR");
      expect(row.getAttribute("role")).toBeNull();
      const cells = row.querySelectorAll("td");
      expect([...cells].map((cell) => cell.classList[0])).toEqual(["epher-source", "epher-value"]);
    }
  });

  it("associates each value cell with its source cell by id", () => {
    const block = renderFixture("values");
    const rows = sourceRows(block);

    for (const row of rows) {
      const sourceCell = row.querySelector<HTMLElement>(".epher-source")!;
      const valueCell = row.querySelector<HTMLElement>(".epher-value")!;
      const labelledBy = valueCell.getAttribute("aria-labelledby");

      expect(sourceCell.id).not.toBe("");
      expect(labelledBy).toBe(sourceCell.id);
      expect(valueCell.getAttribute("aria-label")).toBeNull();
      expect(block.querySelector(`#${labelledBy}`)).toBe(sourceCell);
    }

    expect(rows[0]!.querySelector(".epher-value")?.textContent).toBe("= 42");
  });

  it("gives every block the host names its own ids", () => {
    const source = "x = 1";
    const first = renderBlock({
      source,
      entry: emptyEntry(),
      doc: document,
      highlight,
      idPrefix: "fence-a",
    });
    const second = renderBlock({
      source,
      entry: emptyEntry(),
      doc: document,
      highlight,
      idPrefix: "fence-b",
    });

    expect(first.querySelector(".epher-value")?.getAttribute("aria-labelledby")).toBe(
      "fence-a-source-0",
    );
    expect(second.querySelector(".epher-value")?.getAttribute("aria-labelledby")).toBe(
      "fence-b-source-0",
    );
  });
});

describe("renderBlock graphs", () => {
  it("renders a graph row after the statement that produced it", () => {
    const block = renderFixture("one-graph");
    const rows = sourceRows(block);
    const graph = block.querySelector<HTMLElement>(".epher-graph");

    expect(rows).toHaveLength(1);
    expect(graph).not.toBeNull();
    expect(graph!.tagName).toBe("TR");
    expect(graph!.querySelector(".epher-graph-cell")?.tagName).toBe("TD");
    expect(graph!.querySelector("td")?.getAttribute("colspan")).toBe("2");
    expect(rows[0]!.nextElementSibling).toBe(graph);
    expect(graph!.querySelectorAll("svg")).toHaveLength(1);
    expect(graph!.querySelector("svg")!.getAttribute("role")).toBe("img");
    expect(graph!.querySelector("svg")!.getAttribute("aria-label")).toBe(
      "Graph of y = sin(x) from 0 to 3",
    );
    expect(graph!.querySelector("svg title")?.textContent).toBe(
      "Graph of y = sin(x) from 0 to 3",
    );
  });

  it("stacks each graph statement's snapshot under its own line", () => {
    const block = renderFixture("two-graphs");
    const rows = sourceRows(block);
    const graphs = [...block.querySelectorAll<HTMLElement>(".epher-graph")];

    expect(rows).toHaveLength(2);
    expect(graphs).toHaveLength(2);
    expect(rows[0]!.nextElementSibling).toBe(graphs[0]);
    expect(rows[1]!.nextElementSibling).toBe(graphs[1]);
    expect(graphs[0]!.querySelectorAll("svg")).toHaveLength(1);
    expect(graphs[1]!.querySelectorAll("svg")).toHaveLength(1);
    expect(graphs[0]!.querySelector("svg")!.getAttribute("aria-label")).toBe(
      "Graph of y = sin(x) from 0 to 3",
    );
    expect(graphs[1]!.querySelector("svg")!.getAttribute("aria-label")).toBe(
      "Graph of y = sin(x) from 0 to 3, y = cos(x) from 0 to 3",
    );
  });

  it("stacks two graphs anchored on the same line", () => {
    const entry = emptyEntry({
      graphs: [
        { line: 0, svgs: [svg("first")] },
        { line: 0, svgs: [svg("second")] },
      ],
    });
    const block = renderBlock({ source: "graph sin(x)", entry, doc: document, highlight });
    const graphs = [...block.querySelectorAll<HTMLElement>(".epher-graph")];

    expect(graphs).toHaveLength(2);
    expect(sourceRows(block)[0]!.nextElementSibling).toBe(graphs[0]);
    expect(graphs[0]!.nextElementSibling).toBe(graphs[1]);
    expect(graphs.map((graph) => graph.querySelector("svg title")?.textContent)).toEqual([
      "first",
      "second",
    ]);
  });
});

/** A minimal well-formed SVG document, as the engine emits one. */
function svg(title: string): string {
  return `<svg viewBox="0 0 10 10" role="img" aria-label="${title}" xmlns="http://www.w3.org/2000/svg"><title>${title}</title></svg>`;
}

describe("renderBlock long values", () => {
  const label = `= ${'1234567890'.repeat(10)}`;

  function longValue(labelText: string): HTMLElement {
    const entry = emptyEntry({ values: [{ line: 0, character: 1, label: labelText }] });
    return renderBlock({ source: "x", entry, doc: document, highlight });
  }

  it("truncates a label longer than 80 characters behind an expand button", () => {
    const cell = longValue(label).querySelector<HTMLElement>(".epher-value")!;
    const button = cell.querySelector<HTMLButtonElement>("button.epher-expand");
    const text = cell.querySelector(".epher-value-text");

    expect(label.length).toBeGreaterThan(80);
    expect(button).not.toBeNull();
    expect(button!.getAttribute("aria-expanded")).toBe("false");
    expect(text).not.toBeNull();
    expect(text!.textContent).not.toBe(label);
    expect(text!.textContent!.length).toBeLessThan(label.length);
    expect(text!.textContent!.startsWith(label.slice(0, 80))).toBe(true);
  });

  it("shows the full label on click and collapses it again", () => {
    const cell = longValue(label).querySelector<HTMLElement>(".epher-value")!;
    const button = cell.querySelector<HTMLButtonElement>("button.epher-expand")!;
    const text = cell.querySelector(".epher-value-text")!;

    button.click();
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(text.textContent).toBe(label);

    button.click();
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(text.textContent).not.toBe(label);
    expect(text.textContent!.startsWith(label.slice(0, 80))).toBe(true);
  });

  it("keeps the expand control's mouse events away from its ancestors", () => {
    const block = longValue(label);
    const host = document.createElement("div");
    host.append(block);
    const button = block.querySelector<HTMLButtonElement>("button.epher-expand")!;
    const text = block.querySelector(".epher-value-text")!;
    const seen: string[] = [];
    for (const type of ["mousedown", "click"]) {
      host.addEventListener(type, () => seen.push(type));
      block.addEventListener(type, () => seen.push(`block-${type}`));
    }

    button.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    button.click();

    expect(seen).toEqual([]);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(text.textContent).toBe(label);
  });

  it("leaves a label of exactly 80 characters whole", () => {
    const exact = `= ${'1'.repeat(78)}`;
    const cell = longValue(exact).querySelector<HTMLElement>(".epher-value")!;

    expect(exact).toHaveLength(80);
    expect(cell.textContent).toBe(exact);
    expect(cell.querySelector("button.epher-expand")).toBeNull();
  });
});

describe("renderBlock without an entry", () => {
  it("renders source rows only when the entry is null", () => {
    const block = renderBlock({
      source: "x = 1\ny = 2",
      entry: null,
      doc: document,
      highlight,
    });

    expect(sourceRows(block)).toHaveLength(2);
    expect(block.querySelectorAll(".epher-value").length).toBe(2);
    for (const cell of block.querySelectorAll(".epher-value")) expect(cell.textContent).toBe("");
    expect(block.querySelector(".epher-diagnostic")).toBeNull();
    expect(block.querySelector(".epher-graph")).toBeNull();
  });

  it("renders an empty source as source rows only", () => {
    const block = renderBlock({ source: "", entry: null, doc: document, highlight });

    expect(sourceRows(block)).toHaveLength(1);
    expect(block.querySelector(".epher-value")?.textContent).toBe("");
    expect(block.querySelector(".epher-diagnostic")).toBeNull();
    expect(block.querySelector(".epher-graph")).toBeNull();
    expect(block.textContent).toBe("epher fence source and values");
  });
});

describe("renderBlock on two identical fences", () => {
  it("renders each fence independently", () => {
    const fences = payload("identical-fences").fences;
    expect(fences).toHaveLength(2);
    expect(fences[0]!.startLine).not.toBe(fences[1]!.startLine);

    const blocks = fences.map((entry) =>
      renderBlock({ source: entry.content, entry, doc: document, highlight }),
    );
    for (const block of blocks) {
      expect(sourceRows(block)).toHaveLength(1);
      expect(valueText(sourceRows(block)[0]!)).toBe("= 1");
    }
    expect(blocks[0]).not.toBe(blocks[1]);
    expect(blocks[0]!.outerHTML).toBe(blocks[1]!.outerHTML);
  });
});

describe("renderBlock messages", () => {
  it("puts a message line before the grid and keeps the source", () => {
    const text = "This note is over the 200-statement cap, so its epher fences show their source only.";
    const block = renderBlock({
      source: "x = 1",
      entry: null,
      doc: document,
      highlight,
      message: { text, severity: "notice" },
    });
    const message = block.querySelector(".epher-block-message");

    expect(message).not.toBeNull();
    expect(message!.textContent).toBe(text);
    expect(message!.classList.contains("epher-severity-information")).toBe(true);
    expect(message!.nextElementSibling).toBe(block.querySelector(".epher-grid"));
    expect(block.textContent).toContain("x = 1");
  });

  it("marks a trap's line as an error", () => {
    const block = renderBlock({
      source: "f(1)",
      entry: null,
      doc: document,
      highlight,
      message: { text: "Evaluation failed; it retries when you edit the note", severity: "error" },
    });
    const message = block.querySelector(".epher-block-message");

    expect(message!.classList.contains("epher-severity-error")).toBe(true);
  });

  it("renders no message row when none is given", () => {
    const block = renderBlock({ source: "x = 1", entry: null, doc: document, highlight });

    expect(block.querySelector(".epher-block-message")).toBeNull();
  });
});

describe("scopeCss", () => {
  it("prefixes every selector in a rule and in a selector list", () => {
    const scoped = scopeCss(".curve { fill: none; } .grid, .axis { stroke: #fff; }", "epher-svg-1");

    expect(scoped).toBe(
      ".epher-svg-1 .curve { fill: none; } .epher-svg-1 .grid, .epher-svg-1 .axis { stroke: #fff; }",
    );
  });

  it("scopes the rules inside an @media block", () => {
    const scoped = scopeCss("@media (min-width: 1px) { .curve { fill: none; } }", "epher-svg-2");

    expect(scoped).toBe("@media (min-width: 1px) {.epher-svg-2 .curve { fill: none; }}");
  });

  it("leaves a keyframes block alone", () => {
    const css = "@keyframes fade { from { opacity: 0; } to { opacity: 1; } }";
    expect(scopeCss(css, "epher-svg-3")).toBe(css);
  });
});

describe("renderBlock graph style scoping", () => {
  const selectors = /(^|[},]\s*)\.(curve|grid|axis|label|tick|poi|poi-label|trace|fill)\b/;

  it("scopes each SVG's rules to a class on its root", () => {
    const svgRoot = renderFixture("one-graph").querySelector(".epher-graph svg")!;
    const scope = [...svgRoot.classList].find((name) => name.startsWith("epher-svg-"));

    expect(scope).toBeDefined();
    const style = svgRoot.querySelector("style");

    expect(style).not.toBeNull();
    expect(style!.textContent).toContain(`.${scope} .curve`);
    expect(style!.textContent).not.toMatch(selectors);
  });

  it("gives two different SVGs their own scope", () => {
    const svgs = renderFixture("two-graphs").querySelectorAll(".epher-graph svg");
    const first = svgs[0]!;
    const second = svgs[1]!;
    const scopeOf = (root: Element): string | undefined =>
      [...root.classList].find((name) => name.startsWith("epher-svg-"));

    expect(scopeOf(first)).toBeDefined();
    expect(scopeOf(second)).toBeDefined();
    expect(scopeOf(first)).not.toBe(scopeOf(second));
  });
});
