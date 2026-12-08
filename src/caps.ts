// The engine's caps (ADR-0100): a note whose projected script holds more
// than 200 statements or more than 131,072 bytes is refused before it is
// evaluated. The payload then carries `capped` with the counts and the
// limits; the plugin turns those into the one line every fence of the
// note shows. The engine owns the rule and the numbers, so the plugin
// keeps no copy of either.

/** The `capped` object the engine's payload carries for a refused note.
 *  No evaluation happened; every fence holds its source only. */
export interface CappedPayload {
  /** The statements the note projects. */
  statements: number;
  /** The UTF-8 bytes the note's projected script holds. */
  bytes: number;
  /** The most statements a note may project. */
  statementsLimit: number;
  /** The most bytes a note's projected script may hold. */
  bytesLimit: number;
}

/** The line a capped note shows in each of its fences, naming the caps
 *  the note crossed and what it projected instead. */
export function capMessage(capped: CappedPayload): string {
  const caps: string[] = [];
  if (capped.statements > capped.statementsLimit) {
    caps.push(`the ${capped.statementsLimit}-statement cap (${capped.statements} projected)`);
  }
  if (capped.bytes > capped.bytesLimit) {
    caps.push(`the ${formatBytes(capped.bytesLimit)} cap (${formatBytes(capped.bytes)} projected)`);
  }
  if (caps.length === 0) return "";
  const named = caps.length === 2 ? `${caps[0]} and ${caps[1]}` : caps[0]!;
  return `This note is over ${named}, so its epher fences show their source only.`;
}

/** A byte count as the cap states it: whole KB when it is one, else the
 *  exact count, so a limit the engine changes is still named correctly. */
function formatBytes(count: number): string {
  return count % 1024 === 0 ? `${count / 1024} KB` : `${count} bytes`;
}
