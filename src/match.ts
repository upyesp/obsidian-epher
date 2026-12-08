// Match a rendered fence to its entry in the engine's payload. The fence's
// identity is its `startLine`, the payload's one absolute coordinate: the
// post processor pairs it with the rendered section's own line number
// (`ctx.getSectionInfo(el)?.lineStart`, so the content starts one line
// later). Two identical fences therefore keep their own entries without
// depending on registration order.
//
// Obsidian does not always give a section for a post processor's element,
// so the fence's own content stays as the fallback: the post processor
// hands over the source Obsidian rendered and gets the entry that analyzed
// the same text. Identical fences are told apart there by the caller's set
// of used entries.

/** What a payload entry must carry to be matched: its verbatim source. */
export interface ContentEntry {
  content: string;
}

/** What a payload entry must carry to be located: its identity line. */
export interface LocatedEntry extends ContentEntry {
  /** The 0-based markdown line of the fence's first content line. */
  startLine: number;
}

/** One matched payload entry and its index in the payload. */
export interface FenceMatch<T extends ContentEntry> {
  entry: T;
  index: number;
}

/**
 * Find the payload entry whose first content line is `contentStart`, the
 * section's `lineStart + 1`, skipping entries the caller already used.
 * Returns `null` when no entry starts there, so the caller can fall back
 * to the content matcher.
 */
export function matchFenceByLine<T extends LocatedEntry>(
  entries: readonly T[],
  contentStart: number,
  used: ReadonlySet<number> = new Set(),
): FenceMatch<T> | null {
  for (const [index, entry] of entries.entries()) {
    if (!used.has(index) && entry.startLine === contentStart) return { entry, index };
  }
  return null;
}

/** Compare forms: the exact text first, then with trailing whitespace
 *  removed, because Obsidian's rendered code element can lose the final
 *  newline and pad spaces, then with up to three spaces of the opening
 *  fence's indentation removed, which Obsidian's parser strips and the
 *  engine's payload keeps. CRLF and LF compare equal, since the note on
 *  disk can have either while the element may hold the other. */
function normalize(content: string): string {
  return content.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

/**
 * Find the payload entry holding `source`, skipping entries the caller
 * already used. Returns `null` when no entry matches, so the caller
 * renders the source alone. This is the fallback for a section Obsidian
 * could not locate; when it can, `matchFenceByLine` is exact.
 */
export function matchFence<T extends ContentEntry>(
  entries: readonly T[],
  source: string,
  used: ReadonlySet<number> = new Set(),
): FenceMatch<T> | null {
  const wanted = normalize(source);
  const available = entries
    .map((entry, index) => ({ entry, index }))
    .filter(({ index }) => !used.has(index));

  for (const candidate of available) {
    if (normalize(candidate.entry.content) === wanted) return candidate;
  }

  const trimmed = wanted.trimEnd();
  for (const candidate of available) {
    if (normalize(candidate.entry.content).trimEnd() === trimmed) return candidate;
  }

  // Obsidian's markdown parser strips the opening fence's indentation
  // (up to three spaces) from the content it hands the post processor,
  // while the engine's payload keeps the note's text verbatim. Try each
  // possible de-indent as the last fallback.
  for (let indent = 3; indent >= 1; indent -= 1) {
    for (const candidate of available) {
      if (dedent(normalize(candidate.entry.content), indent).trimEnd() === trimmed) {
        return candidate;
      }
    }
  }

  return null;
}

/** Remove up to `count` leading spaces from every line. */
function dedent(content: string, count: number): string {
  return content
    .split("\n")
    .map((line) => {
      let removed = 0;
      while (removed < count && line[removed] === " ") removed += 1;
      return line.slice(removed);
    })
    .join("\n");
}
