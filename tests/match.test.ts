import { describe, expect, it } from "vitest";
import { matchFence, matchFenceByLine, matchPaneEntries } from "../src/match";

interface Entry {
  content: string;
  label: string;
}

function entry(content: string, label = content): Entry {
  return { content, label };
}

describe("matchFence", () => {
  it("matches a fence by its exact content", () => {
    const entries = [entry("x = 1"), entry("y = 2")];
    const match = matchFence(entries, "y = 2");

    expect(match?.index).toBe(1);
    expect(match?.entry.label).toBe("y = 2");
  });

  it("returns null when no entry holds the content", () => {
    expect(matchFence([entry("x = 1")], "y = 2")).toBeNull();
    expect(matchFence([], "x = 1")).toBeNull();
  });

  it("matches identical fences to distinct entries in order", () => {
    const entries = [entry("x = 1", "first"), entry("x = 1", "second")];

    const first = matchFence(entries, "x = 1");
    expect(first?.index).toBe(0);
    expect(first?.entry.label).toBe("first");

    const second = matchFence(entries, "x = 1", new Set([first!.index]));
    expect(second?.index).toBe(1);
    expect(second?.entry.label).toBe("second");
  });

  it("skips an entry the caller already used", () => {
    const entries = [entry("x = 1"), entry("x = 1")];

    const match = matchFence(entries, "x = 1", new Set([0]));
    expect(match?.index).toBe(1);
  });

  it("falls back to trimming the trailing whitespace Obsidian drops", () => {
    const entries = [entry("x = 1\ny = 2")];

    for (const source of ["x = 1\ny = 2  ", "x = 1\ny = 2\n", "x = 1\ny = 2 \n "]) {
      expect(matchFence(entries, source)?.index).toBe(0);
    }
  });

  it("prefers an exact match over a trimmed one anywhere in the payload", () => {
    const entries = [entry("x = 1 "), entry("x = 1")];

    expect(matchFence(entries, "x = 1")?.index).toBe(1);
  });

  it("normalizes CRLF on either side", () => {
    const crlf = [entry("x = 1\r\ny = 2")];
    const lf = [entry("x = 1\ny = 2")];

    expect(matchFence(crlf, "x = 1\ny = 2")?.index).toBe(0);
    expect(matchFence(lf, "x = 1\r\ny = 2")?.index).toBe(0);
  });

  it("keeps indentation beyond a fence's own significant", () => {
    expect(matchFence([entry("    x = 1")], "x = 1")).toBeNull();
  });
});

describe("matchFence indentation", () => {
  it("matches a fence Obsidian de-indented by the opening fence's indent", () => {
    const entries = [entry("   x = 1\n   y = x + 1")];

    expect(matchFence(entries, "x = 1\ny = x + 1")?.index).toBe(0);
  });

  it("keeps indentation beyond the fence's own", () => {
    const entries = [entry("      inner = 1")];

    expect(matchFence(entries, "   inner = 1")?.index).toBe(0);
    expect(matchFence(entries, "inner = 1")).toBeNull();
  });

  it("still prefers an exact match", () => {
    const entries = [entry("   x = 1"), entry("x = 1")];

    expect(matchFence(entries, "x = 1")?.index).toBe(1);
  });
});

interface Located extends Entry {
  startLine: number;
}

function located(content: string, startLine: number, label = content): Located {
  return { content, startLine, label };
}

describe("matchFenceByLine", () => {
  it("picks the identical fence whose content starts on its own line", () => {
    const entries = [located("x = 1", 4, "first"), located("x = 1", 10, "second")];

    expect(matchFenceByLine(entries, 4, "x = 1")?.entry.label).toBe("first");
    expect(matchFenceByLine(entries, 10, "x = 1")?.entry.label).toBe("second");
  });

  it("does not depend on registration order", () => {
    const entries = [located("x = 1", 4, "first"), located("x = 1", 10, "second")];

    // A re-rendered section may register after its sibling; matching the
    // later fence first must still leave the earlier one its own entry.
    expect(matchFenceByLine(entries, 10, "x = 1")?.index).toBe(1);
    expect(matchFenceByLine(entries, 4, "x = 1")?.index).toBe(0);
  });

  it("skips an entry the caller already used", () => {
    const entries = [located("x = 1", 4), located("x = 1", 10)];

    expect(matchFenceByLine(entries, 4, "x = 1", new Set([0]))).toBeNull();
    expect(matchFenceByLine(entries, 10, "x = 1", new Set([0]))?.index).toBe(1);
  });

  it("returns null when no entry starts on that line", () => {
    expect(matchFenceByLine([located("x = 1", 4)], 5, "x = 1")).toBeNull();
    expect(matchFenceByLine([], 4, "x = 1")).toBeNull();
  });
});

describe("matchFenceByLine with the rendered source", () => {
  it("refuses a line match whose content differs", () => {
    const entries = [located("x = 1", 4, "first"), located("y = 2", 10, "second")];

    expect(matchFenceByLine(entries, 4, "y = 2")).toBeNull();
  });

  it("accepts a line match whose content agrees", () => {
    const entries = [located("x = 1", 4, "first"), located("y = 2", 10, "second")];

    expect(matchFenceByLine(entries, 4, "x = 1")?.entry.label).toBe("first");
    expect(matchFenceByLine(entries, 10, "y = 2")?.entry.label).toBe("second");
  });

  it("accepts the normalisation forms the content matcher accepts", () => {
    const entries = [located("x = 1\r\ny = 2  ", 4)];

    for (const source of ["x = 1\ny = 2", "x = 1\ny = 2\n", "x = 1\r\ny = 2"]) {
      expect(matchFenceByLine(entries, 4, source)?.index).toBe(0);
    }
  });

  it("accepts a fence Obsidian de-indented by its opening fence's indent", () => {
    const entries = [located("   x = 1\n   y = x + 1", 4)];

    expect(matchFenceByLine(entries, 4, "x = 1\ny = x + 1")?.index).toBe(0);
  });

  it("keeps identical fences at different lines on their own entries", () => {
    const entries = [located("x = 1", 4, "first"), located("x = 1", 10, "second")];

    expect(matchFenceByLine(entries, 10, "x = 1")?.entry.label).toBe("second");
    expect(matchFenceByLine(entries, 4, "x = 1")?.entry.label).toBe("first");
  });

  it("skips an entry the caller already used", () => {
    const entries = [located("x = 1", 4), located("x = 1", 10)];

    expect(matchFenceByLine(entries, 4, "x = 1", new Set([0]))).toBeNull();
    expect(matchFenceByLine(entries, 10, "x = 1", new Set([0]))?.index).toBe(1);
  });

  it("leaves a mismatched line to the content matcher", () => {
    // A section range can cover several blocks, so its line start can
    // point at another fence's entry; the refusal must let `matchFence`
    // pair the rendered source with the entry that analyzed it.
    const entries = [located("x = 1", 4, "first"), located("y = 2", 18, "second")];

    expect(matchFenceByLine(entries, 4, "y = 2")).toBeNull();
    expect(matchFence(entries, "y = 2")?.entry.label).toBe("second");
  });
});

interface Rendered {
  pane: string;
  sectionStart: number | null;
  source: string;
  matchable?: boolean;
}

function fence(
  pane: string,
  sectionStart: number | null,
  source: string,
  matchable?: boolean,
): Rendered {
  return { pane, sectionStart, source, ...(matchable === undefined ? {} : { matchable }) };
}

describe("matchPaneEntries", () => {
  it("gives each pane its own used-entry set", () => {
    // The same note open in two panes renders every fence twice. Both
    // panes must consume the payload from the start, or the second pane
    // renders source-only.
    const entries = [located("x = 1", 4, "first"), located("y = 2", 10, "second")];
    const fences = [
      fence("left", 3, "x = 1"),
      fence("left", 9, "y = 2"),
      fence("right", 3, "x = 1"),
      fence("right", 9, "y = 2"),
    ];

    expect(matchPaneEntries(fences, entries).map((match) => match?.entry.label)).toEqual([
      "first",
      "second",
      "first",
      "second",
    ]);
  });

  it("gives each pane its own used set when the content matcher is used", () => {
    const entries = [located("x = 1", 4, "first"), located("x = 1", 10, "second")];
    const fences = [
      fence("left", null, "x = 1"),
      fence("left", null, "x = 1"),
      fence("right", null, "x = 1"),
      fence("right", null, "x = 1"),
    ];

    expect(matchPaneEntries(fences, entries).map((match) => match?.entry.label)).toEqual([
      "first",
      "second",
      "first",
      "second",
    ]);
  });

  it("falls back to the content matcher when the line match disagrees", () => {
    const entries = [located("x = 1", 4, "first"), located("y = 2", 18, "second")];

    expect(matchPaneEntries([fence("left", 3, "y = 2")], entries)[0]?.entry.label).toBe(
      "second",
    );
  });

  it("returns null for a fence with no entry left in its pane", () => {
    const entries = [located("x = 1", 4)];
    const fences = [fence("left", 3, "x = 1"), fence("left", 3, "x = 1")];

    expect(matchPaneEntries(fences, entries).map((match) => match?.index ?? null)).toEqual([0, null]);
  });

  it("skips a non-matchable callout fence without consuming its entry", () => {
    // The engine projects only top-level fences, so a callout or any
    // other blockquote fence has no payload entry even when its source
    // is identical to a top-level fence's. It must not take that entry.
    const entries = [located("x = 1", 4, "top-level")];
    const fences = [fence("left", null, "x = 1", false), fence("left", 3, "x = 1")];

    expect(matchPaneEntries(fences, entries).map((match) => match?.entry.label ?? null)).toEqual([
      null,
      "top-level",
    ]);
  });
});
