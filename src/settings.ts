// The plugin's settings, and the declarative form Obsidian 1.13+ reads for
// settings search. Kept out of main.ts so the shape can be tested without
// the Obsidian runtime: the import below is type-only.

import type { SettingDefinitionControl } from "obsidian";

export interface EpherSettings {
  /** Evaluate fences when they render. Off shows their source only. */
  autoEvaluate: boolean;
}

export const DEFAULT_SETTINGS: EpherSettings = { autoEvaluate: true };

/** The storage key, shared by the search definition and the tab. */
export const AUTO_EVALUATE_KEY = "autoEvaluate";

export const AUTO_EVALUATE_NAME = "Automatic evaluation";

export const AUTO_EVALUATE_DESCRIPTION =
  "Evaluate epher fences when a note renders. Turn this off to show each fence's source only until you turn it back on.";

/** The settings row in the form Obsidian's settings search reads it. The
 *  tab draws the same row by hand for versions before 1.13. */
export function epherSettingDefinitions(): SettingDefinitionControl[] {
  return [
    {
      name: AUTO_EVALUATE_NAME,
      desc: AUTO_EVALUATE_DESCRIPTION,
      control: {
        type: "toggle",
        key: AUTO_EVALUATE_KEY,
        defaultValue: DEFAULT_SETTINGS.autoEvaluate,
      },
    },
  ];
}
