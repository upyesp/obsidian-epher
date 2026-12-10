// The version relation between the plugin and the engine it vendors
// (ADR-0100). The plugin mirrors the train version; a plugin-only fix may
// take the next patch digit, at most two escapes per train, and the next
// train resyncs the pair. `pnpm check:vendor` and `pnpm vendor` both use
// this one rule, so a release cannot disagree with its own README.

/** How many patch digits a plugin-only fix may take after the engine. */
export const PATCH_ESCAPES = 2;

/**
 * Parse `x.y.z` into its three numbers, or `null` for anything else.
 * @param {string} version
 * @returns {{ major: number, minor: number, patch: number } | null}
 */
export function parseVersion(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) return null;
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) };
}

/**
 * Order two parsed versions the way the release line does: by major, then
 * minor, then patch. The train (is this engine past the plugin?), the
 * version bump (would this move the line backwards?) and the escape rule's
 * callers all rank versions, so they ask this one comparator instead of each
 * inlining its own three-way comparison.
 *
 * @param {{ major: number, minor: number, patch: number }} a
 * @param {{ major: number, minor: number, patch: number }} b
 * @returns {number} below zero when a is older than b, zero when they are the
 *   same version, above zero when a is newer
 */
export function compareVersions(a, b) {
  for (const part of ["major", "minor", "patch"]) {
    if (a[part] !== b[part]) return a[part] < b[part] ? -1 : 1;
  }
  return 0;
}

/**
 * Check the patch-escape rule: the plugin version is the engine version
 * or one of the next two patches on the same major.minor (engine 0.9.33
 * allows plugin 0.9.33, 0.9.34 and 0.9.35).
 *
 * @param {string} pluginVersion the plugin's package.json/manifest.json version
 * @param {string} engineVersion the vendored engine's own version
 * @returns {string | null} the reason when the pair is not allowed, else null
 */
export function patchEscapeError(pluginVersion, engineVersion) {
  const plugin = parseVersion(pluginVersion);
  if (!plugin) return `plugin version ${pluginVersion} is not x.y.z`;
  const engine = parseVersion(engineVersion);
  if (!engine) return `engine version ${engineVersion} is not x.y.z`;

  if (plugin.major !== engine.major || plugin.minor !== engine.minor) {
    return `plugin ${pluginVersion} must share engine ${engineVersion}'s major.minor ${engine.major}.${engine.minor}`;
  }
  const escape = plugin.patch - engine.patch;
  if (escape < 0) {
    return `plugin ${pluginVersion} is behind engine ${engineVersion}; the plugin never trails its engine`;
  }
  if (escape > PATCH_ESCAPES) {
    return `plugin ${pluginVersion} is ${escape} patches ahead of engine ${engineVersion}; at most ${PATCH_ESCAPES} escapes are allowed`;
  }
  return null;
}
