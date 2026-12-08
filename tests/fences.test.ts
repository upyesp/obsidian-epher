import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  MAX_BYTES,
  MAX_STATEMENTS,
  capBreach,
  capMessage,
  countStatements,
  scanFences,
} from "../src/fences";

describe("scanFences fences", () => {
  it("finds one epher fence and projects its content", () => {
    const note = "# Note\n\n```epher\nx = 6 * 7\n```\n\nAfter.\n";
    const scan = scanFences(note);

    expect(scan.fences).toEqual([{ content: "x = 6 * 7", startLine: 3 }]);
    expect(scan.script).toBe("x = 6 * 7");
    expect(scan.bytes).toBe(9);
  });

  it("accepts CRLF line endings and normalizes the content", () => {
    const note = "# Note\r\n\r\n```epher\r\nx = 6 * 7\r\ny = x + 1\r\n```\r\n";
    const scan = scanFences(note);

    expect(scan.fences).toEqual([{ content: "x = 6 * 7\ny = x + 1", startLine: 3 }]);
    expect(scan.script).toBe("x = 6 * 7\ny = x + 1");
    expect(scan.bytes).toBe(19);
  });

  it("accepts a fence indented up to three spaces and keeps the content's own indent", () => {
    const note = "   ```epher\n   x = 1\n     y = x + 1\n   ```\n";
    const scan = scanFences(note);

    expect(scan.fences).toEqual([{ content: "   x = 1\n     y = x + 1", startLine: 1 }]);
  });

  it("accepts a tilde fence", () => {
    const note = "~~~epher\nx = 2 + 2\n~~~\n";
    const scan = scanFences(note);

    expect(scan.fences).toEqual([{ content: "x = 2 + 2", startLine: 1 }]);
  });

  it("runs an unclosed fence to the end of the note", () => {
    const note = "# Title\n```epher\n1 / 0\nstill inside";
    const scan = scanFences(note);

    expect(scan.fences).toEqual([{ content: "1 / 0\nstill inside", startLine: 2 }]);
  });

  it("skips an empty fence, as the projection does", () => {
    const note = "```epher\n```\n\n```epher\nx = 1\n```\n";
    const scan = scanFences(note);

    expect(scan.fences).toEqual([{ content: "x = 1", startLine: 4 }]);
    expect(scan.script).toBe("x = 1");
  });

  it("joins several fences in document order", () => {
    const note = "```epher\nlength = 4\n```\n\ntext\n\n~~~epher\nlength * 2\n~~~\n";
    const scan = scanFences(note);

    expect(scan.fences).toEqual([
      { content: "length = 4", startLine: 1 },
      { content: "length * 2", startLine: 7 },
    ]);
    expect(scan.script).toBe("length = 4\nlength * 2");
  });

  it("matches the info string's first word in any case", () => {
    expect(scanFences("```EPHER\nx = 1\n```\n").fences).toHaveLength(1);
    expect(scanFences("```epher title=note\nx = 1\n```\n").fences).toHaveLength(1);
    expect(scanFences("```notepher\nx = 1\n```\n").fences).toHaveLength(0);
  });

  it("ignores another language's fence, including epher-looking lines inside it", () => {
    const note = "```js\n```epher\nx = 1\n```\n```\n";
    const scan = scanFences(note);

    expect(scan.fences).toHaveLength(0);
    expect(scan.script).toBe("");
    expect(scan.bytes).toBe(0);
    expect(scan.statements).toBe(0);
  });

  it("needs a closing run at least as long as the opening one", () => {
    const note = "````epher\nx = 1\n```\nstill inside\n````\n";
    const scan = scanFences(note);

    expect(scan.fences).toEqual([{ content: "x = 1\n```\nstill inside", startLine: 1 }]);
  });

  it("ignores four spaces of indentation and a backtick inside a backtick info string", () => {
    expect(scanFences("    ```epher\nx = 1\n    ```\n").fences).toHaveLength(0);
    expect(scanFences("```epher`\nx = 1\n```\n").fences).toHaveLength(0);
  });
});


describe("countStatements", () => {
  it("splits on newlines and semicolons", () => {
    expect(countStatements("")).toBe(0);
    expect(countStatements("1")).toBe(1);
    expect(countStatements("1\n2; 3")).toBe(3);
    expect(countStatements("x = 1; y = 2\nx + y")).toBe(3);
  });

  it("ignores blank and separator-only pieces", () => {
    expect(countStatements("1 ;; 2")).toBe(2);
    expect(countStatements("\n\n   \n;\n")).toBe(0);
  });

  it("keeps separators inside a string literal", () => {
    expect(countStatements('print("a; b")')).toBe(1);
    expect(countStatements('"x;y"\n"z"')).toBe(2);
  });

  it("does not count comment-only pieces and does not split inside a block comment", () => {
    expect(countStatements("# a note\n1")).toBe(1);
    expect(countStatements("// a note; still a note")).toBe(0);
    expect(countStatements("/* two\nlines */\n1")).toBe(1);
    expect(countStatements("1 + 1 /* inline\ncomment */ + 1")).toBe(1);
  });

  it("counts a def ... do ... end body as one statement", () => {
    const script = "def f(x) do\n  y = x + 1;\n  y * 2\nend\nf(3)";
    expect(countStatements(script)).toBe(2);
  });

  it("only opens a block after a def and closes it on end", () => {
    expect(countStatements("do_it(1)\n1")).toBe(2);
    expect(countStatements("endgame(2)\n1")).toBe(2);
    expect(countStatements("def f(x) = x + 1\nf(2)")).toBe(2);
  });
});

/** A note holding one epher fence with the given content. */
function fence(content: string): string {
  return `\`\`\`epher\n${content}\n\`\`\`\n`;
}

/** A script of `count` one-line statements. */
function statements(count: number): string {
  return Array.from({ length: count }, (_, index) => String(index + 1)).join("\n");
}

describe("scanFences caps", () => {
  it("allows the statement cap exactly and refuses one more", () => {
    const allowed = scanFences(fence(statements(MAX_STATEMENTS)));
    expect(allowed.statements).toBe(MAX_STATEMENTS);
    expect(capBreach(allowed)).toBeNull();

    const refused = scanFences(fence(statements(MAX_STATEMENTS + 1)));
    expect(refused.statements).toBe(MAX_STATEMENTS + 1);
    expect(capBreach(refused)).toEqual({ statements: true, bytes: false });
  });

  it("allows the byte cap exactly and refuses one more", () => {
    const allowed = scanFences(fence(`# ${"a".repeat(MAX_BYTES - 2)}`));
    expect(allowed.bytes).toBe(MAX_BYTES);
    expect(allowed.statements).toBe(0);
    expect(capBreach(allowed)).toBeNull();

    const refused = scanFences(fence(`# ${"a".repeat(MAX_BYTES - 1)}`));
    expect(refused.bytes).toBe(MAX_BYTES + 1);
    expect(capBreach(refused)).toEqual({ statements: false, bytes: true });
  });

  it("measures bytes as UTF-8, not UTF-16 code units", () => {
    const scan = scanFences(fence("\u00e9".repeat(MAX_BYTES / 2)));

    expect(scan.script.length).toBe(MAX_BYTES / 2);
    expect(scan.bytes).toBe(MAX_BYTES);
    expect(capBreach(scan)).toBeNull();
  });

  it("names both caps when a note is over both", () => {
    const long = `${statements(MAX_STATEMENTS + 1)}\n# ${"a".repeat(MAX_BYTES)}`;
    const breach = capBreach(scanFences(fence(long)));

    expect(breach).toEqual({ statements: true, bytes: true });
  });

  it("measures only the note's epher fences", () => {
    const prose = "a".repeat(MAX_BYTES * 2);
    const other = "```js\n" + "a".repeat(MAX_BYTES * 2) + "\n```\n";
    const scan = scanFences(`${prose}\n\n${other}\n\n\`\`\`epher\nx = 1\n\`\`\`\n`);

    expect(scan.bytes).toBe(5);
    expect(scan.statements).toBe(1);
    expect(capBreach(scan)).toBeNull();
  });

  it("names the cap it is over", () => {
    const statementsOnly = capMessage({ statements: true, bytes: false });
    const bytesOnly = capMessage({ statements: false, bytes: true });
    const both = capMessage({ statements: true, bytes: true });

    expect(statementsOnly).toContain("200-statement cap");
    expect(statementsOnly).not.toContain("128 KB");
    expect(bytesOnly).toContain("128 KB cap");
    expect(bytesOnly).not.toContain("200-statement");
    expect(both).toContain("200-statement");
    expect(both).toContain("128 KB");
  });
});

describe("scanFences indentation boundaries", () => {
  it("does not read a tab-indented fence as one, matching the projection", () => {
    expect(scanFences("\t```epher\nx = 1\n\t```\n").fences).toHaveLength(0);
  });

  it("closes on a space-indented run but not on a tab before it", () => {
    expect(scanFences("```epher\nx = 1\n   ```\n").fences).toEqual([
      { content: "x = 1", startLine: 1 },
    ]);
    expect(scanFences("```epher\nx = 1\n\t```\n").fences).toEqual([
      { content: "x = 1\n\t```\n", startLine: 1 },
    ]);
  });
});

describe("scanFences against the engine's fixtures", () => {
  const FIXTURES = join(process.cwd(), "vendor", "fixtures");
  const names = readdirSync(FIXTURES)
    .filter((name) => name.endsWith(".md"))
    .map((name) => name.slice(0, -3))
    .sort();
  const normalize = (text: string): string => text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  for (const name of names) {
    it(`finds the fences the payload lists in ${name}`, () => {
      const note = readFileSync(join(FIXTURES, `${name}.md`), "utf8");
      const payload = JSON.parse(readFileSync(join(FIXTURES, `${name}.json`), "utf8")) as {
        fences: { content: string }[];
      };
      const scan = scanFences(note);

      // The payload keeps a CRLF fence's trailing `\r`; the scanner
      // strips line terminators. Trim the trailing line ending on both
      // sides, which is the only difference the projection can carry.
      expect(scan.fences.map((fence) => normalize(fence.content).trimEnd())).toEqual(
        payload.fences.map((fence) => normalize(fence.content).trimEnd()),
      );
    });
  }
});
