// Match a rendered fence to its entry in the engine's payload. The fence's
// identity is its `startLine`, the payload's one absolute coordinate: the
// code block processor pairs it with the rendered section's own line number
// (`ctx.getSectionInfo(el)?.lineStart`, so the content starts one line
// later). Two identical fences therefore keep their own entries without
// depending on registration order.
//
// Obsidian does not always give a section for a code block processor's
// element, so the fence's own content stays as the fallback: the processor
// hands over the source Obsidian rendered and gets the entry that analyzed
// the same text. Identical fences are told apart there by the caller's set
// of used entries.
//
// A line is only accepted when the entry's content agrees with the source
// the caller rendered: a section's range can cover several blocks, so its
// line start can otherwise pair a fence with another fence's entry. A
// disagreement falls through to the content matcher.
//
// A fence the engine did not project, such as one inside a callout or any
// other blockquote, is not matched at all: it renders source-only and does
// not consume an entry another fence needs.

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
 * Returns `null` when no entry starts there or when the entry's content
 * disagrees with `source`, so the caller can fall back to the content
 * matcher.
 *
 * A line alone is not always enough: a section can cover several blocks,
 * so the same line start can pair with a different fence's entry. The
 * line match is therefore accepted only when the entry's content agrees
 * with the source the caller rendered, under the matcher's
 * normalisation. A disagreement returns `null`, deliberately not the
 * next entry, so the caller falls back to `matchFence` and its
 * used-entry set.
 */
export function matchFenceByLine<T extends LocatedEntry>(
  entries: readonly T[],
  contentStart: number,
  source: string,
  used: ReadonlySet<number> = new Set(),
): FenceMatch<T> | null {
  for (const [index, entry] of entries.entries()) {
    if (used.has(index) || entry.startLine !== contentStart) continue;
    if (!contentAgrees(entry.content, source)) return null;
    return { entry, index };
  }
  return null;
}

/** One fence as the adapter rendered it: the pane it belongs to, the
 *  section Obsidian reported and the source it handed the processor. */
export interface RenderedFence {
  /** An opaque pane identity. Fences sharing it share one used-entry
   *  set; the adapter uses the `.workspace-leaf` element. */
  pane: unknown;
  /** The section's first line, or `null` when Obsidian gave none. */
  sectionStart: number | null;
  /** The fence's source, verbatim as Obsidian rendered it. */
  source: string;
  /** Whether this fence has a payload entry to match. A callout or any
   *  other blockquote fence is not projected, so the adapter passes
   *  `false`; an absent field means matchable. */
  matchable?: boolean;
}

/**
 * Find the payload entry for every rendered fence, in order, or `null`
 * where no entry is left. Each pane matches independently: the same note
 * open in two panes renders every fence twice, and both panes must
 * consume the payload from its start. Within a pane the used-entry set
 * keeps two identical fences on their own entries.
 *
 * A fence with a section line is matched by that line first. A line
 * match whose content disagrees is refused and the fence falls through
 * to the content matcher with the same used-entry set, because a
 * section's range can cover several blocks. A non-matchable fence, such
 * as one inside a callout or any other blockquote, returns `null` and
 * leaves its pane's used-entry set untouched.
 */
export function matchPaneEntries<F extends RenderedFence, T extends LocatedEntry>(
  fences: readonly F[],
  entries: readonly T[],
): (FenceMatch<T> | null)[] {
  const usedByPane = new Map<unknown, Set<number>>();

  return fences.map((fence) => {
    if (fence.matchable === false) return null;

    let used = usedByPane.get(fence.pane);
    if (!used) {
      used = new Set<number>();
      usedByPane.set(fence.pane, used);
    }

    const match =
      (fence.sectionStart === null
        ? null
        : matchFenceByLine(entries, fence.sectionStart + 1, fence.source, used)) ??
      matchFence(entries, fence.source, used);
    if (match) used.add(match.index);
    return match;
  });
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

/** One comparison the matcher applies to normalized text, strictest
 *  first: the same text, then without trailing whitespace, then with up
 *  to three spaces of the opening fence's indentation removed. */
type Comparison = (entry: string, wanted: string) => boolean;

const COMPARISONS: readonly Comparison[] = [
  (entry, wanted) => entry === wanted,
  (entry, wanted) => entry.trimEnd() === wanted.trimEnd(),
  ...[3, 2, 1].map(
    (indent): Comparison =>
      (entry, wanted) =>
        dedent(entry, indent).trimEnd() === wanted.trimEnd(),
  ),
];

/** True when the entry's text is the rendered source under any of the
 *  matcher's forms. `matchFenceByLine` uses this so the line-and-content
 *  rule accepts exactly what the content matcher accepts. */
function contentAgrees(entryContent: string, source: string): boolean {
  const entry = normalize(entryContent);
  const wanted = normalize(source);
  return COMPARISONS.some((compare) => compare(entry, wanted));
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

  // Each form is tried against every available entry before the next,
  // so an exact match anywhere still wins over a looser one elsewhere.
  // The loosest form covers Obsidian's markdown parser stripping the
  // opening fence's indentation (up to three spaces) from the content it
  // hands the code block processor, while the engine's payload keeps the
  // note's text verbatim.
  for (const compare of COMPARISONS) {
    for (const candidate of available) {
      if (compare(normalize(candidate.entry.content), wanted)) return candidate;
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
