// Match a rendered fence to its entry in the engine's payload. The
// payload carries no absolute positions (ADR-0100), so the fence's own
// content is the key: the post processor hands over the source Obsidian
// rendered and gets the entry that analyzed the same text. Identical
// fences are told apart by the caller's set of used entries.

/** What a payload entry must carry to be matched: its verbatim source. */
export interface ContentEntry {
  content: string;
}

/** One matched payload entry and its index in the payload. */
export interface FenceMatch<T extends ContentEntry> {
  entry: T;
  index: number;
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
 * renders the source alone.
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
