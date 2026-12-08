// The community directory's manifest rules the build can check without a
// network, as the research of 2026-12-08 records them
// (docs/research/obsidian-plugin-feasibility.md in the epher repository):
// the id holds lowercase letters and hyphens only, does not contain
// "obsidian" and does not end in "plugin"; the name contains neither
// "Obsidian" nor "Plugin"; the description is under 250 characters, ends
// with a period and carries no emoji. The version, package and versions
// consistency the release depends on is checked here too, so the build
// and the release cannot disagree.

/** The most characters a description may hold: under 250. */
export const MAX_DESCRIPTION = 250;

const SEMVER = /^\d+\.\d+\.\d+$/;
/** Lowercase letters and hyphens only, as the directory's id rule says. */
const ID = /^[a-z-]+$/;
/** A coarse emoji test: pictographs, dingbats, flags, variation selectors. */
const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{1F1E6}-\u{1F1FF}\u{FE0F}]/u;

/**
 * Every rule the community directory applies to the manifest that the
 * build can check without a network.
 *
 * @param {{ version: string }} plugin the parsed package.json
 * @param {Record<string, unknown>} manifest the parsed manifest.json
 * @param {Record<string, string>} versions the parsed versions.json
 * @returns {string[]} every problem found, empty when the manifest passes
 */
export function validateManifest(plugin, manifest, versions) {
  const errors = [];
  const required = ["id", "name", "version", "minAppVersion", "description", "author"];
  for (const key of required) {
    if (typeof manifest[key] !== "string" || manifest[key].trim() === "") {
      errors.push(`manifest.json: ${key} must be a non-empty string`);
    }
  }
  if (typeof manifest.isDesktopOnly !== "boolean") {
    errors.push("manifest.json: isDesktopOnly must be a boolean");
  }
  if (typeof manifest.id === "string" && !ID.test(manifest.id)) {
    errors.push("manifest.json: id must hold lowercase letters and hyphens only");
  }
  if (typeof manifest.id === "string" && /obsidian/i.test(manifest.id)) {
    errors.push("manifest.json: id must not contain \"obsidian\"");
  }
  if (typeof manifest.id === "string" && /plugin$/.test(manifest.id)) {
    errors.push("manifest.json: id must not end with \"plugin\"");
  }
  if (typeof manifest.name === "string" && /obsidian/i.test(manifest.name)) {
    errors.push("manifest.json: name must not contain \"Obsidian\"");
  }
  if (typeof manifest.name === "string" && /plugin/i.test(manifest.name)) {
    errors.push("manifest.json: name must not contain \"Plugin\"");
  }
  if (typeof manifest.version === "string" && !SEMVER.test(manifest.version)) {
    errors.push("manifest.json: version must be x.y.z");
  }
  if (typeof manifest.minAppVersion === "string" && !SEMVER.test(manifest.minAppVersion)) {
    errors.push("manifest.json: minAppVersion must be x.y.z");
  }
  if (manifest.version !== plugin.version) {
    errors.push(
      `manifest.json: version ${String(manifest.version)} must equal package.json's ${plugin.version}`,
    );
  }
  if (typeof manifest.description === "string") {
    if (manifest.description.length >= MAX_DESCRIPTION) {
      errors.push(
        `manifest.json: description is ${manifest.description.length} characters, it must be under ${MAX_DESCRIPTION}`,
      );
    }
    if (!manifest.description.endsWith(".")) {
      errors.push("manifest.json: description must end with a period");
    }
    if (/obsidian/i.test(manifest.description)) {
      errors.push("manifest.json: description must not contain \"Obsidian\"");
    }
    if (manifest.description.includes("\u2014")) {
      errors.push("manifest.json: description must not contain an em dash");
    }
    if (EMOJI.test(manifest.description)) {
      errors.push("manifest.json: description must not contain an emoji");
    }
  }
  if (typeof manifest.authorUrl === "string") {
    try {
      new URL(manifest.authorUrl);
    } catch {
      errors.push("manifest.json: authorUrl must be a URL");
    }
  }
  if (!(manifest.version in versions)) {
    errors.push(`versions.json: no entry for ${String(manifest.version)}`);
  } else if (versions[manifest.version] !== manifest.minAppVersion) {
    errors.push(
      `versions.json: ${String(manifest.version)} maps to ${versions[manifest.version]}, manifest minAppVersion is ${String(manifest.minAppVersion)}`,
    );
  }
  return errors;
}
