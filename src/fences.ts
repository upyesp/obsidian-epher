// The note's epher fences, scanned before the engine sees the note so the
// plugin can refuse a runaway note without paying for its analysis
// (ADR-0100, ticket #360). The grammar here is the projection's own:
// up to three spaces of indentation, three or more backticks or tildes,
// an info string whose first word is `epher` in any case, and a closing
// run of the same character at least as long as the opening one. An
// unclosed fence runs to the end of the note.

/** One epher fence, as the note holds it. */
export interface ScannedFence {
  /** The fence's content, line endings normalized to `\n`. */
  content: string;
  /** The 0-based note line where the content starts. */
  startLine: number;
}

/** What one note costs to analyze: its epher fences and their totals. */
export interface FenceScan {
  /** The note's epher fences, in document order. */
  fences: ScannedFence[];
  /** The fences' contents joined the way the engine projects them. */
  script: string;
  /** UTF-8 bytes in the script. */
  bytes: number;
  /** Statements in the script, as the shell splits them. */
  statements: number;
}

/** The statement cap: a note's projected script may hold this many. */
export const MAX_STATEMENTS = 200;

/** The size cap: 128 KB of UTF-8 in a note's projected script. */
export const MAX_BYTES = 128 * 1024;

/** Which caps a note is over. */
export interface CapBreach {
  statements: boolean;
  bytes: boolean;
}

interface FenceOpen {
  character: string;
  length: number;
  info: string;
}

/** The fence a line opens, if it opens one. */
function fenceOpen(line: string): FenceOpen | null {
  let indent = 0;
  while (line[indent] === " ") indent += 1;
  if (indent > 3) return null;
  const stripped = line.slice(indent);
  const character = stripped[0];
  if (character !== "`" && character !== "~") return null;
  let length = 0;
  while (stripped[length] === character) length += 1;
  if (length < 3) return null;
  const info = stripped.slice(length);
  if (character === "`" && info.includes("`")) return null;
  return { character, length, info };
}

/** Whether a line closes a fence of the given character and length. */
function isClose(line: string, character: string, length: number): boolean {
  let indent = 0;
  while (line[indent] === " ") indent += 1;
  const stripped = line.slice(indent);
  let run = 0;
  while (stripped[run] === character) run += 1;
  return run >= length && stripped.slice(run).trim() === "";
}

/** The info string's first word, the language name. */
function firstWord(info: string): string {
  return info.trim().split(/\s+/)[0] ?? "";
}

/**
 * Scan a note for its epher fences. Line endings are normalized to
 * `\n`, so a note's totals do not depend on CRLF versus LF; the engine
 * accepts both. A fence with no content contributes nothing, as it
 * does not to the projection.
 */
export function scanFences(markdown: string): FenceScan {
  const lines = markdown.split("\n").map((line) => (line.endsWith("\r") ? line.slice(0, -1) : line));
  const fences: ScannedFence[] = [];

  let index = 0;
  while (index < lines.length) {
    const open = fenceOpen(lines[index]!);
    if (!open) {
      index += 1;
      continue;
    }

    const startLine = index + 1;
    let close = startLine;
    while (close < lines.length && !isClose(lines[close]!, open.character, open.length)) {
      close += 1;
    }

    if (firstWord(open.info).toLowerCase() === "epher") {
      const content = lines.slice(startLine, close).join("\n");
      if (content !== "") fences.push({ content, startLine });
    }
    index = close + 1;
  }

  const script = fences.map((fence) => fence.content).join("\n");
  return { fences, script, bytes: utf8Length(script), statements: countStatements(script) };
}

/** How many bytes a string takes when the note is saved as UTF-8. */
function utf8Length(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** The caps a scan is over, or `null` when it may be analyzed. The
 *  boundaries are inclusive: exactly 200 statements and exactly 128 KB
 *  are allowed. */
export function capBreach(scan: FenceScan): CapBreach | null {
  const breach = {
    statements: scan.statements > MAX_STATEMENTS,
    bytes: scan.bytes > MAX_BYTES,
  };
  return breach.statements || breach.bytes ? breach : null;
}

/** The line a capped note shows in each of its epher blocks. It names
 *  the cap the note is over, so the author knows what to cut. */
export function capMessage(breach: CapBreach): string {
  const caps: string[] = [];
  if (breach.statements) caps.push(`the ${MAX_STATEMENTS}-statement cap`);
  if (breach.bytes) caps.push(`the ${MAX_BYTES / 1024} KB cap`);
  if (caps.length === 0) return "";
  const named = caps.length === 2 ? `${caps[0]} and ${caps[1]}` : caps[0]!;
  return `This note is over ${named}, so its epher blocks show their source only.`;
}

/** Statements in a projected script, as `epher_shell::split_statements`
 *  splits them: on `;` and newlines outside strings, block comments and
 *  `def ... do ... end` bodies. A piece that holds only a comment or
 *  whitespace is not a statement. */
export function countStatements(script: string): number {
  let count = 0;
  let hasCode = false;
  let inString = false;
  let inBlockComment = false;
  let blockDepth = 0;
  let pendingDef = false;

  const endPiece = (): void => {
    if (hasCode) count += 1;
    hasCode = false;
  };

  let index = 0;
  while (index < script.length) {
    const character = script[index]!;

    if (character === "\n") {
      if (!inBlockComment && blockDepth === 0) {
        endPiece();
        inString = false;
      }
      index += 1;
      continue;
    }
    if (inString) {
      hasCode = true;
      if (character === "\\") {
        index += 2;
      } else {
        if (character === '"') inString = false;
        index += 1;
      }
      continue;
    }
    if (inBlockComment) {
      if (character === "*" && script[index + 1] === "/") {
        inBlockComment = false;
        index += 2;
      } else {
        index += 1;
      }
      continue;
    }
    if (character === '"') {
      inString = true;
      hasCode = true;
      index += 1;
      continue;
    }
    if (character === ";") {
      if (blockDepth === 0) endPiece();
      index += 1;
      continue;
    }
    if (character === "=") {
      pendingDef = false;
      hasCode = true;
      index += 1;
      continue;
    }
    if (/[A-Za-z_]/.test(character)) {
      const start = index;
      while (index < script.length && /[A-Za-z0-9_]/.test(script[index]!)) index += 1;
      const word = script.slice(start, index);
      if (word === "def") pendingDef = true;
      else if (word === "do" && pendingDef) {
        blockDepth += 1;
        pendingDef = false;
      } else if (word === "end" && blockDepth > 0) blockDepth -= 1;
      hasCode = true;
      continue;
    }
    if (character === "/" && script[index + 1] === "/") {
      while (index < script.length && script[index] !== "\n") index += 1;
      continue;
    }
    if (character === "#") {
      while (index < script.length && script[index] !== "\n") index += 1;
      continue;
    }
    if (character === "/" && script[index + 1] === "*") {
      inBlockComment = true;
      index += 2;
      continue;
    }
    if (character.trim() !== "") hasCode = true;
    index += 1;
  }

  endPiece();
  return count;
}
