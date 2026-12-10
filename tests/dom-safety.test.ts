// The directory's automated review treats an innerHTML assignment as an
// Error, and it is right to: the HTML parser is a sink, and one string
// that is not fully escaped turns a note into a script host. src/ builds
// every node explicitly, and the one string sink it does take (Prism's
// highlighted markup) is parsed in an inert document and imported as
// nodes. This scan keeps the next edit from reaching for the sink again;
// the renderer's own escaping tests cover what the nodes contain.

// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SINKS = [
  /\.(?:inner|outer)HTML\s*=(?!=)/,
  /insertAdjacentHTML\s*\(/,
  /document\.write(?:ln)?\s*\(/,
];

function sourceFiles(path: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(join(process.cwd(), path), { withFileTypes: true })) {
    const next = `${path}/${entry.name}`;
    if (entry.isDirectory()) out.push(...sourceFiles(next));
    else if (entry.isFile() && next.endsWith(".ts")) out.push(next);
  }
  return out;
}

describe("DOM insertion safety", () => {
  it("never assigns HTML to a node or documents a write", () => {
    const offences = sourceFiles("src").flatMap((path) =>
      readFileSync(join(process.cwd(), path), "utf8")
        .split("\n")
        .flatMap((line, index) =>
          SINKS.some((sink) => sink.test(line)) ? [`${path}:${index + 1}: ${line.trim()}`] : [],
        ),
    );

    expect(offences).toEqual([]);
  });
});
